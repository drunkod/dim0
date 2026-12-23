import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { createTypedCanvasNote } from "../src/canvas-note-create.ts";
import { jazzCanvasStorageId } from "../src/canvas-entity-service.ts";
import { discoverCurrentCanonicalPageLifetime } from "../src/community-view/personal-page-binding.ts";
import { createPersonalPageLifetimeBirth } from "../src/community-view/personal-page-lifetime-birth.ts";

test("first canonical Page and its lifetime are born together through the native Board mutation", async t => {
  const temp=await mkdtemp(join(tmpdir(),"dim0-private-page-birth-"));
  const appDir=process.env.JAZZ_APP_DIR;
  process.env.JAZZ_APP_DIR=fileURLToPath(new URL("../../../packages/jazz-schema/",import.meta.url));
  let jazz;
  t.after(async()=>{
    await jazz?.close();
    if(appDir===undefined)delete process.env.JAZZ_APP_DIR;
    else process.env.JAZZ_APP_DIR=appDir;
    await rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:250});
  });
  jazz=await createJazz({app,permissions:privatePermissions,store:sqlite({path:temp}),authenticate:()=>null}).ready();
  const db=jazz.db, owner=randomUUID(), viewer=randomUUID(), editor=randomUUID();
  const bind=(accountId,boardId)=>({accountId,boardId,layerId:null});
  const birth=createPersonalPageLifetimeBirth(db,{enabled:true});
  assert.ok(birth);
  assert.equal(createPersonalPageLifetimeBirth(db),undefined);
  assert.equal(createPersonalPageLifetimeBirth(db,{enabled:false}),undefined);
  async function seed(){
    const boardId=randomUUID(), card=randomUUID();
    await db.insert(app.boards,{title:"Disposable Page",ownerId:owner,visibility:"private"},{id:boardId}).wait({tier:"global"});
    for(const [userId,role] of [[viewer,"viewer"],[editor,"editor"]])
      await db.insert(app.boardMembers,{boardId,userId,role},{id:randomUUID()}).wait({tier:"global"});
    await createTypedCanvasNote(db,boardId,owner,{id:card,title:"Existing card",x:0,y:0,note_type:"text",markdown:"example"});
    const body=JSON.stringify({blocks:[{blockId:"one",entityId:card,fields:["title"]}]});
    return {boardId,body};
  }
  const lives=boardId=>db.all(app.pageConfigLifetimes.where({boardId}));
  const canvas=boardId=>db.all(app.canvasEntities.where({boardId,deleted:false}));
  await t.test("Editor creates one canonical lifetime, which remains stable after duplicate create",async()=>{
    const {boardId,body}=await seed();
    assert.deepEqual(await lives(boardId),[]);
    const successful=await birth(bind(editor,boardId),body);
    assert.equal((await canvas(boardId)).length,2);
    assert.deepEqual((await lives(boardId)).map(row=>[row.configEntityId,row.lifetimeId,row.active]),
      [[jazzCanvasStorageId(successful.pageId),successful.lifetimeId,true]]);
    const verified=await db.serializableTransaction(tx=>discoverCurrentCanonicalPageLifetime(tx,bind(viewer,boardId)));
    assert.equal(verified.value.pageId,successful.pageId);
    assert.equal(verified.value.lifetimeId,successful.lifetimeId);
    await assert.rejects(birth(bind(editor,boardId),body));
    assert.deepEqual((await lives(boardId)).map(row=>row.lifetimeId),[successful.lifetimeId]);
  });
  await t.test("Viewer and invalid configuration leave neither Page nor sidecar",async()=>{
    const {boardId,body}=await seed();
    await assert.rejects(birth(bind(viewer,boardId),body));
    await assert.rejects(birth(bind(owner,boardId),JSON.stringify({blocks:[{blockId:"other",entityId:randomUUID(),fields:["title"]}]})));
    assert.equal((await canvas(boardId)).length,1);
    assert.deepEqual(await lives(boardId),[]);
  });
});
