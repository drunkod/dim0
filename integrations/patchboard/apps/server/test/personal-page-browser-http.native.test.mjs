import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import test from "node:test";

import { betterAuth } from "better-auth";
import { testUtils } from "better-auth/plugins";
import { getMigrations } from "better-auth/db/migration";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { installAccountDeletionFence } from "../src/account-adapters/account-deletion-fence.ts";
import { installGrantAdmissionLedger, revokeVerifiedSubjectGrant } from "../src/account-adapters/grant-admission.ts";
import { jazzCanvasStorageId } from "../src/canvas-entity-service.ts";
import {
  createPersonalPageBrowserRead, PERSONAL_PAGE_BROWSER_READ_PATH as PATH,
  PERSONAL_PAGE_EXPECTED_ACCOUNT_HEADER as EXPECTED_ACCOUNT,
} from "../src/community-view/personal-page-browser-http.ts";
import { personalSettingsId } from "../src/personal-page-jazz-storage.ts";
import { installJazzMemberDirectory, rememberJazzMemberIdentity } from "../src/private-auth/member-directory.ts";

const origin="http://127.0.0.1:49157";
const uuid=n=>"00000000-0000-4000-8000-"+n.toString(16).padStart(12,"0");
const board=uuid(1), configId=uuid(2), card=uuid(3).replaceAll("-",""), epochA=uuid(4), epochB=uuid(5);
const lifetime=uuid(6), lifetimeRow=uuid(7), nextEpoch=uuid(8), nextLife=uuid(9), nextLifeRow=uuid(10);
const page=configId.replaceAll("-","");
const query=`board_id=${board}&page_id=${page}`;
const denied=async response=>{
  assert.equal(response.status,404);
  assert.equal(await response.text(),"");
  assert.equal(response.headers.get("cache-control"),"no-store");
  assert.equal(response.headers.has("etag"),false);
};
const expected=(membershipEpoch,lifetimeId,version,hideOptionalDescription,meetingPlace)=>({
  membershipEpoch,lifetimeId,version,rules:{hideOptionalDescription,meetingPlace},
});

test("disabled by default without trusted ingress and native cookie verifier",()=>{
  assert.equal(createPersonalPageBrowserRead(),undefined);
  assert.equal(createPersonalPageBrowserRead({enabled:true,publicOrigin:origin,getSession:()=>null}),undefined);
});

