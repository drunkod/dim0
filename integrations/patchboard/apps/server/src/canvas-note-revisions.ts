import { createHash } from "node:crypto";
import type { Db } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { uuidFromHash } from "./canvas-versioned-patch.ts";
import {
  checkAccess, jazzCanvasStorageId, projectCanvasEntity, validateCanvasPayload,
  CanvasConflict, CanvasInvalid, CanvasPermissionDenied,
  isCanvasFolder, isCanvasSheet, type CanvasEntity,
} from "./canvas-entity-service.ts";

const HISTORY_LIMIT = 20;

/** Ordinary notes can be restored without fabricating runtime or document state. */
function isRevisionNote(entity: CanvasEntity): boolean {
  if (entity.kind !== "node" || entity.payload.type !== "note") return false;
  const style = entity.payload.style;
  if (!style || typeof style !== "object" || Array.isArray(style)) return false;
  return !["folder", "applet", "mini-app", "document"].includes(String(style.type)) &&
    !Object.hasOwn(entity.payload, "sheetParentId");
}

/** Append a pre-mutation ordinary-note snapshot to the bounded journal in the caller's transaction. */
export async function recordNoteRevision(
  tx: Pick<Db, "one" | "all" | "insert" | "update" | "delete">,
  entity: CanvasEntity,
  actorId: string,
  deleted: boolean,
): Promise<void> {
  if (!isRevisionNote(entity)) return;
  const entityId = jazzCanvasStorageId(entity.id);
  const head = await tx.one(app.canvasNoteRevisionHeads.where({ id: entityId }));
  if (head && head.boardId !== entity.boardId) throw new CanvasPermissionDenied();
  const nextSequence = (head?.nextSequence ?? 1);
  const revisionId = uuidFromHash("dim0:note-revision:v1", entity.boardId, entityId, String(nextSequence));
  tx.insert(app.canvasNoteRevisions, {
    boardId: entity.boardId, entityId, sequence: nextSequence,
    snapshotVersion: entity.version, snapshot: entity.payload,
    previousWriter: entity.updatedBy, savedBy: actorId, consumed: false,
  }, { id: revisionId });
  const revisions = await tx.all(app.canvasNoteRevisions.where({ boardId: entity.boardId, entityId }));
  const obsolete = revisions.filter(row => row.sequence <= nextSequence - HISTORY_LIMIT);
  for (const row of obsolete) tx.delete(app.canvasNoteRevisions, row.id);
  const nextHead = {
    boardId: entity.boardId, entityId, lastVersion: entity.version + 1,
    nextSequence: nextSequence + 1, deleted,
  };
  if (head) tx.update(app.canvasNoteRevisionHeads, entityId, nextHead);
  else tx.insert(app.canvasNoteRevisionHeads, nextHead, { id: entityId });
}

export class CanvasRevisionNotFound extends Error {
  constructor() { super("NOTE_REVISION_NOT_FOUND"); this.name = "CanvasRevisionNotFound"; }
}

/** Restore the latest unconsumed ordinary-note snapshot under current editor access. */
export async function restoreLatestNoteRevision(db: Db, input: {
  boardId: string; actorId: string; id: string; expectedVersion: number; requestId: string;
}) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(input.requestId) || !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1)
    throw new CanvasInvalid("Invalid note restore request");
  const entityId = jazzCanvasStorageId(input.id);
  const receiptId = uuidFromHash("dim0:note-restore:receipt:v1", input.boardId, entityId, input.actorId, input.requestId);
  const fingerprint = createHash("sha256").update(JSON.stringify({ boardId: input.boardId, entityId, expectedVersion: input.expectedVersion })).digest("hex");
  const write = await db.serializableTransaction(async tx => {
    await checkAccess(tx, input.boardId, input.actorId, true);
    const receipt = await tx.one(app.canvasNoteRestoreReceipts.where({ id: receiptId }));
    const live = await tx.one(app.canvasEntities.where({ id: entityId }));
    const head = await tx.one(app.canvasNoteRevisionHeads.where({ id: entityId }));
    if (receipt) {
      if (receipt.fingerprint !== fingerprint || receipt.actorId !== input.actorId || receipt.boardId !== input.boardId || receipt.entityId !== entityId)
        throw new CanvasConflict();
      if (live?.boardId !== input.boardId || live.version !== receipt.committedVersion)
        throw new CanvasConflict();
      return { entity: projectCanvasEntity(live), replayed: true };
    }
    if (live && live.boardId !== input.boardId || head && head.boardId !== input.boardId) throw new CanvasPermissionDenied();
    if (!head) throw new CanvasRevisionNotFound();
    const currentVersion = live?.version ?? (head.deleted ? head.lastVersion : -1);
    if (currentVersion !== input.expectedVersion || head.lastVersion !== input.expectedVersion) throw new CanvasConflict();
    const revisions = await tx.all(app.canvasNoteRevisions.where({ boardId: input.boardId, entityId }));
    const revision = revisions.filter(row => !row.consumed).sort((a, b) => b.sequence - a.sequence)[0];
    if (!revision) throw new CanvasRevisionNotFound();
    const payload = revision.snapshot;
    validateCanvasPayload(input.boardId, "node", payload);
    if (payload.id !== input.id || payload.type !== "note" || !isRevisionNote({
      id: input.id, boardId: input.boardId, kind: "node", payload, version: revision.snapshotVersion, updatedBy: revision.previousWriter,
    })) throw new CanvasInvalid("Incompatible note revision");
    if (live) {
      const current = projectCanvasEntity(live);
      if ((current.payload.parentId ?? null) !== (payload.parentId ?? null) ||
          current.payload.sheetParentId !== payload.sheetParentId) throw new CanvasConflict();
    }
    if (isCanvasFolder("node", payload) || isCanvasSheet("node", payload)) throw new CanvasInvalid("Unsupported note revision type");
    const parentId = payload.parentId;
    if (parentId != null) {
      if (typeof parentId !== "string") throw new CanvasInvalid("Invalid note parent");
      const parent = await tx.one(app.canvasEntities.where({ id: jazzCanvasStorageId(parentId) }));
      if (!parent || parent.boardId !== input.boardId || !isCanvasFolder(parent.kind, projectCanvasEntity(parent).payload))
        throw new CanvasInvalid("Note parent is unavailable");
    }
    const version = head.lastVersion + 1;
    const restored = { ...payload, version };
    const entity = { id: input.id, boardId: input.boardId, kind: "node" as const, payload: restored, version, updatedBy: input.actorId };
    if (live) tx.update(app.canvasEntities, entityId, { payload: restored, version, updatedBy: input.actorId });
    else tx.insert(app.canvasEntities, { boardId: input.boardId, kind: "node", payload: restored, version, updatedBy: input.actorId }, { id: entityId });
    tx.update(app.canvasNoteRevisions, revision.id, { consumed: true });
    tx.update(app.canvasNoteRevisionHeads, entityId, { lastVersion: version, deleted: false });
    tx.insert(app.canvasNoteRestoreReceipts, {
      boardId: input.boardId, entityId, actorId: input.actorId, requestId: input.requestId,
      fingerprint, committedVersion: version,
    }, { id: receiptId });
    return { entity, replayed: false };
  });
  await write.wait({ timeoutMs: 10_000 });
  return write.value;
}
