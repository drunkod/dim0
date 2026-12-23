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
import { patchCanvasMarkdown } from "../src/canvas-versioned-patch.ts";
import { createPersonalPageLifetimeBirthWithReceipt } from "../src/community-view/personal-page-lifetime-birth.ts";
import { readPageLifecycleEvidenceInTransaction } from "../src/community-view/personal-page-lifecycle-evidence.ts";

test("internal lifecycle observations are read-only and never establish prior incarnation", async t => {
  const temp=await mkdtemp(join(tmpdir(),"dim0-lifecycle-evidence-"));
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
  const db=jazz.db,owner=randomUUID();
  async function seed(){
    const boardId=randomUUID(),card=randomUUID();
    await db.insert(app.boards,{title:"Disposable Page",ownerId:owner,visibility:"private"},{id:boardId}).wait({tier:"global"});
    await createTypedCanvasNote(db,boardId,owner,{id:card,title:"Existing card",x:0,y:0,note_type:"text",markdown:"example"});
    return {accountId:owner,boardId,layerId:null,markdown:JSON.stringify({blocks:[{blockId:"one",entityId:card,fields:["title"]}]})};
  }
  async function read(scope, command){
    const commit=await db.serializableTransaction(tx=>readPageLifecycleEvidenceInTransaction(new Proxy(tx,{get(target,key,receiver){
      if(["insert","update","upsert","restore","delete"].includes(key))return ()=>assert.fail("evidence reader tried a write");
      const value=Reflect.get(target,key,receiver);
      return typeof value==="function"?value.bind(target):value;
    }}),scope,command));
    await commit.wait({timeoutMs:10000});
    return commit.value;
  }
  await t.test("legacy valid Note is only a current observation, no minted lifetime",async()=>{
    const {markdown,...context}=await seed(), pageId=randomUUID();
    const page=await createTypedCanvasNote(db,context.boardId,owner,{id:pageId,title:"DIM0 Community Page",note_type:"text",x:0,y:0,markdown});
    const scope={...context,pageId:page.id,expectedVersion:page.version};
    const evidence=await read(scope);
    assert.equal(evidence.kind,"observed_current");
    assert.deepEqual(evidence.current,{boardId:context.boardId,pageId:page.id,layerId:null,configEntityId:jazzCanvasStorageId(page.id),version:page.version});
    assert.deepEqual(evidence.lifetimeRows,[]);
    assert.deepEqual(evidence.historicalBirth,{kind:"not_observed"});
    assert.equal(evidence.previousLocator,"unproven");
    assert.equal(evidence.incarnationContinuity,"unproven");
    assert.deepEqual(await db.all(app.pageConfigLifetimes.where({boardId:context.boardId})),[]);
  });
  await t.test("exact historical receipt and full ledger are separate observations",async()=>{
    const {markdown,...context}=await seed(),command={markdown,requestId:"seed-birth"};
    const birth=createPersonalPageLifetimeBirthWithReceipt(db,{enabled:true});
    const born=await birth(context,command);
    const scope={...context,pageId:born.pageId,expectedVersion:1},configEntityId=jazzCanvasStorageId(born.pageId);
    const old=randomUUID();
    await db.insert(app.pageConfigLifetimes,{boardId:context.boardId,configEntityId,lifetimeId:old,active:false},{id:old}).wait({tier:"global"});
    const evidence=await read(scope,command);
    assert.equal(evidence.kind,"observed_current");
    assert.deepEqual(evidence.historicalBirth,{kind:"historical_commit",receiptId:born.receiptId,bornLifetimeId:born.bornLifetimeId});
    assert.deepEqual(evidence.lifetimeRows.map(row=>[row.lifetimeId,row.active]).sort(),[[born.bornLifetimeId,true],[old,false]].sort());
    assert.equal(evidence.previousLocator,"unproven");
    assert.equal(evidence.incarnationContinuity,"unproven");
    assert.deepEqual((await read(scope,{...command,requestId:"unknown"})).historicalBirth,{kind:"unconfirmed"});
    assert.deepEqual(await read({...scope,expectedVersion:2},command),{kind:"unconfirmed"});
    assert.deepEqual(await read({...scope,layerId:randomUUID()},command),{kind:"unconfirmed"});
    // A real ordinary edit advances the revision head, but cannot prove incarnation continuity.
    const edited=JSON.parse(markdown); edited.blocks[0].fields=["text"];
    await patchCanvasMarkdown(db,{boardId:context.boardId,actorId:owner,id:born.pageId,expectedVersion:1,requestId:"ordinary-edit",patch:{content_markdown:JSON.stringify(edited)}});
    const afterEdit=await read({...scope,expectedVersion:2},command);
    assert.equal(afterEdit.kind,"observed_current");
    assert.equal(afterEdit.revisionHead.kind,"observed_live");
    assert.equal(afterEdit.revisionHead.lastVersion,2);
    assert.equal(afterEdit.incarnationContinuity,"unproven");
    assert.deepEqual(await read(scope,command),{kind:"unconfirmed"});
    const duplicate=randomUUID();
    await db.insert(app.pageConfigLifetimes,{boardId:context.boardId,configEntityId,lifetimeId:duplicate,active:true},{id:duplicate}).wait({tier:"global"});
    assert.deepEqual(await read({...scope,expectedVersion:2},command),{kind:"unconfirmed"});
  });
});
