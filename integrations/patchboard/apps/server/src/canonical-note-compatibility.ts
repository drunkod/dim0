import {createHash} from "node:crypto";
import {PersistedWriteRejectedError,WriteWaitTimeoutError,type Db,type JsonValue} from "jazz-tools";
import {z} from "zod";
import {app} from "@patchboard/jazz-schema";
import {noteFields} from "@patchboard/jazz-schema/note-defaults";
import {requestReceiptId,RequestIdConflict} from "./board-service.ts";
import {buildTypedCanvasPayload,markdownNoteTypes} from "./canvas-note-create.ts";
import {CanvasConflict,CanvasInvalid,CanvasPermissionDenied,canvasEntityIdPattern,checkAccess,createCanvasEntityInTransaction,jazzCanvasStorageId,listCanvasEntities,projectCanvasEntity,updateCanvasEntity,type CanvasEntity,type CanvasPayload} from "./canvas-entity-service.ts";
import {CanvasPatchCommitUnknown} from "./canvas-commit-identity.ts";

/** SashAI and the separately retained Patchboard demonstration have distinct
 * deployments. Never infer the profile from a caller, path, or user agent. */
export const canonicalCompatibilityEnabled=()=>process.env.PATCHBOARD_PRIVATE_DIM0_ONLY==="1";
export class LegacyCutoverRequired extends Error{
  constructor(){super("LEGACY_MIGRATION_REQUIRED");this.name="LegacyCutoverRequired";}
}
export const compatibilityNoteInput=z.object({
  text:z.string().trim().min(1).max(2000),
  request_id:z.string().trim().min(1).max(128),
  parent_id:z.string().regex(canvasEntityIdPattern).nullable().optional(),
}).strict();
type Input=z.infer<typeof compatibilityNoteInput>;
type Reader=Pick<Db,"one"|"all">;
type Author={author_id:string|null;author_name:string};
type LegacyNote={id:string;text:string;x:number;y:number;author_id:string|null;author_name:string};
const operation="compat-create-note";
const sha=(text:string)=>createHash("sha256").update(text).digest("hex");
const obj=(value:unknown):Record<string,JsonValue>=>value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,JsonValue>:{};
const normal=(id:string|null|undefined)=>id==null?null:jazzCanvasStorageId(id);
const author=(id:string|null,name:unknown):Author=>({author_id:id,author_name:id?(typeof name==="string"?name:"Patchboard member"):"Guest / unverified"});
const unknownAuthor:Author={author_id:null,author_name:"Original author unavailable"};
const isNote=(entity:CanvasEntity)=>entity.kind==="node"&&entity.payload.type==="note"&&
  (markdownNoteTypes as readonly string[]).includes(String(obj(entity.payload.style).type))&&
  !Object.hasOwn(entity.payload,"sheetParentId");
const legacyResult=z.object({note_id:z.string().uuid(),author_name:z.string().max(80),parent_id:z.string().uuid().nullable()}).strict();

type SourceMapping={source:Author;receipts:ReadonlySet<string>;evidence:{sourceId:string;sourceHash:string;receiptHash:string;initialPayloadHash:string;migratedBy:string;migratedAt:string}};
/** Historical shape rows are only a cutover fence/provenance input in this
 * profile. No text/geometry is served from them and no runtime write edits
 * them. Same-ID, explicitly imported, unchanged source snapshots are required.
 * Collision remaps need a separately reviewed client identity contract. */
