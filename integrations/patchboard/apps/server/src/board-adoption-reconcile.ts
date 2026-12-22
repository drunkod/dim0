import {ordinaryCanvasWritePayload} from "./canvas-entity-service.ts";
import { createHash } from "node:crypto";
import {assertAdoptedAssistantTranscript} from "./assistant-chat-threads.ts";
import {adoptionTranscriptVerification} from "@patchboard/jazz-schema/adoption-transcript";
import { assertFrozenDirectFolderImageCapture,folderNestedAdoptionTailIds,isFolderDocumentCapture,folderDocumentTextTailIds,hasSheetSubpageCapture,sheetSubpageAdoptionTailIds,hasLinkedAdoptionCapture,linkedAdoptionWithFrozenImagesTailIds } from "@patchboard/jazz-schema/canvas-adoption-nested-tail";
import { WriteWaitTimeoutError, type Db, type JsonValue } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { recordNoteRevision } from "./canvas-note-revisions.ts";
import { CanvasConflict, CanvasInvalid, CanvasPermissionDenied, checkAccess, jazzCanvasStorageId, projectCanvasEntity,
  validateCanvasPayload, validateCanvasCreatePlacement, type CanvasPayload } from "./canvas-entity-service.ts";
import { prepareBoardAdoptionSnapshot, type BoardAdoptionInput } from "./board-adoption.ts";
import { CanvasPatchCommitUnknown, uuidFromHash } from "./canvas-commit-identity.ts";
import { decodeCanvasAssetBase64 } from "./canvas-assets.ts";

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
const normalize=(payload:CanvasPayload,version:number):CanvasPayload=>({...payload,version});
const withoutMarkdown=(payload:CanvasPayload):CanvasPayload=>{
  const content=payload.content;
  if(content===undefined)return payload;
  if(!content||typeof content!=="object"||Array.isArray(content))return payload;
  const rest={...(content as Record<string,unknown>)};delete rest.markdown;
  const next={...payload};
  if(Object.keys(rest).length)next.content=rest as CanvasPayload;else delete next.content;
  return next;
};
const snapshotDigest=(rows:SnapshotEntry[])=>digest(rows.slice().sort((a,b)=>String(a.payload.id).localeCompare(String(b.payload.id))));
type ReconcileReceipt={initialRequestId:string;previousCapturedSeq:number;capturedSeq:number;snapshotHash:string};
const receiptValue=(value:unknown):ReconcileReceipt=>{
  if(!value||typeof value!=="object"||Array.isArray(value))throw new CanvasInvalid("Invalid reconciliation receipt");
  const row=value as Partial<ReconcileReceipt>;
  if(typeof row.initialRequestId!=="string"||!Number.isSafeInteger(row.previousCapturedSeq)||!Number.isSafeInteger(row.capturedSeq)||typeof row.snapshotHash!=="string")throw new CanvasInvalid("Invalid reconciliation receipt");
  return row as ReconcileReceipt;
};

/** Read-only final document fence. The initial adoption receipt authenticates
 * the immutable command (including page count and every chunk field). This
 * also covers a no-tail adoption: an exact replay is not proof that its
 * canonical document has remained unchanged since the original commit. */
