import { createHash, randomUUID } from "node:crypto";
import { PersistedWriteRejectedError, WriteWaitTimeoutError, type Db } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import {
  CanvasPermissionDenied, checkAccess, createCanvasEntityInTransaction, jazzCanvasStorageId,
} from "../canvas-entity-service.ts";
import { CanvasPatchCommitUnknown } from "../canvas-commit-identity.ts";
import { CanvasPatchRequestConflict } from "../canvas-versioned-patch.ts";
import { buildTypedCanvasPayload, writeNoteInput } from "../canvas-note-create.ts";
import { PageCanonicalUnavailable, resolveCanonicalPageInTransaction } from "./canonical-page.ts";
import { discoverCurrentCanonicalPageLifetime, PageLifetimeUnavailable } from "./personal-page-binding.ts";
import {
  interpretPageFirstCreateReceipt, pageFirstCreateIdentity, projectPageFirstCreateReceipt,
} from "./personal-page-first-create-receipt.ts";

type AuthenticatedBoardWriter = Readonly<{
  accountId: string;
  boardId: string;
  layerId: string | null;
}>;
type BirthTx = Parameters<Parameters<Db["serializableTransaction"]>[0]>[0];
type BirthIdentity = ReturnType<typeof pageFirstCreateIdentity>;

function canonicalFirstPageId({ boardId, layerId }: AuthenticatedBoardWriter) {
  // Match the native Board setup UI's deterministic ID; the server computes
  // it and the caller cannot supply a different saved Page or lifetime.
  return createHash("sha256").update(JSON.stringify(["DIM0 Community Page v1", boardId, layerId]))
    .digest("hex").slice(0, 32);
}

function prepareBirth(context: AuthenticatedBoardWriter, markdown: string) {
  const { boardId, layerId } = context;
  const pageId = canonicalFirstPageId(context);
  const input = writeNoteInput.parse({
    id: pageId, title: "DIM0 Community Page", note_type: "text", x: 0, y: 0, parent_id: layerId, markdown,
  });
  return { pageId, payload: buildTypedCanvasPayload(boardId, input) };
}

async function stageBirth(
  tx: BirthTx, { accountId, boardId, layerId }: AuthenticatedBoardWriter,
  { pageId, payload }: ReturnType<typeof prepareBirth>, beforeWriteSubmit?: () => void,
) {
  const page = await createCanvasEntityInTransaction(tx, {
    boardId, actorId: accountId, kind: "node", payload, ...(beforeWriteSubmit ? {beforeWriteSubmit} : {}),
  });
  if (page.version !== 1) throw new PageLifetimeUnavailable();
  await resolveCanonicalPageInTransaction(tx, { accountId, boardId, layerId, pageId });
  const configEntityId = jazzCanvasStorageId(page.id);
  if ((await tx.all(app.pageConfigLifetimes.where({boardId,configEntityId}))).length !== 0)
    throw new PageLifetimeUnavailable();
  const lifetimeId = randomUUID();
  beforeWriteSubmit?.();
  tx.insert(app.pageConfigLifetimes, {boardId,configEntityId,lifetimeId,active:true}, {id:lifetimeId});
  return Object.freeze({pageId,lifetimeId});
}

/** Dormant first-birth command for an already authenticated Board writer.
 * Its caller supplies actor/scope as server context, never a request body.
 * The existing Board write and canonical Page checks still run inside the
 * exact same transaction. No generic note, read/bootstrap or grant creates
 * a lifetime. Legacy adoption and recreation require a separate policy. */
export function createPersonalPageLifetimeBirth(db: Db, options?: Readonly<{ enabled: boolean }>) {
  if (options?.enabled !== true) return undefined;
  return async (context: AuthenticatedBoardWriter, markdown: string) => {
    const prepared = prepareBirth(context, markdown);
    const commit = await db.serializableTransaction(tx => stageBirth(tx, context, prepared));
    await commit.wait({timeoutMs:10_000});
    return commit.value;
  };
}

async function readAuthorizedHistoricalBirth(
  tx: BirthTx, identity: BirthIdentity, beforeWriteSubmit?: () => void,
) {
  await checkAccess(tx, identity.boardId, identity.actorId, true);
  const board = await tx.one(app.boards.where({id:identity.boardId}));
  if (board?.visibility !== "private") throw new CanvasPermissionDenied();
  beforeWriteSubmit?.();
  const row = await tx.one(app.canvasBatchReceipts.where({id:identity.receiptId}));
  if (!row) return undefined;
  const result = interpretPageFirstCreateReceipt(identity,row);
  beforeWriteSubmit?.();
  if (result.kind === "historical_commit") return {...result, replayed:true};
  if (result.kind === "receipt_mismatch" && row.id === identity.receiptId &&
      row.boardId === identity.boardId && row.actorId === identity.actorId && row.requestId === identity.requestId)
    throw new CanvasPatchRequestConflict();
  throw new CanvasPatchCommitUnknown(identity.requestId,identity.receiptId);
}

