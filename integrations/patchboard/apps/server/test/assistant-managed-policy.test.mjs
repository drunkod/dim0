import test from "node:test";
import assert from "node:assert/strict";
import {createSyntheticManagedPolicy,syntheticRunLimits} from "./helpers/wave76-managed-policy.ts";

const now=Date.UTC(2026,11,5),clock=()=>now;
const a={subjectId:"subject-a",accountId:"account-a"},b={subjectId:"subject-b",accountId:"account-b"},
  c={subjectId:"subject-c",accountId:"account-c"},d={subjectId:"subject-d",accountId:"account-d"},
  e={subjectId:"subject-e",accountId:"account-e"};
const row=(scope,plan,status)=>({accountId:scope.accountId,plan,status,cancelAtPeriodEnd:false,periodStartMs:null,periodEndMs:null,boardQuotaVersion:1});
const accounts=[
  {...a,billingEnabled:true,row:row(a,"free","active")},
  {...b,billingEnabled:true,row:row(b,"plus","active")},
  {...c,billingEnabled:true,row:row(c,"plus","incomplete")},
  {...d,billingEnabled:true,row:row(d,"basic","past_due")},
  {...e,billingEnabled:false,row:null},
];
const models=[{id:"fixture-lite",tier:"lite",configured:true},{id:"fixture-pro",tier:"pro",configured:true},
  {id:"fixture-missing",tier:"lite",configured:false}];
test("synthetic catalog and model decisions agree for exact account, effective tier and configured model",()=>{
  const policy=createSyntheticManagedPolicy(accounts,models,clock);
  for(const scope of [a,c,d]){
    assert.deepEqual(policy.catalog(scope),{auto:true,models:["fixture-lite"]});
    assert.deepEqual(policy.decide(scope,"fixture-pro"),{status:403,reason:"MODEL_DENIED"});
    assert.deepEqual(policy.decide(scope,"auto","complex"),{status:200,model:"fixture-lite"});
  }
  for(const scope of [b,e]){
    assert.deepEqual(policy.catalog(scope),{auto:true,models:["fixture-lite","fixture-pro"]});
    assert.deepEqual(policy.decide(scope,"auto","complex"),{status:200,model:"fixture-pro"});
    assert.deepEqual(policy.decide(scope,"auto","simple"),{status:200,model:"fixture-lite"});
  }
  for(const scope of [a,b,c,d,e]){
    for(const id of policy.catalog(scope).models)assert.deepEqual(policy.decide(scope,id),{status:200,model:id});
    assert.deepEqual(policy.decide(scope,"fixture-missing"),{status:503,reason:"MODEL_UNAVAILABLE"});
    assert.deepEqual(policy.decide(scope,"unknown"),{status:403,reason:"MODEL_DENIED"});
  }
  const wrong={...a,accountId:b.accountId};
  assert.deepEqual(policy.catalog(wrong),{auto:false,models:[]});
  assert.deepEqual(policy.decide(wrong,"fixture-pro"),{status:403,reason:"ACCOUNT_CHANGED"});
  const bad=createSyntheticManagedPolicy([{...a,billingEnabled:true,row:row(b,"plus","active")}],models,clock);
  assert.deepEqual(bad.catalog(a),{auto:false,models:[]});
  assert.equal(bad.decide(a,"fixture-pro").status,403);
});
test("auto cannot fall back to a denied tier and plan limits match original policy",()=>{
  const policy=createSyntheticManagedPolicy(accounts,models.filter(m=>m.tier==="pro"),clock);
  assert.deepEqual(policy.catalog(a),{auto:false,models:[]});
  assert.deepEqual(policy.decide(a,"auto","complex"),{status:503,reason:"MODEL_UNAVAILABLE"});
  assert.deepEqual(policy.decide(b,"auto","simple"),{status:200,model:"fixture-pro"});
  assert.deepEqual(syntheticRunLimits(policy.entitlement(a)),{minute:10,day:50,month:750});
  assert.deepEqual(syntheticRunLimits(policy.entitlement(d)),{minute:20,day:150,month:3000});
  assert.deepEqual(syntheticRunLimits(policy.entitlement(b)),{minute:40,day:1000,month:null});
  assert.deepEqual(syntheticRunLimits(policy.entitlement(e)),{minute:60,day:null,month:null});
});
