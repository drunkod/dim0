import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { adoptCapturedBoard, BoardAdoptionConflict, prepareBoardAdoptionSnapshot } from "../src/board-adoption.ts";
import { searchCanvasDocuments,writeCanvasDocument } from "../src/canvas-document.ts";
import { reconcileBoardAdoptionTail,verifyAdoptedDocumentCapture } from "../src/board-adoption-reconcile.ts";
import { readCanvasAsset } from "../src/canvas-assets.ts";
import { CanvasConflict, CanvasInvalid, CanvasPermissionDenied, listCanvasEntities, updateCanvasEntity } from "../src/canvas-entity-service.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;
const uid = () => randomUUID();
const note = (boardId, id, patch = {}) => ({
  id, type: "note", version: 44, graphUid: boardId,
  label: { markdown: id }, content: { markdown: "body" },
  properties: { nodePosition: { type: "position", position: { x: 2, y: 3 } } },
  style: { type: "rectangle" }, ...patch,
});


test("Wave121 immutable folder PDF capture is atomic, replayable and receipt-bound",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave121-folder-pdf-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=uid(),actorId=uid(),viewerId=uid(),docId=uid(),ordinary=uid(),outer=uid(),inner=uid(),title="Nested scanned evidence.pdf",passage="The amber lighthouse is ready.";
  const documents=[{id:docId,title,pages:2,chunks:[{index:0,text:"PAGE ONE DECOY",page:1},{index:1,text:passage,page:2}]}];
  const entities=[
    note(boardId,outer,{style:{type:"folder"}}),
    note(boardId,inner,{parentId:outer,style:{type:"folder"}}),
    note(boardId,ordinary,{parentId:inner}),
    note(boardId,docId,{type:"document",parentId:inner,label:{markdown:title},properties:{nodePosition:{type:"position",position:{x:2,y:3}},status:{type:"keyword",value:"completed"}}})
  ].map(payload=>({kind:"node",payload}));
  const input={boardId,actorId,title:"Nested PDF board",requestId:"adopt-folder-pdf",capturedSeq:5,entities,documents};
  const patch=(id,change)=>entities.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...change}}:row);
  const rows=()=>listCanvasEntities(server.db,boardId,actorId);
  const read=()=>server.db.one(app.canvasDocumentTexts.where({id:docId}));
  try{
    for(const bad of [
      {...input,entities:patch(docId,{parentId:uid()})},
      {...input,entities:patch(inner,{parentId:ordinary})},
      {...input,entities:patch(outer,{parentId:inner})},
      {...input,entities:patch(docId,{sheetParentId:ordinary})},
      {...input,entities:patch(docId,{label:{markdown:"wrong.pdf"}})},
      {...input,entities:entities.slice(1)},
      {...input,documents:[{...documents[0],chunks:[{index:0,text:passage,page:3}]}]},
    ])await assert.rejects(()=>adoptCapturedBoard(server.db,bad),CanvasInvalid);
    assert.equal(await server.db.one(app.boards.where({id:boardId})),null);
    assert.equal((await server.db.all(app.canvasEntities.where({boardId}))).length,0);
    assert.equal((await server.db.all(app.canvasDocumentTexts.where({boardId}))).length,0);
    assert.equal(await server.db.one(app.boardAdoptionReceipts.where({id:boardId})),null);
    const receipt=await adoptCapturedBoard(server.db,input);assert.equal(receipt.entityCount,4);
    const original=await read(),before=await rows();
    assert.equal(original.pages,2);assert.equal(original.version,1);assert.deepEqual(original.chunks,documents[0].chunks);
    assert.deepEqual(before.find(row=>row.id===docId).payload.parentId,inner);
    assert.equal(before.find(row=>row.id===inner).payload.parentId,outer);
    assert.equal(before.find(row=>row.id===ordinary).payload.parentId,inner);
    assert.ok(before.every(row=>row.version===1));
    assert.deepEqual(await verifyAdoptedDocumentCapture(server.db,input),{boardId,verified:true,documentCount:1});
    await server.db.insert(app.boardMembers,{boardId,userId:viewerId,role:"viewer"},{id:uid()}).wait({tier:"global"});
    const hit=await searchCanvasDocuments(server.db,boardId,viewerId,{query:"lighthouse"});
    assert.deepEqual(hit,{results:[{chunkId:docId+"#1",docId,docTitle:title,text:passage,page:2,documentVersion:1,entityVersion:1}]});
    await server.close();server=await open();
    assert.deepEqual(await adoptCapturedBoard(server.db,input),{...receipt,replayed:true});
    assert.deepEqual(await rows(),before);assert.deepEqual(await read(),original);
    const previous=before.map(({kind,version,payload})=>({kind,version,payload}));
    const tail={initial:input,previousCapturedSeq:5,previous,capturedSeq:6,requestId:"unchanged-folder-pdf-tail",entities};
    for(const changed of [patch(docId,{parentId:outer}),patch(ordinary,{label:{markdown:"changed",color:"new metadata"}}),patch(inner,{label:{markdown:"changed"}})]){
      await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...tail,entities:changed}),CanvasInvalid);
    }
    const changedChunks=[documents[0].chunks[0],{...documents[0].chunks[1],text:"Independent stale document"}];
    await server.db.update(app.canvasDocumentTexts,docId,{chunks:changedChunks}).wait({tier:"global"});
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,input),CanvasConflict);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,tail),CanvasConflict);
    assert.deepEqual((await read()).chunks,changedChunks);
    await server.db.update(app.canvasDocumentTexts,docId,{chunks:original.chunks}).wait({tier:"global"});
    const row=before.find(r=>r.id===docId);
    await server.db.update(app.canvasEntities,docId,{payload:{...row.payload,parentId:outer,version:2},version:2}).wait({tier:"global"});
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,input),CanvasConflict);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,tail),CanvasConflict);
    assert.equal((await server.db.all(app.canvasBatchReceipts.where({boardId}))).length,0);
    assert.equal((await rows()).find(r=>r.id===docId).payload.parentId,outer);
    await server.db.update(app.canvasEntities,docId,{payload:row.payload,version:1}).wait({tier:"global"});
    const reconciled=await reconcileBoardAdoptionTail(server.db,tail);assert.equal(reconciled.capturedSeq,6);
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,tail),{...reconciled,replayed:true});
    assert.deepEqual(await rows(),before);assert.deepEqual(await read(),original);
    assert.deepEqual(await searchCanvasDocuments(server.db,boardId,viewerId,{query:"lighthouse"}),hit);
    assert.deepEqual(await verifyAdoptedDocumentCapture(server.db,input),{boardId,verified:true,documentCount:1});
    const edited={...tail,previousCapturedSeq:6,capturedSeq:7,requestId:"folder-pdf-one-body",entities:patch(ordinary,{content:{markdown:"Edited during Enable Sync"}})};
    const noteBefore=before.find(r=>r.id===ordinary);
    const receipts=()=>server.db.all(app.canvasBatchReceipts.where({boardId}));
    const originalReceipts=await receipts();
    await server.db.update(app.canvasDocumentTexts,docId,{chunks:changedChunks}).wait({tier:"global"});
    const staleDoc=await read();
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,edited),CanvasConflict);
    assert.deepEqual(await rows(),before);assert.deepEqual(await read(),staleDoc);assert.deepEqual(await receipts(),originalReceipts);
    await server.db.update(app.canvasDocumentTexts,docId,{chunks:original.chunks}).wait({tier:"global"});
    await server.db.update(app.canvasEntities,ordinary,{payload:{...noteBefore.payload,version:2,content:{markdown:"Independent body"}},version:2}).wait({tier:"global"});
    const staleNote=await rows();
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,edited),CanvasConflict);
    assert.deepEqual(await rows(),staleNote);assert.deepEqual(await read(),original);assert.deepEqual(await receipts(),originalReceipts);
    await server.db.update(app.canvasEntities,ordinary,{payload:noteBefore.payload,version:1}).wait({tier:"global"});
    await server.db.update(app.canvasEntities,inner,{payload:{...before.find(r=>r.id===inner).payload,version:2,parentId:null},version:2}).wait({tier:"global"});
    const staleParent=await rows();
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,edited),CanvasConflict);
    assert.deepEqual(await rows(),staleParent);assert.deepEqual(await receipts(),originalReceipts);
    await server.db.update(app.canvasEntities,inner,{payload:before.find(r=>r.id===inner).payload,version:1}).wait({tier:"global"});
    const committed=await reconcileBoardAdoptionTail(server.db,edited);
    assert.equal(committed.capturedSeq,7);assert.equal(committed.replayed,false);
    const after=await rows(),changed=after.find(r=>r.id===ordinary);
    assert.equal(changed.version,2);assert.deepEqual(changed.payload,{...noteBefore.payload,version:2,content:{markdown:"Edited during Enable Sync"}});
    assert.deepEqual(after.filter(r=>r.id!==ordinary),before.filter(r=>r.id!==ordinary));
    assert.deepEqual(await read(),original);assert.equal((await receipts()).length,originalReceipts.length+1);
    const fence={capturedSeq:committed.capturedSeq,snapshotHash:committed.snapshotHash};
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,input),CanvasConflict);
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,input,{...fence,snapshotHash:"0".repeat(64)}),CanvasConflict);
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,input,{...fence,capturedSeq:6}),CanvasConflict);
    assert.deepEqual(await verifyAdoptedDocumentCapture(server.db,input,fence),{boardId,verified:true,documentCount:1});
    await server.close();server=await open();
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,edited),{...committed,replayed:true});
    assert.deepEqual(await rows(),after);assert.deepEqual(await read(),original);
    assert.deepEqual(await searchCanvasDocuments(server.db,boardId,viewerId,{query:"lighthouse"}),hit);
    assert.deepEqual(await verifyAdoptedDocumentCapture(server.db,input,fence),{boardId,verified:true,documentCount:1});
    await server.db.update(app.canvasDocumentTexts,docId,{chunks:changedChunks}).wait({tier:"global"});
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,input,fence),CanvasConflict);
    await server.db.update(app.canvasDocumentTexts,docId,{chunks:original.chunks}).wait({tier:"global"});
    const caption={...edited,previousCapturedSeq:7,capturedSeq:8,requestId:"folder-pdf-caption",
      previous:after.map(({kind,version,payload})=>({kind,version,payload})),
      entities:patch(ordinary,{label:{...noteBefore.payload.label,markdown:"New caption"},content:{markdown:"Edited during Enable Sync"}})};
    const captionReceipt=await reconcileBoardAdoptionTail(server.db,caption);
    const captionRows=await rows(),captionRow=captionRows.find(r=>r.id===ordinary);
    assert.deepEqual(captionRow.payload,{...changed.payload,version:3,label:{...changed.payload.label,markdown:"New caption"}});
    assert.equal(captionRow.version,3);
    const pair={...caption,previousCapturedSeq:8,capturedSeq:9,requestId:"folder-pdf-pair",
      previous:captionRows.map(({kind,version,payload})=>({kind,version,payload})),
      entities:patch(ordinary,{label:{...noteBefore.payload.label,markdown:"Pair caption"},content:{markdown:"Pair body"}})};
    const beforePairReceipts=await receipts();
    await server.db.update(app.canvasEntities,ordinary,{payload:{...captionRow.payload,version:4,content:{markdown:"Remote newer body"}},version:4}).wait({tier:"global"});
    const stalePair=await rows();
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,pair),CanvasConflict);
    assert.deepEqual(await rows(),stalePair);assert.deepEqual(await receipts(),beforePairReceipts);
    await server.db.update(app.canvasEntities,ordinary,{payload:captionRow.payload,version:3}).wait({tier:"global"});
    const paired=await reconcileBoardAdoptionTail(server.db,pair),pairRows=await rows(),pairRow=pairRows.find(r=>r.id===ordinary);
    assert.deepEqual(pairRow.payload,{...captionRow.payload,version:4,label:{...captionRow.payload.label,markdown:"Pair caption"},content:{markdown:"Pair body"}});
    assert.equal(pairRow.version,4);assert.deepEqual(pairRows.filter(r=>r.id!==ordinary),before.filter(r=>r.id!==ordinary));
    assert.deepEqual(await read(),original);
    await server.close();server=await open();
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,caption),{...captionReceipt,replayed:true});
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,pair),{...paired,replayed:true});
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,edited),{...committed,replayed:true});
    assert.deepEqual(await rows(),pairRows);assert.deepEqual(await read(),original);
    assert.deepEqual(await searchCanvasDocuments(server.db,boardId,viewerId,{query:"lighthouse"}),hit);
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,input,fence),CanvasConflict);
    assert.deepEqual(await verifyAdoptedDocumentCapture(server.db,input,{capturedSeq:9,snapshotHash:paired.snapshotHash}),{boardId,verified:true,documentCount:1});
    console.log("WAVE124_FOLDER_PDF_TEXT_PASS",JSON.stringify({captionVersion:3,pairVersion:4,documentVersion:1,exactReplay:true,stalePairRejected:true,page:2}));
    console.log("WAVE122_FOLDER_PDF_BODY_PASS",JSON.stringify({noteVersion:2,documentVersion:1,exactReplay:true,stalePageRejected:true,staleParentRejected:true,staleNoteRejected:true,finalFence:true,page:2}));
    console.log("WAVE121_FOLDER_PDF_ADOPTION_PASS",JSON.stringify({nestedParent:true,exactReplay:true,stalePageRejected:true,staleParentRejected:true,zeroMalformedWrites:true,sequenceOnly:true,page:2}));
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