async function mappedSources(tx:Reader,boardId:string){
  const [shapes,ledger,receipts]=await Promise.all([
    tx.all(app.shapes.where({boardId,kind:"note"}).limit(501)),
    tx.all(app.legacyCanvasNoteMigrations.where({boardId}).limit(501)),
    tx.all(app.mcpRequests.where({boardId}).limit(5001)),
  ]);
  if(shapes.length>500||ledger.length>500||receipts.length>5000||shapes.length!==ledger.length)throw new LegacyCutoverRequired();
  const bySource=new Map(shapes.map(row=>[row.id,row]));
  const receiptGroups=new Map<string,typeof receipts>();
  for(const receipt of receipts){
    const shape=bySource.get(receipt.noteId);
    if(!shape||!receipt.requestId||receipt.requestId.length>128||!/^[a-f0-9]{64}$/.test(receipt.textHash)||
      (receipt.id!==requestReceiptId(boardId,receipt.requestId)&&
        (!shape.authorId||receipt.id!==requestReceiptId(boardId,receipt.requestId,shape.authorId))))throw new LegacyCutoverRequired();
    const group=receiptGroups.get(receipt.noteId)??[];
    group.push(receipt);receiptGroups.set(receipt.noteId,group);
  }
  const byId=new Map(ledger.map(row=>[row.id,row]));
  const result=new Map<string,SourceMapping>();
  for(const shape of shapes){
    const row=byId.get(shape.id);
    if(!row||row.state!=="imported"||row.canvasId!==shape.id)throw new LegacyCutoverRequired();
    const snap=obj(row.sourceSnapshot);
    const expected={sourceTable:"shapes",id:shape.id,boardId:shape.boardId,kind:shape.kind,text:shape.text,
      authorId:shape.authorId??null,authorName:shape.authorName??null,
      x:shape.x,y:shape.y,width:shape.width,height:shape.height,fill:shape.fill,zIndex:shape.zIndex};
    if(Object.keys(snap).length!==Object.keys(expected).length||
      Object.entries(expected).some(([key,value])=>snap[key]!==value))throw new LegacyCutoverRequired();
    const sourceHash=sha(JSON.stringify(Object.fromEntries(Object.entries(expected).sort(([a],[b])=>a<b?-1:a>b?1:0))));
    if(row.sourceHash!==sourceHash||!/^[a-f0-9]{64}$/.test(row.initialPayloadHash))throw new LegacyCutoverRequired();
    const actual=(receiptGroups.get(shape.id)??[]).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
    const ids=actual.map(r=>r.id);
    if(!Array.isArray(row.sourceReceiptIds)||!row.sourceReceiptIds.every(id=>typeof id==="string")||
      JSON.stringify([...row.sourceReceiptIds].sort())!==JSON.stringify(ids))throw new LegacyCutoverRequired();
    const receiptHash=sha(JSON.stringify(actual.map(r=>({id:r.id,boardId:r.boardId,noteId:r.noteId,requestId:r.requestId,textHash:r.textHash}))));
    const canonical=await tx.one(app.canvasEntities.where({id:shape.id}));
    if(!canonical||canonical.boardId!==boardId)throw new LegacyCutoverRequired();
    result.set(shape.id,{source:author(shape.authorId??null,shape.authorName),receipts:new Set(ids),
      evidence:{sourceId:shape.id,sourceHash,receiptHash,initialPayloadHash:row.initialPayloadHash,migratedBy:row.migratedBy,migratedAt:row.migratedAt}});
  }
  return result;
}

/** Read-only owner preflight for a stopped reviewed copy. The digest binds
 * current historical receipts without exposing note text. Old ledgers stored
 * receipt IDs, not payload hashes: compare an independently reviewed digest
 * to detect valid-looking receipt content changes. Canonical edits/deletions
 * do not change the historical review digest. */
export async function inspectLegacyCompatibilityCutover(db:Db,boardId:string,actorId:string,expectedReviewHash?:string){
  const result=await db.serializableTransaction(async tx=>{
    const board=await tx.one(app.boards.where({id:boardId}));
    if(!board||board.ownerId!==actorId)throw new CanvasPermissionDenied();
    const mapped=await mappedSources(tx,boardId);
    const entries=[...mapped.values()].map(row=>row.evidence).sort((a,b)=>a.sourceId<b.sourceId?-1:a.sourceId>b.sourceId?1:0);
    const reviewHash=sha(JSON.stringify({format:1,boardId,entries}));
    if(expectedReviewHash!==undefined&&reviewHash!==expectedReviewHash)throw new LegacyCutoverRequired();
    return {format:1,boardId,sourceCount:entries.length,receiptCount:[...mapped.values()].reduce((sum,row)=>sum+row.receipts.size,0),reviewHash};
  });
  await result.wait({timeoutMs:10000});
  return result.value;
}

function readReceipt(row:{boardId:string;actorId:string;requestId:string;operation:string;fingerprint:string;committedEntities:unknown},boardId:string,actorId:string,input:Input,id:string){
  if(row.boardId!==boardId||row.actorId!==actorId||row.requestId!==input.request_id||
    row.operation!==operation||row.fingerprint!==fingerprint(input))throw new RequestIdConflict();
  const parsed=legacyResult.safeParse(row.committedEntities);
  if(!parsed.success||parsed.data.note_id!==id||parsed.data.parent_id!==normal(input.parent_id))throw new CanvasInvalid("Invalid canonical compatibility receipt");
  return parsed.data;
}
const fingerprint=(input:Input)=>sha(JSON.stringify({text:input.text,parent_id:normal(input.parent_id)}));
const conflictCodes=new Set(["serialization_conflict","transaction_conflict"]);

