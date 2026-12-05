import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {assistantManagedModelRequest} from "../src/assistant-managed-model-route.ts";
import {installAccountDeletionFence,hasOutstandingAccountWork} from "../src/account-adapters/account-deletion-fence.ts";
import {runNativeAccountRequest,nativeAccountWorkerId} from "../src/account-adapters/account-native-work.ts";
import {createSyntheticManagedPolicy} from "./helpers/wave76-managed-policy.ts";
import {createFixtureUsageStore} from "./helpers/wave77-usage-store.ts";
import {createDurableManagedMeter} from "./helpers/wave77-durable-meter.ts";
import {createFixtureMeteredPort} from "./helpers/wave77-metered-port.ts";

const a={subjectId:"subject-a",accountId:"account-a"},clock=()=>Date.UTC(2026,11,5,12);
const runId=i=>"00000000-0000-4000-8000-"+i.toString(16).padStart(12,"0");
const origin="https://wave78-refusal.invalid",path="/patchboard-private/api/assistant-model/complete";
const query="SELECT id,subject_id,operation,worker_id,opened_at_ms,operation_identity FROM patchboard_account_work_lease ORDER BY id";
test("confirmed metered refusal settles its own native-work lease before independent reopen",{timeout:30000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"wave78-quota-refusal-")),file=join(root,"fixture.sqlite");
  let db=new DatabaseSync(file);
  try{
    installAccountDeletionFence(db);
    const store=createFixtureUsageStore(db),policy=createSyntheticManagedPolicy([{...a,billingEnabled:true,row:null}],[{id:"fixture-lite",tier:"lite",configured:true}],clock);
    const meter=createDurableManagedMeter(store,policy.entitlement,clock);
    for(let i=0;i<10;i++)assert.equal(meter.charge(a,runId(i)).status,200);
    let providerCalls=0,leaseId;
    const port=createFixtureMeteredPort(policy,meter,async()=>{providerCalls++;throw Error("unexpected dispatch")});
    const request=new Request(origin+path,{method:"POST",headers:{origin,"x-expected-subject-id":a.subjectId,"x-expected-account-id":a.accountId,"x-run-id":runId(10)},
      body:JSON.stringify({model:"auto",messages:[{role:"user",content:"synthetic quota refusal"}]})});
    const response=await runNativeAccountRequest(db,a.subjectId,request,async lease=>{
      assert.ok(lease);leaseId=lease.id;
      const row=db.prepare(query).get();assert.equal(row.id,leaseId);assert.equal(row.worker_id,nativeAccountWorkerId);
      assert.equal(row.subject_id,a.subjectId);
      return assistantManagedModelRequest(request,a,port,lease);
    },true);
    assert.equal(response.status,429);assert.deepEqual(await response.json(),{error:"MANAGED_MODEL_UNAVAILABLE"});
    assert.equal(providerCalls,0);assert.equal(request.bodyUsed,true);
    const usage=store.snapshot(a),rows=db.prepare(query).all().map(row=>({...row}));
    assert.equal(usage.units,10);assert.equal(usage.runs.length,10);
    assert.ok(!usage.runs.some(x=>x.runId===runId(10)));
    assert.deepEqual(usage.counters.map(x=>[x.window,x.count]),[["day",10],["minute",11],["month",10]]);
    const outstanding=hasOutstandingAccountWork(db,a.subjectId);
    db.close();db=null;
    const moduleUrl=new URL("./helpers/wave77-usage-store.ts",import.meta.url).href;
    const code=`
      import {DatabaseSync} from "node:sqlite";
      const [file,moduleUrl,query,raw]=process.argv.slice(1);
      const {createFixtureUsageStore}=await import(moduleUrl);
      const db=new DatabaseSync(file),store=createFixtureUsageStore(db);
      console.log(JSON.stringify({rows:db.prepare(query).all(),usage:store.snapshot(JSON.parse(raw))}));db.close();
    `;
    const reopened=JSON.parse(execFileSync(process.execPath,["--import","tsx","--input-type=module","-e",code,file,moduleUrl,query,JSON.stringify(a)],{encoding:"utf8"}));
    assert.deepEqual(reopened,{rows,usage});
    console.log("WAVE78_QUOTA_REFUSAL "+JSON.stringify({status:response.status,providerCalls,leaseId,outstanding,remainingLeaseIds:rows.map(r=>r.id),usage,reopened:true}));
    assert.equal(outstanding,false,"confirmed pre-dispatch 429 must settle exact lease");
    assert.deepEqual(rows,[]);
  }finally{db?.close();await rm(root,{recursive:true,force:true})}
});
