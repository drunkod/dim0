import { z } from "zod";
import { PersistedWriteRejectedError, WriteWaitTimeoutError, type Db } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { buildTypedCanvasPayload } from "./canvas-note-create.ts";
import { assertUnreservedCanvasId } from "./canvas-note-revisions.ts";
import { batchEntityMetadata, batchRequestId, canvasBatchIdentity } from "./canvas-batch-command.ts";
import {
  CanvasConflict, CanvasInvalid, CanvasPermissionDenied, canvasEntityIdPattern, checkAccess,
  jazzCanvasStorageId, validateCanvasCreatePlacement, validateCanvasPayload, type CanvasPayload,
} from "./canvas-entity-service.ts";
import { CanvasPatchRequestConflict, CanvasPatchCommitUnknown } from "./canvas-versioned-patch.ts";

const entityId = z.string().regex(canvasEntityIdPattern);
export const createSheetChildInput = z.object({
  id: entityId, sheet_parent_id: entityId, title: z.string().max(2000),
  markdown: z.string().max(16000), request_id: batchRequestId,
}).strict();
type Input = z.infer<typeof createSheetChildInput>;
const receiptEntities = z.array(batchEntityMetadata.extend({
  version: z.literal(1), sheetParentId: entityId,
}).strict()).length(1);

/** The same immutable command identity is used by HTTP, MCP and Jazz receipts. */
export function canvasSheetChildIdentity(boardId:string, actorId:string, input:Input) {
  const request = createSheetChildInput.parse(input);
  return {
    ...canvasBatchIdentity("create_sheet_child", boardId, actorId, request.request_id, {
      id: request.id, sheet_parent_id: request.sheet_parent_id,
      title: request.title, markdown: request.markdown,
    }),
    childId: jazzCanvasStorageId(request.id),
    sheetParentId: jazzCanvasStorageId(request.sheet_parent_id),
  };
}

/** Create exactly one off-scene Sheet child and its receipt atomically.
 * The parent Markdown remains untouched: page references are explicit edits,
 * just as PageProvider.create and the editor's chip insertion are separate.
 */
export async function createSheetChild(db:Db, boardId:string, actorId:string, raw:unknown,
  options:{beforeWriteSubmit?:()=>void}={}) {
  const parsed = createSheetChildInput.safeParse(raw);
  if (!parsed.success) throw new CanvasInvalid("Invalid Sheet child request");
  const input = parsed.data;
  const op = canvasSheetChildIdentity(boardId, actorId, input);
  const operation = "create_sheet_child";
  const replay = (prior:{boardId:string;actorId:string;requestId:string;operation:string;fingerprint:string;committedEntities:unknown}) => {
    if (prior.boardId !== boardId || prior.actorId !== actorId || prior.requestId !== input.request_id ||
        prior.operation !== operation || prior.fingerprint !== op.fingerprint)
      throw new CanvasPatchRequestConflict();
    const entities = receiptEntities.safeParse(prior.committedEntities);
    if (!entities.success || entities.data[0]?.id !== input.id ||
        entities.data[0]?.updatedBy !== actorId ||
        jazzCanvasStorageId(entities.data[0].sheetParentId) !== op.sheetParentId)
      throw new CanvasInvalid("Invalid committed Sheet child receipt");
    options.beforeWriteSubmit?.();
    return {receiptId:op.receiptId, entities:entities.data, replayed:true};
  };
  options.beforeWriteSubmit?.();
  try {
    const result = await db.serializableTransaction(async tx => {
      await checkAccess(tx,boardId,actorId,true);
      options.beforeWriteSubmit?.();
      const prior = await tx.one(app.canvasBatchReceipts.where({id:op.receiptId}));
      if (prior) return replay(prior);
      const existing = await tx.one(app.canvasEntities.where({id:op.childId}));
      if (existing && existing.boardId !== boardId) throw new CanvasPermissionDenied();
      if (existing) throw new CanvasConflict();
      // A receipt for an earlier incarnation must never recreate a deleted ID.
      await assertUnreservedCanvasId(tx,input.id);
      const payload:CanvasPayload = {
        ...buildTypedCanvasPayload(boardId,{id:input.id,title:input.title,markdown:input.markdown,
          note_type:"sheet",x:0,y:0}),
        version:1, sheetParentId:input.sheet_parent_id,
      };
      validateCanvasPayload(boardId,"node",payload);
      // The exact same transactional ancestry validator used by PageProvider's
      // generic Sheet creation: parent type, board, cycles and depth.
      await validateCanvasCreatePlacement(tx,boardId,"node",payload);
      const entities=receiptEntities.parse([{id:input.id,version:1,updatedBy:actorId,sheetParentId:payload.sheetParentId}]);
      options.beforeWriteSubmit?.();
      tx.insert(app.canvasEntities,{boardId,kind:"node",payload,version:1,updatedBy:actorId},{id:op.childId});
      tx.insert(app.canvasBatchReceipts,{boardId,actorId,requestId:input.request_id,operation,
        fingerprint:op.fingerprint,committedEntities:entities},{id:op.receiptId});
      return {receiptId:op.receiptId,entities,replayed:false};
    });
    await result.wait({timeoutMs:10000});
    return result.value;
  } catch(error) {
    if (error instanceof WriteWaitTimeoutError) throw new CanvasPatchCommitUnknown(input.request_id,op.receiptId);
    if (error instanceof PersistedWriteRejectedError) {
      options.beforeWriteSubmit?.();
      await checkAccess(db,boardId,actorId,true);
      const prior=await db.one(app.canvasBatchReceipts.where({id:op.receiptId}),{tier:"remote"});
      if(prior)return replay(prior);
      const existing=await db.one(app.canvasEntities.where({id:op.childId}),{tier:"remote"});
      if(existing){if(existing.boardId!==boardId)throw new CanvasPermissionDenied();throw new CanvasConflict();}
    }
    throw error;
  }
}
