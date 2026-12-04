import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {assistantManagedModelRequest} from "../src/assistant-managed-model-route.ts";
import {createFixtureUsageStore} from "./helpers/wave77-usage-store.ts";
import {createSyntheticManagedPolicy,syntheticScopeKey} from "./helpers/wave76-managed-policy.ts";
import {createDurableManagedMeter} from "./helpers/wave77-durable-meter.ts";
import {createFixtureMeteredPort} from "./helpers/wave77-metered-port.ts";
import {createFixtureServiceMeter} from "./helpers/wave79-service-meter.ts";

const a={subjectId:"subject-a",accountId:"account-a"},b={subjectId:"subject-b",accountId:"account-b"};
const id=i=>"00000000-0000-4000-8000-"+i.toString(16).padStart(12,"0"),clock=()=>Date.UTC(2026,11,5,12);
const origin="https://wave79-accounting.invalid",path="/patchboard-private/api/assistant-model/complete";
const request=(scope,runId,header={})=>new Request(origin+path,{method:"POST",headers:{origin,"x-expected-account-id":scope.accountId,"x-expected-subject-id":scope.subjectId,...(runId?{"x-run-id":runId}:{}),...header},
 body:JSON.stringify({model:"auto",messages:[{role:"user",content:"synthetic"}]})});
test("one durable admitted run spans managed model, search, fetch, code and parse; dispatch counts remain independent",{timeout:30000},async()=>{
  const dir=await mkdtemp(join(tmpdir(),"wave79-services-")),file=join(dir,"meter.sqlite");
  let db=new DatabaseSync(file);
  const calls=[];
  try{
    const store=createFixtureUsageStore(db),policy=createSyntheticManagedPolicy([a,b].map(s=>({...s,billingEnabled:true,row:null})),[{id:"fixture-lite",tier:"lite",configured:true}],clock);
    const meter=createDurableManagedMeter(store,policy.entitlement,clock);
    const services=createFixtureServiceMeter(meter,(scope,service,lane)=>[a,b].some(s=>syntheticScopeKey(s)===syntheticScopeKey(scope))&&!(syntheticScopeKey(scope)===syntheticScopeKey(b)&&service==="parse")&&lane!=="keyless-search");
    const port=createFixtureMeteredPort(policy,meter,async(scope,input,signal,runId)=>{
      calls.push({scope,service:"model",runId});return {choices:[{message:{role:"assistant",content:"controlled"}}]};
    });
    const model=(scope,runId,headers)=>assistantManagedModelRequest(request(scope,runId,headers),scope,port);
    const service=(scope,kind,lane,runId)=>services.dispatch(scope,kind,lane,runId,async()=>{calls.push({scope,service:kind,lane,runId});return "controlled"});
    const run=id(1);
    // Model-first and tool-first share the exact same fixture meter.
    assert.equal((await model(a,run,{"x-provider-key":"fixture-header-ignored"})).status,200);
    for(const kind of ["search","fetch","code","parse"]){
      const result=await service(a,kind,"managed",run);
      assert.deepEqual(result.admission,{status:200,charged:false});assert.equal(result.dispatched,true);
    }
    assert.equal((await model(a,run)).status,200);
    assert.equal(store.snapshot(a).units,1);assert.equal(calls.length,6);
    assert.deepEqual((await service(a,"search","managed",id(2))).admission,{status:200,charged:true});
    assert.equal((await model(a,id(2))).status,200);
    assert.equal(store.snapshot(a).units,2);assert.equal(calls.length,8);
    // Trusted BYOK route does not create an accepted run; later managed call does.
    for(const kind of ["code","parse","fetch","search"]){
      assert.deepEqual((await service(a,kind,"byok-relay",id(3))).admission,{status:200,charged:false,exempt:true});
    }
    assert.equal(store.snapshot(a).units,2);assert.ok(!store.snapshot(a).runs.some(r=>r.runId===id(3)));
    assert.equal((await model(a,id(3))).status,200);assert.equal(store.snapshot(a).units,3);
    const spoof=await service(a,"model","byok-relay",id(4));assert.deepEqual(spoof.admission,{status:200,charged:true});
    const keyless=createFixtureServiceMeter(meter,(scope,kind,lane)=>syntheticScopeKey(scope)===syntheticScopeKey(a)&&kind==="search"&&lane==="keyless-search");
    const free=await keyless.dispatch(a,"search","keyless-search",id(5),async()=>{calls.push({scope:a,service:"search",lane:"keyless-search",runId:id(5)});return "controlled"});
    assert.deepEqual(free.admission,{status:200,charged:false,exempt:true});
    assert.deepEqual(keyless.admit(a,"code","keyless-search",id(5)),{status:400});
    assert.equal(store.snapshot(a).units,4);
    // Missing run ID is an independent managed call, not the last chat's ID.
    assert.equal((await service(a,"parse","managed",undefined)).admission.charged,true);
    assert.equal((await service(a,"parse","managed",undefined)).admission.charged,true);
    assert.equal(store.snapshot(a).units,6);assert.equal(store.snapshot(a).runs.length,4);
    assert.equal((await service(b,"search","managed",run)).admission.charged,true);
    const beforeB=store.snapshot(b),beforeA=store.snapshot(a),beforeCalls=calls.length;
    for(const [scope,kind,lane,runId,status] of [[b,"parse","managed",run,403],[{...a,subjectId:"other"},"search","managed",run,403],[a,"code","managed","invalid",400],[b,"search","keyless-search",run,403]]){
      const denied=await service(scope,kind,lane,runId);assert.equal(denied.admission.status,status);assert.equal(denied.dispatched,false);
    }
    assert.deepEqual(store.snapshot(a),beforeA);assert.deepEqual(store.snapshot(b),beforeB);assert.equal(calls.length,beforeCalls);
    assert.equal(calls.length,18);
    db.close();db=null;
    const moduleUrl=new URL("./helpers/wave77-usage-store.ts",import.meta.url).href;
    const reopen=`
      import {DatabaseSync} from "node:sqlite";
      const [file,moduleUrl,rawA,rawB]=process.argv.slice(1);
      const {createFixtureUsageStore}=await import(moduleUrl);
      const db=new DatabaseSync(file),store=createFixtureUsageStore(db);
      console.log(JSON.stringify({a:store.snapshot(JSON.parse(rawA)),b:store.snapshot(JSON.parse(rawB))}));db.close();
    `;
    const persisted=JSON.parse(execFileSync(process.execPath,["--import","tsx","--input-type=module","-e",reopen,file,moduleUrl,JSON.stringify(a),JSON.stringify(b)],{encoding:"utf8"}));
    assert.deepEqual(persisted,{a:beforeA,b:beforeB});
    console.log("WAVE79_SHARED_SERVICE_ACCOUNTING "+JSON.stringify({firstRun:{runId:run,acceptedUnits:1,providerCalls:6},toolFirst:true,byokExempt:true,managedModelIgnoresKey:true,keylessExempt:true,standaloneUnits:2,providerCalls:calls.length,deniedDispatches:0,independentAccountUnits:1,persisted,reopened:true}));
  }finally{db?.close();await rm(dir,{recursive:true,force:true})}
});
