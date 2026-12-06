import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {getMigrations} from "better-auth/db/migration";
import {makeSignature} from "better-auth/crypto";
test("Wave115 authenticated local Tavily route: exact actor, opt-in and one selected provider",{timeout:90000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-wave115-search-"));
  const origin="https://wave115-search.localhost";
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
  const oldFetch=globalThis.fetch,oldEnv={TAVILY_API_KEY:process.env.TAVILY_API_KEY,SASH_AI_LOCAL_TAVILY_SEARCH:process.env.SASH_AI_LOCAL_TAVILY_SEARCH,SASH_AI_LOCAL_TAVILY_FETCH:process.env.SASH_AI_LOCAL_TAVILY_FETCH};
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
    const db=new Proxy({},{get(){throw Error("Local search must not access a Jazz board")}});
    const call=(actor,path="capabilities",method="GET",body,extra={})=>{
      const h=new Headers(actor?headers.get(actor.accountId):undefined);
      if(actor){h.set("x-expected-account-id",actor.accountId);h.set("x-expected-subject-id",actor.subjectId);}
      h.set("x-device-local-search","1");
      if(method==="POST"){h.set("content-type","application/json");h.set("x-run-id",uid());}
      for(const [k,v] of Object.entries(extra))if(v===null)h.delete(k);else h.set(k,v);
      return privateBoardRequest(new Request(origin+"/patchboard-private/api/assistant-web/"+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)}),db,async subject=>{assert.ok(accounts.has(subject));return accounts.get(subject)});
    };
    const search=(actor,query="fixture success",extra={},engine="tavily")=>call(actor,"search","POST",{query,engine},extra);
    const expected={url:"https://example.com/wave115",title:"Fixture",content:"Verified passage"};
    globalThis.fetch=async(input,init)=>{
      calls++;assert.equal(String(input),"https://api.tavily.com/search");
      assert.equal(init.redirect,"error");assert.equal(new Headers(init.headers).get("authorization"),"Bearer synthetic-wave115");
      const body=JSON.parse(init.body);
      assert.deepEqual(body,{query:body.query,max_results:10,search_depth:"advanced",auto_parameters:true});
      if(body.query==="fixture failure")return Response.json({},{status:429});
      assert.equal(body.query,"fixture success");return Response.json({results:[expected]});
    };
    delete process.env.TAVILY_API_KEY;delete process.env.SASH_AI_LOCAL_TAVILY_SEARCH;delete process.env.SASH_AI_LOCAL_TAVILY_FETCH;
    assert.equal((await call(null)).status,401);
    assert.deepEqual(await (await call(a)).json(),{search:[],fetch:false,preview:false,localSearch:false});
    assert.equal((await search(a)).status,503);
    process.env.TAVILY_API_KEY="synthetic-wave115";
    assert.equal((await search(a)).status,503);
    process.env.SASH_AI_LOCAL_TAVILY_SEARCH="1";
    assert.deepEqual(await (await call(a)).json(),{search:["tavily"],fetch:false,preview:false,localSearch:true});
    for(const [extra,status] of [[{"x-expected-account-id":b.accountId},403],[{"x-expected-subject-id":b.subjectId},403],[{"x-expected-subject-id":null},403],[{"x-expected-account-id":null},403],[{"x-run-id":null},400],[{"x-run-id":"invalid"},400],[{"x-provider-key":"personal"},400],[{"x-device-local-search":"2"},400],[{origin:"https://other.invalid"},403]]){
      assert.equal((await search(a,"fixture success",extra)).status,status);
    }
    assert.equal((await search(a,"fixture success",{},"exa")).status,400);
    assert.equal((await call(a,"fetch","POST",{url:expected.url})).status,503);
    assert.equal(calls,0);
    const valid=await search(a);assert.equal(valid.status,200);assert.deepEqual(await valid.json(),{answer:"",results:[expected]});
    assert.equal((await search(a,"fixture failure")).status,429);
    assert.equal(calls,2);
    // Existing synced/global capability shape is unchanged by the new opt-in.
    const original=await call(a,"capabilities","GET",undefined,{"x-device-local-search":null,"x-expected-subject-id":null});
    assert.equal(original.status,200);assert.ok(!Object.hasOwn(await original.json(),"localSearch"));
    console.log("WAVE115_LOCAL_SEARCH_ROUTE_PASS",{providerCalls:calls,deniedDispatches:0});
  }finally{
    globalThis.fetch=oldFetch;
    for(const [k,v] of Object.entries(oldEnv))if(v===undefined)delete process.env[k];else process.env[k]=v;
    closePrivateAuthDatabase();await rm(root,{recursive:true,force:true});
  }
});
