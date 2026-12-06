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
import {fixture,inventory} from "./helpers/wave131-sheet-tree-fixture.mjs";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;

for(const stale of ["untouched-version","untouched-parent","untouched-deleted","untouched-content-same-version","edited-version","root-version","branch-version","branch-parent","branch-deleted","leaf-parent","extra-participant"])test("Wave131 stale canonical "+stale+" rejects atomically",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave131-stale-"));
  const server=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const {boardId,actorId,root,middle,branch,leaf,initial,command}=fixture();
  try{
    await adoptCapturedBoard(server.db,initial);
    const other=uid();
    if(stale.endsWith("-version")&&stale!=="untouched-content-same-version"){
      await patchCanvasMarkdown(server.db,{boardId,actorId,id:stale==="root-version"?root:stale==="edited-version"?leaf:stale==="branch-version"?branch:middle,expectedVersion:1,requestId:"peer-change",patch:{content_markdown:"Peer changed body"}});
    }else if(stale.endsWith("-parent")||stale==="untouched-content-same-version"){
      const row=await server.db.one(app.canvasEntities.where({id:jazzCanvasStorageId(stale==="branch-parent"?branch:stale==="leaf-parent"?leaf:middle)}));
      const payload=stale.endsWith("-parent")?{...row.payload,sheetParentId:stale==="leaf-parent"?root:leaf}:{...row.payload,content:{markdown:"Peer at same version",language:"plain"}};
      await server.db.update(app.canvasEntities,row.id,{payload}).wait({tier:"global"});
    }else if(stale.endsWith("-deleted")){
      await server.db.update(app.canvasEntities,jazzCanvasStorageId(stale==="branch-deleted"?branch:middle),{deleted:true}).wait({tier:"global"});
    }else{
      const payload={id:other,graphUid:boardId,type:"note",version:1,style:{type:"sheet"},sheetParentId:root,content:{markdown:"New participant"}};
      await server.db.insert(app.canvasEntities,{boardId,kind:"node",payload,version:1,updatedBy:actorId},{id:other}).wait({tier:"global"});
    }
    const before=await inventory(server.db,boardId);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,command),CanvasConflict);
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,initial),CanvasConflict);
    assert.deepEqual(await inventory(server.db,boardId),before);
    assert.equal(before[1].length,0);
    console.log("WAVE131_STALE_TREE_PASS",stale);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
