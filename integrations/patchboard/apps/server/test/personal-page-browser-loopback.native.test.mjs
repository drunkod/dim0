import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { request as wireRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { testUtils } from "better-auth/plugins";
import { app } from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { jazzCanvasStorageId } from "../src/canvas-entity-service.ts";
import {
  PERSONAL_PAGE_BROWSER_BOOTSTRAP_PATH as BOOTSTRAP, PERSONAL_PAGE_BROWSER_READ_PATH as PATH,
  PERSONAL_PAGE_EXPECTED_ACCOUNT_HEADER as EXPECTED,
} from "../src/community-view/personal-page-browser-http.ts";
import { personalSettingsId } from "../src/personal-page-jazz-storage.ts";
import { createTestOnlyBrowserPageLoopbackEntry } from "./helpers/personal-page-browser-loopback-entry.mjs";

const uuid=n=>"00000000-0000-4000-8000-"+n.toString(16).padStart(12,"0");
const board=uuid(1), configId=uuid(2), card=uuid(3).replaceAll("-",""), epochA=uuid(4), epochB=uuid(5);
const lifetime=uuid(6), lifetimeRow=uuid(7), page=configId.replaceAll("-","");
const defaultPath=PATH+`?board_id=${board}&page_id=${page}`;
const bootstrapPath=BOOTSTRAP+`?board_id=${board}`;
const bootstrapEnabled=process.env.DIM0_TEST_PAGE_COOKIE_BOOTSTRAP==="1";
const noCache={"cache-control":"no-store"};
const localPort=()=>new Promise((resolve,reject)=>{
  const s=createServer().once("error",reject).listen(0,"127.0.0.1",()=>{
    const port=s.address().port;
    s.close(err=>err?reject(err):resolve(port));
  });
});
const closed=response=>{assert.equal(response.status,404);assert.equal(response.headers["cache-control"],"no-store");};
const withheld=response=>{closed(response);assert.equal(response.body,"");};
const live=(membershipEpoch,version,hideOptionalDescription,meetingPlace)=>({membershipEpoch,version,
  rules:{hideOptionalDescription,meetingPlace},lifetimeId:lifetime});

test("test-only cookie Page remains off; real HTTP /me establishes native two-Viewer cookie Read", {
  timeout:30000,skip:process.env.NODE_ENV!=="test"||process.env.DIM0_TEST_PAGE_COOKIE_LOOPBACK!=="1",
}, async t=>{
  assert.equal(process.env.NODE_ENV,"test");
  const root=await mkdtemp(join(tmpdir(),"dim0-private-page-direct-"));
  const port=await localPort();
  const origin=`http://127.0.0.1:${port}`;
  Object.assign(process.env,{PATCHBOARD_PRIVATE_ROOT:join(root,"auth-fixture"),PATCHBOARD_PRIVATE_ORIGIN:origin,
    PATCHBOARD_PRIVATE_DEV:"1",PATCHBOARD_PRIVATE_PORT:String(port),PATCHBOARD_PRIVATE_DIM0_ONLY:"1"});
  let server, closeAuth;
  const shutdown=new AbortController();
  t.after(async()=>{
    shutdown.abort();
    await server?.close();
    closeAuth?.();
    await rm(root,{recursive:true,force:true});
  });
  const { auth }=await import("../src/private-auth/auth.ts");
  const { privateAuthDatabase, closePrivateAuthDatabase }=await import("../src/private-auth/db.ts");
  const { handlePrivateAuth }=await import("../src/private-auth/http.ts");
  const { privateBoardRequest }=await import("../src/private-board-routes.ts");
  const { startBoardServer }=await import("../src/http-server.ts");
  const { deletionFenced }=await import("../src/account-adapters/account-deletion-fence.ts");
  closeAuth=closePrivateAuthDatabase;
  const sql=privateAuthDatabase();
  await (await getMigrations(auth.options)).runMigrations();
  // Official Better Auth test helper creates fixture credentials only in this
  // disposable instance; application's private auth object verifies them normally.
  const testAuth=betterAuth({...auth.options,plugins:[...auth.options.plugins,testUtils()]});
  const nativeCtx=await auth.$context;
  const {test:helper}=await testAuth.$context;
  async function signed(key) {
    const subject=uuid(key);
    await nativeCtx.internalAdapter.createUser({id:subject,name:"Loopback Fixture",email:undefined,emailVerified:false},{method:"passkey"});
    const created=await helper.login({userId:subject});
    const cookie=created.headers.get("cookie");
    assert.ok(cookie);
    return { subject, cookie };
  }
  const a=await signed(20), b=await signed(21), owner=await signed(22);
  let pageEntry, beforeDelivery;
  // Test-driver authority only. It samples the native membership just after
  // awaited fixture setup/mutations, never exposes or claims a native sync
  // Jazz admission implementation. No authority is synthesized from HTTP.
  const fixtureAdmissions=new Map();
  function verifyCanonicalDelivery({binding,admitted}) {
    const current=fixtureAdmissions.get(binding.accountId);
    return !!current && binding.boardId===board && binding.pageId===page && binding.layerId===null &&
      binding.lifetimeId===lifetime && binding.membershipEpoch===current.id &&
      admitted.membershipEpoch===current.id && admitted.roleVersion===current.roleVersion &&
      admitted.role===current.role;
  }
  const jazzAccount=subject=>server.jazz.createAccountFor(subject);
  function enable(enabled, verify=verifyCanonicalDelivery) {
    return createTestOnlyBrowserPageLoopbackEntry({enabled,publicOrigin:origin,database:sql,jazz:server.jazz.db,
      getSession:input=>auth.api.getSession(input),shutdown:shutdown.signal,verifyCanonicalDelivery:verify,
      async beforeVerifyBufferedDelivery(headersSent) {
        const action=beforeDelivery;
        beforeDelivery=undefined;
        if (action) await action(headersSent);
      }});
  }
  server=await startBoardServer({port,publicOrigin:origin,privatePermissions,dataPath:join(root,"jazz"),
    authenticate:async request=>{
      const session=await auth.api.getSession({headers:request.headers});
      if(!session||deletionFenced(sql,session.user.id))return null;
      return {userId:session.user.id,expiresAt:Math.floor(session.session.expiresAt.getTime()/1000)};
    },extraHandler:(req,res,db)=>{
      if(pageEntry?.(req,res))return true;
      // Real existing private-demo ordering for the ordinary auth/Board paths,
      // but never expose discovery, OAuth, Jazz clients or static assets in this fixture.
      const rawPath=(req.url??"").split("?",1)[0];
      if(rawPath==="/patchboard-private/api/me"||rawPath==="/patchboard-private/api/boards"||
         rawPath==="/patchboard-auth/sign-out"||rawPath===PATH)
        return handlePrivateAuth(req,res,db,jazzAccount,received=>privateBoardRequest(received,db,jazzAccount));
      res.writeHead(404,noCache).end();return true;
    },
  });
  assert.equal(server.port,port);
  assert.equal(enable(false),undefined);
  assert.equal(createTestOnlyBrowserPageLoopbackEntry({enabled:true,publicOrigin:"https://fixture.invalid"}),
    undefined); // no guessed HTTPS/proxy config
  const get=(cookie,{path=defaultPath,method="GET",headers={},site="same-origin",json}={})=>new Promise((resolve,reject)=>{
    const incoming={...headers};
    const payload=json===undefined?undefined:JSON.stringify(json);
    if(payload!==undefined) {
      incoming["content-type"]="application/json";
      incoming["content-length"]=String(Buffer.byteLength(payload));
    }
    if(cookie)incoming.cookie=cookie;
    if(site)incoming["sec-fetch-site"]=site;
    const r=wireRequest({host:"127.0.0.1",port,path,method,headers:incoming,agent:false},res=>{
      const chunks=[];
      res.on("data",chunk=>chunks.push(chunk));
      res.once("error",reject);
      res.once("end",()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString("utf8")}));
    });
    r.setTimeout(8000,()=>r.destroy(Error("fixture HTTP deadline")));
    r.once("error",reject);
    r.end(payload);
  });
  const me=async s=>{
    const response=await get(s.cookie,{path:"/patchboard-private/api/me"});
    assert.equal(response.status,200);
    const found=JSON.parse(response.body);
    assert.equal(found.signedIn,true);
    assert.equal(found.id,s.subject);
    return found.accountId;
  };
  const maps=()=>sql.prepare("SELECT count(*) n FROM patchboard_jazz_identity").get().n;
  assert.equal(maps(),0);
  const aId=await me(a); // real /me calls canonical Jazz account bootstrap and persists cross-reference
  const bId=await jazzAccount(b.subject), oId=await jazzAccount(owner.subject);
  assert.equal(maps(),1);
  const defaultResponse=await get(a.cookie);
  closed(defaultResponse);
  assert.equal(defaultResponse.body.includes("membershipEpoch"),false); // default boot did not expose a Page route
  withheld(await get(a.cookie,{path:bootstrapPath,headers:{[EXPECTED]:aId}}));
  assert.equal((await get(a.cookie,{path:"/patchboard-private/api/boards"})).status,200);

  const db=server.jazz.db;
  const setup=await db.serializableTransaction(async tx=>{
    tx.insert(app.boards,{title:"Fixture Board",ownerId:oId,visibility:"private"},{id:board});
    tx.insert(app.boardMembers,{boardId:board,userId:aId,role:"viewer"},{id:epochA});
    tx.insert(app.boardMembers,{boardId:board,userId:bId,role:"viewer"},{id:epochB});
    const note=(id,label,content)=>({
      boardId:board,kind:"node",version:1,updatedBy:oId,
      payload:{id,graphUid:board,type:"note",version:1,style:{type:"text"},label:{markdown:label},content:{markdown:content}},
    });
    tx.insert(app.canvasEntities,note(card,"Fixture Card","Fixture body"),{id:jazzCanvasStorageId(card)});
    tx.insert(app.canvasEntities,note(page,"DIM0 Community Page",JSON.stringify({
      template:"cards",blocks:[{blockId:"fixture-block",entityId:card,fields:["title","text"]}],
    })),{id:configId});
    tx.insert(app.pageConfigLifetimes,{boardId:board,configEntityId:configId,lifetimeId:lifetime,active:true},{id:lifetimeRow});
    for(const [accountId,membershipEpoch,version,hideOptionalDescription,meetingPlace] of
        [[aId,epochA,4,true,"first"],[bId,epochB,9,false,"normal"]]){
      const row={accountId,boardId:board,pageId:page,lifetimeId:lifetime,membershipEpoch,version,hideOptionalDescription,meetingPlace};
      tx.insert(app.pagePersonalSettings,row,{id:personalSettingsId({...row,layerId:null})});
    }
  });
  await setup.wait({timeoutMs:10000});
  const initialBoard=await db.one(app.boards.where({id:board}));
  fixtureAdmissions.set(aId,await db.one(app.boardMembers.where({id:epochA})));
  fixtureAdmissions.set(bId,await db.one(app.boardMembers.where({id:epochB})));
  const pageGet=(who,options={})=>get(who.cookie,{...options,headers:{
    [EXPECTED]:who===a?aId:bId,...options.headers,
  }});
  pageEntry=enable(true);
  assert.equal(typeof pageEntry,"function");
  closed(await pageGet(b)); // healthy cookie, but no first-party account mapping yet
  withheld(await pageGet(b,{path:bootstrapPath}));
  assert.equal(maps(),1);
  assert.equal(await me(b),bId);
  assert.equal(maps(),2);
  const snapshot=async(current)=>{
    const r=await pageGet(current);
    assert.equal(r.status,200);assert.equal(r.headers["cache-control"],"no-store");
    assert.equal(r.headers["cross-origin-resource-policy"],"same-origin");
    assert.equal(r.headers["set-cookie"],undefined);
    assert.equal(r.headers.etag,undefined);
    return JSON.parse(r.body);
  };
  assert.deepEqual(await snapshot(a),live(epochA,4,true,"first"));
  assert.deepEqual(await snapshot(b),live(epochB,9,false,"normal"));
  const expectedBinding=(accountId,membershipEpoch)=>({
    accountId,boardId:board,canonicalPageId:page,layerId:null,lifetimeId:lifetime,membershipEpoch,
  });
  const bootstrap=async current=>{
    const r=await pageGet(current,{path:bootstrapPath});
    assert.equal(r.status,200);assert.equal(r.headers["cache-control"],"no-store");
    assert.equal(r.headers["cross-origin-resource-policy"],"same-origin");
    assert.equal(r.headers["set-cookie"],undefined);
    assert.equal(r.headers.etag,undefined);
    return JSON.parse(r.body);
  };
  if (bootstrapEnabled) {
    assert.deepEqual(await bootstrap(a),expectedBinding(aId,epochA));
    assert.deepEqual(await bootstrap(b),expectedBinding(bId,epochB));
    for (const invalid of [
      {headers:{[EXPECTED]:bId}}, {site:"same-site"}, {headers:{authorization:"Bearer synthetic-marker"}},
      {path:bootstrapPath+"&page_id="+page}, {path:bootstrapPath+"&lifetime_id="+lifetime},
      {path:bootstrapPath+"&board_id="+board}, {path:bootstrapPath+"&layer_id="+uuid(98)},
      {path:BOOTSTRAP+"?board_id="+uuid(99)}, {method:"POST"},
    ]) withheld(await pageGet(a,{path:bootstrapPath,...invalid}));
    withheld(await get(a.cookie,{path:bootstrapPath})); // absent expected /me account
  } else withheld(await pageGet(a,{path:bootstrapPath}));
  for (const invalid of [{headers:{host:"fixture.invalid"}},{headers:{forwarded:"fixture-only"}},
    {headers:{"x-forwarded-host":`127.0.0.1:${port}`}},
    {headers:{origin:"http://other-fixture.invalid"}},{site:"same-site"},
    {headers:{authorization:"Bearer synthetic-marker"}},{method:"POST"}]){
    closed(await pageGet(a,invalid));
  }
  await closed(await pageGet(a,{path:PATH+"/?board_id="+board+"&page_id="+page}));
  closed(await get(a.cookie)); // contextual account header is mandatory, never authority
  closed(await pageGet(b,{headers:{[EXPECTED]:aId}}));
  pageEntry=enable(true,null);
  withheld(await pageGet(b)); // no synchronous canonical port: fail closed
  withheld(await pageGet(b,{path:bootstrapPath}));
  pageEntry=enable(true);
  assert.equal((await get(a.cookie,{path:"/patchboard-private/api/boards"})).status,200);

  const nextEpochA=uuid(8);
  let turnedMembership=false;
  beforeDelivery=async headersSent=>{
    assert.equal(headersSent,false);
    const changed=await db.serializableTransaction(async tx=>{
      await tx.delete(app.boardMembers,epochA);
      await tx.insert(app.boardMembers,{boardId:board,userId:aId,role:"viewer"},{id:nextEpochA});
    });
    await changed.wait({timeoutMs:10000});
    const newRow=await db.one(app.boardMembers.where({id:nextEpochA}));
    assert.equal(newRow?.userId,aId);
    fixtureAdmissions.set(aId,newRow);
    turnedMembership=true;
  };
  withheld(await pageGet(a));
  assert.equal(turnedMembership,true,"real Jazz membership rotation committed before response handoff");
  assert.deepEqual(await snapshot(a),live(nextEpochA,0,false,"normal"));
  assert.deepEqual(await snapshot(b),live(epochB,9,false,"normal"));
  if (bootstrapEnabled) {
    assert.deepEqual(await bootstrap(a),expectedBinding(aId,nextEpochA));
    assert.deepEqual(await bootstrap(b),expectedBinding(bId,epochB));
  }

  let signedOut=false;
  beforeDelivery=async headersSent=>{
    assert.equal(headersSent,false);
    const response=await get(a.cookie,{path:"/patchboard-auth/sign-out",method:"POST",headers:{origin},json:{}});
    assert.equal(response.status,200);
    signedOut=true;
  };
  withheld(await pageGet(a,bootstrapEnabled?{path:bootstrapPath}:{}));
  assert.equal(signedOut,true,"native sign-out committed after buffering, before headers");
  closed(await pageGet(a));
  if (bootstrapEnabled) {
    withheld(await pageGet(a,{path:bootstrapPath}));
    assert.deepEqual(await bootstrap(b),expectedBinding(bId,epochB));
  }
  assert.deepEqual(await snapshot(b),live(epochB,9,false,"normal"));
  assert.equal(sql.prepare("SELECT count(*) n FROM patchboard_oauth_grant").get().n,0);
  assert.deepEqual(await db.one(app.boards.where({id:board})),initialBoard);
  assert.equal((await db.all(app.pagePersonalReceipts.where({boardId:board}))).length,0);
  t.diagnostic("Native /me, cookie and sign-out over direct TCP; committed test Jazz membership rotation reflected in a fixture-owned synchronous port, not a production or cross-store claim.");
  t.diagnostic(bootstrapEnabled ? "Private first-party bootstrap disclosed only the current native A/B binding after /me." :
    "Private first-party bootstrap was not enabled, so its route remained unavailable.");
});
