import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {getMigrations} from "better-auth/db/migration";
import {makeSignature} from "better-auth/crypto";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
import {controlledFinanceFetch,series} from "./helpers/wave110-finance-fixture.mjs";
test("Wave110 real session-gated stateless finance route",{timeout:90000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-wave110-finance-"));
  process.env.PATCHBOARD_PRIVATE_ROOT=join(root,"auth-fixture");
  process.env.PATCHBOARD_PRIVATE_ORIGIN="https://wave110-finance.localhost";
  process.env.PATCHBOARD_PRIVATE_DIM0_ONLY="1";
  const {auth}=await import("../src/private-auth/auth.ts");
  const {closePrivateAuthDatabase}=await import("../src/private-auth/db.ts");
  const {privateBoardRequest}=await import("../src/private-board-routes.ts");
  const ctx=await auth.$context;
  await (await getMigrations(auth.options)).runMigrations();
  const origin=process.env.PATCHBOARD_PRIVATE_ORIGIN,subject=uid();
  const oldProvider=process.env.SASH_AI_FINANCE_PROVIDER,oldFetch=globalThis.fetch,calls=[];
  try{
    await ctx.internalAdapter.createUser({id:subject,name:"Disposable",email:undefined,emailVerified:false},{method:"passkey"});
    const session=await ctx.internalAdapter.createSession(subject);assert.ok(session);
    const cookie=ctx.authCookies.sessionToken.name+"="+session.token+"."+await makeSignature(session.token,ctx.secret);
    const headers=new Headers({cookie,origin});
    assert.equal((await auth.api.getSession({headers})).user.id,subject);
    const db=new Proxy({},{get(){throw Error("Stateless finance must not access Jazz business tables")}});
    let resolveCalls=0;
    const dispatch=(query,authorized=true)=>privateBoardRequest(new Request(origin+"/patchboard-private/api/finance/trading?"+query,{headers:authorized?headers:undefined}),db,async()=>{resolveCalls++;throw Error("Stateless finance must not resolve account")});
    const result=async(query,status,authorized=true)=>{
      const r=await dispatch(query,authorized);assert.equal(r.status,status);assert.equal(r.headers.get("cache-control"),"no-store");
      return r.json();
    };
    globalThis.fetch=async(url,options)=>{calls.push(String(url));return controlledFinanceFetch(url,options)};
    delete process.env.SASH_AI_FINANCE_PROVIDER;
    assert.equal((await result("symbol=AAPL",401,false)).error,"Sign in required");
    assert.deepEqual(await result("symbol=AAPL",503),{error:"Trading provider is not configured"});
    assert.equal(calls.length,0);
    process.env.SASH_AI_FINANCE_PROVIDER="yahoo-chart";
    assert.equal((await result("symbol=bad%20ticker",400)).error,"Invalid trading symbol");
    assert.equal((await result("symbol=AAPL&range=invalid",400)).error,"Invalid trading request");
    assert.equal(calls.length,0);
    for(const [symbol,query,range] of [["AAPL","symbol=%20aapl%20","1d"],["AAPL","symbol=AAPL&range=5d","5d"],["MSFT","symbol=msft&range=1d","1d"]]){
      const {price,times,values}=series(symbol,range);
      const data=(await result(query,200)).trading_data;
      assert.deepEqual(data.points,times.map((t,i)=>({t,v:values[i]})));
      assert.equal(data.snapshot.ticker,symbol);assert.equal(data.snapshot.price,price);
      assert.equal(data.snapshot.prev_close,values[0]);assert.equal(data.snapshot.currency,"USD");
    }
    assert.deepEqual(await result("symbol=MSFT&range=5d",502),{error:"Trading provider request failed"});
    assert.equal(calls.length,4);assert.equal(resolveCalls,0);
    console.log("WAVE110_FINANCE_ROUTE_PASS");
  }finally{
    globalThis.fetch=oldFetch;
    if(oldProvider===undefined)delete process.env.SASH_AI_FINANCE_PROVIDER;else process.env.SASH_AI_FINANCE_PROVIDER=oldProvider;
    closePrivateAuthDatabase();await rm(root,{recursive:true,force:true})
  }
});
