import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {getMigrations} from "better-auth/db/migration";
import {makeSignature} from "better-auth/crypto";
test("Wave121 authenticated local isolated interpreter: explicit opt-in, exact actor, bounded input, no retry and cleanup",{timeout:90000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-wave121-code-"));
  const origin="https://wave121-code.localhost";
  process.env.PATCHBOARD_PRIVATE_ROOT=root;
  process.env.PATCHBOARD_PRIVATE_ORIGIN=origin;
  process.env.PATCHBOARD_PRIVATE_DIM0_ONLY="1";
  process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
  const {auth}=await import("../src/private-auth/auth.ts");
  const {closePrivateAuthDatabase}=await import("../src/private-auth/db.ts");
  const {privateBoardRequest}=await import("../src/private-board-routes.ts");
  const {runConfiguredCode,codeServiceCapabilities,CodeProviderError}=await import("../src/assistant-code-service.ts");
  const ctx=await auth.$context;
  await (await getMigrations(auth.options)).runMigrations();
  const accounts=new Map(),headers=new Map(),actors=[];
  const keys=["SASH_AI_LOCAL_DAYTONA_CODE","DAYTONA_API_KEY","DAYTONA_API_URL","DAYTONA_TARGET"];
  const oldEnv=Object.fromEntries(keys.map(k=>[k,process.env[k]])),calls=[];
  let mode="success",afterRun;
  const services={capabilities:codeServiceCapabilities,run:(input,options)=>runConfiguredCode(input,{...options,factory:async config=>{
    assert.equal(config.apiKey,"synthetic-wave121");calls.push("provider");
    return {create:async language=>{
      calls.push("create:"+language);if(mode==="quota")throw new CodeProviderError("quota");
      return {run:async code=>{assert.equal(code,"print(6*7)");calls.push("run");
        if(mode==="timeout")throw new CodeProviderError("timeout");
        afterRun?.();return {exitCode:0,stdout:"42\n",stderr:""};},
        destroy:async()=>{calls.push("destroy")}};
    },dispose:async()=>{calls.push("dispose")}};
  }})};
  try{
    for(let i=0;i<2;i++){
      const actor={subjectId:uid(),accountId:uid()};
      await ctx.internalAdapter.createUser({id:actor.subjectId,name:"Disposable",email:undefined,emailVerified:false},{method:"passkey"});
      const session=await ctx.internalAdapter.createSession(actor.subjectId);assert.ok(session);
      const cookie=ctx.authCookies.sessionToken.name+"="+session.token+"."+await makeSignature(session.token,ctx.secret);
      headers.set(actor.accountId,new Headers({cookie,origin}));
      accounts.set(actor.subjectId,actor.accountId);actors.push(actor);
    }
    const [a,b]=actors;
    const db=new Proxy({},{get(){throw Error("Local computation must not access a Jazz board")}});
    const call=(actor,path="capabilities",method="GET",body,extra={},params="?scope=device-local")=>{
      const h=new Headers(actor?headers.get(actor.accountId):undefined);
      if(actor){h.set("x-expected-account-id",actor.accountId);h.set("x-expected-subject-id",actor.subjectId);}
      if(method==="POST"){h.set("content-type","application/json");h.set("x-run-id",uid());}
      for(const [k,v] of Object.entries(extra))if(v===null)h.delete(k);else h.set(k,v);
      return privateBoardRequest(new Request(origin+"/patchboard-private/api/assistant-code/"+path+params,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)}),db,async subject=>{assert.ok(accounts.has(subject));return accounts.get(subject)},undefined,services);
    };
    const input={language:"python",code:"print(6*7)"},run=(actor,body=input,extra={},params)=>call(actor,"run","POST",body,extra,params);
    for(const k of keys)delete process.env[k];
    assert.equal((await call(null)).status,401);assert.equal((await run(null)).status,401);
    assert.deepEqual(await (await call(a)).json(),{provider:"daytona",available:false});
    assert.equal((await run(a)).status,503);
    Object.assign(process.env,{DAYTONA_API_KEY:"synthetic-wave121",DAYTONA_API_URL:"https://daytona.fixture.invalid/api",DAYTONA_TARGET:"fixture"});
    assert.equal((await run(a)).status,503);
    process.env.SASH_AI_LOCAL_DAYTONA_CODE="1";
    assert.deepEqual(await (await call(a)).json(),{provider:"daytona",available:true});
    for(const [extra,status] of [[{"x-expected-account-id":b.accountId},403],[{"x-expected-subject-id":b.subjectId},403],[{"x-expected-subject-id":null},403],[{"x-expected-account-id":null},403],[{"x-run-id":null},400],[{"x-run-id":"invalid"},400],[{"x-provider-key":"personal"},400],[{origin:"https://other.invalid"},403],[{"content-type":"text/plain"},400]]){
      assert.equal((await run(a,input,extra)).status,status);
    }
    for(const params of ["?scope=device-local&board_id="+uid(),"?scope=device-local&thread_id="+uid(),"?scope=device-local&scope=device-local","?scope=device-local&expected_version=1"]){
      assert.equal((await run(a,input,{},params)).status,400);
    }
    for(const body of [{...input,language:"bash"},{...input,code:"x".repeat(32769)},{...input,boardId:uid()},{...input,code:"x".repeat(262145)}]){
      assert.equal((await run(a,body)).status,400);
    }
    assert.deepEqual(calls,[]);
    const ok=await run(a);assert.equal(ok.status,200);assert.deepEqual({...await ok.json(),duration_ms:0},{status:"success",stdout:"42\n",stderr:"",duration_ms:0});
    assert.deepEqual(calls.splice(0),["provider","create:python","run","destroy","dispose"]);
    mode="timeout";const timeout=await run(a);assert.equal(timeout.status,200);assert.equal((await timeout.json()).status,"timeout");
    assert.deepEqual(calls.splice(0),["provider","create:python","run","destroy","dispose"]);
    mode="quota";const quota=await run(a);assert.equal(quota.status,429);assert.deepEqual(await quota.json(),{error:"Code provider quota exceeded"});
    assert.deepEqual(calls.splice(0),["provider","create:python","dispose"]);
    mode="success";afterRun=()=>accounts.set(a.subjectId,b.accountId);
    assert.equal((await run(a)).status,403);
    assert.deepEqual(calls.splice(0),["provider","create:python","run","destroy","dispose"]);
    accounts.set(a.subjectId,a.accountId);afterRun=undefined;
    delete process.env.DAYTONA_API_KEY;
    assert.deepEqual(await (await call(a)).json(),{provider:"daytona",available:false});assert.equal((await run(a)).status,503);
    assert.deepEqual(calls,[]);
    console.log("WAVE121_LOCAL_CODE_ROUTE_PASS",JSON.stringify({deniedDispatches:0,success:1,timeout:1,quota:429,lateActorRejected:true,cleanup:true,noBoardAccess:true}));
  }finally{
    for(const [k,v] of Object.entries(oldEnv))if(v===undefined)delete process.env[k];else process.env[k]=v;
    closePrivateAuthDatabase();await rm(root,{recursive:true,force:true});
  }
});