/** Server-generated identity for recovery of newly committed canonical receipts. */
export function canonicalCompatibilityOperationIdentity(boardId:string,actorId:string,raw:unknown){
  const input=compatibilityNoteInput.parse(raw);
  return {tool:"create_note" as const,boardId,actorId,requestId:input.request_id,
    receiptId:requestReceiptId(boardId,input.request_id,actorId),fingerprint:fingerprint(input),
    parentId:normal(input.parent_id)};
}

/** Atomic canonical note + immutable original-author/request receipt. Reuse
 * the legacy v2 receipt ID namespace, but store the canonical receipt in the
 * existing backend-only batch ledger. Legacy mcpRequests remain immutable
 * historical evidence. The note ID equals its receipt ID for new operations;
 * lookup does not depend on mutable payload metadata or the last editor. */
export async function createCanonicalCompatibilityNote(db:Db,boardId:string,actorId:string,authorName:string,raw:unknown,beforeWriteSubmit?:()=>void){
  const parsed=compatibilityNoteInput.safeParse(raw);
  if(!parsed.success)throw new CanvasInvalid("Invalid compatibility note");
  const input=parsed.data;
  const id=requestReceiptId(boardId,input.request_id,actorId);
  const name=authorName.trim().slice(0,80)||"Patchboard member";
  for(let attempt=0;;attempt++){
    beforeWriteSubmit?.();
    try{
      const result=await db.serializableTransaction(async tx=>{
        await checkAccess(tx,boardId,actorId,true);
        beforeWriteSubmit?.();
        const mapped=await mappedSources(tx,boardId);
        const old=await tx.one(app.mcpRequests.where({id}));
        if(old){
          if(old.boardId!==boardId||old.requestId!==input.request_id||old.textHash!==sha(input.text)||input.parent_id!=null)throw new RequestIdConflict();
          if(!mapped.get(old.noteId)?.receipts.has(id))throw new LegacyCutoverRequired();
          beforeWriteSubmit?.();
          return {board_id:boardId,note_id:old.noteId};
        }
        const prior=await tx.one(app.canvasBatchReceipts.where({id}));
        if(prior){
          const saved=readReceipt(prior,boardId,actorId,input,id);
          beforeWriteSubmit?.();
          return {board_id:boardId,note_id:saved.note_id};
        }
        // Never reuse a canonical identity occupied by any live or retired
        // entity, source, or migration mapping, including an unrelated board.
        if(await tx.one(app.canvasEntities.where({id}))||
          await tx.one(app.canvasNoteRevisionHeads.where({id}))||
          await tx.one(app.shapes.where({id}))||
          await tx.one(app.legacyCanvasNoteMigrations.where({id})))throw new CanvasConflict();
        const rows=await listCanvasEntities(tx,boardId,actorId);
        let top=-1;
        for(const row of rows){
          if(row.kind!=="node"||Object.hasOwn(row.payload,"sheetParentId"))continue;
          const parent=row.payload.parentId;
          if(parent!==undefined&&parent!==null&&typeof parent!=="string")continue;
          if(normal(parent as string|null|undefined)!==normal(input.parent_id))continue;
          const zIndex=obj(obj(row.payload.properties).nodeZIndex).number;
          if(typeof zIndex==="number"&&Number.isSafeInteger(zIndex))top=Math.max(top,zIndex);
        }
        if(!Number.isSafeInteger(top+1)||top+1>2147483647)throw new CanvasInvalid("Compatibility z-index exhausted");
        const fields=noteFields(boardId,input.text,top+1);
        const payload=buildTypedCanvasPayload(boardId,{id,title:"",markdown:input.text,note_type:"rectangle",
          x:fields.x,y:fields.y,parent_id:input.parent_id});
        payload.minWidth=Math.min(Number(payload.minWidth),fields.width);
        payload.minHeight=Math.min(Number(payload.minHeight),fields.height);
        payload.style={...obj(payload.style),backgroundColor:fields.fill};
        payload.properties={...obj(payload.properties),
          nodeSize:{type:"size",size:{width:fields.width,height:fields.height}},
          nodeZIndex:{type:"number",number:fields.zIndex}};
        await createCanvasEntityInTransaction(tx,{boardId,actorId,kind:"node",payload,...(beforeWriteSubmit?{beforeWriteSubmit}:{})});
        beforeWriteSubmit?.();
        tx.insert(app.canvasBatchReceipts,{boardId,actorId,requestId:input.request_id,operation,
          fingerprint:fingerprint(input),committedEntities:{note_id:id,author_name:name,parent_id:normal(input.parent_id)}},{id});
        return {board_id:boardId,note_id:id};
      });
      await result.wait({timeoutMs:10000});
      return result.value;
    }catch(error){
      if(error instanceof WriteWaitTimeoutError)throw new CanvasPatchCommitUnknown(input.request_id,id);
      // A definite optimistic conflict can be retried. Never retry a timeout
      // or arbitrary failure inside the service.
      if(attempt<5&&error instanceof PersistedWriteRejectedError&&conflictCodes.has(error.code))continue;
      throw error;
    }
  }
}

