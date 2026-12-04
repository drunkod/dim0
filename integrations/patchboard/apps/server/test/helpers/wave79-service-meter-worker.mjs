import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createFixtureUsageStore} from "./wave77-usage-store.ts";
import {createDurableManagedMeter} from "./wave77-durable-meter.ts";
import {createSyntheticManagedPolicy,syntheticScopeKey} from "./wave76-managed-policy.ts";
import {createFixtureServiceMeter} from "./wave79-service-meter.ts";
// Disposable child receives only synthetic verified pair, service name and run
// correlation. No prompt, code, PDF, provider configuration or credential.
const [file,rawScope,service,runId]=process.argv.slice(2);
assert.ok(file&&rawScope&&service&&runId);
const scope=JSON.parse(rawScope),clock=()=>Date.UTC(2026,11,5,12),db=new DatabaseSync(file);
try{
  const store=createFixtureUsageStore(db),policy=createSyntheticManagedPolicy([{...scope,billingEnabled:true,row:null}],[{id:"fixture-lite",tier:"lite",configured:true}],clock);
  const meter=createDurableManagedMeter(store,policy.entitlement,clock);
  const accounting=createFixtureServiceMeter(meter,(actual,kind,lane)=>syntheticScopeKey(actual)===syntheticScopeKey(scope)&&["model","search","fetch","code","parse"].includes(kind)&&lane==="managed");
  let providerCalls=0;
  const result=await accounting.dispatch(scope,service,"managed",runId,async()=>{providerCalls++;return "controlled"});
  console.log(JSON.stringify({status:result.admission.status,charged:result.admission.charged??false,providerCalls,usage:store.snapshot(scope)}));
}finally{db.close()}
