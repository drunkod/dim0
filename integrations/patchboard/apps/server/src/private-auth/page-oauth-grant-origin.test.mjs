import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {installAccountDeletionFence} from "../account-adapters/account-deletion-fence.ts";
import {createPageGrantOriginSidecar,installPageGrantOriginSidecar} from "./page-oauth-grant-origin.ts";

const resource="https://fixture.invalid/mcp", page="page:personalize", now=1_798_000_000_000, created=now-1000;
const uuid=n=>"00000000-0000-4000-8000-"+n.toString(16).padStart(12,"0");
const iso=ms=>new Date(ms).toISOString();
const binding={ref:uuid(1),subject:"viewer-a",client:"client-a",resource,
  account:uuid(2),board:uuid(3),layerId:null,page:uuid(4).replaceAll("-",""),
  lifetimeId:uuid(5),membershipEpoch:uuid(6)};
const event={phase:"fresh-confirmed-authorization-code",flowId:"verified-first-flow",binding,
  scopes:[page], sessionId:"session-fixture",sessionCreatedAtMs:created,
  flowExpiresAtMs:now+50_000,grantExpiresAtMs:now+60_000};
const counts=db=>[
  db.prepare("SELECT COUNT(*) AS n FROM patchboard_page_original_consent").get().n,
  db.prepare("SELECT COUNT(*) AS n FROM patchboard_page_grant_provider_origin").get().n,
  db.prepare("SELECT COUNT(*) AS n FROM patchboard_oauth_grant").get().n,
];

