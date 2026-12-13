import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {getMigrations} from "better-auth/db/migration";
import {makeSignature} from "better-auth/crypto";
import {controlledOcrFetch,pdfFixtures,fixtureKey} from "./helpers/wave111-ocr-fixture.mjs";

test("Wave116 actual authenticated browser-local parser is default-off, actor-scoped and stateless",{timeout:90000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-wave116-pdf-"));
  const origin="https://wave116-pdf.localhost";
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
  const oldFetch=globalThis.fetch,oldEnv={SASH_AI_MISTRAL_OCR_KEY:process.env.SASH_AI_MISTRAL_OCR_KEY,SASH_AI_LOCAL_MISTRAL_OCR:process.env.SASH_AI_LOCAL_MISTRAL_OCR};
  let calls=0,afterDispatch;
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
    const db=new Proxy({},{get(){throw Error("Browser-local parser must not access Jazz board/document rows")}});
    const call=(actor,method="GET",bytes,extra={},query="")=>{
      const h=new Headers(actor?headers.get(actor.accountId):undefined);
      if(actor){h.set("x-expected-account-id",actor.accountId);h.set("x-expected-subject-id",actor.subjectId);}
      if(method==="POST"){h.set("content-type","application/pdf");h.set("x-import-id",uid());}
      for(const [k,v] of Object.entries(extra))if(v===null)h.delete(k);else h.set(k,v);
      return privateBoardRequest(new Request(origin+"/patchboard-private/api/assistant-local-document-parser"+query,{method,headers:h,body:bytes}),db,async subject=>{assert.ok(accounts.has(subject));return accounts.get(subject)});
    };
    const [initial,replacement,failure]=pdfFixtures;
    const parse=(actor,fixture=initial,extra={},query="")=>call(actor,"POST",fixture.buffer,extra,query);
    globalThis.fetch=async(input,init)=>{calls++;const result=controlledOcrFetch(input,init);afterDispatch?.();return result};
    delete process.env.SASH_AI_MISTRAL_OCR_KEY;delete process.env.SASH_AI_LOCAL_MISTRAL_OCR;
    assert.equal((await call(null)).status,401);
    assert.deepEqual(await (await call(a)).json(),{provider:"mistral",available:false});
    assert.equal((await parse(a)).status,503);
    process.env.SASH_AI_MISTRAL_OCR_KEY=fixtureKey;
    assert.equal((await parse(a)).status,503);
    process.env.SASH_AI_LOCAL_MISTRAL_OCR="1";
    process.env.SASH_AI_MISTRAL_OCR_KEY="invalid\nconfiguration";
    assert.deepEqual(await (await call(a)).json(),{provider:"mistral",available:false});
    assert.equal((await parse(a)).status,503);
    assert.equal(calls,0);
    process.env.SASH_AI_MISTRAL_OCR_KEY=fixtureKey;
    assert.deepEqual(await (await call(a)).json(),{provider:"mistral",available:true});
    for(const [extra,status] of [[{"x-expected-account-id":b.accountId},403],[{"x-expected-subject-id":b.subjectId},403],[{"x-expected-subject-id":null},403],[{"x-expected-account-id":null},403],[{"x-import-id":null},400],[{"x-import-id":"invalid"},400],[{"x-provider-key":"personal"},400],[{"content-type":"text/plain"},400],[{origin:"https://other.invalid"},403]]){
      assert.equal((await parse(a,initial,extra)).status,status);
    }
    assert.equal((await parse(a,initial,{},"?board_id="+uid())).status,400);
    assert.equal((await call(a,"POST",Buffer.from("not a PDF"))).status,400);
    assert.equal(calls,0);
    const valid=await parse(a);assert.equal(valid.status,200);
    assert.deepEqual(await valid.json(),{markdown:initial.page_markdown.join("\n\n"),pages:2,page_markdown:initial.page_markdown});
    const broken=await parse(a,failure);assert.equal(broken.status,502);
    assert.deepEqual(await broken.json(),{error:"OCR provider request failed"});
    afterDispatch=()=>accounts.set(a.subjectId,b.accountId);
    assert.equal((await parse(a,replacement)).status,403);
    assert.equal(calls,3);
    console.log("WAVE116_LOCAL_PDF_ROUTE_PASS",{providerCalls:calls,deniedDispatches:0,lateResponseRejected:true,noJazzBoardAccess:true});
  }finally{
    globalThis.fetch=oldFetch;
    for(const [k,v] of Object.entries(oldEnv))if(v===undefined)delete process.env[k];else process.env[k]=v;
    closePrivateAuthDatabase();await rm(root,{recursive:true,force:true});
  }
});
