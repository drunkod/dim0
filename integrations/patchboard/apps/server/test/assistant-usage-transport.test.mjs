import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {assistantManagedModelRequest} from "../src/assistant-managed-model-route.ts";
import {createSyntheticManagedPolicy} from "./helpers/wave76-managed-policy.ts";
import {createFixtureUsageStore} from "./helpers/wave77-usage-store.ts";
import {createDurableManagedMeter} from "./helpers/wave77-durable-meter.ts";
import {createFixtureMeteredPort} from "./helpers/wave77-metered-port.ts";

const a={subjectId:"subject-a",accountId:"account-a"},b={subjectId:"subject-b",accountId:"account-b"};
const id=i=>"00000000-0000-4000-8000-"+i.toString(16).padStart(12,"0"),origin="https://wave77.invalid";
const req=(scope,runId,signal)=>new Request(origin+"/patchboard-private/api/assistant-model/complete",{
  method:"POST",headers:{origin,"x-expected-account-id":scope.accountId,"x-expected-subject-id":scope.subjectId,...(runId===undefined?{}:{"x-run-id":runId})},
  body:JSON.stringify({model:"auto",messages:[{role:"user",content:"synthetic fixture"}]}),signal});
const reply={choices:[{message:{role:"assistant",content:"controlled result"}}]};
test("injected HTTP port charges accepted logical runs, rejects exhausted allowance before controlled dispatch",async()=>{
  const db=new DatabaseSync(":memory:"),clock=()=>Date.UTC(2026,11,5,12);
  const policy=createSyntheticManagedPolicy([{...a,billingEnabled:true,row:null},{...b,billingEnabled:true,row:null}],[{id:"fixture-lite",tier:"lite",configured:true}],clock);
  const store=createFixtureUsageStore(db),meter=createDurableManagedMeter(store,policy.entitlement,clock),calls=[];
  const port=createFixtureMeteredPort(policy,meter,async(scope,input,signal,runId)=>{calls.push({scope,model:input.model,runId});return reply});
  const send=(scope,runId)=>assistantManagedModelRequest(req(scope,runId),scope,port);
  try{
    const unbound=req(a,id(0));assert.equal((await assistantManagedModelRequest(unbound,a)).status,503);
    assert.equal(unbound.bodyUsed,false);assert.equal(store.snapshot(a).units,0);
    for(let i=0;i<10;i++)assert.equal((await send(a,id(i))).status,200);
    assert.equal((await send(a,id(0))).status,200);
    assert.equal(calls.length,11);assert.equal(store.snapshot(a).units,10);
    for(let i=0;i<2;i++){
      const over=await send(a,id(11));assert.equal(over.status,429);assert.deepEqual(await over.json(),{error:"MANAGED_MODEL_UNAVAILABLE"});
    }
    assert.equal(calls.length,11);assert.equal(store.snapshot(a).units,10);assert.ok(!store.snapshot(a).runs.some(r=>r.runId===id(11)));
    assert.equal((await send(b,id(0))).status,200);
    assert.equal((await send(b,undefined)).status,200);
    assert.equal((await send(b,undefined)).status,200);
    assert.equal(calls.length,14);assert.equal(store.snapshot(b).units,3);assert.equal(store.snapshot(b).runs.length,1);
    assert.equal((await assistantManagedModelRequest(req(a,id(99)),b,port)).status,403);
    const abort=new AbortController();abort.abort();
    assert.equal((await assistantManagedModelRequest(req(b,id(99),abort.signal),b,port)).status,503);
    assert.equal(calls.length,14);assert.equal(store.snapshot(b).units,3);
    assert.ok(calls.every(c=>c.model==="fixture-lite"));
    console.log("WAVE77_METERED_PORT "+JSON.stringify({accountAUnits:store.snapshot(a).units,accountBUnits:store.snapshot(b).units,providerCalls:calls.length,refusedDispatches:0,unboundDispatched:false}));
  }finally{db.close()}
});
