import {retirePageLifetimes, type PageLifetimeRetirementStore} from "./page-lifetime-retirement.ts";
import { z } from "zod";
import { PersistedWriteRejectedError, WriteWaitTimeoutError, type Db } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { recordNoteRevision } from "./canvas-note-revisions.ts";
import {
  batchEntityMetadata, batchRequestId, batchTarget, canvasBatchIdentity, canonicalBatchTargets,
} from "./canvas-batch-command.ts";
import {
  CanvasConflict, CanvasInvalid, CanvasPermissionDenied, checkAccess, canvasEntityIdPattern,
  jazzCanvasStorageId, projectCanvasEntity, isCanvasSheet, validateCanvasPayload,
} from "./canvas-entity-service.ts";
import { CanvasPatchRequestConflict, CanvasPatchCommitUnknown } from "./canvas-versioned-patch.ts";

export const deleteSheetSubtreeInput = z.object({
  root_id: z.string().regex(canvasEntityIdPattern),
  entities: z.array(batchTarget).min(1).max(100),
  request_id: batchRequestId,
}).strict();
const deletedResult = batchEntityMetadata.extend({ deleted: z.literal(true) }).strict();
const deletedResults = z.array(deletedResult).min(1).max(100);
type ParsedInput = z.infer<typeof deleteSheetSubtreeInput>;

/** Bind a subtree deletion receipt to its canonical, order-independent approval set. */
export function canvasSheetSubtreeIdentity(boardId: string, actorId: string, input: ParsedInput) {
  const parsed = deleteSheetSubtreeInput.parse(input);
  return canvasBatchIdentity("delete_sheet_subtree", boardId, actorId, parsed.request_id, {
    root_id: jazzCanvasStorageId(parsed.root_id), entities: canonicalBatchTargets(parsed.entities),
  });
}

const normalized = (id: string) => jazzCanvasStorageId(id);
const isSheet = (entity: ReturnType<typeof projectCanvasEntity>) => isCanvasSheet(entity.kind, entity.payload);

