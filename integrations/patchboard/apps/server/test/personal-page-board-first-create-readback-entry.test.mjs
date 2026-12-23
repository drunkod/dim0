import assert from "node:assert/strict";
import test from "node:test";
import {
  BOARD_PAGE_FIRST_CREATE_READBACK_PATH, createBoardPageFirstCreateReadbackEntry,
} from "../src/community-view/personal-page-board-first-create-readback-entry.ts";

const publicOrigin="https://dim0-board.example";
const accountId="91b1719b-c5c7-4e51-8083-8d3b23143ee2";
const boardId="fc1ca26a-4e76-47d0-81d1-1b9ed7d1c848";
const requestId="board-page-first-one";
const body={board_id:boardId,layer_id:null,markdown:"{}",request_id:requestId};
const receipt={receiptId:"5746a145-e1f2-4ee7-aef2-7cb68541ebef",pageId:"87c395a6794d47e88cf4b4d2ecf9775d",
  bornLifetimeId:"b76329c9-ecd2-4561-ad4f-2edd637ec836"};
function req(data=JSON.stringify(body),more={},path=BOARD_PAGE_FIRST_CREATE_READBACK_PATH){
  return new Request(publicOrigin+path,{method:"POST",body:data,duplex:"half",
    headers:{origin:publicOrigin,"x-expected-account-id":accountId,"content-type":"application/json",...more}});
}
const actor={accountId,beforeRead(){}};
const entry=readReceipt=>createBoardPageFirstCreateReadbackEntry({enabled:true,publicOrigin,readReceipt});
const unknown={kind:"outcome_unknown",current:{kind:"unverified"},settlesPendingCommand:false};

test("readback is disabled without an explicit trusted capability and rejects other contexts",async()=>{
  const never=()=>assert.fail("out-of-context request reached receipt reader");
  assert.equal(createBoardPageFirstCreateReadbackEntry(),undefined);
  assert.equal(createBoardPageFirstCreateReadbackEntry({enabled:false,publicOrigin,readReceipt:never}),undefined);
  const handle=entry(never);
  for(const request of [req(undefined,{"x-expected-account-id":"another"}),req(undefined,{origin:"https://other.invalid"}),
    req(undefined,{authorization:"Bearer sample"}),req(undefined,{},BOARD_PAGE_FIRST_CREATE_READBACK_PATH+"?x=1")]){
    assert.equal((await handle(request,actor)).status,404);
  }
});

test("strict and truly bounded JSON precedes the reader",async()=>{
  const handle=entry(()=>assert.fail("invalid body reached receipt reader"));
  assert.equal((await handle(req(JSON.stringify({...body,accountId})),actor)).status,400);
  assert.equal((await handle(req("{}",{"content-length":"128001"}),actor)).status,413);
  const streamed=new ReadableStream({start(controller){
    controller.enqueue(new Uint8Array(64_001));
    controller.enqueue(new Uint8Array(64_000));
    controller.close();
  }});
  assert.equal((await handle(req(streamed),actor)).status,413);
});

test("historical and unknown observations remain distinct; neither settles an older command",async()=>{
  let reads=0;
  const handle=entry(async(scope,command,work)=>{
    assert.deepEqual(scope,{accountId,boardId,layerId:null});
    assert.deepEqual(command,{markdown:"{}",requestId});
    work.beforeRead();
    return ++reads===1 ? {kind:"historical_commit",receipt,current:{kind:"different"}} : {kind:"outcome_unknown"};
  });
  const historical=await handle(req(),actor), notProven=await handle(req(),actor);
  assert.equal(historical.status,200); assert.equal(notProven.status,200);
  assert.equal(historical.headers.get("cache-control"),"no-store");
  assert.deepEqual(await historical.json(),{kind:"historical_commit",...receipt,current:{kind:"different"},settlesPendingCommand:false});
  assert.deepEqual(await notProven.json(),unknown);
  assert.equal(reads,2);
});

test("lost reader admission suppresses its result; failed read is unknown, not rollback",async()=>{
  let live=true;
  const ends=entry(async()=>{live=false;return {kind:"historical_commit",receipt,current:{kind:"unverified"}};});
  const response=await ends(req(),{accountId,beforeRead(){if(!live)throw new Error("admission ended");}});
  assert.equal(response.status,404);
  assert.deepEqual(await response.json(),{error:"PAGE_UNAVAILABLE"});
  const failed=await entry(async()=>{throw new Error("read unavailable");})(req(),actor);
  assert.equal(failed.status,503);
  assert.deepEqual(await failed.json(),unknown);
});
