import {z} from "zod";
import {PersistedWriteRejectedError,WriteWaitTimeoutError,type Db} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {buildTypedCanvasPayload} from "./canvas-note-create.ts";
import {createCodeSandboxInput} from "./canvas-artifact-schemas.ts";
import {assertUnreservedCanvasId} from "./canvas-note-revisions.ts";
import {batchEntityMetadata,canvasBatchIdentity} from "./canvas-batch-command.ts";
import {CanvasConflict,CanvasInvalid,CanvasPermissionDenied,checkAccess,createCanvasEntityInTransaction,jazzCanvasStorageId} from "./canvas-entity-service.ts";
import {CanvasPatchRequestConflict,CanvasPatchCommitUnknown} from "./canvas-versioned-patch.ts";
import {uuidFromHash} from "./canvas-commit-identity.ts";
export {createCodeSandboxInput} from "./canvas-artifact-schemas.ts";

type Input=z.infer<typeof createCodeSandboxInput>;
const operation="create_code_sandbox";
const entitiesSchema=z.array(batchEntityMetadata.extend({version:z.literal(1)}).strict()).length(1);
export function canvasCodeSandboxIdentity(boardId:string,actorId:string,raw:Input){
  const i=createCodeSandboxInput.parse(raw);
  return {...canvasBatchIdentity(operation,boardId,actorId,i.request_id,{
    id:i.id,title:i.title,source:i.source,language:i.language,
    x:i.x,y:i.y,parent_id:i.parent_id??null,size:i.size??null,
  }),codeId:jazzCanvasStorageId(i.id)};
}

/** Persist the original Code Sandbox note, not an execution request. The
 * shared typed/raw create transaction owns quota, placement and permission.
 * Receipt and new note commit together, with no external runtime side effect. */
export async function createCodeSandbox(db:Db,boardId:string,actorId:string,raw:unknown,options:{beforeWriteSubmit?:()=>void}={}){
  const parsed=createCodeSandboxInput.safeParse(raw);
  if(!parsed.success)throw new CanvasInvalid("Invalid Code Sandbox request");
  const i=parsed.data,op=canvasCodeSandboxIdentity(boardId,actorId,i);
  const reservationId=uuidFromHash("dim0:code-sandbox-id-reservation:v1",op.codeId);
  const replay=(prior:{boardId:string;actorId:string;requestId:string;operation:string;fingerprint:string;committedEntities:unknown})=>{
    if(prior.boardId!==boardId||prior.actorId!==actorId||prior.requestId!==i.request_id||
      prior.operation!==operation||prior.fingerprint!==op.fingerprint)throw new CanvasPatchRequestConflict();
    const entities=entitiesSchema.safeParse(prior.committedEntities);
    if(!entities.success||entities.data[0]?.id!==i.id||entities.data[0]?.updatedBy!==actorId)
      throw new CanvasInvalid("Invalid Code Sandbox receipt");
    options.beforeWriteSubmit?.();
    return {receiptId:op.receiptId,entities:entities.data,replayed:true};
  };
  options.beforeWriteSubmit?.();
  try{
    const result=await db.serializableTransaction(async tx=>{
      await checkAccess(tx,boardId,actorId,true);
      options.beforeWriteSubmit?.();
      const prior=await tx.one(app.canvasBatchReceipts.where({id:op.receiptId}));
      if(prior)return replay(prior);
      // Code Sandbox deletions may be physical Jazz tombstones (not a
      // revision-head row). The immutable reservation commits with creation,
      // survives deletion and prevents a fresh request from reusing that ID.
      const reservation=await tx.one(app.canvasBatchReceipts.where({id:reservationId}));
      if(reservation){
        if(reservation.boardId!==boardId)throw new CanvasPermissionDenied();
        throw new CanvasConflict();
      }
      const existing=await tx.one(app.canvasEntities.where({id:op.codeId}));
      if(existing){if(existing.boardId!==boardId)throw new CanvasPermissionDenied();throw new CanvasConflict();}
      await assertUnreservedCanvasId(tx,i.id);
      // A historical identity is never available to a new typed operation.
      if(await tx.one(app.shapes.where({id:op.codeId}))||
        await tx.one(app.legacyCanvasNoteMigrations.where({id:op.codeId})))throw new CanvasConflict();
      const payload=buildTypedCanvasPayload(boardId,{id:i.id,title:i.title,markdown:i.source,
        note_type:"code-sandbox",x:i.x,y:i.y,parent_id:i.parent_id});
      const properties=payload.properties as Record<string,import("jazz-tools").JsonValue>;
      payload.properties={...properties,programmingLanguage:{type:"text",text:i.language},
        ...(i.size?{nodeSize:{type:"size",size:i.size}}:{})};
      if(i.size){payload.minWidth=Math.min(Number(payload.minWidth),i.size.width);payload.minHeight=Math.min(Number(payload.minHeight),i.size.height);}
      const entity=await createCanvasEntityInTransaction(tx,{boardId,actorId,kind:"node",payload,...options});
      const entities=entitiesSchema.parse([{id:entity.id,version:entity.version,updatedBy:entity.updatedBy}]);
      options.beforeWriteSubmit?.();
      tx.insert(app.canvasBatchReceipts,{boardId,actorId,requestId:i.request_id,operation,
        fingerprint:op.fingerprint,committedEntities:entities},{id:op.receiptId});
      tx.insert(app.canvasBatchReceipts,{boardId,actorId,requestId:i.request_id,
        operation:"code_sandbox_id_reservation",fingerprint:op.fingerprint,committedEntities:entities},{id:reservationId});
      return {receiptId:op.receiptId,entities,replayed:false};
    });
    await result.wait({timeoutMs:10000});
    return result.value;
  }catch(error){
    if(error instanceof WriteWaitTimeoutError)throw new CanvasPatchCommitUnknown(i.request_id,op.receiptId);
    if(error instanceof PersistedWriteRejectedError){
      options.beforeWriteSubmit?.();
      await checkAccess(db,boardId,actorId,true);
      const prior=await db.one(app.canvasBatchReceipts.where({id:op.receiptId}),{tier:"remote"});
      if(prior)return replay(prior);
      const reservation=await db.one(app.canvasBatchReceipts.where({id:reservationId}),{tier:"remote"});
      if(reservation){if(reservation.boardId!==boardId)throw new CanvasPermissionDenied();throw new CanvasConflict();}
      const current=await db.one(app.canvasEntities.where({id:op.codeId}),{tier:"remote"});
      if(current){if(current.boardId!==boardId)throw new CanvasPermissionDenied();throw new CanvasConflict();}
    }
    throw error;
  }
}
