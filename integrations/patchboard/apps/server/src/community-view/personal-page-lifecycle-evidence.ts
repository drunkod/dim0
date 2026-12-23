import type { Db } from "jazz-tools";
import { z } from "zod";
import { app } from "@patchboard/jazz-schema";
import { CanvasInvalid, jazzCanvasStorageId, projectCanvasEntity } from "../canvas-entity-service.ts";
import {
  PageCanonicalUnavailable, resolveCanonicalPageInTransaction, type CanonicalPageBinding,
} from "./canonical-page.ts";
import { interpretPageFirstCreateReceipt, pageFirstCreateIdentity } from "./personal-page-first-create-receipt.ts";
import { inspectHistoricalPageLifetimeRows } from "./historical-page-lifetime-classifier.ts";

type Reader = Pick<Db, "one" | "all">;
type Scope = CanonicalPageBinding & Readonly<{ expectedVersion: number }>;
type OriginalBirth = Readonly<{ markdown: string; requestId: string }>;
type LedgerRow = Readonly<{ id: string; boardId: string; configEntityId: string; lifetimeId: string; active: boolean }>;
type HeadObservation =
  | { kind: "not_found" }
  | { kind: "observed_live"; lastVersion: number; nextSequence: number };
type BirthObservation =
  | { kind: "not_observed" | "unconfirmed" }
  | { kind: "historical_commit"; receiptId: string; bornLifetimeId: string };
export type PageLifecycleEvidence =
  | Readonly<{ kind: "unconfirmed" }>
  | Readonly<{
    kind: "observed_current";
    current: Readonly<{ boardId: string; pageId: string; layerId: string | null; configEntityId: string; version: number }>;
    lifetimeRows: readonly LedgerRow[];
    revisionHead: Readonly<HeadObservation>;
    historicalBirth: Readonly<BirthObservation>;
    previousLocator: "unproven";
    incarnationContinuity: "unproven";
  }>;
const unconfirmed = Object.freeze({ kind: "unconfirmed" } as const);

async function observeHistoricalBirth(tx: Reader, scope: Scope, command?: OriginalBirth): Promise<BirthObservation> {
  if (!command) return { kind: "not_observed" };
  let identity: ReturnType<typeof pageFirstCreateIdentity>;
  try {
    identity = pageFirstCreateIdentity(scope.accountId, scope.pageId, {
      board_id: scope.boardId, layer_id: scope.layerId, markdown: command.markdown, request_id: command.requestId,
    });
  } catch (error) {
    if (error instanceof z.ZodError) return { kind: "unconfirmed" };
    throw error;
  }
  const row = await tx.one(app.canvasBatchReceipts.where({ id: identity.receiptId }));
  const proof = interpretPageFirstCreateReceipt(identity, row);
  return proof.kind === "historical_commit"
    ? { kind: "historical_commit", receiptId: proof.receiptId, bornLifetimeId: proof.bornLifetimeId }
    : { kind: "unconfirmed" };
}

/**
 * Internal planning evidence from the caller's single authoritative Jazz transaction.
 * The caller must independently own an authorized ordinary Board operation and supply
 * its verified actor, locator and expected version. This is not authorization,
 * a grant, a write command, or a wire projection. An optional original command
 * is only the actual previously captured command of that same writer.
 *
 * The current schema has no durable incarnation or prior-locator witness. A live
 * version, revision head, and even an exact historical first-create receipt cannot
 * establish that continuity; no automatic adoption or recreation may follow.
 */
export async function readPageLifecycleEvidenceInTransaction(
  tx: Reader, scope: Readonly<Scope>, originalBirth?: OriginalBirth,
): Promise<PageLifecycleEvidence> {
  if (!Number.isSafeInteger(scope.expectedVersion) || scope.expectedVersion < 1) return unconfirmed;
  let resolved: Awaited<ReturnType<typeof resolveCanonicalPageInTransaction>>;
  try {
    resolved = await resolveCanonicalPageInTransaction(tx, scope);
  } catch (error) {
    if (error instanceof PageCanonicalUnavailable || error instanceof CanvasInvalid) return unconfirmed;
    throw error;
  }
  const configEntityId = jazzCanvasStorageId(resolved.pageId);
  const row = await tx.one(app.canvasEntities.where({ id: configEntityId, deleted: false }));
  if (!row || row.id !== configEntityId || row.boardId !== scope.boardId || row.deleted ||
      row.kind !== "node" || row.version !== scope.expectedVersion) return unconfirmed;
  let projected: ReturnType<typeof projectCanvasEntity>;
  try { projected = projectCanvasEntity(row); }
  catch (error) {
    if (error instanceof CanvasInvalid) return unconfirmed;
    throw error;
  }
  if (projected.id !== scope.pageId || projected.payload.graphUid !== scope.boardId ||
      (projected.payload.parentId ?? null) !== scope.layerId || Object.hasOwn(projected.payload, "sheetParentId"))
    return unconfirmed;
  const rows = await tx.all(app.pageConfigLifetimes.where({ boardId: scope.boardId, configEntityId }));
  // Reuse the historical planner’s shape/lineage checks, not its policy.
  // No active binding or incarnation proof follows from well-formed rows.
  if (inspectHistoricalPageLifetimeRows({ boardId: scope.boardId, configEntityId }, rows).kind !== "valid")
    return unconfirmed;
  const lifetimeRows = Object.freeze(rows.map(item => Object.freeze({
    id: item.id, boardId: item.boardId, configEntityId: item.configEntityId,
    lifetimeId: item.lifetimeId, active: item.active,
  })));
  const head = await tx.one(app.canvasNoteRevisionHeads.where({ id: configEntityId }));
  let revisionHead: HeadObservation = { kind: "not_found" };
  if (head) {
    if (head.id !== configEntityId || head.boardId !== scope.boardId || head.entityId !== configEntityId ||
        head.deleted || head.lastVersion !== row.version || !Number.isSafeInteger(head.nextSequence) || head.nextSequence < 1)
      return unconfirmed;
    revisionHead = { kind: "observed_live", lastVersion: head.lastVersion, nextSequence: head.nextSequence };
  }
  const historicalBirth = await observeHistoricalBirth(tx, scope, originalBirth);
  return Object.freeze({
    kind: "observed_current",
    current: Object.freeze({ boardId: scope.boardId, pageId: scope.pageId, layerId: scope.layerId, configEntityId, version: row.version }),
    lifetimeRows, revisionHead: Object.freeze(revisionHead), historicalBirth: Object.freeze(historicalBirth),
    previousLocator: "unproven", incarnationContinuity: "unproven",
  });
}
