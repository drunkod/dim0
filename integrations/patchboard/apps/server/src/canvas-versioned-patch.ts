import {assertScheduleSupplementScope,scheduleSupplementOperationIdentity,type ScheduleSupplementCommand} from "./community-view/schedule-supplement-command.ts";
import {scheduleSlot,scheduleFieldWrite} from "./community-view/schedule-supplement-policy.ts";
import { assertAppletSource } from "./canvas-applet-source.ts";
import {assertMiniAppSource} from "./canvas-mini-app-source.ts";
import {assertWidgetSource} from "./canvas-widget-source.ts";
/**
 * ACC-051 canvas-only, typed versioned mutation. Typed Teable record
 * parity is OUT OF SCOPE. Both private HTTP and MCP route to this command.
 *
 * Only the authenticated issuer passes actorId. The callback's current Jazz
 * board/editor role and target board are re-read INSIDE the serializable
 * transaction before even inspecting the deterministic request receipt.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { markdownNoteTypes } from "./canvas-note-create.ts";
import { PersistedWriteRejectedError, WriteWaitTimeoutError, type Db } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { recordNoteRevision } from "./canvas-note-revisions.ts";
import {sheetPatchAncestrySchema,assertSheetPatchAncestry,validGuardedSheetBody,type SheetPatchAncestry} from "./canvas-sheet-patch-guard.ts";
import {
  checkAccess, jazzCanvasStorageId, projectCanvasEntity, validateCanvasPayload,
  CanvasPermissionDenied, CanvasConflict, CanvasInvalid, CanvasHierarchyConflict,
  type CanvasEntity,
} from "./canvas-entity-service.ts";

/** Ordinary title and body may be patched together; executable-source fields remain exclusive. */
export const canvasFieldPatchSchema = z.union([
  z.object({label_markdown:z.string().max(2000)}).strict(),
  z.object({content_markdown:z.string().max(16000)}).strict(),
  z.object({label_markdown:z.string().max(2000),content_markdown:z.string().max(16000)}).strict(),
  z.object({applet_source:z.string().max(16000)}).strict(),
  z.object({mini_app_source:z.string().max(16000)}).strict(),
  z.object({widget_source:z.string().max(16000)}).strict(),
]);
export type CanvasFieldPatch = Readonly<z.infer<typeof canvasFieldPatchSchema>>;
const markdownNoteTypeSet = new Set<string>(markdownNoteTypes);
export type CanvasVersionedPatchInput = Readonly<{
  boardId: string;
  actorId: string;
  id: string;
  expectedVersion: number;
  requestId: string;
  patch: CanvasFieldPatch;
  sheetAncestry?: SheetPatchAncestry | undefined;
}>;
export type CanvasPatchResult = CanvasEntity & Readonly<{
  receiptId: string;
  eventId: string;
  previousVersion: number;
  replayed: boolean;
}>;
export class CanvasPatchRequestConflict extends Error {
  constructor() { super("REQUEST_ID_CONFLICT"); this.name="CanvasPatchRequestConflict"; }
}
export { CanvasPatchCommitUnknown, uuidFromHash } from "./canvas-commit-identity.ts";
import { CanvasPatchCommitUnknown, uuidFromHash } from "./canvas-commit-identity.ts";
function ids(input:CanvasVersionedPatchInput) {
  const receiptId=uuidFromHash("dim0:canvas-patch:receipt:v1",
    input.boardId,input.actorId,input.requestId);
  return {receiptId,eventId:uuidFromHash("dim0:canvas-patch:event:v1",receiptId)};
}
const fingerprint=(input:CanvasVersionedPatchInput)=>createHash("sha256")
  .update(JSON.stringify({
    boardId:input.boardId,entityId:jazzCanvasStorageId(input.id),
    expectedVersion:input.expectedVersion,
    // Preserve the single-field fingerprint byte format. For the new pair,
    // fix field order so semantically identical transport replays agree.
    patch:"label_markdown" in input.patch && "content_markdown" in input.patch
      ? {label_markdown:input.patch.label_markdown,content_markdown:input.patch.content_markdown}
      : input.patch,
    ...(input.sheetAncestry===undefined?{}:{sheetAncestry:input.sheetAncestry.map(a=>({id:a.id,version:a.version}))})
  })).digest("hex");

