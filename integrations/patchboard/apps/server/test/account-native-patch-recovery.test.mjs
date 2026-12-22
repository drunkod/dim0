import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm,writeFile,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {DatabaseSync} from "node:sqlite";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {installAccountDeletionFence,hasOutstandingAccountWork} from "../src/account-adapters/account-deletion-fence.ts";
import {runNativeAccountRequest,nativeAccountWorkerId} from "../src/account-adapters/account-native-work.ts";
import {bindNativePatchLease,bindNativeScheduleSupplementLease,reconcileTerminatedNativePatchLease} from "../src/account-adapters/account-native-patch-recovery.ts";
import {patchCanvasMarkdown,patchCommunityScheduleEvent} from "../src/canvas-versioned-patch.ts";
import {parseScheduleSupplementCommand} from "../src/community-view/schedule-supplement-command.ts";
import {createAccountDeletionDrain} from "../src/account-adapters/account-deletion-global-drain.ts";
import {GrantDrainPending} from "../src/account-adapters/grant-admission.ts";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
const open=root=>createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
const request=(path="patch")=>new Request("https://fixture.invalid/patchboard-private/api/canvas/"+path,{method:"POST"});
const unknown=()=>Response.json({error:"COMMIT_OUTCOME_UNKNOWN",retry_same_request_only:true},{status:503});
async function worker(root){
  const sql=new DatabaseSync(join(root,"auth-fixture.sqlite"));installAccountDeletionFence(sql);
  sql.exec("CREATE TABLE patchboard_jazz_identity(jazz_account_id TEXT PRIMARY KEY,auth_user_id TEXT UNIQUE NOT NULL)");
  const server=await open(root);
  try{
    const a=uid(),b=uid(),sa=uid(),sb=uid(),board=uid(),note=uid(),event=uid(),frame=uid(),config=uid();
    const identity={subjectId:sa,accountId:a,requestId:"fixture-deletion"};
    for(const [subject,account] of [[sa,a],[sb,b]])sql.prepare("INSERT INTO patchboard_jazz_identity VALUES(?,?)").run(account,subject);
    await server.db.insert(app.boards,{ownerId:b,title:"Independent board"},{id:board}).wait({tier:"global"});
    await server.db.insert(app.boardMembers,{boardId:board,userId:a,role:"editor"}).wait({tier:"global"});
    const payload={id:note,graphUid:board,type:"note",version:7,label:{markdown:"Initial"},content:{markdown:"Unchanged"},properties:{nodePosition:{type:"position",position:{x:7,y:8}}}};
    await server.db.insert(app.canvasEntities,{boardId:board,kind:"node",payload,version:7,updatedBy:b},{id:note}).wait({tier:"global"});
    const input={boardId:board,actorId:a,id:note,expectedVersion:7,requestId:"confirmed",patch:{label_markdown:"fixture committed"}};
    const originalMarkdown="Начало: 2027-01-03T10:00:00Z\nМесто сбора: южные ворота";
    for(const [id,kind,title,body,x,y,w,h] of [
      [frame,"slide","Schedule frame","",0,0,500,500],
      [config,"text","DIM0 Community Page",JSON.stringify({template:"schedule",frameId:frame,timeZone:"UTC"}),1000,1000,100,50],
      [event,"rectangle","Ride",originalMarkdown,50,50,100,50],
    ]){
      const payload={id,graphUid:board,type:"note",version:1,style:{type:kind},label:{markdown:title},content:{markdown:body},
        properties:{nodePosition:{type:"position",position:{x,y}},nodeSize:{type:"size",size:{width:w,height:h}}}};
      await server.db.insert(app.canvasEntities,{boardId:board,kind:"node",payload,version:1,updatedBy:b},{id}).wait({tier:"global"});
    }
    const supplement=parseScheduleSupplementCommand({board_id:board,entity_id:event,expected_version:1,request_id:"schedule-confirmed",
      config_id:config,expected_config_version:1,field_patch:{schedule_optional_description:"Only the authorized shared schedule supplement"}},a);
    const leases={};let enter,release;
    const entered=new Promise(r=>enter=r),wait=new Promise(r=>release=r);
    const held=runNativeAccountRequest(sql,sa,request(),async lease=>{
      leases.confirmed=lease.id;bindNativePatchLease(sql,lease,input);
      const committed=await patchCanvasMarkdown(server.db,input);assert.equal(committed.version,8);
      enter();await wait;return unknown();
    },true);
    await entered;
    const scheduleRequest=request("community-schedule-event");
    await runNativeAccountRequest(sql,sa,scheduleRequest,async lease=>{
      leases.supplement=lease.id;
      assert.throws(()=>bindNativePatchLease(sql,lease,input),/NATIVE_LEASE_IDENTITY_MISMATCH/);
      bindNativeScheduleSupplementLease(sql,lease,supplement);
      const result=await patchCommunityScheduleEvent(server.db,supplement);
      assert.equal(result.version,2);assert.equal(result.payload.content.markdown,originalMarkdown);
      assert.equal(result.payload.communityScheduleV1.optionalDescription,"Only the authorized shared schedule supplement");
      return unknown();
    },true);
    // A matching receipt for another fingerprint and a missing receipt must
    // both leave the durable lease unresolved; no patch is dispatched here.
    await runNativeAccountRequest(sql,sa,request(),async lease=>{leases.mismatch=lease.id;bindNativePatchLease(sql,lease,{...input,patch:{label_markdown:"different fixture"}});return unknown()},true);
    await runNativeAccountRequest(sql,sa,request(),async lease=>{leases.missing=lease.id;bindNativePatchLease(sql,lease,{...input,requestId:"missing",expectedVersion:8});return unknown()},true);
    await runNativeAccountRequest(sql,sb,request(),async lease=>{leases.other=lease.id;return unknown()},true);
    sql.prepare("INSERT INTO patchboard_account_deletion_intent VALUES(?,?,?,'fenced',?)").run(sa,a,identity.requestId,Date.now());
    const claimed={workerId:nativeAccountWorkerId,workerTerminated:true};
    assert.deepEqual(await reconcileTerminatedNativePatchLease(sql,server.db,identity,leases.confirmed,claimed),{status:"WORKER_MAY_STILL_COMMIT",settled:false});
    assert.equal((await runNativeAccountRequest(sql,sa,request(),async()=>{throw Error("must not dispatch")},true)).status,401);
    release();assert.equal((await held).status,503);
    assert.ok(hasOutstandingAccountWork(sql,sa));assert.ok(hasOutstandingAccountWork(sql,sb));
    const bindings=sql.prepare("SELECT operation_identity FROM patchboard_account_work_lease WHERE subject_id=?").all(sa);
    assert.equal(bindings.length,4);assert.ok(bindings.every(r=>!r.operation_identity.includes("fixture committed")&&!r.operation_identity.includes("different fixture")&&!r.operation_identity.includes("authorized shared schedule supplement")));
    await writeFile(join(root,"fixture.json"),JSON.stringify({identity,board,note,event,originalMarkdown,otherSubject:sb,leases,workerId:nativeAccountWorkerId}));
  }finally{await server.close();sql.close()}
}
if(process.argv[2]==="--fixture-worker"){
  await worker(process.argv[3]);
}else test("terminated native patch worker: exact ordinary and schedule receipts release their own leases after restart",{timeout:90000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-wave70-native-recovery-"));let server,sql;
  try{
    const child=spawnSync(process.execPath,["--import","tsx",fileURLToPath(import.meta.url),"--fixture-worker",root],{encoding:"utf8",timeout:60000});
    assert.equal(child.status,0,child.stderr||child.error?.message);
    const {identity,board,note,event,originalMarkdown,otherSubject,leases,workerId}=JSON.parse(await readFile(join(root,"fixture.json"),"utf8"));
    assert.notEqual(workerId,nativeAccountWorkerId);
    sql=new DatabaseSync(join(root,"auth-fixture.sqlite"));installAccountDeletionFence(sql);
    server=await open(root);
    const proof={workerId,workerTerminated:true};
    const reconcile=(id,p=proof)=>reconcileTerminatedNativePatchLease(sql,server.db,identity,id,p);
    const before=await server.db.one(app.canvasEntities.where({id:note}));
    assert.equal(before.version,8);assert.equal(before.payload.label.markdown,"fixture committed");
    assert.deepEqual(await reconcile(leases.confirmed,{workerId,workerTerminated:false}),{status:"WORKER_MAY_STILL_COMMIT",settled:false});
    assert.deepEqual(await reconcile(leases.confirmed,{workerId:uid(),workerTerminated:true}),{status:"WORKER_MAY_STILL_COMMIT",settled:false});
    assert.deepEqual(await reconcile(leases.confirmed),{status:"PROVED_COMMITTED",settled:true});
    assert.deepEqual(await reconcile(leases.confirmed),{status:"ALREADY_SETTLED",settled:true});
    const savedSchedule=await server.db.one(app.canvasEntities.where({id:event}));
    assert.equal(savedSchedule.version,2);assert.equal(savedSchedule.payload.content.markdown,originalMarkdown);
    assert.deepEqual(await reconcile(leases.supplement),{status:"PROVED_COMMITTED",settled:true});
    assert.deepEqual(await reconcile(leases.supplement),{status:"ALREADY_SETTLED",settled:true});
    assert.deepEqual(await server.db.one(app.canvasEntities.where({id:event})),savedSchedule);
    assert.deepEqual(await reconcile(leases.mismatch),{status:"RECEIPT_MISMATCH",settled:false});
    assert.deepEqual(await reconcile(leases.missing),{status:"NO_RECEIPT",settled:false});
    assert.deepEqual(await reconcile(leases.other),{status:"RECEIPT_MISMATCH",settled:false});
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM patchboard_account_work_lease WHERE subject_id=?").get(identity.subjectId).n,2);
    assert.ok(hasOutstandingAccountWork(sql,otherSubject));
    let revocations=0;
    await assert.rejects(createAccountDeletionDrain(sql,{revokeUser:async()=>{revocations++;return 0}},true)(identity),GrantDrainPending);
    assert.equal(revocations,0);
    assert.deepEqual(await server.db.one(app.canvasEntities.where({id:note})),before);
    assert.equal((await server.db.all(app.canvasPatchReceipts.where({boardId:board}))).length,2);
    assert.equal((await server.db.all(app.canvasPatchEvents.where({boardId:board}))).length,2);
    assert.equal(await server.db.one(app.accountPrivateCleanupReceipts.where({id:identity.accountId})),null);
    console.log("WAVE70_NATIVE_PATCH_RECOVERY_PASS",JSON.stringify({workerExited:true,proved:2,unresolved:2,otherPreserved:true,version:8}));
  }finally{if(server)await server.close();sql?.close();await rm(root,{recursive:true,force:true})}
});
