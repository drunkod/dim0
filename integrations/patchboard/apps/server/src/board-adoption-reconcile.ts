import { createHash } from "node:crypto";
import { WriteWaitTimeoutError, type Db, type JsonValue } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { recordNoteRevision } from "./canvas-note-revisions.ts";
import { CanvasConflict, CanvasInvalid, CanvasPermissionDenied, checkAccess, jazzCanvasStorageId, projectCanvasEntity,
  validateCanvasPayload, type CanvasPayload } from "./canvas-entity-service.ts";
import { prepareBoardAdoptionSnapshot, type BoardAdoptionInput } from "./board-adoption.ts";
import { CanvasPatchCommitUnknown, uuidFromHash } from "./canvas-commit-identity.ts";

type SnapshotEntry={kind:"node"|"link";version:number;payload:CanvasPayload};
export type BoardAdoptionReconcileInput = {
  initial: BoardAdoptionInput;
  previousCapturedSeq: number;
  previous: SnapshotEntry[];
  capturedSeq: number;
  requestId: string;
  entities: Array<{ kind: "node" | "link"; payload: CanvasPayload }>;
};
const operation="board_adoption_reconcile_notes_v1";
const canonical=(value:unknown):unknown=>Array.isArray(value)?value.map(canonical):
  value!==null&&typeof value==="object"?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)])):value;