/**
 * Server-only opaque durable correlation for a recovered MCP grant lease.
 * This contains IDs, versions and SHA-256; never stores a note label in SQL.
 * It is the SAME identity function used by the Jazz mutation itself.
 */
export function canvasPatchOperationIdentity(input:CanvasVersionedPatchInput){
  validateInput(input);
  return {
    tool:"patch_canvas_entity" as const,
    boardId:input.boardId,actorId:input.actorId,
    entityId:jazzCanvasStorageId(input.id),requestId:input.requestId,
    expectedVersion:input.expectedVersion,
    ...ids(input),fingerprint:fingerprint(input),
    ...(("content_markdown" in input.patch || "applet_source" in input.patch || "mini_app_source" in input.patch || "widget_source" in input.patch) ? {field:"content.markdown" as const} : {}),
  };
}

function validateInput(input:CanvasVersionedPatchInput):void {
  if(!input.actorId || !Number.isSafeInteger(input.expectedVersion) ||
    input.expectedVersion<1 || !/^[a-zA-Z0-9_-]{1,128}$/.test(input.requestId) ||
    !canvasFieldPatchSchema.safeParse(input.patch).success)
    throw new CanvasInvalid("Invalid canvas patch request");
  const key=jazzCanvasStorageId(input.id);
  if(input.sheetAncestry!==undefined&&(!sheetPatchAncestrySchema.safeParse(input.sheetAncestry).success||
    input.sheetAncestry.some(a=>jazzCanvasStorageId(a.id)===key)||
    !("content_markdown" in input.patch)||Object.keys(input.patch).length!==1||
    !validGuardedSheetBody(input.patch.content_markdown)||input.expectedVersion>=Number.MAX_SAFE_INTEGER))
    throw new CanvasInvalid("Invalid guarded Sheet body patch");
}

function receiptResult(row:{
  entityId:string;boardId:string;actorId:string;committedPayload:unknown;
  committedVersion:number;previousVersion:number;eventId:string;id:string
},originalId:string):CanvasPatchResult {
  const payload=row.committedPayload;
  if(!payload || typeof payload!=="object" || Array.isArray(payload))
    throw new CanvasInvalid("Invalid committed canvas receipt");
  // Only the previously committed sanitized snapshot can be replayed, never
  // an optimistic local entity value or a replaced different entity ID.
  const entity=projectCanvasEntity({
    id:row.entityId,boardId:row.boardId,kind:"node",
    payload,version:row.committedVersion,updatedBy:row.actorId
  });
  if(entity.id!==originalId)throw new CanvasInvalid("Receipt entity mismatch");
  return {...entity,previousVersion:row.previousVersion,
    receiptId:row.id,eventId:row.eventId,replayed:true};
}

/**
 * Server-only scheduling seam for a deterministic *queued-before-transaction*
 * race test; not a client input, flag, or claim. Authorization is performed
 * after this seam and cannot be skipped by it.
 */
type PatchOptions=Readonly<{beforeTransaction?:()=>Promise<void>;beforeWriteSubmit?:()=>void}>;

/** Existing MCP/native command; its field schema intentionally excludes the schedule supplement. */
export function patchCanvasMarkdown(db:Db,input:CanvasVersionedPatchInput,options:PatchOptions={}):Promise<CanvasPatchResult>{
  return executeVersionedPatch(db,{mode:"ordinary",input},options);
}

/** Native, feature-gated Board editor only; normal MCP and raw PATCH cannot submit this operation. */
export function patchCommunityScheduleEvent(db:Db,c:ScheduleSupplementCommand,options:PatchOptions={}):Promise<CanvasPatchResult>{
  return executeVersionedPatch(db,{mode:"schedule",input:c},options);
}

