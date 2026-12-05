import test from "node:test";
import assert from "node:assert/strict";
import {assistantManagedModelRequest,ManagedModelPortError} from "../src/assistant-managed-model-route.ts";

const origin="https://fixture.invalid",base=origin+"/patchboard-private/api/assistant-model/";
const scope={subjectId:"subject-a",accountId:"account-a"};
const other={subjectId:"subject-b",accountId:"account-b"};
const body={model:"auto",messages:[{role:"user",content:"fixture question"}]};
const reply={choices:[{message:{role:"assistant",content:"fixture answer"}}]};
const req=(kind,{expected=scope,method=kind==="complete"?"POST":"GET",requestOrigin=origin,input=body,headers={}}={})=>new Request(base+kind,{
  method,headers:{"x-expected-subject-id":expected.subjectId,"x-expected-account-id":expected.accountId,origin:requestOrigin,...headers},
  ...(method==="POST"?{body:JSON.stringify(input)}:{})
});
const fixture=()=>{const calls=[];return {calls,port:{catalog:async s=>s.accountId===scope.accountId?{auto:true,models:["fixture-a","fixture-b"]}:{auto:false,models:[]},
  completeAuthorizedTurn:async(s,input)=>{calls.push({scope:s,input});return reply}}}};
test("production boundary is unavailable regardless of model request and never consumes input",async()=>{
  const discovery=await assistantManagedModelRequest(req("capabilities"),scope);
  assert.deepEqual(await discovery.json(),{...scope,auto:false,models:[]});
  assert.equal(discovery.headers.get("cache-control"),"no-store");
  const request=req("complete");
  assert.equal((await assistantManagedModelRequest(request,scope)).status,503);
  assert.equal(request.bodyUsed,false);
});
test("controlled account catalog selects only admitted auto or explicit model",async()=>{
  const {port,calls}=fixture();
  assert.deepEqual(await (await assistantManagedModelRequest(req("capabilities"),scope,port)).json(),{...scope,auto:true,models:["fixture-a","fixture-b"]});
  assert.deepEqual(await (await assistantManagedModelRequest(req("capabilities",{expected:other}),other,port)).json(),{...other,auto:false,models:[]});
  for(const model of ["auto","fixture-b"]){
    const input={...body,model};
    const response=await assistantManagedModelRequest(req("complete",{input}),scope,port);
    assert.equal(response.status,200);
    assert.deepEqual(await response.json(),{...scope,...reply});
  }
  assert.deepEqual(calls.map(c=>c.input.model),["auto","fixture-b"]);
  assert.ok(calls.every(c=>c.scope===scope));
});
test("wrong identity, origin, model and malformed request never reach provider",async()=>{
  const {port,calls}=fixture();
  for(const [request,account,status] of [
    [req("capabilities"),other,403],
    [req("complete",{expected:{...scope,subjectId:"wrong"}}),scope,403],
    [req("complete",{expected:{...scope,accountId:"wrong"}}),scope,403],
    [req("complete",{requestOrigin:"https://other.invalid"}),scope,403],
    [req("complete",{input:{...body,model:"not-admitted"}}),scope,503],
    [req("complete",{input:{...body,api_key:"fixture-secret"}}),scope,400],
    [req("complete",{input:{...body,messages:[{role:"user",content:"x".repeat(262145)}]}}),scope,400],
    [req("complete",{expected:other}),other,503],
  ])assert.equal((await assistantManagedModelRequest(request,account,port)).status,status);
  assert.deepEqual(calls,[]);
});
test("invalid catalog and upstream quota errors are fail closed and sanitized",async()=>{
  const {port,calls}=fixture();
  const invalid={...port,catalog:async()=>({auto:true,models:[]})};
  assert.deepEqual(await (await assistantManagedModelRequest(req("capabilities"),scope,invalid)).json(),{...scope,auto:false,models:[]});
  assert.equal((await assistantManagedModelRequest(req("complete"),scope,invalid)).status,503);
  assert.deepEqual(calls,[]);
  const quota={...port,completeAuthorizedTurn:async()=>{throw new ManagedModelPortError(429)}};
  const r=await assistantManagedModelRequest(req("complete"),scope,quota);
  assert.equal(r.status,429);assert.deepEqual(await r.json(),{error:"MANAGED_MODEL_UNAVAILABLE"});
  const bad={...port,completeAuthorizedTurn:async()=>({choices:[],secret:"fixture"})};
  assert.equal((await assistantManagedModelRequest(req("complete"),scope,bad)).status,503);
});

test("bound route passes canonical run correlation only after identity and origin checks",async()=>{
  const {port}=fixture(),seen=[];
  const id="00000000-0000-4000-8000-000000000001";
  const bound={...port,completeAuthorizedTurn:async(s,input,signal,runId)=>{seen.push({s,runId});return reply}};
  for(const headers of [{"x-run-id":id},{}]){
    const response=await assistantManagedModelRequest(req("complete",{headers}),scope,bound);
    assert.equal(response.status,200);
  }
  assert.deepEqual(seen,[{s:scope,runId:id},{s:scope,runId:undefined}]);
  for(const invalid of ["","not-a-uuid",id.toUpperCase()+"X",id+","+id,"00000000-0000-1000-8000-000000000001"]){
    const request=req("complete",{headers:{"x-run-id":invalid}});
    const response=await assistantManagedModelRequest(request,scope,bound);
    assert.equal(response.status,400);assert.equal(request.bodyUsed,false);
    assert.deepEqual(await response.json(),{error:"INVALID_RUN_ID"});
  }
  const mismatch=req("complete",{expected:other,headers:{"x-run-id":id}});
  assert.equal((await assistantManagedModelRequest(mismatch,scope,bound)).status,403);
  const unbound=req("complete",{headers:{"x-run-id":"invalid"}});
  assert.equal((await assistantManagedModelRequest(unbound,scope)).status,503);assert.equal(unbound.bodyUsed,false);
  assert.equal(seen.length,2);
});
