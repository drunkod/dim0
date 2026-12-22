import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {admitVerifiedMcpGrant,installGrantAdmissionLedger} from "../account-adapters/grant-admission.ts";
import {createPageGrantOriginSidecar,installPageGrantOriginSidecar} from "./page-oauth-grant-origin.ts";
import {createPageGrantActivation} from "./page-oauth-grant-activation.ts";

const resource="https://fixture.invalid/mcp", page="page:personalize", now=1_798_000_000_000, created=now-1000;
const uuid=n=>"00000000-0000-4000-8000-"+n.toString(16).padStart(12,"0");
const iso=ms=>new Date(ms).toISOString();
const binding={ref:uuid(1),subject:"viewer-a",client:"client-a",resource,
  account:uuid(2),board:uuid(3),layerId:null,page:uuid(4).replaceAll("-",""),
  lifetimeId:uuid(5),membershipEpoch:uuid(6)};
const confirmed={phase:"fresh-confirmed-authorization-code",flowId:"verified-first-flow",binding,
  scopes:[page], sessionId:"session-fixture",sessionCreatedAtMs:created,
  flowExpiresAtMs:now+50_000,grantExpiresAtMs:now+60_000};
const code={phase:"verified-normalized-initial-code",family:"page",grantType:"authorization_code",
  ref:binding.ref,subject:binding.subject,client:binding.client,sessionId:confirmed.sessionId,
  authorizedScopes:[page],effectiveScopes:[page],authorizedResources:[resource],effectiveResources:[resource],
  providerWillMintRefresh:false};

