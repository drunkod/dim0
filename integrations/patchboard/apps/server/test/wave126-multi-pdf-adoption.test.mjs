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



test("Wave126 folder two-PDF capture, full canonical fence and atomic replay",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave126-two-pdfs-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=uid(),actorId=uid(),viewerId=uid(),outer=uid(),inner=uid(),ordinary=uid();
  const documents=[{id:uid(),title:"Amber scan.pdf",pages:2,chunks:[{index:0,text:"First amber decoy",page:1},{index:1,text:"Amber lighthouse ready.",page:2}]},
    {id:uid(),title:"Cobalt scan.pdf",pages:3,chunks:[{index:0,text:"First cobalt decoy",page:1},{index:1,text:"Cobalt observatory ready.",page:3}]}].sort((a,b)=>a.id.localeCompare(b.id));
  const entities=[note(boardId,outer,{style:{type:"folder"}}),note(boardId,inner,{parentId:outer,style:{type:"folder"}}),
    note(boardId,ordinary,{parentId:inner}),...documents.map((doc,i)=>note(boardId,doc.id,{type:"document",parentId:i?inner:outer,label:{markdown:doc.title},properties:{nodePosition:{type:"position",position:{x:2,y:3}},status:{type:"keyword",value:"completed"}}}))
  ].map(payload=>({kind:"node",payload}));
  const input={boardId,actorId,title:"Two PDFs",requestId:"initial",capturedSeq:5,entities,documents};
  const second=documents[1],third={...second,id:uid(),title:"Third.pdf"};
  const patch=(id,change)=>entities.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...change}}:row);
  const rows=()=>listCanvasEntities(server.db,boardId,actorId);
  const docs=()=>server.db.all(app.canvasDocumentTexts.where({boardId})).then(rs=>rs.sort((a,b)=>a.id.localeCompare(b.id)));
  const receipts=()=>server.db.all(app.canvasBatchReceipts.where({boardId}));
  try{
    for(const invalid of [
      {...input,documents:[documents[0]]},
      {...input,documents:[documents[0],documents[0]]},
      {...input,documents:[documents[0],{...second,title:documents[0].title}]},
      {...input,documents:[documents[0],{...second,id:uid()}]},
      {...input,documents:[...documents,third]},
      {...input,documents:[documents[0],{...second,title:"Wrong.md",pages:1,chunks:[{index:0,text:"Other"}]}],entities:patch(second.id,{label:{markdown:"Wrong.md"}})},
      {...input,documents:[documents[0],{...second,chunks:[{index:0,text:"Invalid",page:second.pages+1}]}]},
      {...input,entities:patch(second.id,{label:{markdown:"Wrong.pdf"}})},
      {...input,entities:patch(second.id,{parentId:uid()})},
      {...input,entities:patch(second.id,{properties:{status:{type:"keyword",value:"pending"}}})},
      {...input,entities:entities.filter(row=>row.payload.id!==second.id)},
    ])await assert.rejects(()=>adoptCapturedBoard(server.db,invalid),CanvasInvalid);
    assert.equal(await server.db.one(app.boards.where({id:boardId})),null);
    assert.equal((await server.db.all(app.canvasEntities.where({boardId}))).length,0);
    assert.deepEqual(await docs(),[]);assert.equal(await server.db.one(app.boardAdoptionReceipts.where({id:boardId})),null);
    const receipt=await adoptCapturedBoard(server.db,input);assert.equal(receipt.entityCount,5);
    const before=await rows(),pdfs=await docs(),initialReceipts=await receipts();
    assert.equal(pdfs.length,2);
    for(const doc of documents){const row=pdfs.find(r=>r.id===doc.id);assert.equal(row.version,1);assert.equal(row.pages,doc.pages);assert.deepEqual(row.chunks,doc.chunks)}
    assert.deepEqual(await verifyAdoptedDocumentCapture(server.db,input),{boardId,verified:true,documentCount:2});
    const tail={initial:input,previousCapturedSeq:5,previous:before.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:6,requestId:"tail",entities:patch(ordinary,{content:{markdown:"Tail body"}})};
    const docRow=pdfs.find(row=>row.id===second.id);
    for(const change of [{chunks:[...docRow.chunks.slice(0,-1),{...docRow.chunks.at(-1),text:"Stale second PDF"}]},{pages:docRow.pages===2?3:2},{version:2}]){
      await server.db.update(app.canvasDocumentTexts,second.id,change).wait({tier:"global"});
      const stale=await docs();
      await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,input),CanvasConflict);
      await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,tail),CanvasConflict);
      assert.deepEqual(await rows(),before);assert.deepEqual(await receipts(),initialReceipts);assert.deepEqual(await docs(),stale);
      await server.db.update(app.canvasDocumentTexts,second.id,{chunks:docRow.chunks,pages:docRow.pages,version:1}).wait({tier:"global"});
    }
    const entity=before.find(row=>row.id===second.id);
    await server.db.update(app.canvasEntities,second.id,{payload:{...entity.payload,label:{markdown:"Stale title.pdf"},version:2},version:2}).wait({tier:"global"});
    const staleEntities=await rows();
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,input),CanvasConflict);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,tail),CanvasConflict);
    assert.deepEqual(await rows(),staleEntities);assert.deepEqual(await receipts(),initialReceipts);assert.deepEqual(await docs(),pdfs);
    await server.db.update(app.canvasEntities,second.id,{payload:entity.payload,version:1}).wait({tier:"global"});
    const ack=await reconcileBoardAdoptionTail(server.db,tail);
    const after=await rows(),afterReceipts=await receipts();
    assert.equal(after.find(row=>row.id===ordinary).version,2);
    assert.deepEqual(after.filter(row=>row.id!==ordinary),before.filter(row=>row.id!==ordinary));
    assert.deepEqual(await docs(),pdfs);assert.equal(afterReceipts.length,initialReceipts.length+1);
    const fence={capturedSeq:ack.capturedSeq,snapshotHash:ack.snapshotHash};
    assert.deepEqual(await verifyAdoptedDocumentCapture(server.db,input,fence),{boardId,verified:true,documentCount:2});
    await server.db.insert(app.boardMembers,{boardId,userId:viewerId,role:"viewer"},{id:uid()}).wait({tier:"global"});
    for(const doc of documents){const hit=doc.chunks[1];assert.deepEqual(await searchCanvasDocuments(server.db,boardId,viewerId,{query:hit.text.split(" ")[1]}),{results:[{chunkId:doc.id+"#1",docId:doc.id,docTitle:doc.title,text:hit.text,page:hit.page,documentVersion:1,entityVersion:1}]})}
    await server.close();server=await open();
    assert.deepEqual(await adoptCapturedBoard(server.db,input),{...receipt,replayed:true});
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,tail),{...ack,replayed:true});
    assert.deepEqual(await rows(),after);assert.deepEqual(await docs(),pdfs);assert.deepEqual(await receipts(),afterReceipts);
    await server.db.delete(app.canvasDocumentTexts,second.id).wait({tier:"global"});
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,input,fence),CanvasConflict);
    const missing=await docs();assert.equal(missing.length,1);
    const later={...tail,previousCapturedSeq:6,previous:after.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:7,requestId:"later",entities:patch(ordinary,{content:{markdown:"Later body"}})};
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,later),CanvasConflict);
    assert.deepEqual(await rows(),after);assert.deepEqual(await docs(),missing);assert.deepEqual(await receipts(),afterReceipts);
    console.log("WAVE126_MULTI_PDF_SERVER_PASS",JSON.stringify({documents:2,staleSecondAtomic:true,missingSecondBlocked:true,exactReplay:true}));
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
