import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {assistantManagedModelRequest,consumeUnboundManagedModelRejection} from "../src/assistant-managed-model-route.ts";
import {installAccountDeletionFence,hasOutstandingAccountWork} from "../src/account-adapters/account-deletion-fence.ts";
import {runNativeAccountRequest,nativeAccountWorkerId,isNativeAccountWorkActive} from "../src/account-adapters/account-native-work.ts";

const origin="https://wave76-lease-fixture.localhost",path="/patchboard-private/api/assistant-model/complete";
const request=scope=>new Request(origin+path,{method:"POST",headers:{origin,"content-type":"application/json",
  "x-expected-account-id":scope.accountId,"x-expected-subject-id":scope.subjectId},
  body:JSON.stringify({model:"fixture-a",messages:[{role:"user",content:"Disposable synthetic turn"}]})});
const same503=()=>Response.json({error:"MANAGED_MODEL_UNAVAILABLE"},{status:503,headers:{"cache-control":"no-store","referrer-policy":"no-referrer"}});
const query="SELECT id,subject_id,operation,worker_id,opened_at_ms,operation_identity FROM patchboard_account_work_lease ORDER BY id";

test("only exact unbound proof is consumable, never copied status, request, response, or lease",async()=>{
  const scope={subjectId:"subject-a",accountId:"account-a"},r=request(scope),lease={id:uid(),subjectId:scope.subjectId};
  const response=await assistantManagedModelRequest(r,scope,undefined,lease);
  assert.equal(response.status,503);assert.equal(r.bodyUsed,false);
  assert.equal(consumeUnboundManagedModelRejection(r,same503(),lease),false);
  assert.equal(consumeUnboundManagedModelRejection(r,response.clone(),lease),false);
  assert.equal(consumeUnboundManagedModelRejection(r.clone(),response,lease),false);
  assert.equal(consumeUnboundManagedModelRejection(r,response,{...lease}),false);
  const mismatch=await assistantManagedModelRequest(r,scope,undefined,{id:uid(),subjectId:"other"});
  assert.equal(consumeUnboundManagedModelRejection(r,mismatch,lease),false);
  assert.equal(consumeUnboundManagedModelRejection(r,response,lease),true);
  assert.equal(consumeUnboundManagedModelRejection(r,response,lease),false);
});

test("identical 503s have different exact lease states after independent worker reopen",{timeout:30000},async()=>{
  const dir=await mkdtemp(join(tmpdir(),"wave76-managed-leases-")),file=join(dir,"leases.sqlite");
  let db=new DatabaseSync(file);
  const a={subjectId:uid(),accountId:uid()},b={subjectId:uid(),accountId:uid()};
  const admitted={},providerCalls=[];
  const rows=()=>db.prepare(query).all().map(row=>({...row}));
  const run=(key,scope,r,action)=>runNativeAccountRequest(db,scope.subjectId,r,async lease=>{
    assert.ok(lease);admitted[key]=lease.id;
    assert.equal(isNativeAccountWorkActive(lease.id),true);
    assert.ok(rows().some(row=>row.id===lease.id&&row.subject_id===scope.subjectId&&row.worker_id===nativeAccountWorkerId));
    return action(lease);
  },true,{trackRead:true});
  try{
    installAccountDeletionFence(db);
    const sentinel=await run("sentinel",b,request(b),async()=>same503());
    assert.equal(sentinel.status,503);
    const bBefore=rows();assert.equal(bBefore.length,1);assert.equal(bBefore[0].id,admitted.sentinel);
    const r=request(a),known=await run("known",a,r,lease=>assistantManagedModelRequest(r,a,undefined,lease));
    assert.equal(known.status,503);assert.equal(r.bodyUsed,false);assert.deepEqual(rows(),bBefore);
    const uncertainRequest=request(a);
    const uncertain=await run("uncertain",a,uncertainRequest,lease=>assistantManagedModelRequest(uncertainRequest,a,{
      catalog:async()=>({auto:true,models:["fixture-a"]}),
      completeAuthorizedTurn:async(scope,input)=>{providerCalls.push({scope,model:input.model});throw Error("provider acknowledgement lost")},
    },lease));
    assert.equal(uncertain.status,known.status);
    assert.deepEqual(await uncertain.json(),await known.json());
    assert.deepEqual(providerCalls,[{scope:a,model:"fixture-a"}]);
    assert.equal(uncertainRequest.bodyUsed,true);
    await run("forged",a,request(a),async()=>same503());
    await run("quota",a,request(a),async()=>Response.json({error:"MANAGED_MODEL_UNAVAILABLE"},{status:429}));
    await assert.rejects(run("timeout",a,request(a),async()=>{throw Error("fixture timeout")}),/fixture timeout/);
    const exactBefore=rows();
    assert.deepEqual(exactBefore.map(row=>row.id).sort(),[admitted.sentinel,admitted.uncertain,admitted.forged,admitted.quota,admitted.timeout].sort());
    assert.ok(exactBefore.every(row=>!isNativeAccountWorkActive(row.id)));
    assert.equal(hasOutstandingAccountWork(db,a.subjectId),true);assert.equal(hasOutstandingAccountWork(db,b.subjectId),true);
    assert.deepEqual(exactBefore.filter(row=>row.subject_id===b.subjectId),bBefore);
    db.close();db=null;
    const nativeModule=new URL("../src/account-adapters/account-native-work.ts",import.meta.url).href;
    const routeModule=new URL("../src/assistant-managed-model-route.ts",import.meta.url).href;
    const childScript=`
      import {DatabaseSync} from "node:sqlite";
      const [file,query,nativeModule,routeModule,subject,account,origin,path]=process.argv.slice(1);
      const {nativeAccountWorkerId,runNativeAccountRequest}=await import(nativeModule);
      const {assistantManagedModelRequest}=await import(routeModule);
      const db=new DatabaseSync(file);
      const before=db.prepare(query).all();
      const scope={subjectId:subject,accountId:account};
      const r=new Request(origin+path,{method:"POST",headers:{origin,"x-expected-subject-id":subject,"x-expected-account-id":account},body:"unread"});
      const result=await runNativeAccountRequest(db,subject,r,lease=>assistantManagedModelRequest(r,scope,undefined,lease),true);
      const after=db.prepare(query).all();
      console.log(JSON.stringify({worker:nativeAccountWorkerId,before,after,status:result.status,bodyUsed:r.bodyUsed}));
      db.close();
    `;
    const reopened=JSON.parse(execFileSync(process.execPath,["--import","tsx","--input-type=module","-e",childScript,file,query,nativeModule,routeModule,b.subjectId,b.accountId,origin,path],{encoding:"utf8"}));
    assert.notEqual(reopened.worker,nativeAccountWorkerId);
    assert.equal(reopened.status,503);assert.equal(reopened.bodyUsed,false);
    assert.deepEqual(reopened.before,exactBefore);assert.deepEqual(reopened.after,exactBefore);
    assert.deepEqual(reopened.after.filter(row=>row.subject_id===b.subjectId),bBefore);
    console.log("WAVE76_EXACT_LEASE_RESTART "+JSON.stringify({known:admitted.known,uncertain:admitted.uncertain,remaining:exactBefore.map(r=>({id:r.id,subject:r.subject_id,operation:r.operation})),providerCalls:providerCalls.length,unchangedSecondAccount:true,newWorker:true}));
  }finally{db?.close();await rm(dir,{recursive:true,force:true})}
});
