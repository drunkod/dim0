import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {adoptCapturedBoard,prepareBoardAdoptionSnapshot} from "../src/board-adoption.ts";
import {reconcileBoardAdoptionTail} from "../src/board-adoption-reconcile.ts";
import {CanvasConflict,CanvasInvalid,CanvasPermissionDenied,listCanvasEntities,updateCanvasEntity} from "../src/canvas-entity-service.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
const note=(boardId,id,patch={})=>({id,type:"note",version:1,graphUid:boardId,
  label:{markdown:id},content:{markdown:"before"},properties:{nodePosition:{type:"position",position:{x:2,y:3}}},style:{type:"rectangle"},...patch});
const fixture=count=>{
  const boardId=uid(),actorId=uid(),folderIds=[uid(),uid(),uid()],childIds=Array.from({length:count},uid);
  const entities=[...folderIds.map((id,i)=>note(boardId,id,{style:{type:"folder"},...(i?{parentId:folderIds[0]}:{})})),...childIds.map((id,i)=>note(boardId,id,{parentId:folderIds[i%2],content:{markdown:"before "+i}}))].map(payload=>({kind:"node",payload}));
  const initial={boardId,actorId,title:"Nested folder notes",requestId:"initial",capturedSeq:4,entities};
  const previous=entities.map(row=>({...row,version:1}));
  const desired=entities.map(row=>[childIds[0],childIds.at(-1)].includes(row.payload.id)?{...row,payload:{...row.payload,content:{markdown:"after "+row.payload.id}}}:row);
  return {boardId,actorId,folderIds,childIds,initial,previous,desired,command:{initial,previousCapturedSeq:4,previous,capturedSeq:6,requestId:"nested_folder_tail",entities:desired}};
};
const snapshot=async(db,boardId)=>Promise.all([app.canvasEntities,app.canvasBatchReceipts,app.boardAdoptionReceipts,app.canvasNoteRevisionHeads,app.canvasNoteRevisions].map(async table=>(await db.all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));

test("Wave85 outer and inner folder and empty inner sibling: two atomic edits, exact replay after reopen",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave85-adopt-many-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let instance=await open();
  const {boardId,actorId,folderIds,childIds,initial,desired,command}=fixture(4);
  try{
    const adopted=await adoptCapturedBoard(instance.db,initial);assert.equal(adopted.entityCount,7);
    const before=await listCanvasEntities(instance.db,boardId,actorId);
    assert.deepEqual(before.map(r=>r.id).sort(),[...folderIds,...childIds].sort());
    await assert.rejects(()=>reconcileBoardAdoptionTail(instance.db,{...command,initial:{...initial,actorId:uid()}}),CanvasPermissionDenied);
    const receipt=await reconcileBoardAdoptionTail(instance.db,command);assert.equal(receipt.replayed,false);
    const rows=await listCanvasEntities(instance.db,boardId,actorId);
    for(const old of before){
      const actual=rows.find(r=>r.id===old.id);
      if(![childIds[0],childIds.at(-1)].includes(old.id)){assert.deepEqual(actual,old);continue}
      const next=desired.find(r=>r.payload.id===old.id);
      assert.deepEqual(actual,{...old,version:2,updatedBy:actorId,payload:{...next.payload,version:2}});
      assert.equal(actual.payload.parentId,next.payload.parentId);
    }
    assert.deepEqual(folderIds.map(id=>rows.find(r=>r.id===id).version),[1,1,1]);
    assert.deepEqual(folderIds.map(id=>rows.find(r=>r.id===id).payload.parentId??null),[null,folderIds[0],folderIds[0]]);
    assert.deepEqual(childIds.map(id=>rows.find(r=>r.id===id).version),[2,1,1,2]);
    assert.equal(rows.find(r=>r.id===childIds[0]).payload.parentId,folderIds[0]);
    assert.equal(rows.find(r=>r.id===childIds.at(-1)).payload.parentId,folderIds[1]);
    const after=await snapshot(instance.db,boardId);
    assert.equal(after[1].length,1);assert.equal(after[3].length,2);
    await instance.close();instance=await open();
    assert.deepEqual(await adoptCapturedBoard(instance.db,initial),{...adopted,replayed:true});
    assert.deepEqual(await reconcileBoardAdoptionTail(instance.db,command),{...receipt,replayed:true});
    assert.deepEqual(await listCanvasEntities(instance.db,boardId,actorId),rows);
    assert.deepEqual(await snapshot(instance.db,boardId),after);
    console.log("WAVE85_NESTED_FOLDER_REPLAY_PASS",JSON.stringify({count:4,versions:childIds.map(id=>rows.find(r=>r.id===id).version),parentVersions:folderIds.map(id=>rows.find(r=>r.id===id).version),exactReceipt:true,originalIds:true}));
  }finally{await instance.close();await rm(path,{recursive:true,force:true})}
});
test("Wave85 stale child in inner folder refuses whole batch, no earlier sibling write or receipt",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave85-adopt-stale-"));
  const instance=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const {boardId,actorId,folderIds,childIds,initial,desired,command}=fixture(4);
  try{
    await adoptCapturedBoard(instance.db,initial);
    const old=await listCanvasEntities(instance.db,boardId,actorId);
    const change=(id,patch)=>desired.map(r=>r.payload.id===id?{...r,payload:{...r.payload,...patch}}:r);
    const last=childIds.at(-1);
    for(const bad of [change(last,{parentId:null}),change(last,{parentId:folderIds[0]}),change(folderIds[0],{label:{markdown:"changed folder"}}),change(folderIds[1],{parentId:null}),change(folderIds[0],{parentId:folderIds[1]}),change(folderIds[1],{parentId:uid()}),[...desired.slice(0,-1),desired[1]]]){
      const before=await snapshot(instance.db,boardId);
      await assert.rejects(()=>reconcileBoardAdoptionTail(instance.db,{...command,entities:bad}),CanvasInvalid);
      assert.deepEqual(await snapshot(instance.db,boardId),before);
    }
    const canonical=old.find(r=>r.id===last);
    await updateCanvasEntity(instance.db,{boardId,actorId,id:last,expectedVersion:1,payload:{...canonical.payload,content:{markdown:"Independent late edit"}}});
    const before=await snapshot(instance.db,boardId);
    await assert.rejects(()=>reconcileBoardAdoptionTail(instance.db,command),CanvasConflict);
    assert.deepEqual(await snapshot(instance.db,boardId),before);
    const rows=await listCanvasEntities(instance.db,boardId,actorId);
    for(const row of old.filter(r=>r.id!==last))assert.deepEqual(rows.find(r=>r.id===row.id),row);
    assert.equal(rows.find(r=>r.id===last).version,2);
    assert.equal(rows.find(r=>r.id===last).payload.content.markdown,"Independent late edit");
    assert.equal(before[1].length,0);
    console.log("WAVE85_STALE_INNER_FOLDER_PASS",JSON.stringify({earlierChildVersion:rows.find(r=>r.id===childIds[0]).version,lateChildVersion:2,partialWrites:0,tailReceipts:0}));
  }finally{await instance.close();await rm(path,{recursive:true,force:true})}
});
test("Wave85 server retains 500-row and exact 2 MiB snapshot bounds",()=>{
  const {initial}=fixture(497),entities=initial.entities;
  assert.equal(prepareBoardAdoptionSnapshot(initial).entities.length,500);
  assert.throws(()=>prepareBoardAdoptionSnapshot(fixture(498).initial),CanvasInvalid);
  let remaining=2*1024*1024-Buffer.byteLength(JSON.stringify(entities));
  for(const row of entities.slice(3)){
    const content=row.payload.content,count=Math.min(16000-content.markdown.length,remaining);
    content.markdown+="x".repeat(count);remaining-=count;if(!remaining)break;
  }
  assert.equal(remaining,0);assert.equal(Buffer.byteLength(JSON.stringify(entities)),2*1024*1024);
  assert.equal(prepareBoardAdoptionSnapshot(initial).entities.length,500);
  entities.at(-1).payload.content.markdown+="x";
  assert.throws(()=>prepareBoardAdoptionSnapshot(initial),CanvasInvalid);
});

test("Wave85 stale inner folder refuses all body edits and new receipts",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave85-folder-stale-"));
  const instance=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const {boardId,actorId,folderIds,childIds,initial,command}=fixture(4);
  try{
    await adoptCapturedBoard(instance.db,initial);
    const old=await listCanvasEntities(instance.db,boardId,actorId);
    const inner=old.find(r=>r.id===folderIds[1]);
    await updateCanvasEntity(instance.db,{boardId,actorId,id:inner.id,expectedVersion:1,payload:{...inner.payload,label:{markdown:"New inner title"}}});
    const before=await snapshot(instance.db,boardId);
    await assert.rejects(()=>reconcileBoardAdoptionTail(instance.db,command),CanvasConflict);
    assert.deepEqual(await snapshot(instance.db,boardId),before);
    const rows=await listCanvasEntities(instance.db,boardId,actorId);
    for(const id of childIds)assert.deepEqual(rows.find(r=>r.id===id),old.find(r=>r.id===id));
    assert.equal(before[1].length,0);
  }finally{await instance.close();await rm(path,{recursive:true,force:true})}
});
