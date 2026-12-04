import test from "node:test";
import assert from "node:assert/strict";
import {createSyntheticManagedPolicy} from "./helpers/wave76-managed-policy.ts";
import {createSyntheticManagedMeter} from "./helpers/wave76-managed-meter.ts";

const a={subjectId:"subject-a",accountId:"account-a"},b={subjectId:"subject-b",accountId:"account-b"};
const models=[{id:"lite",tier:"lite",configured:true},{id:"pro",tier:"pro",configured:true},{id:"offline",tier:"lite",configured:false}];
function fixture(){
  let now=Date.UTC(2026,11,5,12,0,0);
  const clock=()=>now,policy=createSyntheticManagedPolicy([{...a,billingEnabled:true,row:null},{...b,billingEnabled:true,row:null}],models,clock);
  return {policy,meter:createSyntheticManagedMeter(policy.entitlement,clock),advance:ms=>{now+=ms}};
}
test("one logical run charged once, different scope and no run ID charged independently, TTL enforced",()=>{
  const {meter,advance}=fixture();
  assert.deepEqual(meter.charge(a,"run-1"),{status:200,charged:true});
  assert.deepEqual(meter.charge(a,"run-1"),{status:200,charged:false});
  assert.deepEqual(meter.charge(b,"run-1"),{status:200,charged:true});
  assert.deepEqual(meter.charge({...a,accountId:b.accountId},"run-1"),{status:403});
  assert.deepEqual(meter.charge(a),{status:200,charged:true});
  assert.deepEqual(meter.charge(a),{status:200,charged:true});
  assert.equal(meter.acceptedUnits(a),3);assert.equal(meter.acceptedUnits(b),1);
  advance(3599000);
  assert.deepEqual(meter.charge(a,"run-1"),{status:200,charged:false});
  advance(1000);
  assert.deepEqual(meter.charge(a,"run-1"),{status:200,charged:true});
  assert.equal(meter.acceptedUnits(a),4);
});
test("rejected first run has no free retry; admitted same run remains deduped",()=>{
  const {meter,advance}=fixture();
  for(let i=0;i<10;i++)assert.equal(meter.charge(a,"r"+i).status,200);
  assert.deepEqual(meter.charge(a,"over"),{status:429,window:"minute"});
  assert.deepEqual(meter.charge(a,"over"),{status:429,window:"minute"});
  assert.deepEqual(meter.charge(a,"r0"),{status:200,charged:false});
  assert.equal(meter.acceptedUnits(a),10);
  assert.deepEqual(meter.charge(b,"over"),{status:200,charged:true});
  advance(60000);
  assert.deepEqual(meter.charge(a,"over"),{status:200,charged:true});
  assert.equal(meter.acceptedUnits(a),11);
});
test("UTC day window persists across minute reset and clears at midnight",()=>{
  const {meter,advance}=fixture();
  for(let minute=0;minute<5;minute++){
    for(let i=0;i<10;i++)assert.equal(meter.charge(a,"d"+minute+"-"+i).status,200);
    advance(60000);
  }
  assert.deepEqual(meter.charge(a,"day-over"),{status:429,window:"day"});
  assert.equal(meter.acceptedUnits(a),50);
  advance(12*60*60*1000);
  assert.deepEqual(meter.charge(a,"day-over"),{status:200,charged:true});
});
test("legacy accepted metering precedes model decision, no refund on uncertain outcome",async()=>{
  const {meter,policy}=fixture();let providerCalls=0;
  // No port bound: known unbound rejection is before the meter by contract.
  assert.equal(meter.acceptedUnits(a),0);
  // A hypothetical bound legacy-order adapter: charge then resolve. This
  // intentionally differs from Wave75 HTTP catalog prefilter, and is not
  // wired into the production route.
  const turn=async(model,runId,loseAck=false)=>{
    const charge=meter.charge(a,runId);if(charge.status!==200)return charge;
    const decision=policy.decide(a,model);if(decision.status!==200)return decision;
    providerCalls++;
    if(loseAck)throw Error("uncertain provider outcome");
    return decision;
  };
  assert.deepEqual(await turn("pro","denied"),{status:403,reason:"MODEL_DENIED"});
  assert.equal(providerCalls,0);assert.equal(meter.acceptedUnits(a),1);
  assert.deepEqual(await turn("offline","unconfigured"),{status:503,reason:"MODEL_UNAVAILABLE"});
  assert.equal(providerCalls,0);assert.equal(meter.acceptedUnits(a),2);
  await assert.rejects(turn("lite","lost",true),/uncertain provider outcome/);
  assert.equal(meter.acceptedUnits(a),3);assert.equal(providerCalls,1);
  assert.deepEqual(meter.charge(a,"lost"),{status:200,charged:false});
  assert.equal(meter.acceptedUnits(a),3);assert.equal(providerCalls,1,"meter replay is not a provider retry");
  assert.equal(meter.acceptedUnits(b),0);
});
