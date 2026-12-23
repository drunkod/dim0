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
import { deleteCanvasEntity } from "../src/canvas-entity-service.ts";
import { createJazzPageLifetimeRetirementStore } from "../src/page-lifetime-retirement.ts";
import {
  createPersonalPageFirstCreateReceiptReader, createPersonalPageLifetimeBirthWithReceipt,
} from "../src/community-view/personal-page-lifetime-birth.ts";

test("original writer recognizes saved birth receipt and independently observes canonical lifetime after restart", async t => {
  const temp=await mkdtemp(join(tmpdir(),"dim0-private-page-born-read-"));
  const appDir=process.env.JAZZ_APP_DIR;
  process.env.JAZZ_APP_DIR=fileURLToPath(new URL("../../../packages/jazz-schema/",import.meta.url));
  let jazz;
  t.after(async()=>{
    await jazz?.close();
    if(appDir===undefined)delete process.env.JAZZ_APP_DIR;
    else process.env.JAZZ_APP_DIR=appDir;
    await rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:250});
  });
  const open=()=>createJazz({app,permissions:privatePermissions,store:sqlite({path:temp}),authenticate:()=>null}).ready();
  jazz=await open();
  const writer=randomUUID(), otherWriter=randomUUID(), owner=randomUUID(), card=randomUUID(), boardId=randomUUID();
  await jazz.db.insert(app.boards,{title:"Disposable Page",ownerId:owner,visibility:"private"},{id:boardId}).wait({tier:"global"});
  for(const userId of [writer,otherWriter])
    await jazz.db.insert(app.boardMembers,{boardId,userId,role:"editor"},{id:randomUUID()}).wait({tier:"global"});
  await createTypedCanvasNote(jazz.db,boardId,owner,{id:card,title:"Existing card",x:0,y:0,note_type:"text",markdown:"example"});

  const context={accountId:writer,boardId,layerId:null};
  const command={requestId:"initial-born-read",markdown:JSON.stringify({blocks:[{blockId:"one",entityId:card,fields:["title"]}]})};
  const queryOnly={serializableTransaction(run){
    return jazz.db.serializableTransaction(tx=>run(new Proxy(tx,{get(target,key,receiver){
      if(["insert","update","upsert","restore","delete"].includes(key))
        return ()=>assert.fail("the receipt reader tried a business write");
      const value=Reflect.get(target,key,receiver);
      return typeof value==="function"?value.bind(target):value;
    }})));
  }};
  const read=createPersonalPageFirstCreateReceiptReader(queryOnly,{enabled:true});
  assert.ok(read);
  assert.equal(createPersonalPageFirstCreateReceiptReader(queryOnly),undefined);
  assert.deepEqual(await read(context,command),{kind:"outcome_unknown"});
  const birth=createPersonalPageLifetimeBirthWithReceipt(jazz.db,{enabled:true});
  const born=await birth(context,command);
  const receipt={receiptId:born.receiptId,pageId:born.pageId,bornLifetimeId:born.bornLifetimeId};

  await jazz.close();
  jazz=await open();
  await t.test("positive readback identifies exact private receipt and matching current binding", async()=>{
    assert.deepEqual(await read(context,command),{kind:"historical_commit",receipt,
      current:{kind:"matches_birth",pageId:born.pageId,lifetimeId:born.bornLifetimeId}});
    // A different authorized writer derives their own operation identity.
    assert.deepEqual(await read({...context,accountId:otherWriter},command),{kind:"outcome_unknown"});
  });

  await t.test("retirement leaves immutable receipt, no current claim and no read-side business write",async()=>{
    await deleteCanvasEntity(jazz.db,{boardId,actorId:owner,id:born.pageId,expectedVersion:1},
      createJazzPageLifetimeRetirementStore({enabled:true}));
    assert.deepEqual(await read(context,command),{kind:"historical_commit",receipt,current:{kind:"unverified"}});
    const rows=await jazz.db.all(app.canvasBatchReceipts.where({boardId,operation:"create_community_page"}));
    assert.deepEqual(rows.map(row=>row.id),[born.receiptId]);
    const lives=await jazz.db.all(app.pageConfigLifetimes.where({boardId}));
    assert.deepEqual(lives.map(row=>[row.lifetimeId,row.active]),[[born.bornLifetimeId,false]]);
  });
});
