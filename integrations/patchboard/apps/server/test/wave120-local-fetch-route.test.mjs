import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {getMigrations} from "better-auth/db/migration";
import {makeSignature} from "better-auth/crypto";
test("Wave120 configured extraction: default off independent opt-in, exact identity and bounded fixed-provider extraction",{timeout:90000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-wave120-fetch-"));
  const origin="https://wave120-fetch.localhost";
  process.env.PATCHBOARD_PRIVATE_ROOT=root;
  process.env.PATCHBOARD_PRIVATE_ORIGIN=origin;
  process.env.PATCHBOARD_PRIVATE_DIM0_ONLY="1";
  process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
  const {auth}=await import("../src/private-auth/auth.ts");
  const {closePrivateAuthDatabase}=await import("../src/private-auth/db.ts");
  const {privateBoardRequest}=await import("../src/private-board-routes.ts");
  const ctx=await auth.$context;
  await (await getMigrations(auth.options)).runMigrations();
  const accounts=new Map(),headers=new Map(),actors=[];
  const oldFetch=globalThis.fetch,oldEnv={TAVILY_API_KEY:process.env.TAVILY_API_KEY,SASH_AI_LOCAL_TAVILY_SEARCH:process.env.SASH_AI_LOCAL_TAVILY_SEARCH,SASH_AI_LOCAL_TAVILY_FETCH:process.env.SASH_AI_LOCAL_TAVILY_FETCH,SASH_AI_LOCAL_TAVILY_PREVIEW:process.env.SASH_AI_LOCAL_TAVILY_PREVIEW};
  let calls=0;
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
    const db=new Proxy({},{get(){throw Error("Local fetch must not access a Jazz board")}});
    const call=(actor,path="capabilities",method="GET",body,extra={})=>{
      const h=new Headers(actor?headers.get(actor.accountId):undefined);
      if(actor){h.set("x-expected-account-id",actor.accountId);h.set("x-expected-subject-id",actor.subjectId);}
      h.set("x-device-local-search","1");
      if(method==="POST"){h.set("content-type","application/json");h.set("x-run-id",uid());}
      for(const [k,v] of Object.entries(extra))if(v===null)h.delete(k);else h.set(k,v);
      return privateBoardRequest(new Request(origin+"/patchboard-private/api/assistant-web/"+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)}),db,async subject=>{assert.ok(accounts.has(subject));return accounts.get(subject)});
    };
    const expected={url:"https://example.com/wave120",title:"Fixture",text:"Verified extracted passage"};
    const quotaUrl="https://example.com/wave120-quota";
    const extract=(actor,url=expected.url,extra={})=>call(actor,"fetch","POST",{url},extra);
    globalThis.fetch=async(input,init)=>{
      calls++;assert.equal(String(input),"https://api.tavily.com/extract");
      assert.equal(init.redirect,"error");assert.equal(new Headers(init.headers).get("authorization"),"Bearer synthetic-wave120");
      const body=JSON.parse(init.body);
      assert.deepEqual(body,{urls:body.urls,extract_depth:"basic"});
      if(body.urls===quotaUrl)return Response.json({},{status:429});
      assert.equal(body.urls,expected.url);
      return Response.json({results:[{url:expected.url,title:expected.title,raw_content:expected.text}]});
    };
    delete process.env.TAVILY_API_KEY;delete process.env.SASH_AI_LOCAL_TAVILY_SEARCH;delete process.env.SASH_AI_LOCAL_TAVILY_FETCH;delete process.env.SASH_AI_LOCAL_TAVILY_PREVIEW;
    assert.equal((await call(null)).status,401);
    assert.equal((await extract(null)).status,401);
    assert.deepEqual(await (await call(a)).json(),{search:[],fetch:false,preview:false,localSearch:false});
    assert.equal((await extract(a)).status,503);
    process.env.TAVILY_API_KEY="synthetic-wave120";
    process.env.SASH_AI_LOCAL_TAVILY_SEARCH="1";
    assert.equal((await extract(a)).status,503);
    assert.deepEqual(await (await call(a)).json(),{search:["tavily"],fetch:false,preview:false,localSearch:true});
    delete process.env.SASH_AI_LOCAL_TAVILY_SEARCH;process.env.SASH_AI_LOCAL_TAVILY_FETCH="1";
    assert.deepEqual(await (await call(a)).json(),{search:[],fetch:true,preview:false,localSearch:false,localFetch:true});
    assert.equal((await call(a,"search","POST",{query:"q",engine:"tavily"})).status,503);
    for(const [extra,status] of [[{"x-expected-account-id":b.accountId},403],[{"x-expected-subject-id":b.subjectId},403],[{"x-expected-subject-id":null},403],[{"x-expected-account-id":null},403],[{"x-run-id":null},400],[{"x-run-id":"invalid"},400],[{"x-provider-key":"personal"},400],[{"x-device-local-search":"2"},400],[{origin:"https://other.invalid"},403]]){
      assert.equal((await extract(a,expected.url,extra)).status,status);
    }
    for(const url of ["file:///tmp/fixture","http://127.0.0.1/","http://metadata.google.internal/","https://user:pass@example.com/","http://localhost/"]){
      assert.equal((await extract(a,url)).status,400);
    }
    assert.equal((await call(a,"preview","POST",{url:expected.url})).status,503);
    assert.equal((await call(a,"fetch","POST",{url:expected.url,boardId:"fake"})).status,400);
    assert.equal(calls,0);
    const valid=await extract(a);assert.equal(valid.status,200);assert.deepEqual(await valid.json(),expected);
    const quota=await extract(a,quotaUrl);assert.equal(quota.status,429);assert.deepEqual(await quota.json(),{error:"Fetch provider quota exceeded"});
    assert.equal(calls,2);
    const original=await call(a,"capabilities","GET",undefined,{"x-device-local-search":null,"x-expected-subject-id":null});
    assert.equal(original.status,200);assert.deepEqual(await original.json(),{search:["tavily"],fetch:true,preview:true});
    const preview=(actor,url=expected.url,extra={})=>call(actor,"preview","POST",{url},extra);
    assert.equal((await preview(a)).status,503);assert.equal(calls,2);
    delete process.env.SASH_AI_LOCAL_TAVILY_FETCH;process.env.SASH_AI_LOCAL_TAVILY_PREVIEW="1";
    assert.deepEqual(await (await call(a)).json(),{search:[],fetch:false,preview:true,localSearch:false,localPreview:true});
    assert.equal((await extract(a)).status,503);
    assert.equal((await preview(null)).status,401);
    for(const [extra,status] of [[{"x-expected-account-id":b.accountId},403],[{"x-expected-subject-id":b.subjectId},403],[{"x-expected-subject-id":null},403],[{"x-run-id":null},400],[{"x-run-id":"invalid"},400],[{"x-provider-key":"personal"},400],[{origin:"https://other.invalid"},403]]){
      assert.equal((await preview(a,expected.url,extra)).status,status);
    }
    for(const url of ["file:///tmp/fixture","http://127.0.0.1/","http://metadata.google.internal/","https://user:pass@example.com/","http://localhost/"]){
      assert.equal((await preview(a,url)).status,400);
    }
    assert.equal((await call(a,"preview","POST",{url:expected.url,boardId:"fake"})).status,400);
    assert.equal((await call(a,"preview?board_id=fake","POST",{url:expected.url})).status,400);
    assert.equal(calls,2);
    const previewResult=await preview(a);assert.equal(previewResult.status,200);assert.deepEqual(await previewResult.json(),{url:expected.url,title:expected.title,description:expected.text});
    const previewQuota=await preview(a,quotaUrl);assert.equal(previewQuota.status,429);assert.equal(calls,4);
    // Changed canonical account after the fixed provider returns must not disclose a result.
    const fixtureFetch=globalThis.fetch;
    globalThis.fetch=async(...args)=>{const response=await fixtureFetch(...args);accounts.set(a.subjectId,b.accountId);return response};
    assert.equal((await preview(a)).status,403);assert.equal(calls,5);
    accounts.set(a.subjectId,a.accountId);globalThis.fetch=fixtureFetch;
    delete process.env.TAVILY_API_KEY;
    assert.equal((await preview(a)).status,503);assert.equal(calls,5);
    console.log("WAVE122_LOCAL_PREVIEW_ROUTE_PASS",JSON.stringify({deniedDispatches:0,independentOptIn:true,success:1,quota:429,lateActorRejected:true}));
    console.log("WAVE120_LOCAL_FETCH_ROUTE_PASS",JSON.stringify({providerCalls:2,deniedDispatches:0,independentOptIn:true,quota:429}));
  }finally{
    globalThis.fetch=oldFetch;
    for(const [k,v] of Object.entries(oldEnv))if(v===undefined)delete process.env[k];else process.env[k]=v;
    closePrivateAuthDatabase();await rm(root,{recursive:true,force:true});
  }
});
