import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { WriteWaitTimeoutError } from "jazz-tools";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { createTypedCanvasNote } from "../src/canvas-note-create.ts";
import { deleteCanvasEntity, jazzCanvasStorageId } from "../src/canvas-entity-service.ts";
import { CanvasPatchCommitUnknown } from "../src/canvas-commit-identity.ts";
import { CanvasPatchRequestConflict } from "../src/canvas-versioned-patch.ts";
import { createJazzPageLifetimeRetirementStore } from "../src/page-lifetime-retirement.ts";
import { createPersonalPageLifetimeBirthWithReceipt } from "../src/community-view/personal-page-lifetime-birth.ts";

test("receipt-aware Page first-create only reports immutable Jazz history", async t => {
  const temp=await mkdtemp(join(tmpdir(),"dim0-private-page-birth-receipt-"));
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
  const db=jazz.db, owner=randomUUID(), editor=randomUUID();
  const birth=createPersonalPageLifetimeBirthWithReceipt(db,{enabled:true});
  assert.ok(birth);
  assert.equal(createPersonalPageLifetimeBirthWithReceipt(db),undefined);

  async function seed(){
    const boardId=randomUUID(), card=randomUUID();
    await db.insert(app.boards,{title:"Disposable Page",ownerId:owner,visibility:"private"},{id:boardId}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId,userId:editor,role:"editor"},{id:randomUUID()}).wait({tier:"global"});
    await createTypedCanvasNote(db,boardId,owner,{id:card,title:"Existing card",x:0,y:0,note_type:"text",markdown:"example"});
    const command={requestId:"first-explicit-create",markdown:JSON.stringify({blocks:[{blockId:"one",entityId:card,fields:["title"]}]})};
    return {context:{accountId:editor,boardId,layerId:null},command};
  }
  const lives=boardId=>db.all(app.pageConfigLifetimes.where({boardId}));
  const receipts=boardId=>db.all(app.canvasBatchReceipts.where({boardId,operation:"create_community_page"}));
  const liveCanvas=boardId=>db.all(app.canvasEntities.where({boardId,deleted:false}));

  await t.test("one canonical Note, birth lifetime and Board receipt; exact replay after retirement remains history only",async()=>{
    const {context,command}=await seed();
    const recorded=await birth(context,command);
    assert.deepEqual(Object.keys(recorded).sort(),["bornLifetimeId","kind","pageId","receiptId","replayed"]);
    assert.equal(recorded.kind,"historical_commit");
    assert.equal(recorded.replayed,false);
    const [life]=await lives(context.boardId);
    assert.equal(life.active,true);
    assert.equal(life.lifetimeId,recorded.bornLifetimeId);
    assert.equal(life.configEntityId,jazzCanvasStorageId(recorded.pageId));
    const [receipt]=await receipts(context.boardId);
    assert.equal(receipt.id,recorded.receiptId);
    assert.deepEqual(receipt.committedEntities,[{id:recorded.pageId,version:1,updatedBy:editor,layerId:null,lifetimeId:life.lifetimeId}]);
    assert.deepEqual(await birth(context,command),{...recorded,replayed:true});
    await assert.rejects(birth(context,{...command,markdown:command.markdown+" "}),CanvasPatchRequestConflict);

    await deleteCanvasEntity(db,{boardId:context.boardId,actorId:owner,id:recorded.pageId,expectedVersion:1},
      createJazzPageLifetimeRetirementStore({enabled:true}));
    assert.deepEqual(await birth(context,command),{...recorded,replayed:true});
    assert.equal((await liveCanvas(context.boardId)).length,1);
    assert.deepEqual((await lives(context.boardId)).map(row=>[row.lifetimeId,row.active]),[[life.lifetimeId,false]]);
    assert.equal((await receipts(context.boardId)).length,1);
  });

  await t.test("commit with a simulated lost acknowledgement recovers by exact replay without a second write",async()=>{
    const {context,command}=await seed();
    let attempts=0, waits=0;
    const dropsAck={async serializableTransaction(run){
      attempts++;
      const committed=await db.serializableTransaction(run);
      return {value:committed.value,async wait(){
        waits++;
        await committed.wait({tier:"global"});
        throw new WriteWaitTimeoutError("global",10_000);
      }};
    }};
    const oneAttempt=createPersonalPageLifetimeBirthWithReceipt(dropsAck,{enabled:true});
    await assert.rejects(oneAttempt(context,command),error=>
      error instanceof CanvasPatchCommitUnknown && error.requestId===command.requestId && typeof error.receiptId==="string");
    assert.equal(attempts,1);
    assert.equal(waits,1);
    const [receipt]=await receipts(context.boardId);
    const replay=await birth(context,command);
    assert.equal(replay.receiptId,receipt.id);
    assert.equal(replay.kind,"historical_commit");
    assert.equal(replay.replayed,true);
    assert.equal((await liveCanvas(context.boardId)).length,2);
    assert.equal((await lives(context.boardId)).length,1);
    assert.equal((await receipts(context.boardId)).length,1);
  });

  await t.test("trusted guard aborts after staging Note and lifetime but before receipt, leaving all three uncommitted",async()=>{
    const {context,command}=await seed();
    // Observe the actual tx stage; abort through the existing caller guard.
    let entered=0;
    const stop=new Error("fixture admission ended");
    const observed={async serializableTransaction(run){
      return db.serializableTransaction(tx=>run(new Proxy(tx,{get(target,key,receiver){
        const value=Reflect.get(target,key,receiver);
        if(key==="insert")return (table,...args)=>{
          const inserted=Reflect.apply(value,target,[table,...args]);
          if(table===app.pageConfigLifetimes) entered++;
          return inserted;
        };
        return typeof value==="function"?value.bind(target):value;
      }})));
    }};
    const guarded=createPersonalPageLifetimeBirthWithReceipt(observed,{enabled:true});
    await assert.rejects(guarded(context,command,{beforeWriteSubmit(){if(entered)throw stop;}}),error=>error===stop);
    assert.equal(entered,1);
    assert.equal((await liveCanvas(context.boardId)).length,1);
    assert.deepEqual(await lives(context.boardId),[]);
    assert.deepEqual(await receipts(context.boardId),[]);
  });
});