test("real two-cookie Better Auth + pinned Jazz: exact read, role/epoch/lifetime and revoke", {timeout:30000}, async t=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-native-cookie-page-"));
  const sql=new DatabaseSync(join(root,"better-auth.sqlite"));
  let native;
  t.after(async()=>{
    await native?.close();
    sql.close();
    await rm(root,{recursive:true,force:true});
  });
  const auth=betterAuth({
    baseURL:origin,basePath:"/patchboard-auth",secret:randomBytes(48).toString("base64url"),trustedOrigins:[origin],
    database:sql,rateLimit:{enabled:false},logger:{disabled:true},telemetry:{enabled:false},
    session:{expiresIn:120,cookieCache:{enabled:true,maxAge:60}},plugins:[testUtils()],
  });
  const {runMigrations}=await getMigrations(auth.options);
  await runMigrations();
  installAccountDeletionFence(sql);
  installJazzMemberDirectory(sql);
  native=await createJazz({app,permissions:privatePermissions,store:sqlite({path:join(root,"jazz")}),async authenticate(request) {
    const verified=await auth.api.getSession({headers:new Headers({cookie:request.headers.get("cookie")??""}),
      query:{disableCookieCache:true,disableRefresh:true}});
    return verified?{userId:verified.user.id,expiresAt:Math.floor(new Date(verified.session.expiresAt).getTime()/1000)}:null;
  }}).ready();
  const db=native.db;
  const helper=(await auth.$context).test;
  async function who(k,provision=true) {
    const user=await helper.saveUser(helper.createUser({email:`isolated-${k}@dim0.invalid`,name:`Fixture ${k}`}));
    const signed=await helper.login({userId:user.id});
    assert.ok(signed.headers.has("cookie"));
    const account=provision?await native.createAccountFor(user.id):null;
    return {account,subject:user.id,session:signed.session.id,cookie:signed.headers.get("cookie")};
  }
  const [a,b,organizer,unprovisioned]=await Promise.all([who("a"),who("b"),who("organizer"),who("unprovisioned",false)]);
  assert.equal(new Set([a.account,b.account,organizer.account]).size,3);
  assert.notEqual(a.session,b.session);
  const scope=(accountId,membershipEpoch,lifetimeId=lifetime)=>({accountId,boardId:board,pageId:page,layerId:null,membershipEpoch,lifetimeId});
  const base=await db.serializableTransaction(async tx=>{
    tx.insert(app.boards,{title:"Isolated Board",ownerId:organizer.account,visibility:"private"},{id:board});
    tx.insert(app.boardMembers,{boardId:board,userId:a.account,role:"viewer"},{id:epochA});
    tx.insert(app.boardMembers,{boardId:board,userId:b.account,role:"viewer"},{id:epochB});
    const note=(id,label,content)=>({
      boardId:board,kind:"node",version:1,updatedBy:organizer.account,
      payload:{id,graphUid:board,type:"note",version:1,style:{type:"text"},label:{markdown:label},content:{markdown:content}},
    });
    tx.insert(app.canvasEntities,note(card,"Fixture Card","Fixture body"),{id:jazzCanvasStorageId(card)});
    tx.insert(app.canvasEntities,note(page,"DIM0 Community Page",JSON.stringify({
      template:"cards",blocks:[{blockId:"fixture-block",entityId:card,fields:["title","text"]}],
    })),{id:configId});
    tx.insert(app.pageConfigLifetimes,{boardId:board,configEntityId:configId,lifetimeId:lifetime,active:true},{id:lifetimeRow});
    for (const [view,version,hideOptionalDescription,meetingPlace] of [[scope(a.account,epochA),4,true,"first"],[scope(b.account,epochB),9,false,"normal"]]) {
      const {layerId:_,...row}=view;
      tx.insert(app.pagePersonalSettings,{...row,version,hideOptionalDescription,meetingPlace},{id:personalSettingsId(view)});
    }
  });
  await base.wait({timeoutMs:10000});
  const readState=()=>db.all(app.canvasEntities.where({boardId:board}));
  const canvasBefore=(await readState()).sort((x,y)=>x.id.localeCompare(y.id));
  const liveBoardBefore=await db.one(app.boards.where({id:board}));

  const verifiedIngress=new WeakSet();
  let called=0, jazzReads=0, afterTransaction, canonicalDelivery;
  const actualTransactions={
    async serializableTransaction(run) {
      jazzReads++;
      const result=await db.serializableTransaction(run);
      if (afterTransaction) {
        const hook=afterTransaction;
        afterTransaction=undefined;
        await result.wait({timeoutMs:10000});
        await hook();
      }
      return result;
    },
  };
  const options={
    enabled:true,publicOrigin:origin,database:sql,jazz:actualTransactions,
    verifySameOriginIngress:(r,o)=>o===origin&&verifiedIngress.has(r),
    async getSession(input){
      called++;
      assert.deepEqual([...input.headers.keys()],["cookie"]);
      assert.deepEqual(input.query,{disableCookieCache:true,disableRefresh:true});
      return auth.api.getSession(input); // Actual Better Auth cookie verification against SQLite.
    },
  };
  const fetchPage=createPersonalPageBrowserRead({...options,verifyCanonicalDelivery:admission=>canonicalDelivery?.(admission)});
  assert.ok(fetchPage);
  const accounts=new Map([a,b,organizer].map(v=>[v.cookie,v.account]));
  const prepare=(cookie,{
    path=PATH+"?"+query,site="same-origin",presentedOrigin,authorize,method="GET",ingress=true,etag,
    expectedAccount=accounts.get(cookie),otherExpectedAccount,
  }={})=>{
    const headers=new Headers();
    if(cookie) headers.set("Cookie",cookie);
    if(site) headers.set("Sec-Fetch-Site",site);
    if(presentedOrigin) headers.set("Origin",presentedOrigin);
    if(authorize) headers.set("Authorization",authorize);
    if(etag) headers.set("If-None-Match",etag);
    if(expectedAccount) headers.set(EXPECTED_ACCOUNT,expectedAccount);
    if(otherExpectedAccount) headers.append(EXPECTED_ACCOUNT,otherExpectedAccount);
    const req=new Request(origin+path,{method,headers});
    if(ingress) verifiedIngress.add(req);
    return req;
  };
  const request=(cookie,opts)=>fetchPage(prepare(cookie,opts));
  const snapshot=async(cookie,opts)=>{
    const resp=await request(cookie,opts);
    assert.equal(resp.status,200);
    assert.equal(resp.headers.get("cache-control"),"no-store");
    assert.equal(resp.headers.get("cross-origin-resource-policy"),"same-origin");
    assert.equal(resp.headers.has("access-control-allow-origin"),false);
    assert.equal(resp.headers.has("set-cookie"),false);
    assert.equal(resp.headers.has("etag"),false);
    return resp.json();
  };
  const noscope=await request(a.cookie,{path:"/patchboard-private/api/boards"});
  assert.equal(noscope,undefined);
  await denied(await request(null));
  await denied(await request(a.cookie,{method:"POST"}));
  await denied(await request(a.cookie,{ingress:false}));
  await denied(await request(a.cookie,{site:"cross-site"}));
  await denied(await request(a.cookie,{site:null}));
  await denied(await request(a.cookie,{authorize:"Bearer synthetic-marker"}));
  await denied(await request(a.cookie,{path:PATH+"?"+query+"&board_id="+board}));
  await denied(await request(a.cookie,{path:PATH+"?"+query+"&account_id="+b.account}));
  await denied(await request(a.cookie,{expectedAccount:null}));
  await denied(await request(a.cookie,{expectedAccount:page}));
  await denied(await request(a.cookie,{expectedAccount:uuid(0xabc).toUpperCase()}));
  await denied(await request(a.cookie,{otherExpectedAccount:a.account}));
  assert.equal(called,0);
  assert.equal(jazzReads,0);

  await denied(await request(a.cookie)); // existing native account but no established server identity mapping
  assert.equal(sql.prepare("SELECT count(*) n FROM patchboard_jazz_identity").get().n,0);
  for(const viewer of [a,b,organizer]) rememberJazzMemberIdentity(sql,viewer.account,viewer.subject);
  const A=expected(epochA,lifetime,4,true,"first"), B=expected(epochB,lifetime,9,false,"normal");
  await denied(await request(b.cookie,{expectedAccount:a.account})); // stale A tab, browser now owns B cookie
  await denied(await request(a.cookie,{expectedAccount:b.account}));
  assert.equal(jazzReads,0); // mismatched authenticated principals never select a Jazz account
  assert.deepEqual(await snapshot(a.cookie),A);
  assert.deepEqual(await snapshot(b.cookie,{site:null,presentedOrigin:origin,etag:'"old-viewer-etag"'}),B);

  // The client's expected account is a fence, never an identity credential.
  // An old Page A must not accept private data from the new cookie B.
  await t.test("cookie B with stale expected account A returns empty no-store 404",async()=>{
    const wrong=await request(b.cookie,{expectedAccount:a.account});
    if(wrong.status===200)assert.deepEqual(await wrong.clone().json(),B);
    await denied(wrong);
  });
  await t.test("healthy cookie without expected account is denied",async()=>{
    await denied(await request(a.cookie,{expectedAccount:null}));
  });
  await t.test("matching A/B cookie and expected account still return their own rules",async()=>{
    assert.deepEqual(await snapshot(a.cookie,{expectedAccount:a.account}),A);
    assert.deepEqual(await snapshot(b.cookie,{expectedAccount:b.account}),B);
  });
  await t.test("auth-only subject cannot provision a Jazz account or identity mapping through read",async()=>{
    const probe=()=>new Request(origin,{headers:{cookie:unprovisioned.cookie}});
    assert.equal(await native.accountFor(probe()),null);
    const mappings=sql.prepare("SELECT * FROM patchboard_jazz_identity ORDER BY auth_user_id").all();
    await denied(await request(unprovisioned.cookie,{expectedAccount:a.account}));
    assert.equal(await native.accountFor(probe()),null);
    assert.deepEqual(sql.prepare("SELECT * FROM patchboard_jazz_identity ORDER BY auth_user_id").all(),mappings);
  });

  const matched=prepare(a.cookie);
  const fetched=await fetchPage(matched);
  assert.equal(fetched.status,200);
  assert.equal(fetched.headers.has(EXPECTED_ACCOUNT),false);
  assert.equal(fetched.headers.get("vary"),"Cookie, X-Expected-Account-Id");
  assert.deepEqual(await fetched.json(),A);
  canonicalDelivery=({binding,admitted})=>{
    assert.ok(Object.isFrozen(binding)&&Object.isFrozen(admitted));
    for (const [field,id] of Object.entries(scope(a.account,epochA))) assert.equal(binding[field],id);
    assert.deepEqual(admitted,{membershipEpoch:epochA,role:"viewer",roleVersion:1});
    return true;
  };
  assert.equal(fetchPage.verifyBufferedReadDelivery(matched,fetched),true);
  assert.equal(fetchPage.verifyBufferedReadDelivery(matched,fetched),false);
  const wrongRequest=await fetchPage(matched);
  assert.equal(fetchPage.verifyBufferedReadDelivery(prepare(a.cookie),wrongRequest),false);
  assert.equal(fetchPage.verifyBufferedReadDelivery(matched,wrongRequest),false);
  const rawFetchOnly=createPersonalPageBrowserRead(options);
  const unguarded=await rawFetchOnly(matched);
  assert.equal(unguarded.status,200); // Fetch-only still performs both native Jazz observations.
  assert.equal(rawFetchOnly.verifyBufferedReadDelivery(matched,unguarded),false);
  canonicalDelivery=()=>{throw Error("synthetic delivery authority unavailable");};
  const guardedOutage=await fetchPage(matched);
  assert.equal(fetchPage.verifyBufferedReadDelivery(matched,guardedOutage),false);
  canonicalDelivery=undefined;

  // A legitimate change to the trusted mapping during a read must not return
  // the old admitted Page or reinterpret the expectation as a different account.
  const remap=uuid(98);
  afterTransaction=()=>rememberJazzMemberIdentity(sql,remap,a.subject);
  await denied(await request(a.cookie));
  rememberJazzMemberIdentity(sql,a.account,a.subject);
  assert.deepEqual(await snapshot(a.cookie),A);
  assert.deepEqual(await snapshot(b.cookie),B);
  await denied(await request(organizer.cookie));
  await denied(await request(a.cookie,{path:PATH+"?"+query+"&layer_id="+uuid(88)}));

  // Role upgrade between the two native observations with retained membership:
  // don't return that in-flight old observation, but next poll keeps the personal row.
  afterTransaction=async()=>{
    await db.update(app.boardMembers,epochA,{role:"editor",roleVersion:2}).wait({tier:"global"});
  };
  await denied(await request(a.cookie));
  assert.deepEqual(await snapshot(a.cookie),A);

  // The separate MCP grant may be disconnected without invalidating the first-party cookie.
  sql.exec("CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,client_id TEXT NOT NULL,board_id TEXT NOT NULL,created_at_ms INTEGER NOT NULL,revoked_at_ms INTEGER)");
  installGrantAdmissionLedger(sql);
  const grant=uuid(71);
  sql.prepare("INSERT INTO patchboard_oauth_grant(id,user_id,client_id,board_id,created_at_ms,revoked_at_ms,grant_version) VALUES(?,?,?,?,?,NULL,1)")
    .run(grant,a.subject,"fixture-only-client",board,Date.now());
  const disconnected=revokeVerifiedSubjectGrant(sql,a.subject,{grantId:grant,clientId:"fixture-only-client",
    expectedVersion:1,requestId:"fixture-mcp-only-disconnect"});
  assert.equal(disconnected.committedVersion,2);
  assert.deepEqual(await snapshot(a.cookie),A);

  await db.delete(app.boardMembers,epochA).wait({tier:"global"});
  await denied(await request(a.cookie)); // Same healthy cookie is not Board membership.
  assert.deepEqual(await snapshot(b.cookie),B);
  await db.insert(app.boardMembers,{boardId:board,userId:a.account,role:"viewer"},{id:nextEpoch}).wait({tier:"global"});
  assert.deepEqual(await snapshot(a.cookie),expected(nextEpoch,lifetime,0,false,"normal"));
  const replace=await db.serializableTransaction(async tx=>{
    tx.update(app.pageConfigLifetimes,lifetimeRow,{active:false});
    tx.insert(app.pageConfigLifetimes,{boardId:board,configEntityId:configId,lifetimeId:nextLife,active:true},{id:nextLifeRow});
  });
  await replace.wait({timeoutMs:10000});
  assert.deepEqual(await snapshot(b.cookie),expected(epochB,nextLife,0,false,"normal"));

  afterTransaction=async()=>{
    sql.prepare("DELETE FROM session WHERE id=? AND userId=?").run(a.session,a.subject);
  };
  await denied(await request(a.cookie)); // Actual native session removed after first Jazz read.
  await denied(await request(a.cookie)); // A's old cookie cannot be used even if auth caching is enabled.
  assert.deepEqual(await snapshot(b.cookie),expected(epochB,nextLife,0,false,"normal"));
  assert.deepEqual((await readState()).sort((x,y)=>x.id.localeCompare(y.id)),canvasBefore);
  assert.deepEqual(await db.one(app.boards.where({id:board})),liveBoardBefore);
  assert.equal((await db.all(app.pagePersonalReceipts.where({boardId:board}))).length,0);
  assert.equal((await db.all(app.pagePersonalSettings.where({boardId:board}))).length,2);
});