const stable=(value:unknown)=>JSON.stringify(canonical(value));
const digest=(value:unknown)=>createHash("sha256").update(stable(value)).digest("hex");
const isSafeNote=(entry:{kind:"node"|"link";payload:CanvasPayload})=>{
  const p=entry.payload,style=p.style;
  return entry.kind==="node"&&p.type==="note"&&p.parentId==null&&!Object.hasOwn(p,"sheetParentId")&&
    !!style&&typeof style==="object"&&!Array.isArray(style)&&
    ["rectangle","ellipse","diamond","text","sticky","note","sheet"].includes(String(style.type))&&
    (!Array.isArray(style.groupIds)||style.groupIds.length===0)&&
    !/(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i.test(JSON.stringify(p));
};
const normalize=(payload:CanvasPayload,version:number)=>({...payload,version});
const snapshotDigest=(rows:SnapshotEntry[])=>digest(rows.slice().sort((a,b)=>String(a.payload.id).localeCompare(String(b.payload.id))));
type ReconcileReceipt={initialRequestId:string;previousCapturedSeq:number;capturedSeq:number;snapshotHash:string};
const receiptValue=(value:unknown):ReconcileReceipt=>{
  if(!value||typeof value!=="object"||Array.isArray(value))throw new CanvasInvalid("Invalid reconciliation receipt");
  const row=value as Partial<ReconcileReceipt>;
  if(typeof row.initialRequestId!=="string"||!Number.isSafeInteger(row.previousCapturedSeq)||!Number.isSafeInteger(row.capturedSeq)||typeof row.snapshotHash!=="string")throw new CanvasInvalid("Invalid reconciliation receipt");
  return row as ReconcileReceipt;
};

/** Reconcile only ordinary root notes. The original adoption receipt proves
 * the first baseline; subsequent receipt digests prove the acknowledged tail.
 * Every new mutation also compares all current canonical rows, so a remote
 * writer cannot be overwritten by an older local capture. */
export async function reconcileBoardAdoptionTail(db:Db,input:BoardAdoptionReconcileInput){
  if(input.initial.documents!==undefined||input.initial.image!==undefined||input.initial.images!==undefined)throw new CanvasInvalid("Document/image-bearing adoption tails are not supported");
  const {boardId,actorId,requestId:initialRequestId,capturedSeq:initialSeq}=input.initial;
  if(!Number.isSafeInteger(input.previousCapturedSeq)||input.previousCapturedSeq<initialSeq||
    !Number.isSafeInteger(input.capturedSeq)||input.capturedSeq<=input.previousCapturedSeq||
    !/^[A-Za-z0-9_-]{1,128}$/.test(input.requestId))throw new CanvasInvalid("Invalid adoption reconcile sequence or request ID");
  const initial=prepareBoardAdoptionSnapshot(input.initial);
  const desired=prepareBoardAdoptionSnapshot({...input.initial,requestId:input.requestId,capturedSeq:input.capturedSeq,entities:input.entities}).entities;
  if(input.previous.length>500||Buffer.byteLength(JSON.stringify(input.previous))>2*1024*1024)throw new CanvasInvalid("Reconcile baseline too large");
  const baseline=input.previous.map(entry=>{
    validateCanvasPayload(boardId,entry.kind,entry.payload);
    if(!Number.isSafeInteger(entry.version)||entry.version<1||entry.version!==entry.payload.version)throw new CanvasInvalid("Invalid baseline version");
    return {...entry,storageId:jazzCanvasStorageId(String(entry.payload.id))};
  });
  if([...initial.entities,...desired,...baseline].some(entry=>!isSafeNote(entry)))throw new CanvasInvalid("Only ordinary root notes are supported by this reconciliation slice");
  const desiredById=new Map(desired.map(entry=>[entry.storageId,entry])),baselineById=new Map(baseline.map(entry=>[entry.storageId,entry]));
  if(baselineById.size!==baseline.length)throw new CanvasInvalid("Duplicate baseline entity ID");
  if(baseline.some(entry=>!desiredById.has(entry.storageId)))throw new CanvasInvalid("Deletion is outside this reconciliation slice");
  const initialHash=snapshotDigest(initial.entities.map(e=>({kind:e.kind,version:1,payload:normalize(e.payload,1)})));
  const baselineHash=snapshotDigest(input.previous);
  const fingerprint=digest({operation,input}),receiptId=uuidFromHash("dim0:board-adoption-tail:v1",boardId,actorId,input.requestId);
  const replay=(prior:{boardId:string;actorId:string;requestId:string;operation:string;fingerprint:string;committedEntities:unknown})=>{
    if(prior.boardId!==boardId||prior.actorId!==actorId||prior.requestId!==input.requestId||prior.operation!==operation||prior.fingerprint!==fingerprint)throw new CanvasConflict();
    const receipt=receiptValue(prior.committedEntities);
    return {replayed:true,receiptId,capturedSeq:receipt.capturedSeq,snapshotHash:receipt.snapshotHash};
  };
  const submit=async()=>{
    const write=await db.serializableTransaction(async tx=>{
      await checkAccess(tx,boardId,actorId,true);
      const board=await tx.one(app.boards.where({id:boardId}));
      if(!board||board.ownerId!==actorId)throw new CanvasPermissionDenied();
      const adoption=await tx.one(app.boardAdoptionReceipts.where({id:boardId}));
      if(!adoption||adoption.boardId!==boardId||adoption.actorId!==actorId||adoption.requestId!==initialRequestId||adoption.capturedSeq!==initialSeq||adoption.fingerprint!==initial.fingerprint)throw new CanvasConflict();
      const prior=await tx.one(app.canvasBatchReceipts.where({id:receiptId}));
      if(prior)return replay(prior);
      // The previous acknowledged tail must be the latest receipt, not just
      // any snapshot supplied by this caller. The initial command is immutable.
      const tails=(await tx.all(app.canvasBatchReceipts.where({boardId,actorId}))).filter(r=>r.operation===operation).map(r=>receiptValue(r.committedEntities));
      if(tails.some(r=>r.initialRequestId!==initialRequestId))throw new CanvasConflict();
      const latest=tails.sort((a,b)=>b.capturedSeq-a.capturedSeq)[0];
      if(input.previousCapturedSeq!==(latest?.capturedSeq??initialSeq)||baselineHash!==(latest?.snapshotHash??initialHash))throw new CanvasConflict();
      const rows=await tx.all(app.canvasEntities.where({boardId,deleted:false}));
      const current=new Map(rows.map(row=>[row.id,projectCanvasEntity(row)]));
      if(current.size!==baselineById.size)throw new CanvasConflict();
      for(const [id,base] of baselineById){
        const row=current.get(id);
        if(!row||row.version!==base.version||row.kind!==base.kind||stable(row.payload)!==stable(base.payload))throw new CanvasConflict();
      }
      const result:SnapshotEntry[]=[];
      for(const [id,next] of desiredById){
        const row=current.get(id);
        if(row&&String(next.payload.id)!==row.id)throw new CanvasInvalid("Cannot change original note identity");
        if(row&&stable(normalize(next.payload,row.version))===stable(row.payload)){
          result.push({kind:row.kind,version:row.version,payload:row.payload});continue;
        }
        const version=(row?.version??0)+1,payload=normalize(next.payload,version);
        validateCanvasPayload(boardId,"node",payload);
        if(row){
          await recordNoteRevision(tx,row,actorId,false,payload);
          tx.update(app.canvasEntities,id,{payload,version,updatedBy:actorId});
        }else{
          if(await tx.one(app.canvasEntities.where({id}))||await tx.one(app.canvasNoteRevisionHeads.where({id})))throw new CanvasConflict();
          tx.insert(app.canvasEntities,{boardId,kind:"node",payload,version,updatedBy:actorId},{id});
        }
        result.push({kind:"node",version,payload});
      }
      const receipt:ReconcileReceipt={initialRequestId,previousCapturedSeq:input.previousCapturedSeq,capturedSeq:input.capturedSeq,snapshotHash:snapshotDigest(result)};
      tx.insert(app.canvasBatchReceipts,{boardId,actorId,requestId:input.requestId,operation,fingerprint,committedEntities:receipt as unknown as JsonValue},{id:receiptId});
      return {replayed:false,receiptId,capturedSeq:receipt.capturedSeq,snapshotHash:receipt.snapshotHash};
    });
    if(!write.value.replayed)await write.wait({timeoutMs:10000});
    return write.value;
  };
  for(let attempt=0;;attempt++){
    try{return await submit();}
    catch(error){
      if(error instanceof WriteWaitTimeoutError)throw new CanvasPatchCommitUnknown(input.requestId,receiptId);
      const detail=error&&typeof error==="object"?error as {code?:unknown;reason?:unknown}:{};
      const collision=detail.code==="transaction_conflict"||detail.code==="serialization_conflict"||detail.code==="write_rejected";
      if(collision&&attempt<2)continue;
      if(collision)throw new CanvasConflict();
      throw error;
    }
  }
}
