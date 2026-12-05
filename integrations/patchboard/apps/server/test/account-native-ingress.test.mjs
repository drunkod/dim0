import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {getMigrations} from "better-auth/db/migration";
import {makeSignature} from "better-auth/crypto";
import {createJazz,sqlite} from "jazz-tools/backend";
import {WriteWaitTimeoutError} from "jazz-tools";
import {canvasPatchOperationIdentity} from "../src/canvas-versioned-patch.ts";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {beginAccountDeletionAdmission} from "../src/account-adapters/account-deletion-identity.ts";
import {hasOutstandingAccountWork} from "../src/account-adapters/account-deletion-fence.ts";
import {rememberJazzMemberIdentity} from "../src/private-auth/member-directory.ts";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("authenticated native account mapping GET and business GET are tracked before account resolution",{timeout:90000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-wave70-native-ingress-"));
  process.env.PATCHBOARD_PRIVATE_ROOT=join(root,"auth-fixture");
  process.env.PATCHBOARD_PRIVATE_ORIGIN="https://native-ingress-fixture.localhost";
  process.env.PATCHBOARD_PRIVATE_DIM0_ONLY="1";
  process.env.PATCHBOARD_ACCOUNT_DELETION_DRAIN_ENABLED="1";
  const {auth}=await import("../src/private-auth/auth.ts");
  const {privateAuthDatabase,closePrivateAuthDatabase}=await import("../src/private-auth/db.ts");
  const {privateBoardRequest}=await import("../src/private-board-routes.ts");
  const ctx=await auth.$context;
  await (await getMigrations(auth.options)).runMigrations();
  const sql=privateAuthDatabase();
  const server=await createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
  const origin=process.env.PATCHBOARD_PRIVATE_ORIGIN,a=uid(),b=uid(),sa=uid(),sb=uid(),headers=new Map(),sessions=new Map();
  try{
    for(const [subject,account] of [[sa,a],[sb,b]]){
      await ctx.internalAdapter.createUser({id:subject,name:"Disposable",email:undefined,emailVerified:false},{method:"passkey"});
      const session=await ctx.internalAdapter.createSession(subject);assert.ok(session);sessions.set(subject,session);
      const cookie=ctx.authCookies.sessionToken.name+"="+session.token+"."+await makeSignature(session.token,ctx.secret);
      headers.set(subject,new Headers({cookie,origin}));
      assert.equal((await auth.api.getSession({headers:headers.get(subject)})).user.id,subject);
      rememberJazzMemberIdentity(sql,account,subject);
    }
    const route=(subject,path,resolve)=>privateBoardRequest(new Request(origin+"/patchboard-private/api/"+path,{headers:headers.get(subject)}),server.db,resolve);
    let enter,release,enter2,release2;
    const entered=new Promise(r=>enter=r),wait=new Promise(r=>release=r);
    const entered2=new Promise(r=>enter2=r),wait2=new Promise(r=>release2=r);
    const pending=route(sa,"me",async subject=>{assert.equal(subject,sa);enter();await wait;return a});
    const boardList=route(sa,"boards",async subject=>{assert.equal(subject,sa);enter2();await wait2;return a});
    await Promise.all([entered,entered2]);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM patchboard_account_work_lease WHERE subject_id=?").get(sa).n,2);
    const verifiedAtMs=Date.now();
    const identity=beginAccountDeletionAdmission(sql,{subjectId:sa,accountId:a,sessionId:sessions.get(sa).id,verifiedAtMs},{expectedAccountId:a,requestId:"native-ingress-fence",confirmation:"DELETE_ACCOUNT"},verifiedAtMs);
    assert.equal(identity.accountId,a);
    let called=false;
    const denied=await route(sa,"me",async()=>{called=true;return a});assert.deepEqual(await denied.json(),{signedIn:false});
    assert.equal((await route(sa,"boards",async()=>{called=true;return a})).status,401);assert.equal(called,false);
    const other=await route(sb,"me",async()=>b);assert.equal(other.status,200);assert.equal((await other.json()).accountId,b);assert.equal(hasOutstandingAccountWork(sql,sb),false);
    release();assert.equal((await pending).status,200);assert.equal(hasOutstandingAccountWork(sql,sa),true);
    release2();assert.equal((await boardList).status,200);assert.equal(hasOutstandingAccountWork(sql,sa),false);
    assert.equal((await route(sb,"boards",async()=>b)).status,200);
    console.log("WAVE70_NATIVE_GET_INGRESS_PASS");

    // Exercise the real authenticated patch adapter too. A test-only DB
    // wrapper loses the wait acknowledgement AFTER the real Jazz commit.
    const board=uid(),note=uid();
    const payload={id:note,graphUid:board,type:"note",version:7,label:{markdown:"Initial"},properties:{nodePosition:{type:"position",position:{x:7,y:8}}}};
    await server.db.insert(app.boards,{ownerId:b,title:"Receipt fixture"},{id:board}).wait({tier:"global"});
    await server.db.insert(app.canvasEntities,{boardId:board,kind:"node",payload,version:7,updatedBy:b},{id:note}).wait({tier:"global"});
    const patch={board_id:board,entity_id:note,expected_version:7,request_id:"native-route-receipt",field_patch:{label_markdown:"committed route fixture"}};
    const postHeaders=new Headers(headers.get(sb));postHeaders.set("content-type","application/json");postHeaders.set("x-expected-account-id",b);
    const patchRequest=()=>new Request(origin+"/patchboard-private/api/canvas/patch",{method:"POST",headers:postHeaders,body:JSON.stringify(patch)});
    let acknowledged=0;
    const uncertain=new Proxy(server.db,{get(target,key){
      if(key==="serializableTransaction")return async(...args)=>{
        const tx=await target.serializableTransaction(...args);
        return new Proxy(tx,{get(result,prop){
          if(prop==="wait")return async options=>{await result.wait(options);acknowledged++;throw new WriteWaitTimeoutError("global",10000)};
          const value=Reflect.get(result,prop,result);return typeof value==="function"?value.bind(result):value;
        }});
      };
      const value=Reflect.get(target,key,target);return typeof value==="function"?value.bind(target):value;
    }});
    const response=await privateBoardRequest(patchRequest(),uncertain,async subject=>{assert.equal(subject,sb);return b});
    assert.equal(response.status,503);assert.equal((await response.json()).retry_same_request_only,true);assert.equal(acknowledged,1);
    const op=canvasPatchOperationIdentity({boardId:board,actorId:b,id:note,expectedVersion:7,requestId:patch.request_id,patch:patch.field_patch});
    const row=sql.prepare("SELECT operation,operation_identity,worker_id FROM patchboard_account_work_lease WHERE subject_id=?").get(sb);
    assert.equal(row.operation,"POST /patchboard-private/api/canvas/patch");assert.ok(row.worker_id);assert.deepEqual(JSON.parse(row.operation_identity),op);
    assert.equal((await server.db.one(app.canvasPatchReceipts.where({id:op.receiptId}))).fingerprint,op.fingerprint);
    assert.equal((await server.db.one(app.canvasPatchEvents.where({id:op.eventId}))).committedVersion,8);
    assert.equal((await server.db.one(app.canvasEntities.where({id:note}))).version,8);
    const replay=await privateBoardRequest(patchRequest(),server.db,async()=>b);
    assert.equal(replay.status,200);assert.equal((await replay.json()).replayed,true);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM patchboard_account_work_lease WHERE subject_id=?").get(sb).n,1);
    assert.equal((await server.db.all(app.canvasPatchEvents.where({boardId:board}))).length,1);
    console.log("WAVE70_NATIVE_ROUTE_LOST_RECEIPT_PASS");

  }finally{await server.close();closePrivateAuthDatabase();await rm(root,{recursive:true,force:true})}
});