async function assertCapturedDocumentRows(reader:Pick<Db,"one"|"all">,boardId:string,documents:ReturnType<typeof prepareBoardAdoptionSnapshot>["documents"]){
  const rows=await reader.all(app.canvasDocumentTexts.where({boardId}));
  const byId=new Map(rows.map(row=>[row.id,row]));
  const expectedIds=new Set(documents.map(doc=>jazzCanvasStorageId(doc.id)));
  if(rows.length!==documents.length||byId.size!==documents.length||expectedIds.size!==documents.length)throw new CanvasConflict();
  for(const doc of documents){
    const row=byId.get(jazzCanvasStorageId(doc.id));
    if(!row||row.boardId!==boardId||row.version!==1||row.pages!==doc.pages||stable(row.chunks)!==stable(doc.chunks))
      throw new CanvasConflict();
  }
}
async function assertCapturedImageRows(tx:Pick<Db,"one"|"all">,boardId:string,initial:ReturnType<typeof prepareBoardAdoptionSnapshot>){
  const sidecars=initial.image?[{...initial.image,...decodeCanvasAssetBase64(initial.image.base64,initial.image.mime)}]:initial.images;
  const byAsset=new Map<string,{mime:string;sha256:string;bytes:Uint8Array}>();
  for(const image of sidecars){
    const priorAsset=byAsset.get(image.assetId);
    if(priorAsset){if(priorAsset.mime!==image.mime||priorAsset.sha256!==image.sha256||Buffer.compare(Buffer.from(priorAsset.bytes),Buffer.from(image.bytes))!==0)throw new CanvasInvalid("Conflicting image sidecars share an asset ID");continue;}
    byAsset.set(image.assetId,{mime:image.mime,sha256:image.sha256,bytes:image.bytes});
  }
  for(const [assetId,expected] of byAsset){
    const asset=await tx.one(app.canvasAssets.where({id:assetId}));
    if(!asset||asset.boardId!==boardId||asset.mime!==expected.mime||asset.sha256!==expected.sha256||asset.byteLength!==expected.bytes.byteLength)throw new CanvasConflict();
    const chunks=(await tx.all(app.canvasAssetChunks.where({boardId,assetId}))).sort((a,b)=>a.part-b.part);
    if(chunks.length!==asset.chunkCount||chunks.some((chunk,index)=>chunk.part!==index))throw new CanvasConflict();
    let bytes:Buffer;
    try{bytes=Buffer.concat(chunks.map(chunk=>{
      const decoded=Buffer.from(chunk.data,"base64");
      if(decoded.toString("base64")!==chunk.data)throw new Error("Invalid asset chunk");
      return decoded;
    }));}catch{throw new CanvasConflict();}
    if(Buffer.compare(bytes,Buffer.from(expected.bytes))!==0)throw new CanvasConflict();
  }
}
export type AdoptionTailFence={capturedSeq:number;snapshotHash:string};
export async function verifyAdoptedDocumentCapture(db:Db,input:BoardAdoptionInput,tail?:AdoptionTailFence){
  const prepared=prepareBoardAdoptionSnapshot(input);
  const sheetCapture=hasSheetSubpageCapture(prepared.entities),linkedCapture=hasLinkedAdoptionCapture(prepared.entities);
  if(linkedCapture){
    if(input.documents!==undefined)throw new CanvasInvalid("Linked promotion cannot contain document sidecars");
    try{linkedAdoptionWithFrozenImagesTailIds(prepared.entities,prepared.entities.map(row=>({...row,version:1,payload:normalize(row.payload,1)})),prepared.entities,input.boardId,input.images??(input.image?[input.image]:[]));}
    catch(error){throw new CanvasInvalid(error instanceof Error?error.message:"Invalid linked capture");}
  }
  if(sheetCapture){
    if(input.documents!==undefined||input.image!==undefined||input.images!==undefined)throw new CanvasInvalid("Sheet subpage promotion must be asset-free");
    try{sheetSubpageAdoptionTailIds(prepared.entities,prepared.entities.map(row=>({...row,version:1,payload:normalize(row.payload,1)})),prepared.entities,input.boardId);}
    catch(error){throw new CanvasInvalid(error instanceof Error?error.message:"Invalid Sheet subpage capture");}
  }
  const protectedCapture=sheetCapture||linkedCapture||prepared.directFolderImage;
  if(!prepared.documents.length&&!prepared.transcript&&!protectedCapture)throw new CanvasInvalid("Document, transcript or protected canvas capture is required");
  const {boardId,actorId,requestId,capturedSeq}=input;
  const folderPdf=isFolderDocumentCapture(prepared.entities,prepared.documents);
  if(tail&&(!(folderPdf||protectedCapture)||!Number.isSafeInteger(tail.capturedSeq)||tail.capturedSeq<=capturedSeq||
    !/^[a-f0-9]{64}$/.test(tail.snapshotHash)))throw new CanvasInvalid("Invalid adoption verification fence");
  const read=await db.serializableTransaction(async tx=>{
    await checkAccess(tx,boardId,actorId,false);
    const board=await tx.one(app.boards.where({id:boardId}));
    if(!board||board.ownerId!==actorId)throw new CanvasPermissionDenied();
    const receipt=await tx.one(app.boardAdoptionReceipts.where({id:boardId}));
    if(!receipt||receipt.boardId!==boardId||receipt.actorId!==actorId||receipt.requestId!==requestId||
      receipt.capturedSeq!==capturedSeq||receipt.fingerprint!==prepared.fingerprint||
      protectedCapture&&(receipt.entityCount!==prepared.entities.length||board.title!==prepared.title))throw new CanvasConflict();
    await assertCapturedDocumentRows(tx,boardId,prepared.documents);
    if((linkedCapture||prepared.directFolderImage)&&(input.image!==undefined||input.images!==undefined))await assertCapturedImageRows(tx,boardId,prepared);
    if(folderPdf||protectedCapture){
      const rows=(await tx.all(app.canvasEntities.where({boardId,deleted:false}))).map(projectCanvasEntity);
      const actual=rows.map(row=>({kind:row.kind,version:row.version,payload:row.payload}));
      let expectedHash=snapshotDigest(prepared.entities.map(row=>({kind:row.kind,version:1,payload:normalize(row.payload,1)})));
      if(tail||protectedCapture){
        const tails=(await tx.all(app.canvasBatchReceipts.where({boardId,actorId}))).filter(r=>r.operation===operation).map(r=>receiptValue(r.committedEntities));
        if(tails.some(r=>r.initialRequestId!==requestId))throw new CanvasConflict();
        const latest=tails.sort((a,b)=>b.capturedSeq-a.capturedSeq)[0];
        if(tail){
          if(!latest||latest.capturedSeq!==tail.capturedSeq||latest.snapshotHash!==tail.snapshotHash)throw new CanvasConflict();
          expectedHash=latest.snapshotHash;
        }else if(latest)throw new CanvasConflict();
      }
      if(sheetCapture){
        // Recheck the exact two- to four-record rooted Sheet hierarchy
        // inside the same read transaction, including every untouched record.
        if(actual.length!==prepared.entities.length)throw new CanvasConflict();
        try{sheetSubpageAdoptionTailIds(prepared.entities,actual,actual,boardId);}
        catch{throw new CanvasConflict();}
      }
      if(linkedCapture){
        if(actual.length!==prepared.entities.length)throw new CanvasConflict();
        try{linkedAdoptionWithFrozenImagesTailIds(prepared.entities,actual,actual,boardId,input.images??(input.image?[input.image]:[]));}
        catch{throw new CanvasConflict();}
      }
      if(prepared.directFolderImage){
        try{assertFrozenDirectFolderImageCapture(prepared.entities,actual,actual,boardId,prepared.images);}
        catch{throw new CanvasConflict();}
      }
      if(snapshotDigest(actual)!==expectedHash)throw new CanvasConflict();
    }
    if(prepared.transcript)await assertAdoptedAssistantTranscript(tx,actorId,boardId,prepared.transcript);
    return {boardId,verified:true,documentCount:prepared.documents.length,...adoptionTranscriptVerification(prepared.transcript)};
  });
  return read.value;
}

