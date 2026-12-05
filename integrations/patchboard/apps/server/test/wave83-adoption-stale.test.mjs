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

test("Wave83 stale final child refuses whole batch, no earlier sibling write or receipt",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave83-adopt-stale-"));
  const instance=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const {boardId,actorId,folderId,childIds,initial,desired,command}=fixture(4);
  try{
    await adoptCapturedBoard(instance.db,initial);
    const old=await listCanvasEntities(instance.db,boardId,actorId);
    const change=(id,patch)=>desired.map(r=>r.payload.id===id?{...r,payload:{...r.payload,...patch}}:r);
    const last=childIds.at(-1);
    for(const bad of [change(last,{parentId:null}),change(folderId,{label:{markdown:"changed folder"}}),[...desired.slice(0,-1),desired[1]]]){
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
    console.log("WAVE83_STALE_LAST_CHILD_PASS",JSON.stringify({earlierChildVersion:rows.find(r=>r.id===childIds[0]).version,lateChildVersion:2,partialWrites:0,tailReceipts:0}));
  }finally{await instance.close();await rm(path,{recursive:true,force:true})}
});
