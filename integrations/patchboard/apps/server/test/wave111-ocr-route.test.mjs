import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {getMigrations} from "better-auth/db/migration";
import {makeSignature} from "better-auth/crypto";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
import {controlledOcrFetch,pdfFixtures,fixtureKey} from "./helpers/wave111-ocr-fixture.mjs";
test("Wave111 real authenticated parser, write and search routes preserve two-page citations",{timeout:90000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-wave111-ocr-"));
  process.env.PATCHBOARD_PRIVATE_ROOT=join(root,"auth-fixture");
  process.env.PATCHBOARD_PRIVATE_ORIGIN="https://wave111-ocr.localhost";
  process.env.PATCHBOARD_PRIVATE_DIM0_ONLY="1";
  const {auth}=await import("../src/private-auth/auth.ts");
  const {closePrivateAuthDatabase}=await import("../src/private-auth/db.ts");
  const {privateBoardRequest}=await import("../src/private-board-routes.ts");
  const ctx=await auth.$context;
  await (await getMigrations(auth.options)).runMigrations();
  const server=await createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
  const origin=process.env.PATCHBOARD_PRIVATE_ORIGIN,owner=uid(),viewer=uid(),board=uid(),id=uid();
  const accounts=new Map(),headers=new Map(),oldKey=process.env.SASH_AI_MISTRAL_OCR_KEY,oldFetch=globalThis.fetch;
  let calls=0;
  try{
    for(const account of [owner,viewer]){
      const subject=uid();
      await ctx.internalAdapter.createUser({id:subject,name:"Disposable",email:undefined,emailVerified:false},{method:"passkey"});
      const session=await ctx.internalAdapter.createSession(subject);assert.ok(session);
      const cookie=ctx.authCookies.sessionToken.name+"="+session.token+"."+await makeSignature(session.token,ctx.secret);
      headers.set(account,new Headers({cookie,origin}));
      accounts.set(subject,account);
      assert.equal((await auth.api.getSession({headers:headers.get(account)})).user.id,subject);
    }
    const db=server.db;
    await db.insert(app.boards,{ownerId:owner,title:"PDF fixture"},{id:board}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId:board,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const call=(account,path,method="GET",body,extra={})=>{
      const h=new Headers(headers.get(account));for(const [k,v] of Object.entries(extra))h.set(k,v);
      return privateBoardRequest(new Request(origin+"/patchboard-private/api/"+path,{method,headers:h,body}),db,async subject=>{assert.equal(accounts.get(subject),account);return account});
    };
    const json=async(account,path,data,status)=>{
      const r=await call(account,path,"POST",JSON.stringify(data),{"content-type":"application/json"});
      assert.equal(r.status,status);return r.json();
    };
    const parse=(account,fixture,key)=>call(account,"document-parser?board_id="+board,"POST",fixture.buffer,{"content-type":"application/pdf",...(key?{"x-provider-key":key}:{})});
    const search=query=>json(viewer,"canvas/doc-search",{board_id:board,query},200);
    const list=()=>db.all(app.canvasEntities.where({boardId:board}));
    delete process.env.SASH_AI_MISTRAL_OCR_KEY;
    globalThis.fetch=async(input,opts)=>{calls++;return controlledOcrFetch(input,opts)};
    assert.deepEqual(await (await call(owner,"document-parser?board_id="+board)).json(),{provider:"mistral",managed:false,byok:true});
    const [initial,replacement,failure]=pdfFixtures;
    assert.equal((await parse(owner,initial)).status,503);
    process.env.SASH_AI_MISTRAL_OCR_KEY="invalid\nconfiguration";
    assert.deepEqual(await (await call(owner,"document-parser?board_id="+board)).json(),{provider:"mistral",managed:false,byok:true});
    assert.equal((await parse(owner,initial)).status,503);
    assert.equal((await parse(viewer,initial,fixtureKey)).status,403);
    assert.equal(calls,0);assert.deepEqual(await list(),[]);
    const broken=await parse(owner,failure,fixtureKey);
    assert.equal(broken.status,502);assert.deepEqual(await broken.json(),{error:"OCR provider request failed"});
    assert.deepEqual(await list(),[]);assert.deepEqual((await search(failure.query)).results,[]);
    const upload=async(f,version,key)=>{
      const result=await parse(owner,f,key);assert.equal(result.status,200);
      const parsed=await result.json();assert.deepEqual(parsed,{markdown:f.page_markdown.join("\n\n"),pages:2,page_markdown:f.page_markdown});
      assert.equal((await list()).length,version===0?0:1,"Parser must not persist a canvas entity");
      const receipt=await json(owner,"canvas/write-document",{board_id:board,id,expected_version:version,request_id:uid(),title:f.title,...parsed,...(version===0?{x:12,y:30}:{} )},version===0?201:200);
      assert.equal(receipt.id,id);assert.equal(receipt.version,version+1);assert.equal(receipt.documentVersion,version+1);
      const hit=(await search(f.query)).results;assert.deepEqual(hit,[{docId:id,docTitle:f.title,chunkId:id+"#1",text:f.phrase,page:2,documentVersion:version+1,entityVersion:version+1}]);
    };
    process.env.SASH_AI_MISTRAL_OCR_KEY=fixtureKey;
    assert.deepEqual(await (await call(owner,"document-parser?board_id="+board)).json(),{provider:"mistral",managed:true,byok:true});
    await upload(initial,0);
    const before=(await search(initial.query)).results;
    process.env.SASH_AI_MISTRAL_OCR_KEY="invalid\nconfiguration";
    assert.equal((await parse(owner,replacement)).status,503);
    assert.equal(calls,2,"A broken managed key must not dispatch the replacement");
    assert.deepEqual((await search(initial.query)).results,before);
    assert.deepEqual((await search(replacement.query)).results,[]);
    await upload(replacement,1,fixtureKey);
    assert.deepEqual((await search(initial.query)).results,[]);
    await json(owner,"canvas/delete",{board_id:board,entity_id:id,expected_version:2},200);
    assert.deepEqual(await list(),[]);assert.deepEqual((await search(replacement.query)).results,[]);assert.equal(await db.one(app.canvasDocumentTexts.where({id})),null);
    assert.equal(calls,3);
    console.log("WAVE111_OCR_ROUTE_PASS");
  }finally{
    globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.SASH_AI_MISTRAL_OCR_KEY;else process.env.SASH_AI_MISTRAL_OCR_KEY=oldKey;
    await server.close();closePrivateAuthDatabase();await rm(root,{recursive:true,force:true});
  }
});
