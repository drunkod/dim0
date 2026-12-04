import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {assistantManagedModelRequest,consumeManagedQuotaRejection,ManagedModelPortError} from "../src/assistant-managed-model-route.ts";
import {installAccountDeletionFence,hasOutstandingAccountWork} from "../src/account-adapters/account-deletion-fence.ts";
import {runNativeAccountRequest} from "../src/account-adapters/account-native-work.ts";
import {createSyntheticManagedPolicy} from "./helpers/wave76-managed-policy.ts";
import {createFixtureUsageStore} from "./helpers/wave77-usage-store.ts";
import {createDurableManagedMeter} from "./helpers/wave77-durable-meter.ts";
import {createFixtureMeteredPort} from "./helpers/wave77-metered-port.ts";

const a={subjectId:"subject-a",accountId:"account-a"},b={subjectId:"subject-b",accountId:"account-b"},clock=()=>Date.UTC(2026,11,5,12);
const id=i=>"00000000-0000-4000-8000-"+i.toString(16).padStart(12,"0");
const origin="https://wave78-quota-proof.invalid",path="/patchboard-private/api/assistant-model/complete";
const req=(scope,runId=id(20))=>new Request(origin+path,{method:"POST",headers:{origin,"x-expected-subject-id":scope.subjectId,"x-expected-account-id":scope.accountId,"x-run-id":runId},
  body:JSON.stringify({model:"auto",messages:[{role:"user",content:"synthetic request"}]})});
