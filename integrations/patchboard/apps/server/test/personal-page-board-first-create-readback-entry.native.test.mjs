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
import {
  BOARD_PAGE_FIRST_CREATE_READBACK_PATH, createBoardPageFirstCreateReadbackEntry,
} from "../src/community-view/personal-page-board-first-create-readback-entry.ts";
import {
  createPersonalPageFirstCreateReceiptReader, createPersonalPageLifetimeBirthWithReceipt,
} from "../src/community-view/personal-page-lifetime-birth.ts";

test("unmounted Board readback returns the actual native author's historical receipt and current binding", async t => {
  const temp=await mkdtemp(join(tmpdir(),"dim0-private-page-readback-entry-"));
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
  const db=jazz.db, owner=randomUUID(), card=randomUUID(), boardId=randomUUID();
  await db.insert(app.boards,{title:"Disposable readback Board",ownerId:owner,visibility:"private"},{id:boardId}).wait({tier:"global"});
  await createTypedCanvasNote(db,boardId,owner,{id:card,title:"Existing card",x:0,y:0,note_type:"text",markdown:"example"});

  // The trusted actor is an actual Board owner in this synthetic store. This
  // is a service composition test, not authentication or a host-mount proof.
  const ownerRow=await db.one(app.boards.where({id:boardId}));
  assert.equal(ownerRow?.ownerId,owner);
  const scope={accountId:ownerRow.ownerId,boardId,layerId:null};
  const command={requestId:"initial-born-entry-read",markdown:JSON.stringify({blocks:[{blockId:"one",entityId:card,fields:["title"]}]})};
  const birth=createPersonalPageLifetimeBirthWithReceipt(db,{enabled:true});
  assert.ok(birth);
  const born=await birth(scope,command);
  assert.equal(born.kind,"historical_commit");
  assert.equal(born.replayed,false);

  let reads=0, guardCalls=0;
  const queryOnly={serializableTransaction(run){
    reads++;
    return db.serializableTransaction(tx=>run(new Proxy(tx,{get(target,key,receiver){
      if(["insert","update","upsert","restore","delete"].includes(key))
        return ()=>assert.fail("the readback tried a business write");
      const value=Reflect.get(target,key,receiver);
      return typeof value==="function"?value.bind(target):value;
    }})));
  }};
  const readReceipt=createPersonalPageFirstCreateReceiptReader(queryOnly,{enabled:true});
  assert.ok(readReceipt);
  const publicOrigin="https://dim0-board.example";
  const entry=createBoardPageFirstCreateReadbackEntry({enabled:true,publicOrigin,readReceipt});
  assert.ok(entry);
  const request=new Request(publicOrigin+BOARD_PAGE_FIRST_CREATE_READBACK_PATH,{
    method:"POST",
    headers:{origin:publicOrigin,"x-expected-account-id":scope.accountId,"content-type":"application/json"},
    body:JSON.stringify({board_id:boardId,layer_id:null,markdown:command.markdown,request_id:command.requestId}),
  });
  const reply=await entry(request,{accountId:scope.accountId,beforeRead(){guardCalls++;}});
  assert.equal(reply.status,200);
  assert.equal(reply.headers.get("cache-control"),"no-store");
  assert.deepEqual(await reply.json(),{
    kind:"historical_commit",receiptId:born.receiptId,pageId:born.pageId,bornLifetimeId:born.bornLifetimeId,
    current:{kind:"matches_birth",pageId:born.pageId,lifetimeId:born.bornLifetimeId},settlesPendingCommand:false,
  });
  assert.equal(reads,1);
  assert.ok(guardCalls>0);
  assert.deepEqual((await db.all(app.canvasBatchReceipts.where({boardId,operation:"create_community_page"}))).map(r=>r.id),[born.receiptId]);
  assert.deepEqual((await db.all(app.pageConfigLifetimes.where({boardId}))).map(r=>[r.lifetimeId,r.active]),
    [[born.bornLifetimeId,true]]);
});