/** Reconcile ordinary root notes or admitted folder-nested note text. An empty
 * immutable folder may advance the captured sequence without an entity write.
 * The original adoption receipt proves
 * the first baseline; subsequent receipt digests prove the acknowledged tail.
 * Every new mutation also compares all current canonical rows, so a remote
 * writer cannot be overwritten by an older local capture. */
export async function reconcileBoardAdoptionTail(db:Db,input:BoardAdoptionReconcileInput){
  const {boardId,actorId,requestId:initialRequestId,capturedSeq:initialSeq}=input.initial;
  if(!Number.isSafeInteger(input.previousCapturedSeq)||input.previousCapturedSeq<initialSeq||
    !Number.isSafeInteger(input.capturedSeq)||input.capturedSeq<=input.previousCapturedSeq||
    !/^[A-Za-z0-9_-]{1,128}$/.test(input.requestId))throw new CanvasInvalid("Invalid adoption reconcile sequence or request ID");
  const initial=prepareBoardAdoptionSnapshot(input.initial);
  const desired=prepareBoardAdoptionSnapshot({...input.initial,requestId:input.requestId,capturedSeq:input.capturedSeq,entities:input.entities}).entities;
  const assetBearing=input.initial.documents!==undefined||input.initial.image!==undefined||input.initial.images!==undefined;
  if(input.previous.length>500||Buffer.byteLength(JSON.stringify(input.previous))>2*1024*1024)throw new CanvasInvalid("Reconcile baseline too large");
  const baseline=input.previous.map(entry=>{
    validateCanvasPayload(boardId,entry.kind,entry.payload);
    if(!Number.isSafeInteger(entry.version)||entry.version<1||entry.version!==entry.payload.version)throw new CanvasInvalid("Invalid baseline version");
    return {...entry,storageId:jazzCanvasStorageId(String(entry.payload.id))};
  });
  const desiredById=new Map(desired.map(entry=>[entry.storageId,entry])),baselineById=new Map(baseline.map(entry=>[entry.storageId,entry]));
  if(baselineById.size!==baseline.length)throw new CanvasInvalid("Duplicate baseline entity ID");
  if(baseline.some(entry=>!desiredById.has(entry.storageId)))throw new CanvasInvalid("Deletion is outside this reconciliation slice");
  let nestedNoteIds:string[]=[];
  const sheetCapture=hasSheetSubpageCapture([...initial.entities,...baseline,...desired]);
  const linkedCapture=hasLinkedAdoptionCapture([...initial.entities,...baseline,...desired]);
  if(initial.directFolderImage){
    // Sequence-only acknowledgement: no original row may change.
    try{assertFrozenDirectFolderImageCapture(initial.entities,baseline,desired,boardId,initial.images);}
    catch{throw new CanvasInvalid("Direct folder image capture must remain unchanged");}
  }else if(linkedCapture){
    if(input.initial.documents!==undefined)throw new CanvasInvalid("Linked promotion cannot contain document sidecars");
    try{nestedNoteIds=linkedAdoptionWithFrozenImagesTailIds(initial.entities,baseline,desired,boardId,input.initial.images??(input.initial.image?[input.initial.image]:[]));}
    catch(error){throw new CanvasInvalid(error instanceof Error?error.message:"Invalid linked tail");}
  }else if(sheetCapture){
    if(assetBearing)throw new CanvasInvalid("Sheet subpage promotion must be asset-free");
    try{nestedNoteIds=sheetSubpageAdoptionTailIds(initial.entities,baseline,desired,boardId);}
    catch(error){throw new CanvasInvalid(error instanceof Error?error.message:"Invalid Sheet subpage tail");}
  }else if(isFolderDocumentCapture(initial.entities,initial.documents)){
    try{nestedNoteIds=folderDocumentTextTailIds(initial.entities,baseline,desired,initial.documents,input.initial.image!==undefined||input.initial.images!==undefined);}
    catch(error){throw new CanvasInvalid(error instanceof Error?error.message:"Invalid folder PDF capture");}
  }else if(!assetBearing){
    if([...initial.entities,...desired,...baseline].some(entry=>!isSafeNote(entry))){
      try{nestedNoteIds=folderNestedAdoptionTailIds(initial.entities,baseline,desired);}
      catch(error){throw new CanvasInvalid(error instanceof Error?error.message:"Invalid folder-nested adoption tail");}
    }
  }else{
    const initialById=new Map(initial.entities.map(entry=>[entry.storageId,entry]));
    const protectedIds=new Map<string,string>();
    for(const doc of input.initial.documents??[])protectedIds.set(jazzCanvasStorageId(doc.id),doc.id);
    for(const image of input.initial.images??(input.initial.image?[input.initial.image]:[]))
      protectedIds.set(jazzCanvasStorageId(image.entityId),image.entityId);
    if(initialById.size!==baselineById.size||initialById.size!==desiredById.size)
      throw new CanvasInvalid("Asset-bearing reconciliation cannot add or delete entities");
    let editedBodies=0;
    for(const [id,entry] of initialById){
      const rawId=String(entry.payload.id),base=baselineById.get(id),next=desiredById.get(id);
      if(!base||!next||base.kind!==entry.kind||next.kind!==entry.kind||
        base.payload.id!==rawId||next.payload.id!==rawId)throw new CanvasInvalid("Asset-bearing reconciliation cannot change entity identity");
      if(protectedIds.has(id)){
        if(protectedIds.get(id)!==rawId||entry.kind!=="node"||base.version!==1||
          stable(normalize(base.payload,1))!==stable(normalize(entry.payload,1))||
          stable(normalize(next.payload,1))!==stable(normalize(entry.payload,1)))
          throw new CanvasInvalid("Protected document or image metadata cannot change");
        continue;
      }
      if(!isSafeNote(entry)||!isSafeNote(base)||!isSafeNote(next)||
        stable(normalize(withoutMarkdown(base.payload),1))!==stable(normalize(withoutMarkdown(entry.payload),1))||
        stable(normalize(withoutMarkdown(next.payload),1))!==stable(normalize(withoutMarkdown(base.payload),1)))
        throw new CanvasInvalid("Only ordinary note markdown may change in an asset-bearing tail");
      if(stable(normalize(next.payload,base.version))!==stable(base.payload)){
        editedBodies++;
        const oldMarkdown=(base.payload.content as Record<string,unknown>|undefined)?.markdown;
        const newMarkdown=(next.payload.content as Record<string,unknown>|undefined)?.markdown;
        if(typeof newMarkdown!=="string"||newMarkdown===oldMarkdown||newMarkdown.length>16000||
          /(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i.test(newMarkdown))
          throw new CanvasInvalid("Invalid ordinary note markdown edit");
      }
    }
    if(editedBodies>2)throw new CanvasInvalid("At most two ordinary note bodies may change per tail");
  }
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
      if((hasSheetSubpageCapture(initial.entities)||linkedCapture||initial.directFolderImage)&&(adoption.entityCount!==initial.entities.length||board.title!==initial.title))throw new CanvasConflict();
      if(initial.transcript)await assertAdoptedAssistantTranscript(tx,actorId,boardId,initial.transcript);
      if(assetBearing){
        await assertCapturedDocumentRows(tx,boardId,initial.documents);
        await assertCapturedImageRows(tx,boardId,initial);
      }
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
        // The shared Sheet validator determines the exact changed leaf, not
        // merely an eligible node kind. Keep the write loop fenced to it.
        if((sheetCapture||linkedCapture||initial.directFolderImage)&&(!row||!nestedNoteIds.includes(String(next.payload.id))))throw new CanvasInvalid("Only the admitted existing note body may change");
        if(!isSafeNote(next)&&!(row&&nestedNoteIds.includes(String(next.payload.id))))throw new CanvasInvalid("Only ordinary root notes or the admitted existing folder-nested notes may be changed by this reconciliation slice");
        const version=(row?.version??0)+1,payload=ordinaryCanvasWritePayload(row?.payload??null,normalize(next.payload,version));
        validateCanvasPayload(boardId,"node",payload);
        if(row){
          if(nestedNoteIds.includes(String(next.payload.id))&&row.payload.parentId!==payload.parentId){
            // Both folders were checked against the exact canonical baseline
            // above; resolve the admitted destination in this transaction.
            await validateCanvasCreatePlacement(tx,boardId,"node",payload);
          }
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