/** Dormant receipt-aware Board first create. All three rows are staged on the
 * creation transaction. A historical replay never inserts, resurrects, or
 * authorizes a Page. The existing authenticated Board caller owns the fence. */
export function createPersonalPageLifetimeBirthWithReceipt(db: Db, options?: Readonly<{ enabled: boolean }>) {
  if (options?.enabled !== true) return undefined;
  return async (
    context: AuthenticatedBoardWriter,
    command: Readonly<{ markdown: string; requestId: string }>,
    work?: Readonly<{ beforeWriteSubmit?: () => void }>,
  ) => {
    const prepared = prepareBirth(context,command.markdown);
    const identity = pageFirstCreateIdentity(context.accountId,prepared.pageId,{
      board_id:context.boardId,layer_id:context.layerId,markdown:command.markdown,request_id:command.requestId,
    });
    const guard = work?.beforeWriteSubmit;
    const unknown = () => new CanvasPatchCommitUnknown(identity.requestId,identity.receiptId);
    guard?.();
    try {
      const commit = await db.serializableTransaction(async tx => {
        const prior = await readAuthorizedHistoricalBirth(tx,identity,guard);
        if (prior) return prior;
        const born = await stageBirth(tx,context,prepared,guard);
        const {id,...receipt} = projectPageFirstCreateReceipt(identity,{
          id:born.pageId,version:1,updatedBy:identity.actorId,layerId:identity.layerId,lifetimeId:born.lifetimeId,
        });
        guard?.();
        tx.insert(app.canvasBatchReceipts,receipt,{id});
        return {kind:"historical_commit" as const,receiptId:id,pageId:born.pageId,
          bornLifetimeId:born.lifetimeId,replayed:false};
      });
      await commit.wait({timeoutMs:10_000});
      return commit.value;
    } catch (error) {
      if (error instanceof WriteWaitTimeoutError) throw unknown();
      if (!(error instanceof PersistedWriteRejectedError)) throw error;
      // A competing exact request may have committed; check with fresh
      // existing Board authority. On no evidence do not resubmit on this call.
      try {
        const read = await db.serializableTransaction(tx => readAuthorizedHistoricalBirth(tx,identity,guard));
        await read.wait({timeoutMs:10_000});
        if (read.value) return read.value;
      } catch (readError) {
        if (readError instanceof WriteWaitTimeoutError || readError instanceof PersistedWriteRejectedError)
          throw unknown();
        throw readError;
      }
      throw unknown();
    }
  };
}

type CurrentBirthBinding =
  | { kind: "matches_birth"; pageId: string; lifetimeId: string }
  | { kind: "different" }
  | { kind: "unverified" };

/** Read-only recognition for the original authenticated Board writer. The
 * original command creates the lookup identity; receipt IDs are not supplied
 * by an untrusted caller. Receipt proof is historical, while the separate
 * canonical status is observed under the same Board writer guard and Jazz
 * snapshot. No create, replay command, current grant or lease settlement. */
export function createPersonalPageFirstCreateReceiptReader(db: Db, options?: Readonly<{ enabled: boolean }>) {
  if (options?.enabled !== true) return undefined;
  return async (
    context: AuthenticatedBoardWriter,
    command: Readonly<{ markdown: string; requestId: string }>,
    work?: Readonly<{ beforeRead?: () => void }>,
  ) => {
    const identity = pageFirstCreateIdentity(context.accountId,canonicalFirstPageId(context),{
      board_id:context.boardId,layer_id:context.layerId,markdown:command.markdown,request_id:command.requestId,
    });
    const guard = work?.beforeRead;
    guard?.();
    try {
      const read = await db.serializableTransaction(async tx => {
        const saved = await readAuthorizedHistoricalBirth(tx,identity,guard);
        if (!saved) return {kind:"outcome_unknown" as const};
        const { receiptId, pageId, bornLifetimeId } = saved;
        let current: CurrentBirthBinding = {kind:"unverified"};
        try {
          const resolved = await discoverCurrentCanonicalPageLifetime(tx,context);
          current = resolved.pageId === pageId && resolved.lifetimeId === bornLifetimeId
            ? {kind:"matches_birth",pageId:resolved.pageId,lifetimeId:resolved.lifetimeId}
            : {kind:"different"};
        } catch (error) {
          if (!(error instanceof PageCanonicalUnavailable) && !(error instanceof PageLifetimeUnavailable))
            throw error;
          // Missing or inconsistent current metadata is not evidence that
          // the historical create rolled back or that no Page exists now.
        }
        guard?.();
        return {kind:"historical_commit" as const,receipt:{receiptId,pageId,bornLifetimeId},current};
      });
      await read.wait({timeoutMs:10_000});
      guard?.();
      return read.value;
    } catch (error) {
      if (error instanceof CanvasPatchCommitUnknown || error instanceof WriteWaitTimeoutError ||
          error instanceof PersistedWriteRejectedError) return {kind:"outcome_unknown" as const};
      throw error;
    }
  };
}