type PatchCommand={mode:"ordinary";input:CanvasVersionedPatchInput}|{mode:"schedule";input:ScheduleSupplementCommand};
async function executeVersionedPatch(db:Db,command:PatchCommand,options:PatchOptions):Promise<CanvasPatchResult>{
  const input=command.input,schedule=command.mode==="schedule"?command.input:undefined;
  const {entityId:storageId,receiptId,eventId,fingerprint:inputHash}=command.mode==="schedule"
    ?scheduleSupplementOperationIdentity(command.input):canvasPatchOperationIdentity(command.input);
  await options.beforeTransaction?.();
  options.beforeWriteSubmit?.();
  for(let attempt=0;;attempt++){
  try {
  const result=await db.serializableTransaction(async tx=>{
    // No stored receipt can revive a demoted or removed member.
    await checkAccess(tx,input.boardId,input.actorId,true);
    const entity=await tx.one(app.canvasEntities.where({id:storageId,deleted:false }));
    if(!entity || entity.boardId!==input.boardId)
      throw new CanvasPermissionDenied();
    if(schedule)await assertScheduleSupplementScope(tx,schedule);
    const prior=await tx.one(app.canvasPatchReceipts.where({id:receiptId}));
    if(prior){
      if(prior.fingerprint!==inputHash ||
        prior.entityId!==storageId || prior.actorId!==input.actorId ||
        prior.boardId!==input.boardId)
        throw new CanvasPatchRequestConflict();
      return receiptResult(prior,input.id);
    }
    if(input.sheetAncestry===undefined&&entity.version!==input.expectedVersion)throw new CanvasConflict();
    if(entity.kind!=="node")throw new CanvasInvalid("Only canvas nodes can be patched");
    const old=projectCanvasEntity(entity);
    // Exact receipt replay precedes the new guard, but never access/target
    // checks. New writes validate the ancestor read set before any revision,
    // patch, event or receipt is staged. Re-run on explicit serializable retry.
    if(input.sheetAncestry!==undefined)await assertSheetPatchAncestry(tx,input.boardId,old,input.sheetAncestry);
    if(input.sheetAncestry!==undefined&&entity.version!==input.expectedVersion)throw new CanvasConflict();
    const applet="applet_source" in input.patch;
    const miniApp="mini_app_source" in input.patch;
    const widget="widget_source" in input.patch;
    const body=schedule!==undefined || "content_markdown" in input.patch || applet || miniApp || widget;
    if(body){
      const style=old.payload.style;
      if(old.payload.type!=="note" || !style || typeof style!=="object" ||
        Array.isArray(style) || typeof style.type!=="string" || (applet ? style.type!=="applet" : miniApp ? style.type!=="mini-app" : widget ? style.type!=="widget" : !markdownNoteTypeSet.has(style.type)))
        throw new CanvasInvalid(applet?"Applet source patch requires an applet note":miniApp?"Mini-app source patch requires an existing mini-app note":widget?"Widget source patch requires an existing widget note":"Content patch requires an ordinary markdown note");
      if("applet_source" in input.patch)assertAppletSource(input.patch.applet_source);
      if("mini_app_source" in input.patch)assertMiniAppSource(input.patch.mini_app_source);
      if("widget_source" in input.patch)assertWidgetSource(input.patch.widget_source);
    }
    const nextVersion=entity.version+1;
    const payload:typeof old.payload={...old.payload,version:nextVersion};
    const updateMarkdown=(field:"label"|"content",markdown:string)=>{
      const previous=old.payload[field];
      // Validate both selected fields before any write. Only a missing body
      // may be initialized; malformed structured values are never overwritten.
      if((field==="label" || previous!==undefined) &&
        (!previous || typeof previous!=="object" || Array.isArray(previous)))
        throw new CanvasInvalid("Canvas node has no valid "+field+" object");
      payload[field]={...(previous && typeof previous==="object"&&!Array.isArray(previous)?previous:{}),markdown};
    };
    if("label_markdown" in input.patch)updateMarkdown("label",input.patch.label_markdown);
    if(schedule){
      const write=scheduleFieldWrite(old.payload.content,schedule.patch.schedule_optional_description,schedule.patch.content_markdown);
      if(!write)throw new CanvasInvalid("Invalid schedule event body");
      updateMarkdown("content",write.markdown);
      if(!write.slot)delete payload[scheduleSlot];
      else payload[scheduleSlot]=write.slot;
    }else if("content_markdown" in input.patch&&typeof input.patch.content_markdown==="string")updateMarkdown("content",input.patch.content_markdown);
    if("applet_source" in input.patch)updateMarkdown("content",input.patch.applet_source);
    if("mini_app_source" in input.patch)updateMarkdown("content",input.patch.mini_app_source);
    if("widget_source" in input.patch)updateMarkdown("content",input.patch.widget_source);

    validateCanvasPayload(input.boardId,"node",payload);
    await recordNoteRevision(tx,old,input.actorId,false,payload);
    options.beforeWriteSubmit?.();
    // Preserve all other fields and synchronize the payload version.
    tx.update(app.canvasEntities,storageId,{
      payload,version:nextVersion,updatedBy:input.actorId
    });
    tx.insert(app.canvasPatchReceipts,{
      boardId:input.boardId,entityId:storageId,actorId:input.actorId,
      requestId:input.requestId,fingerprint:inputHash,
      previousVersion:entity.version,committedVersion:nextVersion,
      committedPayload:payload,eventId
    },{id:receiptId});
    tx.insert(app.canvasPatchEvents,{
      boardId:input.boardId,entityId:storageId,actorId:input.actorId,
      requestId:input.requestId,receiptId,
      previousVersion:entity.version,committedVersion:nextVersion,
      // Existing event classification is content whenever the body changes.
      // The receipt fingerprint and full committed snapshot bind BOTH fields;
      // keep old schema and write-drain identity compatible.
      field:body?"content.markdown":"label.markdown"
    },{id:eventId});
    return {...old,payload,version:nextVersion,updatedBy:input.actorId,
      previousVersion:entity.version,receiptId,eventId,replayed:false};
  });
    await result.wait({timeoutMs:10000});
    return result.value;
  } catch(error) {
    if(error instanceof WriteWaitTimeoutError)throw new CanvasPatchCommitUnknown(input.requestId,receiptId);
    // Jazz can reject at staging/commit when competing snapshots allocate the
    // same deterministic revision row. Only explicitly rejected transactions
    // may retry; timeouts have unknown commit outcome. A repeat is the SAME
    // immutable request and repeats current access/receipt/version checks.
    const rejected=error instanceof PersistedWriteRejectedError ||
      (error instanceof Error && error.name==="PersistedWriteRejectedError");
    const detail=error&&typeof error==="object"?error as {code?:unknown;reason?:unknown}:{};
    const collision=detail.code==="transaction_conflict"||detail.code==="serialization_conflict"||
      (rejected && (detail.code==="row_already_exists"||detail.reason==="row_already_exists"||detail.reason==="serialization_conflict"))||
      (detail.code==="write_rejected"&&(detail.reason==="row_already_exists"||detail.reason==="serialization_conflict"));
    if(rejected||collision||detail.code==="write_rejected"){
      options.beforeWriteSubmit?.();
      if(schedule){
        // Re-run the entire authorization/config/receipt path on a fresh transaction;
        // never revive a cached receipt via the generic nontransactional shortcut.
        if(attempt<3){await new Promise(resolve=>setTimeout(resolve,25*(attempt+1)));continue;}
        throw error;
      }
      await checkAccess(db,input.boardId,input.actorId,true);
      // A receipt can exist for the identical concurrent request. Prefer that
      // receipt to interpreting the changed row version as a stale command.
      const prior=await db.one(app.canvasPatchReceipts.where({id:receiptId}),{tier:"remote"});
      if(prior){
        if(prior.fingerprint!==inputHash||prior.entityId!==storageId||prior.actorId!==input.actorId||prior.boardId!==input.boardId)throw new CanvasPatchRequestConflict();
        options.beforeWriteSubmit?.();
        return receiptResult(prior,input.id);
      }
      const current=await db.one(app.canvasEntities.where({id:storageId,deleted:false}),{tier:"remote"});
      if(input.sheetAncestry===undefined&&current?.boardId===input.boardId&&current.version!==input.expectedVersion)throw new CanvasConflict();
      if(collision&&attempt<3){
        await new Promise(resolve=>setTimeout(resolve,25*(attempt+1)));
        options.beforeWriteSubmit?.();
        continue;
      }
    }
    // Sanitized diagnostic: never emit payload, request, credentials or message.
    if(!(error instanceof CanvasConflict||error instanceof CanvasPermissionDenied||error instanceof CanvasInvalid||error instanceof CanvasPatchRequestConflict||error instanceof CanvasHierarchyConflict))
      console.warn("CANVAS_PATCH_UNRESOLVED",JSON.stringify({name:error instanceof Error?error.name:"unknown",code:typeof detail.code==="string"&&/^[a-z_]{1,48}$/.test(detail.code)?detail.code:"other",reason:typeof detail.reason==="string"&&/^[a-z_]{1,48}$/.test(detail.reason)?detail.reason:"other"}));
    throw error;
  }
  }
}

/** Backward-compatible name used by the original ACC-051 test clients. */
export const patchCanvasLabelMarkdown=patchCanvasMarkdown;
