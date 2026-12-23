import assert from "node:assert/strict";
import test from "node:test";
import { CanvasPatchCommitUnknown } from "../src/canvas-commit-identity.ts";
import { CanvasPatchRequestConflict } from "../src/canvas-versioned-patch.ts";
import {
  BOARD_PAGE_FIRST_CREATE_PATH,
  BoardPageFirstCreateAdmissionEnded,
  createBoardPageFirstCreateEntry,
} from "../src/community-view/personal-page-board-first-create-entry.ts";

// A fresh synthetic dispatcher, not a copied fixture, listener, or auth bypass.
// This exercises the existing optional entry and verifies that the ordinary
// Board handler remains the fallback. It does NOT impersonate Better Auth or
// claim coverage of privateBoardRequest's native account-work lease.
const origin = "https://a2-board.invalid";
const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const accountA = id(1), accountB = id(2), boardId = id(3);
const command = Object.freeze({board_id:boardId,layer_id:null,markdown:'{"blocks":[]}',request_id:"a2-first-001"});
const firstPath = BOARD_PAGE_FIRST_CREATE_PATH;
const normalPath = "/patchboard-private/api/canvas/notes";

function request(path = firstPath, body = command, headers = {}, method = "POST") {
  return new Request(origin + path, {
    method,
    ...(method === "POST" ? {body:JSON.stringify(body)} : {}),
    headers:{origin,"content-type":"application/json","x-expected-account-id":accountA,...headers},
  });
}
function syntheticBoardHost(optionalEntry, actor) {
  const ordinaryCalls = [];
  async function ordinaryBoardRoute(req) {
    ordinaryCalls.push({method:req.method,path:new URL(req.url).pathname});
    // Signature and behavior of this synthetic regular route stay constant.
    return Response.json({ordinaryBoard:true,method:req.method}, {status:200});
  }
  return {
    ordinaryCalls,
    async dispatch(req) {
      if (optionalEntry && new URL(req.url).pathname === firstPath) return optionalEntry(req,actor);
      if (new URL(req.url).pathname === firstPath) return Response.json({error:"Not found"},{status:404});
      return ordinaryBoardRoute(req);
    },
  };
}
function actor(accountId = accountA, beforeWriteSubmit = () => {}) {
  return {accountId,beforeWriteSubmit};
}
function receipt(replayed = false) {
  return {kind:"historical_commit",receiptId:"a2-receipt",pageId:"a".repeat(32),
    bornLifetimeId:id(4),replayed};
}

test("A2: default-off has no entry and leaves ordinary Board requests unchanged",async () => {
  let writes = 0;
  const birth = async () => {writes++;return receipt();};
  for (const disabled of [undefined,{enabled:false,publicOrigin:origin,birth}]) {
    const optionalEntry = createBoardPageFirstCreateEntry(disabled);
    assert.equal(optionalEntry,undefined);
    const host = syntheticBoardHost(optionalEntry,actor());
    assert.equal((await host.dispatch(request())).status,404);
    for (const [path,method] of [[normalPath,"POST"],[normalPath,"GET"],["/patchboard-private/api/canvas/notes/example","GET"]]) {
      const response=await host.dispatch(request(path,command,{},method));
      assert.equal(response.status,200);
      assert.deepEqual(await response.json(),{ordinaryBoard:true,method});
    }
    assert.deepEqual(host.ordinaryCalls.map(c=>c.method),["POST","GET","GET"]);
  }
  assert.equal(writes,0);
});

test("A2: opt-in changes only exact first-create path, not existing Board paths",async () => {
  const received = [];
  const entry=createBoardPageFirstCreateEntry({enabled:true,publicOrigin:origin,
    birth:async (scope,payload,controls) => {
      controls.beforeWriteSubmit();
      received.push({scope,payload});
      return receipt();
    }});
  assert.ok(entry);
  const host=syntheticBoardHost(entry,actor());
  const first=await host.dispatch(request());
  assert.equal(first.status,201);
  assert.deepEqual(await first.json(),receipt());
  assert.equal(first.headers.get("cache-control"),"no-store");
  assert.deepEqual(received,[{scope:{accountId:accountA,boardId,layerId:null},
    payload:{markdown:command.markdown,requestId:command.request_id}}]);
  for (const path of [normalPath,"/patchboard-private/api/canvas/notes/example"]) {
    const response=await host.dispatch(request(path));
    assert.equal(response.status,200);
    assert.deepEqual(await response.json(),{ordinaryBoard:true,method:"POST"});
  }
  assert.equal(host.ordinaryCalls.length,2);
  assert.equal(received.length,1);
});

test("A2: enabled entry rejects cross-account, origin, query and detached admission without calling birth",async () => {
  let writes=0;
  const entry=createBoardPageFirstCreateEntry({enabled:true,publicOrigin:origin,birth:async()=>{writes++;return receipt();}});
  assert.ok(entry);
  const good=actor();
  const bad=[
    [request(firstPath,command,{"x-expected-account-id":accountB}),good],
    [request(firstPath,command,{origin:"https://other.invalid"}),good],
    [request(firstPath,command,{authorization:"Bearer invalid"}),good],
    [request(firstPath+"?override=true"),good],
    [request(),actor(accountB)],
    [request(),actor(accountA,()=>{throw new BoardPageFirstCreateAdmissionEnded();})],
  ];
  for(const [req,who] of bad) assert.equal((await entry(req,who)).status,404);
  assert.equal(writes,0);
});

test("A2: synthetic receipt store allows one birth and exact historical replay without duplicate rows",async () => {
  const births=new Map();
  let inserted=0;
  const entry=createBoardPageFirstCreateEntry({enabled:true,publicOrigin:origin,
    birth:async(scope,payload,controls)=>{
      controls.beforeWriteSubmit();
      const key=[scope.accountId,scope.boardId,payload.requestId].join(":");
      const previous=births.get(key);
      if(previous){
        if(previous.markdown!==payload.markdown || previous.layerId!==scope.layerId)
          throw new CanvasPatchRequestConflict();
        return receipt(true);
      }
      births.set(key,{markdown:payload.markdown,layerId:scope.layerId});
      inserted++;
      return receipt(false);
    }});
  assert.ok(entry);
  const host=syntheticBoardHost(entry,actor());
  const first=await host.dispatch(request());
  const replay=await host.dispatch(request());
  assert.equal(first.status,201);
  assert.equal(replay.status,200);
  assert.deepEqual(await replay.json(),receipt(true));
  assert.equal(inserted,1);
  const changed=await host.dispatch(request(firstPath,{...command,markdown:'{"blocks":[1]}'}));
  assert.equal(changed.status,409);
  assert.equal(inserted,1);
  assert.equal(births.size,1);
});

test("A2: unknown outcome is not retried, reinterpreted or sent to normal Board note handler",async () => {
  let called=0;
  const entry=createBoardPageFirstCreateEntry({enabled:true,publicOrigin:origin,
    birth:async()=>{called++;throw new CanvasPatchCommitUnknown(command.request_id,"a2-receipt");}});
  assert.ok(entry);
  const host=syntheticBoardHost(entry,actor());
  const response=await host.dispatch(request());
  assert.equal(response.status,503);
  assert.deepEqual(await response.json(),{error:"COMMIT_OUTCOME_UNKNOWN",read_before_retry:true});
  assert.equal(called,1);
  assert.deepEqual(host.ordinaryCalls,[]);
});
