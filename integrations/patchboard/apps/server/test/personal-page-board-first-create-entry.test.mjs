import assert from "node:assert/strict";
import test from "node:test";
import { CanvasPatchCommitUnknown } from "../src/canvas-commit-identity.ts";
import {
  BOARD_PAGE_FIRST_CREATE_PATH, BoardPageFirstCreateAdmissionEnded, createBoardPageFirstCreateEntry,
} from "../src/community-view/personal-page-board-first-create-entry.ts";

const publicOrigin="https://dim0-board.example";
const accountId="91b1719b-c5c7-4e51-8083-8d3b23143ee2";
const boardId="fc1ca26a-4e76-47d0-81d1-1b9ed7d1c848";
const requestId="board-page-first-one";
const body={board_id:boardId,layer_id:null,markdown:"{}",request_id:requestId};
const receipt={kind:"historical_commit",receiptId:"receipt-1",pageId:"87c395a6794d47e88cf4b4d2ecf9775d",
  bornLifetimeId:"b76329c9-ecd2-4561-ad4f-2edd637ec836",replayed:false};
function req(data=JSON.stringify(body),more={},path=BOARD_PAGE_FIRST_CREATE_PATH) {
  return new Request(publicOrigin+path,{method:"POST",body:data,duplex:"half",
    headers:{origin:publicOrigin,"x-expected-account-id":accountId,"content-type":"application/json",...more}});
}
const actor={accountId,beforeWriteSubmit(){}};
function entry(birth) {return createBoardPageFirstCreateEntry({enabled:true,publicOrigin,birth});}

test("Board first-create is off by default and rejects wrong account, origin and path before birth",async()=>{
  const never=()=>assert.fail("birth called without admission");
  assert.equal(createBoardPageFirstCreateEntry(),undefined);
  assert.equal(createBoardPageFirstCreateEntry({enabled:false,publicOrigin,birth:never}),undefined);
  const handle=entry(never);
  for(const request of [req(undefined,{"x-expected-account-id":"another"}),req(undefined,{origin:"https://other.invalid"}),
    req(undefined,{authorization:"Bearer sample"}),req(undefined,{},BOARD_PAGE_FIRST_CREATE_PATH+"?x=1")]){
    assert.equal((await handle(request,actor)).status,404);
  }
  const rejected={...actor,beforeWriteSubmit(){throw new BoardPageFirstCreateAdmissionEnded();}};
  assert.equal((await handle(req(),rejected)).status,404);
});

test("strict request and streamed body size are checked before the scoped service",async()=>{
  const handle=entry(()=>assert.fail("invalid body reached birth"));
  const extra=await handle(req(JSON.stringify({...body,accountId})),actor);
  assert.equal(extra.status,400);
  const overDeclared=await handle(req("{}",{"content-length":"128001"}),actor);
  assert.equal(overDeclared.status,413);
  const streamed=new ReadableStream({start(controller){
    controller.enqueue(new Uint8Array(64_001));
    controller.enqueue(new Uint8Array(64_000));
    controller.close();
  }});
  assert.equal((await handle(req(streamed),actor)).status,413);
});

test("confirmed birth and exact replay return historical-only receipt, not a live binding",async()=>{
  let calls=0; const scope={accountId,boardId,layerId:null};
  const handle=entry(async (received,payload,controls)=>{
    assert.deepEqual(received,scope);
    assert.deepEqual(payload,{markdown:"{}",requestId});
    assert.equal(controls.beforeWriteSubmit,actor.beforeWriteSubmit);
    return {...receipt,replayed:++calls===2};
  });
  const first=await handle(req(),actor), replay=await handle(req(),actor);
  assert.equal(first.status,201); assert.equal(replay.status,200);
  assert.deepEqual(await first.json(),receipt);
  assert.deepEqual(await replay.json(),{...receipt,replayed:true});
  assert.equal(first.headers.get("cache-control"),"no-store");
});

test("unknown receipt result remains 503 and does not invoke a fallback or second attempt",async()=>{
  let calls=0;
  const handle=entry(async()=>{calls++; throw new CanvasPatchCommitUnknown(requestId,"receipt-1");});
  const response=await handle(req(),actor);
  assert.equal(response.status,503);
  assert.deepEqual(await response.json(),{error:"COMMIT_OUTCOME_UNKNOWN",read_before_retry:true});
  assert.equal(calls,1);
});
