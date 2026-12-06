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
import {fixture,inventory} from "./helpers/wave136-nested-linked-fixture.mjs";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;

for(const stale of ["edited-version","root-version","third-version","folder-version","connector-version","second-version","second-style","outer-version","outer-deleted","inner-parent","note-parent","second-parent"])test("Wave136 nested two-note tail stale canonical "+stale+" rejects atomically",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave136-stale-"));
  const server=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const {boardId,actorId,outer,folder,root,middle,leaf,third,secondLink,initial,command}=fixture();
  try{
    await adoptCapturedBoard(server.db,initial);
    const other=uid();
    if(stale==="edited-version"||stale==="root-version"||stale==="third-version"){
      await patchCanvasMarkdown(server.db,{boardId,actorId,id:stale==="root-version"?root:stale==="third-version"?third:leaf,expectedVersion:1,requestId:"peer-change",patch:{content_markdown:"Peer changed body"}});
    }else if(stale.startsWith("outer-")||stale==="inner-parent"||stale==="note-parent"){
      const row=await server.db.one(app.canvasEntities.where({id:jazzCanvasStorageId(stale.startsWith("outer-")?outer:stale==="inner-parent"?folder:root)}));
      const patch=stale==="outer-version"?{version:2,payload:{...row.payload,version:2}}:
        stale==="outer-deleted"?{deleted:true}:{payload:{...row.payload,parentId:stale==="inner-parent"?null:outer}};
      await server.db.update(app.canvasEntities,row.id,patch).wait({tier:"global"});
    }else if(stale.startsWith("folder-")||stale==="third-parent"){
      const row=await server.db.one(app.canvasEntities.where({id:jazzCanvasStorageId(stale==="note-parent"?root:stale==="third-parent"?third:folder)}));
      const patch=stale==="folder-version"?{version:2,payload:{...row.payload,version:2}}:
        stale==="folder-deleted"?{deleted:true}:
        stale==="folder-label"?{payload:{...row.payload,label:{markdown:"Independent folder rename"}}}:
        {payload:{...row.payload,parentId:stale.endsWith("note-parent")||stale==="third-parent"?null:root}};
      await server.db.update(app.canvasEntities,row.id,patch).wait({tier:"global"});
    }else if(stale.startsWith("connector-")||stale.startsWith("second-")){
      const row=await server.db.one(app.canvasEntities.where({id:jazzCanvasStorageId(stale.startsWith("second-")?secondLink:middle)}));
      const change=stale.split("-")[1];
      const patch=change==="version"?{version:2,payload:{...row.payload,version:2}}:
        change==="deleted"?{deleted:true}:
        change==="endpoint"?{payload:{...row.payload,source:leaf,target:root}}:
        change==="parent"?{payload:{...row.payload,parentId:other}}:
        {payload:{...row.payload,style:{...row.payload.style,strokeColor:"#112233"}}};
      await server.db.update(app.canvasEntities,row.id,patch).wait({tier:"global"});
    }else{
      const payload={id:other,graphUid:boardId,type:"note",version:1,style:{type:"sheet"},content:{markdown:"New participant"}};
      await server.db.insert(app.canvasEntities,{boardId,kind:"node",payload,version:1,updatedBy:actorId},{id:other}).wait({tier:"global"});
    }
    const before=await inventory(server.db,boardId);
    const entities=command.entities.map(row=>row.payload.id===root?{...row,payload:{...row.payload,content:{markdown:"Second edit",language:"plain"}}}:row);
    // Both body edits are valid on the frozen baseline. The conflict is
    // caused only by the actual stale canonical row, not admission.
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,entities}),CanvasConflict);
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,initial),CanvasConflict);
    assert.deepEqual(await inventory(server.db,boardId),before);
    assert.equal(before[1].length,0);
    console.log("WAVE136_STALE_NESTED_LINKED_PASS",stale);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
