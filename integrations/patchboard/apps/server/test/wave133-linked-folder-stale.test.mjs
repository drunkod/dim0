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
import {fixture,inventory} from "./helpers/wave133-linked-folder-fixture.mjs";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;

for(const stale of ["connector-version","connector-endpoint","connector-deleted","connector-style","connector-parent","folder-version","folder-label","folder-deleted","folder-parent","note-parent","edited-version","root-version","extra-participant"])test("Wave133 stale canonical "+stale+" rejects atomically",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave133-stale-"));
  const server=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const {boardId,actorId,folder,root,middle,leaf,initial,command}=fixture();
  try{
    await adoptCapturedBoard(server.db,initial);
    const other=uid();
    if(stale==="edited-version"||stale==="root-version"){
      await patchCanvasMarkdown(server.db,{boardId,actorId,id:stale==="root-version"?root:leaf,expectedVersion:1,requestId:"peer-change",patch:{content_markdown:"Peer changed body"}});
    }else if(stale.startsWith("folder-")||stale==="note-parent"){
      const row=await server.db.one(app.canvasEntities.where({id:jazzCanvasStorageId(stale==="note-parent"?root:folder)}));
      const patch=stale==="folder-version"?{version:2,payload:{...row.payload,version:2}}:
        stale==="folder-deleted"?{deleted:true}:
        stale==="folder-label"?{payload:{...row.payload,label:{markdown:"Independent folder rename"}}}:
        {payload:{...row.payload,parentId:stale==="note-parent"?null:root}};
      await server.db.update(app.canvasEntities,row.id,patch).wait({tier:"global"});
    }else if(stale.startsWith("connector-")){
      const row=await server.db.one(app.canvasEntities.where({id:jazzCanvasStorageId(middle)}));
      const patch=stale==="connector-version"?{version:2,payload:{...row.payload,version:2}}:
        stale==="connector-deleted"?{deleted:true}:
        stale==="connector-endpoint"?{payload:{...row.payload,source:leaf,target:root}}:
        stale==="connector-parent"?{payload:{...row.payload,parentId:other}}:
        {payload:{...row.payload,style:{...row.payload.style,strokeColor:"#112233"}}};
      await server.db.update(app.canvasEntities,row.id,patch).wait({tier:"global"});
    }else{
      const payload={id:other,graphUid:boardId,type:"note",version:1,style:{type:"sheet"},content:{markdown:"New participant"}};
      await server.db.insert(app.canvasEntities,{boardId,kind:"node",payload,version:1,updatedBy:actorId},{id:other}).wait({tier:"global"});
    }
    const before=await inventory(server.db,boardId);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,command),CanvasConflict);
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,initial),CanvasConflict);
    assert.deepEqual(await inventory(server.db,boardId),before);
    assert.equal(before[1].length,0);
    console.log("WAVE133_STALE_LINKED_FOLDER_PASS",stale);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
