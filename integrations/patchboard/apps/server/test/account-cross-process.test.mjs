import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {fork} from "node:child_process";
import {createServer} from "node:http";
import {DatabaseSync} from "node:sqlite";
import {getMigrations} from "better-auth/db/migration";
import {makeSignature} from "better-auth/crypto";
import {createJazz,sqlite} from "jazz-tools/backend";
import {WriteWaitTimeoutError} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {beginAccountDeletionAdmission} from "../src/account-adapters/account-deletion-identity.ts";
import {hasOutstandingAccountWork} from "../src/account-adapters/account-deletion-fence.ts";
import {createAccountDeletionDrain} from "../src/account-adapters/account-deletion-global-drain.ts";
import {GrantDrainPending} from "../src/account-adapters/grant-admission.ts";
import {rememberJazzMemberIdentity} from "../src/private-auth/member-directory.ts";
import {runNativeAccountRequest,nativeAccountWorkerId} from "../src/account-adapters/account-native-work.ts";
import {bindNativeTitleLease,reconcileTerminatedNativeTitleLease} from "../src/account-adapters/account-native-title-recovery.ts";
import {boardTitleOperationIdentity} from "../src/board-title.ts";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
const origin="https://wave71-fixture.localhost",path="/patchboard-private/api";
const within=async(promise,ms=10000)=>{let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("fixture deadline")),ms)})])}finally{clearTimeout(timer)}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function worker(root,first){
  process.env.PATCHBOARD_PRIVATE_ROOT=join(root,"auth");
  process.env.PATCHBOARD_PRIVATE_ORIGIN=origin;
  process.env.PATCHBOARD_PRIVATE_DIM0_ONLY="1";
  process.env.PATCHBOARD_ACCOUNT_DELETION_DRAIN_ENABLED="1";
  const {auth}=await import("../src/private-auth/auth.ts");
  const {privateAuthDatabase,closePrivateAuthDatabase}=await import("../src/private-auth/db.ts");
  const {privateBoardRequest}=await import("../src/private-board-routes.ts");
  const {handlePrivateCanvasStream}=await import("../src/private-canvas-stream.ts");
  const ctx=await auth.$context;
  if(first)await (await getMigrations(auth.options)).runMigrations();
  const sql=privateAuthDatabase();
  const jazz=await createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
  const resolve=async subject=>{
    const row=sql.prepare("SELECT jazz_account_id FROM patchboard_jazz_identity WHERE auth_user_id=?").get(subject);
    if(!row)throw Error("fixture mapping missing");return row.jazz_account_id;
  };
  let fixture;
  if(first){
    const a=uid(),b=uid(),sa=uid(),sb=uid(),board=uid(),note=uid(),sessions={};
    for(const [subject,account] of [[sa,a],[sb,b]]){
      await ctx.internalAdapter.createUser({id:subject,name:"Disposable",email:undefined,emailVerified:false},{method:"passkey"});
      const session=await ctx.internalAdapter.createSession(subject);assert.ok(session);
      const cookie=ctx.authCookies.sessionToken.name+"="+session.token+"."+await makeSignature(session.token,ctx.secret);
      assert.equal((await auth.api.getSession({headers:new Headers({cookie})})).user.id,subject);
      sessions[subject]={id:session.id,cookie};rememberJazzMemberIdentity(sql,account,subject);
    }
    await jazz.db.insert(app.boards,{ownerId:b,title:"Original board"},{id:board}).wait({tier:"global"});
    await jazz.db.insert(app.boardMembers,{boardId:board,userId:a,role:"editor"}).wait({tier:"global"});
    const payload={id:note,graphUid:board,type:"note",version:1,style:{type:"rectangle"},label:{markdown:"Initial note"},properties:{nodePosition:{type:"position",position:{x:1,y:2}}}};
    await jazz.db.insert(app.canvasEntities,{boardId:board,kind:"node",payload,version:1,updatedBy:b},{id:note}).wait({tier:"global"});
    const input={boardId:board,title:"A committed title",expectedVersion:1,requestId:"held-title",origin:"user"};
    const leases={};
    for(const [key,cmd] of [["mismatch",{...input,title:"Different title"}],["missing",{...input,requestId:"never-dispatched"}]]){
      await runNativeAccountRequest(sql,sa,new Request(origin+path+"/board-title",{method:"POST"}),async lease=>{
        leases[key]=lease.id;bindNativeTitleLease(sql,lease,a,cmd);
        return Response.json({error:"COMMIT_OUTCOME_UNKNOWN",retry_same_request_only:true},{status:503});
      },true);
    }
    fixture={a,b,sa,sb,board,note,sessions,input,leases};
  }
  let release;const hold=new Promise(r=>release=r);
  const uncertain=new Proxy(jazz.db,{get(target,key){
    if(key==="serializableTransaction")return async(...args)=>{
      const tx=await target.serializableTransaction(...args);
      return new Proxy(tx,{get(result,prop){
        if(prop==="wait")return async options=>{
          await result.wait(options);
          const op=fixture&&boardTitleOperationIdentity(fixture.a,fixture.input);
          const row=sql.prepare("SELECT id,operation_identity FROM patchboard_account_work_lease WHERE subject_id=? AND operation=?").all(fixture.sa,"POST "+path+"/board-title").find(r=>{const identity=JSON.parse(r.operation_identity??"null");return identity?.receiptId===op.receiptId&&identity?.requestId===op.requestId&&identity?.fingerprint===op.fingerprint});
          assert.ok(row);
          assert.deepEqual(JSON.parse(row.operation_identity),op);
          assert.ok(!Object.values(fixture.leases).includes(row.id));
          process.send({kind:"held",leaseId:row.id});
          await hold;
          throw new WriteWaitTimeoutError("global",10000);
        };
        const value=Reflect.get(result,prop,result);return typeof value==="function"?value.bind(result):value;
      }});
    }
    const value=Reflect.get(target,key,target);return typeof value==="function"?value.bind(target):value;
  }});
  const shutdown=new AbortController();
  const http=createServer((req,res)=>{
    if(handlePrivateCanvasStream(req,res,jazz.db,resolve,shutdown.signal))return;
    void (async()=>{
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      const body=chunks.length?Buffer.concat(chunks).toString():undefined;
      const headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(v!==undefined)headers.set(k,Array.isArray(v)?v.join(", "):v);
      const request=new Request(origin+req.url,{method:req.method,headers,...(body===undefined?{}:{body})});
      const db=first&&req.method==="POST"&&req.url.startsWith(path+"/board-title?")&&JSON.parse(body).request_id==="held-title"?uncertain:jazz.db;
      const response=await privateBoardRequest(request,db,resolve);
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
    })().catch(error=>{console.error(error.name);if(!res.headersSent)res.writeHead(500);res.end()});
  });
  await new Promise(r=>http.listen(0,"127.0.0.1",r));
  process.on("message",async msg=>{
    if(msg.kind==="release"){release();return}
    if(msg.kind==="reconcile"){
      try{const value=await reconcileTerminatedNativeTitleLease(sql,jazz.db,msg.identity,msg.leaseId,msg.proof);process.send({kind:"reconciled",seq:msg.seq,value})}
      catch(error){process.send({kind:"reconciled",seq:msg.seq,error:error.message})}
      return;
    }
    if(msg.kind==="stop"){
      shutdown.abort();http.closeAllConnections();await new Promise(r=>http.close(r));await jazz.close();closePrivateAuthDatabase();process.disconnect();
    }
  });
  process.send({kind:"ready",port:http.address().port,workerId:nativeAccountWorkerId,...(fixture?{fixture}:{})});
}
if(process.argv[2]==="--wave71-worker"){
  await worker(process.argv[3],process.argv[4]==="first");
}else test("two process native admission, stream closure and exact title recovery after observed worker exit",{timeout:90000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-wave71-cross-process-"));
  const prefix=/^(PATCHBOARD_|DIM0_|VITE_|JAZZ_|BETTER_AUTH_|STRIPE_|OPENAI_|OPENROUTER_|MISTRAL_|TAVILY_|DAYTONA_|NEWSFEED_|DATABASE_URL$|APP_BASE_URL$)/;
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!prefix.test(k)));
  let child,sql,seq=0;const abort=new AbortController();
  const start=async first=>{
    const proc=fork(fileURLToPath(import.meta.url),["--wave71-worker",root,first?"first":"restart"],{env,execArgv:["--import","tsx"],stdio:["ignore","ignore","pipe","ipc"]});
    child=proc;let stderr="";proc.stderr.on("data",chunk=>stderr+=String(chunk).slice(0,2000));
    const messages=[],waiters=[];
    proc.on("message",msg=>{const i=waiters.findIndex(w=>w.filter(msg));if(i>=0)waiters.splice(i,1)[0].resolve(msg);else messages.push(msg)});
    const exited=new Promise(r=>proc.once("exit",(code,signal)=>r({code,signal})));
    const take=(filter,timeoutMs=15000)=>within(Promise.race([new Promise(resolve=>{const i=messages.findIndex(filter);if(i>=0)resolve(messages.splice(i,1)[0]);else waiters.push({filter,resolve})}),exited.then(v=>{throw Error("fixture child exited "+JSON.stringify(v)+": "+stderr.slice(-1000))})]),timeoutMs);
    // Cold boot includes Better Auth migrations and opening the Jazz store.
    const ready=await take(m=>m.kind==="ready",45_000);
    return {proc,ready,take,exited,stop:async()=>{proc.send({kind:"stop"});assert.deepEqual(await within(exited,15000),{code:0,signal:null});if(child===proc)child=undefined}};
  };
  const count=(subject,operation)=>sql.prepare("SELECT COUNT(*) AS n FROM patchboard_account_work_lease WHERE subject_id=? AND operation=?").get(subject,operation).n;
  try{
    let bProcess=await start(true);
    const {fixture:f,workerId}=bProcess.ready;
    sql=new DatabaseSync(join(root,"auth","auth","better-auth.sqlite"));sql.exec("PRAGMA busy_timeout=5000");
    const http=(subject,route,body)=>fetch("http://127.0.0.1:"+bProcess.ready.port+path+route,{signal:abort.signal,headers:{cookie:f.sessions[subject].cookie,origin,"content-type":"application/json","x-expected-account-id":subject===f.sa?f.a:f.b},...(body?{method:"POST",body:JSON.stringify(body)}:{})});
    const titleBody=(title,version,request_id)=>({board_id:f.board,title,expected_version:version,request_id,origin:"user"});
    const streamRoute="/canvas/stream?board_id="+f.board,titleRoute="/board-title?board_id="+f.board;
    const ra=await within(http(f.sa,streamRoute)),rb=await within(http(f.sb,streamRoute));assert.equal(ra.status,200);assert.equal(rb.status,200);
    const readerA=ra.body.getReader(),readerB=rb.body.getReader();
    const readUntil=async(reader,text)=>{let buffer="";for(;;){const r=await reader.read();assert.equal(r.done,false);buffer+=new TextDecoder().decode(r.value);if(buffer.includes(text))return buffer}};
    await within(Promise.all([readUntil(readerA,"Initial note"),readUntil(readerB,"Initial note")]));
    assert.equal(count(f.sa,"READ canvas SSE"),1);assert.equal(count(f.sb,"READ canvas SSE"),1);
    const pending=http(f.sa,titleRoute,titleBody(f.input.title,1,f.input.requestId));
    // Observe the pending rejection during teardown without masking the
    // primary assertion. Its original promise is still awaited below.
    pending.catch(()=>{});
    const held=await bProcess.take(m=>m.kind==="held");
    assert.equal(count(f.sa,"POST "+path+"/board-title"),3);
    const aClosed=(async()=>{for(;;){if((await readerA.read()).done)return true}})();aClosed.catch(()=>{});
    const now=Date.now();
    const identity=beginAccountDeletionAdmission(sql,{subjectId:f.sa,accountId:f.a,sessionId:f.sessions[f.sa].id,verifiedAtMs:now},{expectedAccountId:f.a,requestId:"cross-process-fence",confirmation:"DELETE_ACCOUNT"},now);
    assert.ok(hasOutstandingAccountWork(sql,f.sa));
    let revocations=0;
    await assert.rejects(createAccountDeletionDrain(sql,{revokeUser:async()=>{revocations++;return 0}},true)(identity),GrantDrainPending);
    assert.equal(revocations,0);
    const denied=await http(f.sa,titleRoute,titleBody("Forbidden",2,"denied"));assert.equal(denied.status,401);
    assert.equal(await within(aClosed,3000),true,"remote fence closes before heartbeat");
    // EOF can reach the independent client before the server completes its
    // synchronous durable lease deletion: close() terminates the response
    // before unregister(). Require the actual lease settlement separately,
    // with the same bounded polling used below for the other stream.
    for(let i=0;i<50&&count(f.sa,"READ canvas SSE");i++)await sleep(50);
    assert.equal(count(f.sa,"READ canvas SSE"),0);assert.equal(count(f.sb,"READ canvas SSE"),1);
    assert.equal((await http(f.sa,streamRoute)).status,401);
    const reconcile=async(leaseId,proof)=>{const n=++seq;bProcess.proc.send({kind:"reconcile",seq:n,identity,leaseId,proof});const r=await bProcess.take(m=>m.kind==="reconciled"&&m.seq===n);assert.equal(r.error,undefined);return r.value};
    assert.deepEqual(await reconcile(held.leaseId,{workerId,workerTerminated:true}),{status:"WORKER_MAY_STILL_COMMIT",settled:false});
    bProcess.proc.send({kind:"release"});const lost=await within(pending);assert.equal(lost.status,503);assert.equal((await lost.json()).retry_same_request_only,true);
    const later=await http(f.sb,titleRoute,titleBody("Independent newer title",2,"b-title"));assert.equal(later.status,200);assert.equal((await later.json()).version,3);
    const update=readUntil(readerB,"Independent updated note");update.catch(()=>{});
    const patch=await http(f.sb,"/canvas/patch",{board_id:f.board,entity_id:f.note,expected_version:1,request_id:"b-note",field_patch:{label_markdown:"Independent updated note"}});
    assert.equal(patch.status,200);assert.equal((await patch.json()).version,2);assert.match(await within(update),/Independent updated note/);
    await readerB.cancel();
    for(let i=0;i<50&&count(f.sb,"READ canvas SSE");i++)await sleep(50);
    assert.equal(count(f.sb,"READ canvas SSE"),0);assert.equal(hasOutstandingAccountWork(sql,f.sb),false);
    await bProcess.stop();
    bProcess=await start(false);assert.notEqual(bProcess.ready.workerId,workerId);
    assert.equal((await http(f.sa,titleRoute,titleBody("Still denied",3,"restart-denied"))).status,401);
    const current=await http(f.sb,titleRoute);assert.equal(current.status,200);assert.deepEqual(await current.json(),{board_id:f.board,title:"Independent newer title",version:3,origin:"user"});
    const proof={workerId,workerTerminated:true};
    assert.deepEqual(await reconcile(held.leaseId,{...proof,workerTerminated:false}),{status:"WORKER_MAY_STILL_COMMIT",settled:false});
    assert.deepEqual(await reconcile(held.leaseId,proof),{status:"PROVED_COMMITTED",settled:true});
    assert.deepEqual(await reconcile(held.leaseId,proof),{status:"ALREADY_SETTLED",settled:true});
    assert.deepEqual(await reconcile(f.leases.mismatch,proof),{status:"RECEIPT_MISMATCH",settled:false});
    assert.deepEqual(await reconcile(f.leases.missing,proof),{status:"NO_RECEIPT",settled:false});
    assert.equal(count(f.sa,"POST "+path+"/board-title"),2);
    assert.ok(hasOutstandingAccountWork(sql,f.sa));assert.equal(hasOutstandingAccountWork(sql,f.sb),false);
    await assert.rejects(createAccountDeletionDrain(sql,{revokeUser:async()=>{revocations++;return 0}},true)(identity),GrantDrainPending);assert.equal(revocations,0);
    const readback=await http(f.sb,"/canvas/entity?board_id="+f.board+"&entity_id="+f.note);assert.equal(readback.status,200);
    const entity=await readback.json();assert.equal(entity.version,2);assert.equal(entity.payload.label.markdown,"Independent updated note");
    await bProcess.stop();
    console.log("WAVE71_CROSS_PROCESS_DRAIN_PASS",JSON.stringify({remoteFence:true,remoteStreamClosed:true,independentWrite:true,workerRestart:true,titleReceipt:true,unknownLeases:2,cleanupBlocked:true}));
  }finally{abort.abort();if(child){child.kill("SIGTERM");await within(new Promise(r=>child.once("exit",r)),5000).catch(()=>{})}sql?.close();await rm(root,{recursive:true,force:true})}
});
