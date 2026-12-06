import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {adoptCapturedBoard} from "../src/board-adoption.ts";
import {reconcileBoardAdoptionTail,verifyAdoptedDocumentCapture} from "../src/board-adoption-reconcile.ts";
import {CanvasConflict,CanvasInvalid,CanvasPermissionDenied,listCanvasEntities,jazzCanvasStorageId} from "../src/canvas-entity-service.ts";
import {patchCanvasMarkdown} from "../src/canvas-versioned-patch.ts";
import {sheetSubpageAdoptionTailIds} from "@patchboard/jazz-schema/canvas-adoption-nested-tail";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
const fixture=()=>{
  const boardId=uid(),actorId=uid(),root=uid().replace(/-/g,""),middle=uid().replace(/-/g,""),leaf=uid().replace(/-/g,"");
  const payload=(id,patch)=>({id,graphUid:boardId,type:"note",version:7,style:{type:"sheet",groupIds:[]},label:{markdown:id,color:"#abcdef"},
    content:{markdown:"Original body",language:"plain"},properties:{nodePosition:{type:"position",position:{x:1,y:2}}},...patch});
  const entities=[{kind:"node",payload:payload(leaf,{sheetParentId:middle})},{kind:"node",payload:payload(root,{content:{markdown:"Root\n\n:::page "+middle+"\nChild\n:::"}})},{kind:"node",payload:payload(middle,{sheetParentId:root,content:{markdown:"Middle\n\n:::page "+leaf+"\nLeaf\n:::"}})}];
  const initial={boardId,actorId,title:"One local nested Sheet leaf",requestId:"initial",capturedSeq:4,entities};
  const previous=entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}));
  const change=(id,patch)=>entities.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row);
  const desired=change(leaf,{content:{markdown:"Saved while held",language:"plain"}});
  return {boardId,actorId,root,middle,leaf,initial,previous,entities,desired,change,command:{initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"tail",entities:desired}};
};
const inventory=async(db,boardId)=>Promise.all([app.canvasEntities,app.canvasBatchReceipts,app.boardAdoptionReceipts,app.canvasNoteRevisionHeads,app.canvasNoteRevisions].map(async table=>(await db.all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));
test("Wave129 asset-free root Sheet, subpage and leaf: unchanged verifier, body-only tail and immutable replay",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave129-subpage-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const {boardId,actorId,root,middle,leaf,initial,previous,entities,desired,change,command}=fixture();
  const verify=tail=>verifyAdoptedDocumentCapture(server.db,initial,tail);
  const current=()=>listCanvasEntities(server.db,boardId,actorId);
  try{
    assert.deepEqual(sheetSubpageAdoptionTailIds(entities,previous,entities,boardId),[]);
    assert.deepEqual(sheetSubpageAdoptionTailIds(entities,previous,desired,boardId),[leaf]);
    const initialReceipt=await adoptCapturedBoard(server.db,initial);
    assert.deepEqual(initialReceipt,{boardId,adopted:true,replayed:false,capturedSeq:4,entityCount:3});
    const original=await current(),before=await inventory(server.db,boardId);
    assert.deepEqual(await verify(),{boardId,verified:true,documentCount:0});
    const viewer=uid();await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"},{id:uid()}).wait({tier:"global"});
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,{...initial,actorId:viewer}),CanvasPermissionDenied);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,initial:{...initial,actorId:viewer}}),CanvasPermissionDenied);
    for(const invalid of [change(root,{content:{markdown:"Edited root"}}),change(middle,{content:{markdown:"Edited middle"}}),
      change(middle,{label:{markdown:"Changed middle title"}}),change(middle,{sheetParentId:leaf}),change(leaf,{sheetParentId:root}),
      change(leaf,{sheetParentId:leaf}),change(leaf,{parentId:null}),
      change(leaf,{label:{markdown:"Renamed"}}),change(leaf,{content:{markdown:"Edited",language:"other"}}),
      change(leaf,{content:{markdown:":::page "+uid(),language:"plain"}}),change(leaf,{content:{markdown:"blob:asset",language:"plain"}}),
      [...desired,{kind:"node",payload:{...desired[0].payload,id:uid()}}],desired.slice(0,1)]){
      await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,entities:invalid}),CanvasInvalid);
      assert.deepEqual(await inventory(server.db,boardId),before);
    }
    const receiptRow=await server.db.one(app.boardAdoptionReceipts.where({id:boardId}));
    await server.db.update(app.boardAdoptionReceipts,boardId,{entityCount:2}).wait({tier:"global"});
    const badCount=await inventory(server.db,boardId);
    await assert.rejects(()=>verify(),CanvasConflict);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,command),CanvasConflict);
    assert.deepEqual(await inventory(server.db,boardId),badCount);
    await server.db.update(app.boardAdoptionReceipts,boardId,{entityCount:receiptRow.entityCount}).wait({tier:"global"});
    assert.deepEqual(await inventory(server.db,boardId),before);
    const ack=await reconcileBoardAdoptionTail(server.db,command);
    assert.equal(ack.replayed,false);
    const fence={capturedSeq:ack.capturedSeq,snapshotHash:ack.snapshotHash};
    const after=await current(),committed=await inventory(server.db,boardId);
    for(const id of [root,middle])assert.deepEqual(after.find(r=>r.id===id),original.find(r=>r.id===id));
    assert.equal(after.find(r=>r.id===middle).payload.sheetParentId,root);
    assert.equal(after.find(r=>r.id===leaf).payload.sheetParentId,middle);
    assert.deepEqual(after.find(r=>r.id===leaf),{...original.find(r=>r.id===leaf),version:2,payload:{...desired[0].payload,version:2}});
    assert.equal(committed[1].length,before[1].length+1);
    assert.deepEqual(await verify(fence),{boardId,verified:true,documentCount:0});
    await assert.rejects(()=>verify(),CanvasConflict);
    await assert.rejects(()=>verify({...fence,snapshotHash:"0".repeat(64)}),CanvasConflict);
    await assert.rejects(()=>verify({...fence,capturedSeq:6}),CanvasConflict);
    await server.close();server=await open();
    assert.deepEqual(await adoptCapturedBoard(server.db,initial),{...initialReceipt,replayed:true});
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,command),{...ack,replayed:true});
    assert.deepEqual(await verify(fence),{boardId,verified:true,documentCount:0});
    assert.deepEqual(await current(),after);
    assert.deepEqual(await inventory(server.db,boardId),committed);
    assert.deepEqual(await listCanvasEntities(server.db,boardId,viewer),after);
    // A sequence-only acknowledgement is still receipt-bound; only the newest
    // tail may authorize a registry cutover.
    const seqOnly={...command,previousCapturedSeq:5,previous:after.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:6,requestId:"seq-only"};
    const next=await reconcileBoardAdoptionTail(server.db,seqOnly);
    assert.equal(next.snapshotHash,ack.snapshotHash);assert.deepEqual(await current(),after);
    await assert.rejects(()=>verify(fence),CanvasConflict);
    assert.deepEqual(await verify({capturedSeq:6,snapshotHash:next.snapshotHash}),{boardId,verified:true,documentCount:0});
    // Peer changes after successful adoption do not rewrite historical receipts.
    await patchCanvasMarkdown(server.db,{boardId,actorId,id:root,expectedVersion:1,requestId:"later-parent",patch:{label_markdown:"Later root"}});
    const changed=await inventory(server.db,boardId);
    await assert.rejects(()=>verify({capturedSeq:6,snapshotHash:next.snapshotHash}),CanvasConflict);
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,command),{...ack,replayed:true});
    assert.deepEqual(await inventory(server.db,boardId),changed);
    console.log("WAVE129_SHEET_SUBPAGE_REPLAY_PASS",JSON.stringify({rootVersion:1,middleVersion:1,leafVersion:2,exactReplay:true,receiptBoundVerifier:true}));
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
for(const stale of ["root","middle","leaf","middle-parent","leaf-parent","fourth-participant","missing-middle"])test("Wave129 stale canonical "+stale+" rejects with no partial writes",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave129-stale-"));
  const server=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const {boardId,actorId,root,middle,leaf,initial,command}=fixture();
  try{
    await adoptCapturedBoard(server.db,initial);
    const other=uid();
    if(stale==="root"||stale==="middle"||stale==="leaf"){
      await patchCanvasMarkdown(server.db,{boardId,actorId,id:stale==="root"?root:stale==="middle"?middle:leaf,expectedVersion:1,requestId:"peer-change",patch:{content_markdown:"Peer changed body"}});
    }else if(stale==="middle-parent"||stale==="leaf-parent"){
      const row=await server.db.one(app.canvasEntities.where({id:jazzCanvasStorageId(stale==="middle-parent"?middle:leaf)}));
      // Deliberate persisted corruption models a different relationship at the
      // same leaf version; exact baseline comparison must refuse it.
      await server.db.update(app.canvasEntities,row.id,{payload:{...row.payload,sheetParentId:other}}).wait({tier:"global"});
    }else if(stale==="missing-middle"){
      await server.db.update(app.canvasEntities,jazzCanvasStorageId(middle),{deleted:true}).wait({tier:"global"});
    }else{
      const payload={id:other,graphUid:boardId,type:"note",version:1,style:{type:"sheet"},sheetParentId:root,content:{markdown:"New participant"}};
      await server.db.insert(app.canvasEntities,{boardId,kind:"node",payload,version:1,updatedBy:actorId},{id:other}).wait({tier:"global"});
    }
    const before=await inventory(server.db,boardId);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,command),CanvasConflict);
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,initial),CanvasConflict);
    assert.deepEqual(await inventory(server.db,boardId),before);
    assert.equal(before[1].length,0);
    console.log("WAVE129_STALE_SUBPAGE_PASS",stale);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