function fixture() {
  const db=new DatabaseSync(":memory:");
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE patchboard_page_original_consent(ref TEXT PRIMARY KEY,flow_id TEXT UNIQUE NOT NULL,
      binding TEXT NOT NULL,scopes TEXT NOT NULL,approved_at_ms INTEGER NOT NULL);
    CREATE TABLE session(id TEXT PRIMARY KEY,userId TEXT,createdAt TEXT,expiresAt TEXT);
    CREATE TABLE oauthConsent(referenceId TEXT,userId TEXT,clientId TEXT,scopes TEXT,resources TEXT);
    CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,user_id TEXT,client_id TEXT,board_id TEXT,
       grant_version INTEGER,revoked_at_ms INTEGER);
    CREATE TABLE patchboard_grant_disconnect_pending(grant_id TEXT PRIMARY KEY)`);
  installAccountDeletionFence(db);
  installPageGrantOriginSidecar(db);
  db.prepare("INSERT INTO session VALUES(?,?,?,?)").run(event.sessionId,binding.subject,iso(created),iso(now+500_000));
  const consent=(ref=binding.ref,scope=[page],refs=[resource])=>db.prepare("INSERT INTO oauthConsent VALUES(?,?,?,?,?)")
    .run(ref,binding.subject,binding.client,JSON.stringify(scope),JSON.stringify(refs));
  consent();
  const active=(opts={})=>db.prepare("INSERT INTO patchboard_oauth_grant VALUES(?,?,?,?,?,?)")
    .run(opts.ref??binding.ref,opts.subject??binding.subject,opts.client??binding.client,opts.board??binding.board,1,opts.revoked??null);
  let current=event, at=now;
  const provider={verifiedFreshApproval:()=>current};
  const api=createPageGrantOriginSidecar(db,resource,{enabled:true,provider,now:()=>at});
  return {db,api,provider,consent,active,advance:v=>{at+=v;},source:v=>{current=v;},
    read:()=>api.readOriginalPageConsent(binding.ref),counts:()=>counts(db)};
}
const plan=(name,fn)=>test(name,()=>{const f=fixture();try{fn(f);}finally{f.db.close();}});

plan("feature is off without an explicit trusted provider port", f=>{
  assert.equal(createPageGrantOriginSidecar(f.db,resource,{enabled:true}),undefined);
  assert.equal(createPageGrantOriginSidecar(f.db,resource,{provider:f.provider}),undefined);
  f.source(null);assert.equal(f.api.persistFreshApproval(),false);
  assert.deepEqual(f.counts(),[0,0,0]);
});
plan("fresh provider proof commits original and session sidecar atomically, not a live grant",f=>{
  assert.equal(f.api.persistFreshApproval(),true);
  assert.deepEqual(f.counts(),[1,1,0]);
  assert.equal(f.read(),null);
  f.active();
  assert.deepEqual(f.read(),{binding,scopes:[page],sessionId:event.sessionId,
    sessionCreatedAtMs:created,expiresAtMs:event.grantExpiresAtMs});
  assert.equal(Object.isFrozen(f.read().binding),true);
  assert.equal(f.api.persistFreshApproval(),false);
  assert.deepEqual(f.counts(),[1,1,1]);
});
plan("unknown older original is never backfilled, even with matching provider and live session",f=>{
  f.db.prepare("INSERT INTO patchboard_page_original_consent VALUES(?,?,?,?,?)")
    .run(binding.ref,event.flowId,JSON.stringify(binding),JSON.stringify([page]),now-1000);
  assert.equal(f.api.persistFreshApproval(),false);
  f.active();
  assert.equal(f.read(),null);assert.deepEqual(f.counts(),[1,0,1]);
});
plan("fresh ref cannot reuse the same verified flow or an earlier Board ledger ref",f=>{
  assert.equal(f.api.persistFreshApproval(),true);
  const next=uuid(8);f.consent(next);
  f.source({...event,binding:{...binding,ref:next}});
  assert.equal(f.api.persistFreshApproval(),false);
  f.active({ref:next});f.source({...event,flowId:"new-flow",binding:{...binding,ref:next}});
  assert.equal(f.api.persistFreshApproval(),false);
  assert.deepEqual(f.counts(),[1,1,1]);
});
plan("original provider scope, ref context and approved session are mandatory",f=>{
  for(const override of [{phase:"reuse"},{flowExpiresAtMs:now},{grantExpiresAtMs:now},
    {sessionCreatedAtMs:created+1},{sessionId:"different"}, {scopes:[page,"offline_access"]},
    {binding:{...binding,client:"other"}},{binding:{...binding,resource:resource+"/"}},
    {binding:{...binding,page:"invalid"}}]) {
    f.source({...event,...override});assert.equal(f.api.persistFreshApproval(),false);
  }
  assert.deepEqual(f.counts(),[0,0,0]);
});
plan("provider approval is unique and Page-only for the exact resource",f=>{
  f.consent();assert.equal(f.api.persistFreshApproval(),false);
  f.db.exec("DELETE FROM oauthConsent");assert.equal(f.api.persistFreshApproval(),false);
  f.consent(binding.ref,[page],[resource,"https://other.invalid"]);assert.equal(f.api.persistFreshApproval(),false);
  f.db.exec("DELETE FROM oauthConsent");f.consent(binding.ref,[page,"board:read"]);
  assert.equal(f.api.persistFreshApproval(),false);assert.deepEqual(f.counts(),[0,0,0]);
});
plan("second write failure rolls back the original approval too",f=>{
  f.db.exec(`CREATE TRIGGER reject_origin BEFORE INSERT ON patchboard_page_grant_provider_origin
    BEGIN SELECT RAISE(ABORT,'fixture failure'); END`);
  assert.equal(f.api.persistFreshApproval(),false);
  assert.deepEqual(f.counts(),[0,0,0]);
  f.db.exec("DROP TRIGGER reject_origin");
  assert.equal(f.api.persistFreshApproval(),true);
});
plan("future read rejects mutation of the stored target or original flow",f=>{
  assert.equal(f.api.persistFreshApproval(),true);f.active();
  f.db.prepare("UPDATE patchboard_page_original_consent SET binding=?")
    .run(JSON.stringify({...binding,lifetimeId:uuid(10)}));
  assert.equal(f.read(),null);
  f.db.prepare("UPDATE patchboard_page_original_consent SET binding=?,flow_id=?")
    .run(JSON.stringify(binding),"other-flow");
  assert.equal(f.read(),null);
});
plan("Disconnect pending, revocation or account fence block original binding consumption",f=>{
  assert.equal(f.api.persistFreshApproval(),true);f.active();
  f.db.prepare("INSERT INTO patchboard_grant_disconnect_pending VALUES(?)").run(binding.ref);
  assert.equal(f.read(),null);f.db.exec("DELETE FROM patchboard_grant_disconnect_pending");
  f.db.prepare("UPDATE patchboard_oauth_grant SET revoked_at_ms=?").run(now);
  assert.equal(f.read(),null);f.db.exec("UPDATE patchboard_oauth_grant SET revoked_at_ms=NULL");
  f.db.prepare("INSERT INTO patchboard_account_deletion_intent VALUES(?,?,?,?,?)").run(binding.subject,binding.account,"delete-fixture","fenced",now);
  assert.equal(f.read(),null);
});
plan("lost provider approval, changed session generation, or hard expiry deny future reads",f=>{
  assert.equal(f.api.persistFreshApproval(),true);f.active();
  f.db.prepare("UPDATE session SET createdAt=?").run(iso(created+1));assert.equal(f.read(),null);
  f.db.prepare("UPDATE session SET createdAt=?").run(iso(created));
  f.db.exec("DELETE FROM oauthConsent");assert.equal(f.read(),null);f.consent();
  f.advance(60_000);assert.equal(f.read(),null);
});