const same429=()=>Response.json({error:"MANAGED_MODEL_UNAVAILABLE"},{status:429,headers:{"cache-control":"no-store","referrer-policy":"no-referrer"}});
const query="SELECT id,subject_id,operation,worker_id,opened_at_ms,operation_identity FROM patchboard_account_work_lease ORDER BY id";
test("only exact trusted quota decision has a one-use request/response/lease proof",async()=>{
  const scope=a,lease={id:randomUUID(),subjectId:a.subjectId},request=req(a),copy=request.clone();
  let called=0;
  const port={catalog:async()=>({auto:true,models:["fixture-lite"]}),admitRun:async(...args)=>{
    assert.deepEqual(args,[scope,id(20),request.signal]);return {kind:"quota_refused",window:"day"};
  },completeAuthorizedTurn:async()=>{called++;throw Error("unexpected dispatch")}};
  const response=await assistantManagedModelRequest(request,scope,port,lease);
  assert.equal(response.status,429);assert.equal(called,0);
  assert.equal(consumeManagedQuotaRejection(request,same429(),lease),false);
  assert.equal(consumeManagedQuotaRejection(request,response.clone(),lease),false);
  assert.equal(consumeManagedQuotaRejection(copy,response,lease),false);
  assert.equal(consumeManagedQuotaRejection(request,response,{...lease}),false);
  const mismatchReq=req(a),mismatchLease={id:randomUUID(),subjectId:b.subjectId};
  const mismatch=await assistantManagedModelRequest(mismatchReq,a,{...port,admitRun:async()=>({kind:"quota_refused",window:"minute"})},mismatchLease);
  assert.equal(consumeManagedQuotaRejection(mismatchReq,mismatch,mismatchLease),false);
  assert.equal(consumeManagedQuotaRejection(request,response,lease),true);
  assert.equal(consumeManagedQuotaRejection(request,response,lease),false);
});
test("identical quota HTTP outcomes retain only uncertain dispatch and forged leases across restart",{timeout:30000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"wave78-quota-proof-")),file=join(root,"fixture.sqlite");
  let db=new DatabaseSync(file);
  const leases={},calls=[];
  try{
    installAccountDeletionFence(db);
    const store=createFixtureUsageStore(db),policy=createSyntheticManagedPolicy([{...a,billingEnabled:true,row:null},{...b,billingEnabled:true,row:null}],[{id:"fixture-lite",tier:"lite",configured:true}],clock);
    const meter=createDurableManagedMeter(store,policy.entitlement,clock);
    const port=createFixtureMeteredPort(policy,meter,async(scope,input,signal,runId)=>{calls.push({scope,runId});throw new ManagedModelPortError(429)});
    const rows=()=>db.prepare(query).all().map(r=>({...r}));
    const run=(key,scope,r,action)=>runNativeAccountRequest(db,scope.subjectId,r,async lease=>{
      assert.ok(lease);leases[key]=lease.id;return action(lease);
    },true);
    const send=(key,scope,r)=>run(key,scope,r,lease=>assistantManagedModelRequest(r,scope,port,lease));
    const upstream=await send("upstreamB",b,req(b));assert.equal(upstream.status,429);
    const bUsage=store.snapshot(b),bRows=rows();assert.equal(bUsage.units,1);assert.equal(bRows.length,1);
    for(let i=0;i<10;i++)assert.equal(meter.charge(a,id(i)).status,200);
    for(const key of ["refused","refusedRetry"]){
      const r=await send(key,a,req(a));assert.equal(r.status,429);
      assert.deepEqual(await r.json(),{error:"MANAGED_MODEL_UNAVAILABLE"});assert.deepEqual(rows(),bRows);
    }
    const forged=await run("forgedA",a,req(a),async()=>same429());
    assert.equal(forged.status,429);assert.deepEqual(await forged.json(),await upstream.json());
    const throwingRequest=req(a),thrown=await run("throwingAdmission",a,throwingRequest,lease=>assistantManagedModelRequest(throwingRequest,a,{
      catalog:port.catalog,admitRun:async()=>{throw new ManagedModelPortError(429)},completeAuthorizedTurn:async()=>{throw Error("unexpected")}
    },lease));
    assert.equal(thrown.status,429);
    await assert.rejects(run("timeoutA",a,req(a),async()=>{throw Error("fixture timeout")}),/fixture timeout/);
    const genericRequest=req(a),generic=await run("genericPortA",a,genericRequest,lease=>assistantManagedModelRequest(genericRequest,a,{
      catalog:port.catalog,completeAuthorizedTurn:async()=>{calls.push({scope:a,runId:id(20)});throw new ManagedModelPortError(429)}
    },lease));assert.equal(generic.status,429);
    const aUsage=store.snapshot(a),exact=rows();assert.equal(aUsage.units,10);
    assert.deepEqual(aUsage.counters.map(x=>[x.window,x.count]),[["day",10],["minute",12],["month",10]]);
    assert.ok(!aUsage.runs.some(x=>x.runId===id(20)));
    assert.deepEqual(calls,[{scope:b,runId:id(20)},{scope:a,runId:id(20)}]);
    assert.deepEqual(exact.map(r=>r.id).sort(),[leases.upstreamB,leases.forgedA,leases.throwingAdmission,leases.timeoutA,leases.genericPortA].sort());
    assert.deepEqual(exact.filter(r=>r.subject_id===b.subjectId),bRows);
    assert.deepEqual(store.snapshot(b),bUsage);
    assert.ok(hasOutstandingAccountWork(db,a.subjectId)&&hasOutstandingAccountWork(db,b.subjectId));
    db.close();db=null;
    const moduleUrl=new URL("./helpers/wave77-usage-store.ts",import.meta.url).href;
    const child=`
      import {DatabaseSync} from "node:sqlite";
      const [file,moduleUrl,query,a,b]=process.argv.slice(1);
      const {createFixtureUsageStore}=await import(moduleUrl);
      const db=new DatabaseSync(file),store=createFixtureUsageStore(db);
      console.log(JSON.stringify({a:store.snapshot(JSON.parse(a)),b:store.snapshot(JSON.parse(b)),rows:db.prepare(query).all()}));db.close();
    `;
    const reopened=JSON.parse(execFileSync(process.execPath,["--import","tsx","--input-type=module","-e",child,file,moduleUrl,query,JSON.stringify(a),JSON.stringify(b)],{encoding:"utf8"}));
    assert.deepEqual(reopened,{a:aUsage,b:bUsage,rows:exact});
    console.log("WAVE78_QUOTA_EXACT_RESTART "+JSON.stringify({settled:[leases.refused,leases.refusedRetry],outstanding:exact.map(r=>({id:r.id,subject:r.subject_id})),aUsage,bUsage,providerCalls:calls.length,secondAccountUnchanged:true,reopened:true}));
  }finally{db?.close();await rm(root,{recursive:true,force:true})}
});
