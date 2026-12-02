import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { createTypedCanvasNote } from "../src/canvas-note-create.ts";
import { getSharedAppletState, saveSharedAppletState, getSharedMiniAppState, saveSharedMiniAppState } from "../src/applet-state-service.ts";
import { CanvasConflict, CanvasPermissionDenied, CanvasInvalid, getCanvasEntity, deleteCanvasEntity, createCanvasEntity, jazzCanvasStorageId } from "../src/canvas-entity-service.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;

test("mini-app state is scoped, versioned and persists through Jazz restart",async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-mini-app-state-"));
  const boardId=randomUUID(),owner=randomUUID(),editor=randomUUID(),viewer=randomUUID(),outsider=randomUUID(),noteId=randomUUID();
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  try{
    const db=server.db;
    await db.insert(app.boards,{title:"Mini-app",ownerId:owner},{id:boardId}).wait({tier:"global"});
    for(const [userId,role] of [[editor,"editor"],[viewer,"viewer"]])
      await db.insert(app.boardMembers,{boardId,userId,role}).wait({tier:"global"});
    const template=await createTypedCanvasNote(db,boardId,owner,{id:randomUUID(),title:"Fixture template",note_type:"sheet",markdown:"",x:0,y:0});
    const created=await createCanvasEntity(db,{boardId,actorId:owner,kind:"node",payload:{...template.payload,id:noteId,label:{markdown:"Widget"},content:{markdown:"<MiniApp />"},style:{...template.payload.style,type:"mini-app"}}});
    assert.equal(created.payload.style.type,"mini-app");
    await assert.rejects(()=>saveSharedMiniAppState(db,{boardId,actorId:owner,noteId,expectedVersion:0,value:NaN}),CanvasInvalid);
    await assert.rejects(()=>saveSharedMiniAppState(db,{boardId,actorId:owner,noteId,expectedVersion:0,value:"x".repeat(16_385)}),CanvasInvalid);
    const before=await getCanvasEntity(db,boardId,viewer,noteId);
    assert.equal((await getSharedMiniAppState(db,boardId,viewer,noteId)).version,0);
    assert.deepEqual(await getCanvasEntity(db,boardId,viewer,noteId),before);
    await assert.rejects(()=>getSharedAppletState(db,boardId,viewer,noteId),CanvasInvalid);
    await assert.rejects(()=>saveSharedAppletState(db,{boardId,actorId:owner,noteId,expectedVersion:0,value:{ok:true}}),CanvasInvalid);
    await assert.rejects(()=>saveSharedMiniAppState(db,{boardId,actorId:viewer,noteId,expectedVersion:0,value:null}),CanvasPermissionDenied);
    const first=await saveSharedMiniAppState(db,{boardId,actorId:editor,noteId,expectedVersion:0,value:null});
    assert.deepEqual(first,{board_id:boardId,note_id:noteId,version:1,value:null});
    await assert.rejects(()=>saveSharedMiniAppState(db,{boardId,actorId:outsider,noteId,expectedVersion:1,value:1}),CanvasPermissionDenied);
    await assert.rejects(()=>saveSharedMiniAppState(db,{boardId,actorId:owner,noteId,expectedVersion:0,value:1}),CanvasConflict);
    assert.deepEqual(await getSharedMiniAppState(db,boardId,viewer,noteId),first);
    await assert.rejects(()=>saveSharedAppletState(db,{boardId,actorId:owner,noteId,expectedVersion:1,value:{ok:true}}),CanvasInvalid);
    const appletId=randomUUID();
    await createTypedCanvasNote(db,boardId,owner,{id:appletId,title:"Applet",note_type:"applet",markdown:"<Widget><div>Fixture</div></Widget>",x:0,y:0});
    await assert.rejects(()=>getSharedMiniAppState(db,boardId,viewer,appletId),CanvasInvalid);
    const entity=await getCanvasEntity(db,boardId,owner,noteId);
    await server.close();
    server=await open();
    assert.deepEqual(await getSharedMiniAppState(server.db,boardId,viewer,noteId),first);
    assert.deepEqual(await getCanvasEntity(server.db,boardId,owner,noteId),entity);
    await deleteCanvasEntity(server.db,{boardId,actorId:owner,id:noteId,expectedVersion:entity.version});
    await assert.rejects(()=>getSharedMiniAppState(server.db,boardId,viewer,noteId),CanvasPermissionDenied);
    assert.equal(await server.db.one(app.appletStates.where({id:jazzCanvasStorageId(noteId)})),null);
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});
