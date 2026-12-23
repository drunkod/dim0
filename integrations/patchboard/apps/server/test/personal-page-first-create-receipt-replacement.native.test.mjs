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
import { createCanvasFolder, createTypedCanvasNote } from "../src/canvas-note-create.ts";
import { moveCanvasEntities } from "../src/canvas-reparent.ts";
import { deleteCanvasEntity } from "../src/canvas-entity-service.ts";
import { createJazzPageLifetimeRetirementStore } from "../src/page-lifetime-retirement.ts";
import { discoverCurrentCanonicalPageLifetime } from "../src/community-view/personal-page-binding.ts";
import {
  createPersonalPageFirstCreateReceiptReader, createPersonalPageLifetimeBirthWithReceipt,
} from "../src/community-view/personal-page-lifetime-birth.ts";

test("historical birth receipt stays fixed when a different live canonical Page enters the original layer",async t=>{
  const temp=await mkdtemp(join(tmpdir(),"dim0-private-page-born-replacement-"));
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
  const db=jazz.db, owner=randomUUID(), author=randomUUID(), boardId=randomUUID();
  await db.insert(app.boards,{title:"Disposable Page",ownerId:owner,visibility:"private"},{id:boardId}).wait({tier:"global"});
  await db.insert(app.boardMembers,{boardId,userId:author,role:"editor"},{id:randomUUID()}).wait({tier:"global"});
  const folderId=()=>randomUUID().replaceAll("-","");
  const birth=createPersonalPageLifetimeBirthWithReceipt(db,{enabled:true});
  assert.ok(birth);
  async function createScopedPage(title,requestId){
    const layerId=folderId(), card=randomUUID();
    await createCanvasFolder(db,boardId,owner,{id:layerId,title,x:0,y:0});
    await createTypedCanvasNote(db,boardId,owner,{id:card,title:"Existing card",x:0,y:0,note_type:"text",markdown:"example",parent_id:layerId});
    const context={accountId:author,boardId,layerId};
    const command={requestId,markdown:JSON.stringify({blocks:[{blockId:"one",entityId:card,fields:["title"]}]})};
    return {context,command,card,born:await birth(context,command)};
  }
  const original=await createScopedPage("Original layer","original-page");
  const sibling=await createScopedPage("Sibling layer","sibling-page");
  assert.notEqual(sibling.born.pageId,original.born.pageId);
  assert.notEqual(sibling.born.bornLifetimeId,original.born.bornLifetimeId);

  // Replace the canonical Page in the layer without reusing the old Note ID
  // or synthesizing a lifetime: ordinary retirement and a Board batch move.
  await deleteCanvasEntity(db,{boardId,actorId:owner,id:original.born.pageId,expectedVersion:1},
    createJazzPageLifetimeRetirementStore({enabled:true}));
  await moveCanvasEntities(db,boardId,owner,{
    entities:[sibling.born.pageId,sibling.card].map(entity_id=>({entity_id,expected_version:1})),
    parent_id:original.context.layerId,request_id:"move-sibling-page-and-card",
  });

  const current=await db.serializableTransaction(tx=>discoverCurrentCanonicalPageLifetime(tx,original.context));
  assert.equal(current.value.pageId,sibling.born.pageId);
  assert.equal(current.value.lifetimeId,sibling.born.bornLifetimeId);
  const read=createPersonalPageFirstCreateReceiptReader(db,{enabled:true});
  assert.ok(read);
  assert.deepEqual(await read(original.context,original.command),{
    kind:"historical_commit",
    receipt:{receiptId:original.born.receiptId,pageId:original.born.pageId,bornLifetimeId:original.born.bornLifetimeId},
    current:{kind:"different"},
  });
  const lifetimes=await db.all(app.pageConfigLifetimes.where({boardId}));
  assert.deepEqual(new Map(lifetimes.map(row=>[row.lifetimeId,row.active])),
    new Map([[original.born.bornLifetimeId,false],[sibling.born.bornLifetimeId,true]]));
  const receipts=await db.all(app.canvasBatchReceipts.where({boardId,operation:"create_community_page"}));
  assert.deepEqual(new Set(receipts.map(row=>row.id)),new Set([original.born.receiptId,sibling.born.receiptId]));
});
