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
import { jazzCanvasStorageId } from "../src/canvas-entity-service.ts";
import { createTypedCanvasNote } from "../src/canvas-note-create.ts";
import { createBoardPageFirstCreate } from "../src/community-view/personal-page-board-first-create.ts";

const publicOrigin = "https://dim0-board.example";
const options = Object.freeze({enabled:true,publicOrigin});
function request(accountId, origin=publicOrigin) {
  return new Request(publicOrigin+"/isolated-board-command", {
    method:"POST", headers:{origin,"x-expected-account-id":accountId},
  });
}

test("Board first-create adapter stays dormant without opening a transaction", async () => {
  const never = {serializableTransaction(){assert.fail("transaction reached while disabled");}};
  assert.equal(createBoardPageFirstCreate(never),undefined);
  assert.equal(createBoardPageFirstCreate(never,{enabled:false,publicOrigin}),undefined);
});

test("dormant Board first-create composes the existing Board-writer service without a listener", async t => {
  const folder=await mkdtemp(join(tmpdir(),"dim0-board-first-create-"));
  const appDir=process.env.JAZZ_APP_DIR;
  process.env.JAZZ_APP_DIR=fileURLToPath(new URL("../../../packages/jazz-schema/",import.meta.url));
  let jazz;
  t.after(async()=>{
    await jazz?.close();
    if(appDir===undefined)delete process.env.JAZZ_APP_DIR;
    else process.env.JAZZ_APP_DIR=appDir;
    await rm(folder,{recursive:true,force:true,maxRetries:5,retryDelay:250});
  });
  jazz=await createJazz({app,permissions:privatePermissions,store:sqlite({path:folder}),authenticate:()=>null}).ready();
  const db=jazz.db,owner=randomUUID(),editor=randomUUID(),viewer=randomUUID();
  const first=createBoardPageFirstCreate(db,options);
  assert.ok(first);

  async function seed(){
    const boardId=randomUUID(), card=randomUUID();
    await db.insert(app.boards,{title:"Disposable private Board",ownerId:owner,visibility:"private"},{id:boardId}).wait({tier:"global"});
    for(const [userId,role] of [[editor,"editor"],[viewer,"viewer"]])
      await db.insert(app.boardMembers,{boardId,userId,role},{id:randomUUID()}).wait({tier:"global"});
    await createTypedCanvasNote(db,boardId,owner,{id:card,title:"Existing card",x:0,y:0,note_type:"text",markdown:"example"});
    return {board_id:boardId,layer_id:null,markdown:JSON.stringify({blocks:[{blockId:"one",entityId:card,fields:["title"]}]})};
  }
  const lives=boardId=>db.all(app.pageConfigLifetimes.where({boardId}));
  const canvas=boardId=>db.all(app.canvasEntities.where({boardId,deleted:false}));
  await t.test("verified Editor first create returns the canonical Page and its single lifetime",async()=>{
    const body=await seed(), ctx={accountId:editor,request:request(editor)};
    const result=await first(ctx,body);
    assert.deepEqual(Object.keys(result).sort(),["kind","lifetimeId","pageId"]);
    assert.equal(result.kind,"committed");
    assert.deepEqual((await lives(body.board_id)).map(row=>[row.configEntityId,row.lifetimeId,row.active]),
      [[jazzCanvasStorageId(result.pageId),result.lifetimeId,true]]);
    assert.equal((await canvas(body.board_id)).length,2);
    assert.deepEqual(await first(ctx,body),{kind:"conflict"});
    assert.equal((await lives(body.board_id)).length,1);
  });

  await t.test("only the trusted current Board actor can reach first-create; invalid commands do not fallback",async()=>{
    const body=await seed();
    assert.deepEqual(await first({accountId:editor,request:request(viewer)},body),{kind:"unavailable"});
    assert.deepEqual(await first({accountId:editor,request:request(editor,"https://other.invalid")},body),{kind:"unavailable"});
    assert.deepEqual(await first({accountId:viewer,request:request(viewer)},body),{kind:"unavailable"});
    assert.deepEqual(await first({accountId:editor,request:request(editor)},{...body,accountId:viewer}),{kind:"invalid"});
    assert.equal((await canvas(body.board_id)).length,1);
    assert.deepEqual(await lives(body.board_id),[]);
  });

  await t.test("confirmed native write with a simulated lost acknowledgement stays unknown, with no second write or fallback",async()=>{
    const body=await seed();
    let attempts=0, waits=0;
    const dropAck={async serializableTransaction(run){
      attempts++;
      const committed=await db.serializableTransaction(run);
      return {value:committed.value,async wait(){
        waits++;
        await committed.wait({tier:"global"});
        throw new WriteWaitTimeoutError("global",10_000);
      }};
    }};
    const oneAttempt=createBoardPageFirstCreate(dropAck,options);
    assert.deepEqual(await oneAttempt({accountId:editor,request:request(editor)},body),
      {kind:"outcome_unknown",readBeforeRetry:true});
    assert.equal(attempts,1);
    assert.equal(waits,1);
    assert.equal((await canvas(body.board_id)).length,2);
    assert.equal((await lives(body.board_id)).length,1);
  });
});