function fixture() {
  const db=new DatabaseSync(":memory:");
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE patchboard_page_original_consent(ref TEXT PRIMARY KEY,flow_id TEXT UNIQUE NOT NULL,
      binding TEXT NOT NULL,scopes TEXT NOT NULL,approved_at_ms INTEGER NOT NULL);
    CREATE TABLE session(id TEXT PRIMARY KEY,userId TEXT,createdAt TEXT,expiresAt TEXT);
    CREATE TABLE oauthConsent(referenceId TEXT,userId TEXT,clientId TEXT,scopes TEXT,resources TEXT);
    CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,user_id TEXT,client_id TEXT,board_id TEXT,
       created_at_ms INTEGER NOT NULL,revoked_at_ms INTEGER)`);
  installGrantAdmissionLedger(db);
  installPageGrantOriginSidecar(db);
  db.prepare("INSERT INTO session VALUES(?,?,?,?)").run(code.sessionId,binding.subject,iso(created),iso(now+500_000));
  const consent=(scopes=[page],refs=[resource])=>db.prepare("INSERT INTO oauthConsent VALUES(?,?,?,?,?)")
    .run(binding.ref,binding.subject,binding.client,JSON.stringify(scopes),JSON.stringify(refs));
  consent();
  const origin=createPageGrantOriginSidecar(db,resource,{enabled:true,provider:{verifiedFreshApproval:()=>confirmed},now:()=>now});
  let current=code, at=now, live={...binding}, probe=null, calls=0;
  const authority={verifiedInitialCode:()=>current,readLiveBinding:async original=>{
    calls++;assert.deepEqual(original,binding);await probe?.();return live;
  }};
  const activate=createPageGrantActivation(db,resource,{enabled:true,authority,now:()=>at});
  const rows=()=>db.prepare("SELECT * FROM patchboard_oauth_grant ORDER BY id").all();
  return {db,consent,origin,authority,activate,rows,calls:()=>calls,proof:v=>{current=v;},
    live:v=>{live=v;},beforeLive:v=>{probe=v;},advance:v=>{at+=v;}};
}
const plan=(name,fn)=>test(name,async()=>{const f=fixture();try{await fn(f);}finally{f.db.close();}});

plan("default off and provider registration/consent alone are not active admission",async f=>{
  assert.equal(createPageGrantActivation(f.db,resource,{authority:f.authority}),undefined);
  assert.equal(createPageGrantActivation(f.db,resource,{enabled:true}),undefined);
  assert.equal(await f.activate(),null);
  assert.equal(f.calls(),0);
  assert.equal(f.origin.persistFreshApproval(),true);
  f.proof(null);assert.equal(await f.activate(),null);
  assert.deepEqual(f.rows(),[]);
});
plan("exact verified normalized code activates v1 under the original immutable ref, once",async f=>{
  assert.equal(f.origin.persistFreshApproval(),true);
  assert.equal(f.origin.readOriginalPageConsent(binding.ref),null);
  assert.deepEqual(await f.activate(),{binding,grantId:binding.ref,grantVersion:1,expiresAtMs:confirmed.grantExpiresAtMs});
  assert.equal(f.rows().length,1);assert.equal(f.rows()[0].id,binding.ref);
  assert.equal(f.origin.readOriginalPageConsent(binding.ref)?.sessionId,code.sessionId);
  assert.equal(await f.activate(),null);assert.equal(f.rows().length,1);
});
plan("exact provider-proof initial online Page and one resource before any authority lookup",async f=>{
  f.origin.persistFreshApproval();
  for(const override of [
    {phase:"provider-registration"},{family:"ordinary"},{grantType:"refresh_token"},
    {providerWillMintRefresh:true},{authorizedScopes:[page,"offline_access"]},
    {effectiveScopes:[page,"board:read"]},{authorizedResources:[resource,"https://other.invalid"]},
    {effectiveResources:[]},{sessionId:"different"},{ref:uuid(9)},{subject:"other"},{client:"other"},
  ]) { f.proof({...code,...override}); assert.equal(await f.activate(),null); }
  assert.equal(f.calls(),0);assert.deepEqual(f.rows(),[]);
});
plan("a legacy original without verified session origin never becomes active",async f=>{
  f.db.prepare("INSERT INTO patchboard_page_original_consent VALUES(?,?,?,?,?)")
    .run(binding.ref,confirmed.flowId,JSON.stringify(binding),JSON.stringify([page]),now);
  assert.equal(await f.activate(),null);assert.equal(f.calls(),0);
});
plan("live Page binding must confirm exact configured lifetime, membership and target",async f=>{
  f.origin.persistFreshApproval();
  for(const value of [null,{...binding,lifetimeId:uuid(7)},{...binding,membershipEpoch:uuid(8)},
    {...binding,page:uuid(9)},{...binding,layerId:uuid(10)}]) {
    f.live(value);assert.equal(await f.activate(),null);
  }
  assert.deepEqual(f.rows(),[]);
});
plan("SQLite admission rechecks provider consent, current session and origin expiry after the live check",async f=>{
  f.origin.persistFreshApproval();
  f.beforeLive(()=>{f.db.prepare("UPDATE session SET createdAt=?").run(iso(created+1));});assert.equal(await f.activate(),null);
  f.db.prepare("UPDATE session SET createdAt=?").run(iso(created));
  f.beforeLive(()=>{f.db.exec("DELETE FROM oauthConsent");});assert.equal(await f.activate(),null);
  f.consent();
  f.beforeLive(()=>f.advance(60_000));assert.equal(await f.activate(),null);
  assert.deepEqual(f.rows(),[]);
});
plan("the provider-owned proof must stay the same through the live check",async f=>{
  f.origin.persistFreshApproval();
  f.beforeLive(()=>{f.proof(null);});
  assert.equal(await f.activate(),null);
  assert.deepEqual(f.rows(),[]);
});
plan("no new grant after account deletion or a pending Disconnect that precedes the final SQL decision",async f=>{
  f.origin.persistFreshApproval();
  f.beforeLive(()=>{f.db.prepare("INSERT INTO patchboard_grant_disconnect_pending VALUES(?,?,?,?,?)")
    .run(binding.ref,binding.subject,binding.client,1,"disconnect-fixture",now);});
  assert.equal(await f.activate(),null);f.db.exec("DELETE FROM patchboard_grant_disconnect_pending");
  f.beforeLive(()=>{f.db.prepare("INSERT INTO patchboard_account_deletion_intent VALUES(?,?,?,?,?)")
    .run(binding.subject,binding.account,"delete-fixture","fenced",now);});
  assert.equal(await f.activate(),null);assert.deepEqual(f.rows(),[]);
});
plan("concurrent activation creates exactly one row and a revoked ref cannot be renewed",async f=>{
  f.origin.persistFreshApproval();
  const settled=await Promise.all([f.activate(),f.activate()]);
  assert.equal(settled.filter(Boolean).length,1);
  f.db.prepare("UPDATE patchboard_oauth_grant SET revoked_at_ms=?,grant_version=2 WHERE id=?").run(now,binding.ref);
  assert.equal(await f.activate(),null); assert.equal(f.rows().length,1);
  assert.equal(f.rows()[0].grant_version,2);
});
plan("ordinary Board grant remains usable; a Page scope gets no Board MCP admission",async f=>{
  const ordinary={id:uuid(11),userId:binding.subject,clientId:binding.client,boardId:binding.board};
  f.db.prepare("INSERT INTO patchboard_oauth_grant VALUES(?,?,?,?,?,NULL,1)")
    .run(ordinary.id,ordinary.userId,ordinary.clientId,ordinary.boardId,now);
  const old=f.rows()[0];
  f.origin.persistFreshApproval();assert.ok(await f.activate());
  assert.deepEqual(f.rows().find(row=>row.id===ordinary.id),old);
  assert.equal(admitVerifiedMcpGrant(f.db,{...ordinary,id:binding.ref},new Set([page]),now),null);
  assert.deepEqual(admitVerifiedMcpGrant(f.db,ordinary,new Set(["board:read","offline_access"]),now).admittedScopes,["board:read"]);
});
