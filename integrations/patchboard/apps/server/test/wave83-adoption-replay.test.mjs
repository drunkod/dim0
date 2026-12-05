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
  const boardId=uid(),actorId=uid(),folderId=uid(),childIds=Array.from({length:count},uid);
  const entities=[note(boardId,folderId,{style:{type:"folder"}}),...childIds.map((id,i)=>note(boardId,id,{parentId:folderId,content:{markdown:"before "+i}}))].map(payload=>({kind:"node",payload}));
  const initial={boardId,actorId,title:"Many children",requestId:"initial",capturedSeq:4,entities};
  const previous=entities.map(row=>({...row,version:1}));
  const desired=entities.map(row=>[childIds[0],childIds.at(-1)].includes(row.payload.id)?{...row,payload:{...row.payload,content:{markdown:"after "+row.payload.id}}}:row);
  return {boardId,actorId,folderId,childIds,initial,previous,desired,command:{initial,previousCapturedSeq:4,previous,capturedSeq:6,requestId:"many_child_tail",entities:desired}};
};
const snapshot=async(db,boardId)=>Promise.all([app.canvasEntities,app.canvasBatchReceipts,app.boardAdoptionReceipts,app.canvasNoteRevisionHeads,app.canvasNoteRevisions].map(async table=>(await db.all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));

test("Wave83 five ordinary children: two atomic edits, exact replay after reopen",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave83-adopt-many-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let instance=await open();
  const {boardId,actorId,folderId,childIds,initial,desired,command}=fixture(5);
  try{
    const adopted=await adoptCapturedBoard(instance.db,initial);assert.equal(adopted.entityCount,6);
    const before=await listCanvasEntities(instance.db,boardId,actorId);
    assert.deepEqual(before.map(r=>r.id).sort(),[folderId,...childIds].sort());
    await assert.rejects(()=>reconcileBoardAdoptionTail(instance.db,{...command,initial:{...initial,actorId:uid()}}),CanvasPermissionDenied);
    const receipt=await reconcileBoardAdoptionTail(instance.db,command);assert.equal(receipt.replayed,false);
    const rows=await listCanvasEntities(instance.db,boardId,actorId);
    for(const old of before){
      const actual=rows.find(r=>r.id===old.id);
      if(![childIds[0],childIds.at(-1)].includes(old.id)){assert.deepEqual(actual,old);continue}
      const next=desired.find(r=>r.payload.id===old.id);
      assert.deepEqual(actual,{...old,version:2,updatedBy:actorId,payload:{...next.payload,version:2}});
      assert.equal(actual.payload.parentId,folderId);
    }
    const after=await snapshot(instance.db,boardId);
    assert.equal(after[1].length,1);assert.equal(after[3].length,2);
    await instance.close();instance=await open();
    assert.deepEqual(await adoptCapturedBoard(instance.db,initial),{...adopted,replayed:true});
    assert.deepEqual(await reconcileBoardAdoptionTail(instance.db,command),{...receipt,replayed:true});
    assert.deepEqual(await listCanvasEntities(instance.db,boardId,actorId),rows);
    assert.deepEqual(await snapshot(instance.db,boardId),after);
    console.log("WAVE83_MANY_CHILD_REPLAY_PASS",JSON.stringify({count:5,versions:childIds.map(id=>rows.find(r=>r.id===id).version),parentVersion:rows.find(r=>r.id===folderId).version,exactReceipt:true,originalIds:true}));
  }finally{await instance.close();await rm(path,{recursive:true,force:true})}
});
test("Wave83 server retains 500-row and exact 2 MiB snapshot bounds",()=>{
  const {initial}=fixture(499),entities=initial.entities;
  assert.equal(prepareBoardAdoptionSnapshot(initial).entities.length,500);
  assert.throws(()=>prepareBoardAdoptionSnapshot(fixture(500).initial),CanvasInvalid);
  let remaining=2*1024*1024-Buffer.byteLength(JSON.stringify(entities));
  for(const row of entities.slice(1)){
    const content=row.payload.content,count=Math.min(16000-content.markdown.length,remaining);
    content.markdown+="x".repeat(count);remaining-=count;if(!remaining)break;
  }
  assert.equal(remaining,0);assert.equal(Buffer.byteLength(JSON.stringify(entities)),2*1024*1024);
  assert.equal(prepareBoardAdoptionSnapshot(initial).entities.length,500);
  entities.at(-1).payload.content.markdown+="x";
  assert.throws(()=>prepareBoardAdoptionSnapshot(initial),CanvasInvalid);
});
