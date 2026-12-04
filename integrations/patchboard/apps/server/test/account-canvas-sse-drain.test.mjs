import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createServer} from "node:http";
import {DatabaseSync} from "node:sqlite";
import {getMigrations} from "better-auth/db/migration";
import {makeSignature} from "better-auth/crypto";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {beginAccountDeletionAdmission} from "../src/account-adapters/account-deletion-identity.ts";
import {rememberJazzMemberIdentity} from "../src/private-auth/member-directory.ts";
import {hasOutstandingAccountWork} from "../src/account-adapters/account-deletion-fence.ts";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
const within=async(promise,ms=4000)=>{let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("stream deadline")),ms)})])}finally{clearTimeout(timer)}};
test("fence promptly closes only the deleting account's real canvas SSE stream",{timeout:90000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-wave70-sse-"));
  process.env.PATCHBOARD_PRIVATE_ROOT=join(root,"auth-fixture");
  process.env.PATCHBOARD_PRIVATE_ORIGIN="https://sse-fixture.localhost";
  process.env.PATCHBOARD_PRIVATE_DIM0_ONLY="1";
  process.env.PATCHBOARD_ACCOUNT_DELETION_DRAIN_ENABLED="1";
  const {auth}=await import("../src/private-auth/auth.ts");
  const {privateAuthDatabase,closePrivateAuthDatabase}=await import("../src/private-auth/db.ts");
  const {privateAuthConfig}=await import("../src/private-auth/config.ts");
  const {handlePrivateCanvasStream}=await import("../src/private-canvas-stream.ts");
  const ctx=await auth.$context;
  await (await getMigrations(auth.options)).runMigrations();
  const sql=privateAuthDatabase();
  // Distinct connection to the same isolated SQL file, as in Wave69 recovery.
  const deletionSql=new DatabaseSync(privateAuthConfig().databasePath);
  const server=await createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
  const a=uid(),b=uid(),sa=uid(),sb=uid(),board=uid(),note=uid(),headers=new Map(),sessions=new Map();
  const bySubject=new Map([[sa,a],[sb,b]]);
  const shutdown=new AbortController(),abort=new AbortController();
  const http=createServer((req,res)=>{if(!handlePrivateCanvasStream(req,res,server.db,async s=>bySubject.get(s),shutdown.signal))res.writeHead(404).end()});
  try{
    for(const [subject,account] of bySubject){
      await ctx.internalAdapter.createUser({id:subject,name:"Disposable",email:undefined,emailVerified:false},{method:"passkey"});
      const session=await ctx.internalAdapter.createSession(subject);assert.ok(session);sessions.set(subject,session);
      const cookie=ctx.authCookies.sessionToken.name+"="+session.token+"."+await makeSignature(session.token,ctx.secret);
      headers.set(subject,new Headers({cookie}));
      assert.equal((await auth.api.getSession({headers:headers.get(subject)})).user.id,subject);
      rememberJazzMemberIdentity(sql,account,subject);
    }
    await server.db.insert(app.boards,{ownerId:b,title:"Shared stream"},{id:board}).wait({tier:"global"});
    await server.db.insert(app.boardMembers,{boardId:board,userId:a,role:"viewer"}).wait({tier:"global"});
    const payload={id:note,graphUid:board,type:"note",version:1,label:{markdown:"Initial"}};
    await server.db.insert(app.canvasEntities,{boardId:board,kind:"node",payload,version:1,updatedBy:b},{id:note}).wait({tier:"global"});
    await new Promise(r=>http.listen(0,"127.0.0.1",r));
    const url="http://127.0.0.1:"+http.address().port+"/patchboard-private/api/canvas/stream?board_id="+board;
    const connect=subject=>fetch(url,{headers:headers.get(subject),signal:abort.signal});
    const [ra,ra2,rb]=await within(Promise.all([connect(sa),connect(sa),connect(sb)]));
    assert.equal(ra.status,200);assert.equal(ra2.status,200);assert.equal(rb.status,200);
    const readerA=ra.body.getReader(),readerA2=ra2.body.getReader(),readerB=rb.body.getReader();
    const readUntil=async(reader,text)=>{let buffer="";for(;;){const r=await reader.read();assert.equal(r.done,false);buffer+=new TextDecoder().decode(r.value);if(buffer.includes(text))return buffer}};
    await within(Promise.all([readUntil(readerA,"Initial"),readUntil(readerA2,"Initial"),readUntil(readerB,"Initial")]));
    // The existing application drain must not finish while any tracked stream
    // remains live, including an independent account stream.
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM patchboard_account_work_lease WHERE subject_id=? AND operation=?").get(sa,"READ canvas SSE").n,2);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM patchboard_account_work_lease WHERE subject_id=? AND operation=?").get(sb,"READ canvas SSE").n,1);
    const untilClosed=async reader=>{for(;;){if((await reader.read()).done)return true}};
    const aClosed=Promise.all([untilClosed(readerA),untilClosed(readerA2)]);
    const verifiedAtMs=Date.now();
    beginAccountDeletionAdmission(deletionSql,{subjectId:sa,accountId:a,sessionId:sessions.get(sa).id,verifiedAtMs},{expectedAccountId:a,requestId:"sse-fence",confirmation:"DELETE_ACCOUNT"},verifiedAtMs);
    assert.deepEqual(await within(aClosed,2000),[true,true],"both close before the 15 second heartbeat");
    assert.equal((await connect(sa)).status,401);
    const bUpdate=readUntil(readerB,"Independent update");
    await server.db.update(app.canvasEntities,note,{payload:{...payload,version:2,label:{markdown:"Independent update"}},version:2,updatedBy:b}).wait({tier:"global"});
    assert.match(await within(bUpdate),/Independent update/);
    assert.equal(hasOutstandingAccountWork(sql,sa),false);
    assert.equal(hasOutstandingAccountWork(sql,sb),true);
    console.log("WAVE70_ACCOUNT_SSE_DRAIN_PASS",JSON.stringify({aClosed:2,bContinued:true,reconnectDenied:true}));
  }finally{abort.abort();shutdown.abort();http.closeAllConnections();if(http.listening)await new Promise(r=>http.close(r));deletionSql.close();await server.close();closePrivateAuthDatabase();await rm(root,{recursive:true,force:true})}
});
