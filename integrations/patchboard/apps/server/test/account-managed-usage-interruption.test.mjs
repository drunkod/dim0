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

const a={subjectId:"subject-a",accountId:"account-a"},b={subjectId:"subject-b",accountId:"account-b"};
const id="00000000-0000-4000-8000-000000000001",now=Date.UTC(2026,11,5,12),clock=()=>now;
const origin="https://wave77-interruption.invalid",path="/patchboard-private/api/assistant-model/complete";
const query="SELECT id,subject_id,operation,worker_id,opened_at_ms,operation_identity FROM patchboard_account_work_lease ORDER BY id";
const req=scope=>new Request(origin+path,{method:"POST",headers:{origin,"x-expected-subject-id":scope.subjectId,"x-expected-account-id":scope.accountId,"x-run-id":id},body:JSON.stringify({model:"auto",messages:[{role:"user",content:"synthetic lost acknowledgement"}]})});
test("interrupted provider keeps admitted usage and exact unresolved lease after independent reopen",{timeout:30000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"wave77-usage-interruption-")),file=join(root,"fixture.sqlite");
  let db=new DatabaseSync(file);
  const scopeRows=[{...a,billingEnabled:true,row:null},{...b,billingEnabled:true,row:null}];
  const store=createFixtureUsageStore(db),policy=createSyntheticManagedPolicy(scopeRows,[{id:"fixture-lite",tier:"lite",configured:true}],clock);
  const meter=createDurableManagedMeter(store,policy.entitlement,clock);
  const rows=()=>db.prepare(query).all().map(row=>({...row}));
  const leases={},calls=[];
  const port=createFixtureMeteredPort(policy,meter,async(scope,input,signal,runId)=>{
    calls.push({scope,runId,model:input.model});assert.equal(store.snapshot(scope).units,1);
    throw Error("controlled provider acknowledgement lost");
  });
  const run=(key,scope,r,action)=>runNativeAccountRequest(db,scope.subjectId,r,async lease=>{
    assert.ok(lease);leases[key]=lease.id;return action(lease);
  },true);
  try{
    installAccountDeletionFence(db);
    const sentinel=await run("sentinel",b,req(b),async()=>Response.json({error:"COMMIT_OUTCOME_UNKNOWN"},{status:503}));
    assert.equal(sentinel.status,503);const bBefore=rows();assert.equal(bBefore.length,1);
    const dispatched=req(a),lost=await run("lost",a,dispatched,lease=>assistantManagedModelRequest(dispatched,a,port,lease));
    assert.equal(lost.status,503);assert.equal(dispatched.bodyUsed,true);assert.equal(calls.length,1);
    assert.deepEqual(calls,[{scope:a,runId:id,model:"fixture-lite"}]);
    const accepted=store.snapshot(a);assert.equal(accepted.units,1);
    assert.deepEqual(accepted.runs,[{runId:id,acceptedAt:now,expiresAt:now+3600000}]);
    assert.ok(accepted.counters.length===3&&accepted.counters.every(x=>x.count===1));
    const exact=rows();assert.equal(exact.length,2);assert.ok(exact.some(r=>r.id===leases.lost&&r.worker_id===nativeAccountWorkerId));
    for(const [key,scope] of [["knownA",a],["knownB",b]]){
      const request=req(scope),response=await run(key,scope,request,lease=>assistantManagedModelRequest(request,scope,undefined,lease));
      assert.equal(response.status,503);assert.equal(request.bodyUsed,false);
      assert.deepEqual(await response.json(),{error:"MANAGED_MODEL_UNAVAILABLE"});
      assert.deepEqual(rows(),exact);
    }
    assert.deepEqual(await lost.json(),{error:"MANAGED_MODEL_UNAVAILABLE"});
    assert.equal(calls.length,1);assert.deepEqual(store.snapshot(a),accepted);
    const other=store.snapshot(b);assert.deepEqual(other,{units:0,runs:[],counters:[]});
    assert.equal(hasOutstandingAccountWork(db,a.subjectId),true);assert.equal(hasOutstandingAccountWork(db,b.subjectId),true);
    db.close();db=null;
    const moduleUrl=new URL("./helpers/wave77-usage-store.ts",import.meta.url).href;
    const childScript=`
      import {DatabaseSync} from "node:sqlite";
      const [file,moduleUrl,query,rawA,rawB]=process.argv.slice(1);
      const {createFixtureUsageStore}=await import(moduleUrl);
      const db=new DatabaseSync(file),store=createFixtureUsageStore(db);
      console.log(JSON.stringify({a:store.snapshot(JSON.parse(rawA)),b:store.snapshot(JSON.parse(rawB)),leases:db.prepare(query).all()}));
      db.close();
    `;
    const reopened=JSON.parse(execFileSync(process.execPath,["--import","tsx","--input-type=module","-e",childScript,file,moduleUrl,query,JSON.stringify(a),JSON.stringify(b)],{encoding:"utf8"}));
    assert.deepEqual(reopened,{a:accepted,b:other,leases:exact});
    assert.deepEqual(reopened.leases.filter(x=>x.subject_id===b.subjectId),bBefore);
    console.log("WAVE77_USAGE_INTERRUPTED "+JSON.stringify({providerCalls:calls.length,accepted:reopened.a,uncertainLeaseId:leases.lost,unboundLeaseIds:[leases.knownA,leases.knownB],outstanding:reopened.leases,unchangedSecondAccount:true,newProcess:true}));
  }finally{db?.close();await rm(root,{recursive:true,force:true})}
});