/** Bounded, deterministic legacy wire projection of the current canonical
 * ordinary Markdown notes (all folder layers, not off-scene Sheet children).
 * Full-fidelity entities remain available via list/get_canvas_entity. */
export async function readCanonicalCompatibilityBoard(db:Db,boardId:string,actorId:string,beforeReturn?:()=>void){
  const result=await db.serializableTransaction(async tx=>{
    await checkAccess(tx,boardId,actorId,false);
    const mapped=await mappedSources(tx,boardId);
    const board=await tx.one(app.boards.where({id:boardId}));
    if(!board)throw new CanvasPermissionDenied();
    const notes:{entity:CanvasEntity;text:string;x:number;y:number;z:number}[]=[];
    for(const entity of await listCanvasEntities(tx,boardId,actorId)){
      if(!isNote(entity))continue;
      const text=obj(entity.payload.content).markdown;
      const props=obj(entity.payload.properties),position=obj(obj(props.nodePosition).position),zIndex=obj(props.nodeZIndex).number;
      if(typeof text!=="string"||typeof position.x!=="number"||typeof position.y!=="number"||
        !Number.isFinite(position.x)||!Number.isFinite(position.y))continue;
      notes.push({entity,text,x:position.x,y:position.y,z:typeof zIndex==="number"&&Number.isFinite(zIndex)?zIndex:0});
    }
    notes.sort((a,b)=>a.z-b.z||a.entity.id.localeCompare(b.entity.id));
    const visible:LegacyNote[]=[];
    for(const {entity,text,x,y} of notes.slice(0,50)){
      const key=jazzCanvasStorageId(entity.id);
      let attribution=mapped.get(key)?.source??unknownAuthor;
      if(!mapped.has(key)){
        const receipt=await tx.one(app.canvasBatchReceipts.where({id:key}));
        if(receipt?.boardId===boardId&&receipt.operation===operation){
          const parsed=legacyResult.safeParse(receipt.committedEntities);
          if(!parsed.success||parsed.data.note_id!==key)throw new CanvasInvalid("Invalid canonical compatibility receipt");
          attribution=author(receipt.actorId,parsed.data.author_name);
        }
      }
      visible.push({id:entity.id,text,x,y,...attribution});
    }
    return {board_id:board.id,title:board.title,notes:visible,truncated:notes.length>50};
  });
  await result.wait({timeoutMs:10000});
  await checkAccess(db,boardId,actorId,false);
  beforeReturn?.();
  return result.value;
}

/** The two old private HTTP edit routes have no caller CAS/receipt fields.
 * Resolve the canonical ID, read its live version and submit the same
 * versioned replacement used by other canvas clients. Never fall back to
 * editing a historical shape, and never retry a concurrent edit silently. */
export async function changeCanonicalCompatibilityNote(db:Db,input:{noteId:string;actorId:string;fields:{text:string}|{x:number;y:number}}){
  const row=await db.one(app.canvasEntities.where({id:jazzCanvasStorageId(input.noteId),deleted:false}));
  if(!row)throw new CanvasPermissionDenied();
  await checkAccess(db,row.boardId,input.actorId,true);
  await mappedSources(db,row.boardId);
  const entity=projectCanvasEntity(row);
  if(!isNote(entity))throw new CanvasInvalid("Compatibility edit requires an ordinary note");
  const payload:CanvasPayload={...entity.payload,version:entity.version+1};
  if("text" in input.fields)payload.content={...obj(payload.content),markdown:input.fields.text};
  else payload.properties={...obj(payload.properties),nodePosition:{type:"position",position:{x:input.fields.x,y:input.fields.y}}};
  await updateCanvasEntity(db,{boardId:row.boardId,actorId:input.actorId,id:entity.id,expectedVersion:entity.version,payload});
  return {board_id:row.boardId,note_id:entity.id};
}