/** Delete one precisely approved Sheet subtree and its incident connectors atomically. */
export async function deleteSheetSubtree(
  db: Db, boardId: string, actorId: string, input: ParsedInput,
  options: { beforeWriteSubmit?: () => void; pageLifetimes?: PageLifetimeRetirementStore } = {},
) {
  const parsed = deleteSheetSubtreeInput.safeParse(input);
  if (!parsed.success) throw new CanvasInvalid("Invalid Sheet subtree deletion request");
  const request = parsed.data;
  const targets = canonicalBatchTargets(request.entities);
  if (new Set(targets.map(target => target.entity_id)).size !== targets.length)
    throw new CanvasInvalid("Duplicate batch target");
  const op = canvasSheetSubtreeIdentity(boardId, actorId, request);
  const operation = "delete_sheet_subtree";
  const replay = (prior: {boardId:string;actorId:string;requestId:string;operation:string;fingerprint:string;committedEntities:unknown}) => {
    if (prior.boardId !== boardId || prior.actorId !== actorId || prior.requestId !== request.request_id ||
      prior.operation !== operation || prior.fingerprint !== op.fingerprint) throw new CanvasPatchRequestConflict();
    const entities = deletedResults.safeParse(prior.committedEntities);
    if (!entities.success) throw new CanvasInvalid("Invalid committed subtree receipt");
    const expected = new Map(targets.map(target => [target.entity_id, target.expected_version + 1]));
    if (entities.data.length !== expected.size || new Set(entities.data.map(entity => normalized(entity.id))).size !== expected.size ||
      entities.data.some(entity => expected.get(normalized(entity.id)) !== entity.version || entity.updatedBy !== actorId))
      throw new CanvasInvalid("Committed subtree receipt does not match approval");
    options.beforeWriteSubmit?.();
    return { receiptId: op.receiptId, entities: entities.data, replayed: true };
  };
  const checkSet = (rows: Map<string, ReturnType<typeof projectCanvasEntity>>) => {
    const rootId = normalized(request.root_id);
    const root = rows.get(rootId);
    if (!root || root.boardId !== boardId) throw new CanvasPermissionDenied();
    if (!isSheet(root)) throw new CanvasInvalid("Subtree root must be a Sheet");
    const ancestors = new Set<string>([rootId]);
    let ancestor = root;
    while (typeof ancestor.payload.sheetParentId === "string") {
      const parentId = normalized(ancestor.payload.sheetParentId);
      if (ancestors.has(parentId)) throw new CanvasInvalid("Cycle in Sheet ancestry");
      const parent = rows.get(parentId);
      if (!parent || !isSheet(parent)) throw new CanvasInvalid("Invalid Sheet ancestry");
      ancestors.add(parentId);
      ancestor = parent;
    }
    const children = new Map<string, string[]>();
    for (const entity of rows.values()) {
      if (entity.kind !== "node" || !Object.hasOwn(entity.payload, "sheetParentId")) continue;
      const parent = entity.payload.sheetParentId;
      if (typeof parent !== "string" || !canvasEntityIdPattern.test(parent)) throw new CanvasInvalid("Malformed Sheet parent");
      const parentId = normalized(parent);
      if (!rows.has(parentId)) continue;
      children.set(parentId, [...(children.get(parentId) ?? []), normalized(entity.id)]);
    }
    const nodeIds = new Set<string>([rootId]);
    const pending = [rootId];
    while (pending.length) {
      const parent = pending.shift()!;
      for (const childId of children.get(parent) ?? []) {
        if (nodeIds.has(childId)) throw new CanvasInvalid("Cycle in Sheet subtree");
        if (nodeIds.size >= 100) throw new CanvasInvalid("Sheet subtree exceeds 100 entities");
        const child = rows.get(childId)!;
        if (Object.hasOwn(child.payload, "sheetParentId") && !isSheet(child))
          throw new CanvasInvalid("Only Sheets may contain Sheet descendants");
        nodeIds.add(childId);
        pending.push(childId);
      }
    }
    const linkIds = new Set<string>();
    for (const entity of rows.values()) {
      if (entity.kind !== "link") continue;
      for (const field of ["source", "target"] as const) {
        const end = entity.payload[field];
        if (typeof end !== "string" || (end !== "" && !canvasEntityIdPattern.test(end)))
          throw new CanvasInvalid("Malformed canvas link endpoint");
        if (end !== "" && nodeIds.has(normalized(end))) { linkIds.add(normalized(entity.id)); break; }
      }
    }
    if (nodeIds.size + linkIds.size > 100) throw new CanvasInvalid("Sheet subtree exceeds 100 entities");
    const expected = new Map(targets.map(target => [target.entity_id, target.expected_version]));
    if (expected.size !== nodeIds.size + linkIds.size) throw new CanvasConflict();
    for (const id of [...nodeIds, ...linkIds]) {
      const entity = rows.get(id);
      if (!entity || !expected.has(id) || expected.get(id) !== entity.version) throw new CanvasConflict();
      validateCanvasPayload(boardId, entity.kind, entity.payload);
    }
    return { nodeIds, linkIds };
  };

  options.beforeWriteSubmit?.();
  const result = await db.serializableTransaction(async tx => {
    await checkAccess(tx, boardId, actorId, true);
    options.beforeWriteSubmit?.();
    const prior = await tx.one(app.canvasBatchReceipts.where({ id: op.receiptId }));
    if (prior) return replay(prior);
    const all = await tx.all(app.canvasEntities.where({ boardId, deleted: false }));
    if (all.some(row => row.boardId !== boardId)) throw new CanvasPermissionDenied();
    const rows = new Map(all.map(row => [normalized(row.id), projectCanvasEntity(row)]));
    const { nodeIds, linkIds } = checkSet(rows);
    const depth = (id: string): number => {
      let count = 0, current = rows.get(id)!;
      while (typeof current.payload.sheetParentId === "string") {
        const parent = rows.get(normalized(current.payload.sheetParentId));
        if (!parent || !nodeIds.has(normalized(parent.id))) break;
        count++; current = parent;
      }
      return count;
    };
    const deletionOrder = [...linkIds, ...[...nodeIds].sort((a,b) => depth(b)-depth(a) || a.localeCompare(b))];
    const entities = [];
    for (const id of deletionOrder) {
      const entity = rows.get(id)!;
      options.beforeWriteSubmit?.();
      const retained = await recordNoteRevision(tx, entity, actorId, true);
      options.beforeWriteSubmit?.();
      if (options.pageLifetimes && entity.kind === "node") {
        await retirePageLifetimes(tx, options.pageLifetimes, {kind:"config", boardId, configEntityId:id});
        options.beforeWriteSubmit?.();
      }
      const version = entity.version + 1;
      if (retained) tx.update(app.canvasEntities, id, { deleted: true, version, updatedBy: actorId });
      else tx.delete(app.canvasEntities, id);
      if (entity.kind === "node") {
        const document = await tx.one(app.canvasDocumentTexts.where({ id }));
        if (document && document.boardId === boardId) { options.beforeWriteSubmit?.(); tx.delete(app.canvasDocumentTexts, id); }
        const state = await tx.one(app.appletStates.where({ id }));
        if (state && state.boardId === boardId) { options.beforeWriteSubmit?.(); tx.delete(app.appletStates, id); }
      }
      entities.push({ id: entity.id, version, updatedBy: actorId, deleted: true as const });
    }
    entities.sort((a,b) => normalized(a.id).localeCompare(normalized(b.id)));
    options.beforeWriteSubmit?.();
    tx.insert(app.canvasBatchReceipts, { boardId, actorId, requestId: request.request_id,
      operation, fingerprint: op.fingerprint, committedEntities: entities }, { id: op.receiptId });
    return { receiptId: op.receiptId, entities, replayed: false };
  });
  try { await result.wait({ timeoutMs: 10000 }); return result.value; }
  catch (error) {
    if (error instanceof PersistedWriteRejectedError) {
      await checkAccess(db, boardId, actorId, true);
      const prior = await db.one(app.canvasBatchReceipts.where({ id: op.receiptId }), { tier: "remote" });
      if (prior) return replay(prior);
      const current = await db.all(app.canvasEntities.where({ boardId, deleted: false }), { tier: "remote" });
      if (current.some(row => row.boardId !== boardId)) throw new CanvasPermissionDenied();
      const rows = new Map(current.map(row => [normalized(row.id), projectCanvasEntity(row)]));
      try { checkSet(rows); } catch { throw new CanvasConflict(); }
    }
    if (error instanceof WriteWaitTimeoutError) throw new CanvasPatchCommitUnknown(request.request_id, op.receiptId);
    throw error;
  }
}
