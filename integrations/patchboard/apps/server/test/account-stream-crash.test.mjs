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
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {beginAccountDeletionAdmission} from "../src/account-adapters/account-deletion-identity.ts";
import {rememberJazzMemberIdentity} from "../src/private-auth/member-directory.ts";
import {assertUnprovedStreamBlocks} from "./helpers/wave72-stream-recovery-negative.mjs";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
const within=async(promise,ms=10000)=>{let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("fixture deadline")),ms)})])}finally{clearTimeout(timer)}};
test("abrupt isolated SSE worker exit leaves exact lease blocking cleanup; other account stream stays live",{timeout:90000},async()=>{
 const root=await mkdtemp(join(tmpdir(),"dim0-wave72-stream-crash-"));
 process.env.PATCHBOARD_PRIVATE_ROOT=join(root,"auth-fixture");
 process.env.PATCHBOARD_PRIVATE_ORIGIN="https://wave72-stream-fixture.localhost";
 process.env.PATCHBOARD_PRIVATE_DIM0_ONLY="1";
 process.env.PATCHBOARD_ACCOUNT_DELETION_DRAIN_ENABLED="1";
 const {auth}=await import("../src/private-auth/auth.ts");
 const {privateAuthDatabase,closePrivateAuthDatabase}=await import("../src/private-auth/db.ts");
 const {privateAuthConfig}=await import("../src/private-auth/config.ts");
 const {handlePrivateCanvasStream}=await import("../src/private-canvas-stream.ts");
 const ctx=await auth.$context;await (await getMigrations(auth.options)).runMigrations();
 const sql=privateAuthDatabase(),a=uid(),b=uid(),sa=uid(),sb=uid(),boardA=uid(),boardB=uid(),noteA=uid(),noteB=uid();
 const headers=new Map(),sessions=new Map();
 const jazz=await createJazz({app,permissions,store:sqlite({path:join(root,"parent-jazz")}),authenticate:()=>null}).ready();
 const shutdown=new AbortController(),abort=new AbortController();
 const http=createServer((req,res)=>{if(!handlePrivateCanvasStream(req,res,jazz.db,async s=>{assert.equal(s,sb);return b},shutdown.signal))res.writeHead(404).end()});
 let child,readSql;
 const start=async mode=>{
   const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(PATCHBOARD_|DIM0_|VITE_|JAZZ_|BETTER_AUTH_|STRIPE_|OPENAI_|OPENROUTER_|DATABASE_URL$|APP_BASE_URL$)/.test(k)));
   const proc=fork(fileURLToPath(new URL("./helpers/wave72-stream-crash-worker.mjs",import.meta.url)),[root,sa,a,boardA,noteA,mode],{env,execArgv:["--import","tsx"],stdio:["ignore","ignore","pipe","ipc"]});
   child=proc;let stderr="";proc.stderr.on("data",c=>stderr+=String(c).slice(0,2000));
   const exit=new Promise(r=>proc.once("exit",(code,signal)=>r({code,signal})));
   const ready=await within(Promise.race([new Promise(r=>proc.once("message",r)),exit.then(v=>{throw Error("fixture worker exited "+JSON.stringify(v)+": "+stderr.slice(-1000))})]),15000);
   assert.equal(ready.kind,"ready");return {proc,exit,ready};
 };
 const readUntil=async(reader,text)=>{let buffer="";for(;;){const r=await reader.read();assert.equal(r.done,false);buffer+=new TextDecoder().decode(r.value);if(buffer.includes(text))return buffer}};
 const rowFor=subject=>{const rows=sql.prepare("SELECT * FROM patchboard_account_work_lease WHERE subject_id=? AND operation=?").all(subject,"READ canvas SSE");assert.equal(rows.length,1);return rows[0]};
 const connect=(port,subject,board)=>fetch("http://127.0.0.1:"+port+"/patchboard-private/api/canvas/stream?board_id="+board,{headers:headers.get(subject),signal:abort.signal});
 try{
   for(const [subject,account] of [[sa,a],[sb,b]]){
     await ctx.internalAdapter.createUser({id:subject,name:"Disposable",email:undefined,emailVerified:false},{method:"passkey"});
     const session=await ctx.internalAdapter.createSession(subject);assert.ok(session);sessions.set(subject,session);
     headers.set(subject,new Headers({cookie:ctx.authCookies.sessionToken.name+"="+session.token+"."+await makeSignature(session.token,ctx.secret)}));
     assert.equal((await auth.api.getSession({headers:headers.get(subject)})).user.id,subject);
     rememberJazzMemberIdentity(sql,account,subject);
   }
   await jazz.db.insert(app.boards,{ownerId:b,title:"Independent board"},{id:boardB}).wait({tier:"global"});
   const payload={id:noteB,graphUid:boardB,type:"note",version:1,style:{type:"rectangle"},label:{markdown:"Independent initial"}};
   await jazz.db.insert(app.canvasEntities,{boardId:boardB,kind:"node",payload,version:1,updatedBy:b},{id:noteB}).wait({tier:"global"});
   await new Promise(r=>http.listen(0,"127.0.0.1",r));
   const first=await start("first");
   const rb=await within(connect(http.address().port,sb,boardB));assert.equal(rb.status,200);const readerB=rb.body.getReader();
   const ra=await within(connect(first.ready.port,sa,boardA));assert.equal(ra.status,200);const readerA=ra.body.getReader();
   await within(Promise.all([readUntil(readerA,"Child stream fixture"),readUntil(readerB,"Independent initial")]));
   const crashed=rowFor(sa),independent=rowFor(sb);
   assert.equal(crashed.worker_id,first.ready.workerId);assert.equal(crashed.operation_identity,null);
   assert.notEqual(crashed.id,independent.id);
   // Only the child spawned by this disposable fixture is stopped. Abrupt
   // exit intentionally prevents its normal response-close acknowledgement.
   assert.equal(first.proc.kill("SIGKILL"),true);
   assert.deepEqual(await within(first.exit),{code:null,signal:"SIGKILL"});child=undefined;
   await within(readerA.read()).then(r=>assert.equal(r.done,true),()=>{});
   readSql=new DatabaseSync(privateAuthConfig().databasePath);readSql.exec("PRAGMA busy_timeout=5000");
   assert.deepEqual(readSql.prepare("SELECT * FROM patchboard_account_work_lease WHERE id=?").get(crashed.id),crashed);
   const now=Date.now(),identity=beginAccountDeletionAdmission(readSql,{subjectId:sa,accountId:a,sessionId:sessions.get(sa).id,verifiedAtMs:now},{expectedAccountId:a,requestId:"stream-crash-fence",confirmation:"DELETE_ACCOUNT"},now);
   const restarted=await start("restart");assert.notEqual(restarted.ready.workerId,first.ready.workerId);
   assert.equal((await within(connect(restarted.ready.port,sa,boardA))).status,401);
   await assertUnprovedStreamBlocks({sql:readSql,jazz:jazz.db,identity,crashed,independent,restartedWorker:restarted.ready.workerId});
   const update=readUntil(readerB,"Independent after child restart");update.catch(()=>{});
   await jazz.db.update(app.canvasEntities,noteB,{payload:{...payload,version:2,label:{markdown:"Independent after child restart"}},version:2,updatedBy:b}).wait({tier:"global"});
   assert.match(await within(update),/Independent after child restart/);
   assert.deepEqual(rowFor(sa),crashed);assert.deepEqual(rowFor(sb),independent);
   restarted.proc.send({kind:"stop"});assert.deepEqual(await within(restarted.exit),{code:0,signal:null});child=undefined;
   await readerB.cancel();
   console.log("WAVE72_CRASHED_STREAM_BLOCKS_PASS",JSON.stringify({exactLease:crashed.id,workerId:crashed.worker_id,observedExit:true,restartNewWorker:true,independentStreamContinued:true,negativeRecovery:true,cleanupBlocked:true,productionSettlementAvailable:false,sharedAuthSqlite:true,isolatedIndependentJazzStores:true}));
 }finally{
   abort.abort();shutdown.abort();http.closeAllConnections();if(http.listening)await new Promise(r=>http.close(r));
   if(child){const exited=new Promise(r=>child.once("exit",r));child.kill("SIGTERM");await within(exited,5000).catch(()=>{})}
   readSql?.close();await jazz.close();closePrivateAuthDatabase();await rm(root,{recursive:true,force:true})
 }
});
