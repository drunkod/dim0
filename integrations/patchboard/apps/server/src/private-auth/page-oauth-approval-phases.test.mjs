import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { installAccountDeletionFence } from "../account-adapters/account-deletion-fence.ts";
import { installPageConsentAdapter } from "./page-oauth-consent-adapter.ts";
import { installPageGrantOriginSidecar } from "./page-oauth-grant-origin.ts";
import { createPageTwoPhaseApproval } from "./page-oauth-approval-phases.ts";

const uuid=n=>"00000000-0000-4000-8000-"+n.toString(16).padStart(12,"0");
const account=uuid(1), other=uuid(2), board=uuid(3), pageUuid=uuid(4), epoch=uuid(5), lifetime=uuid(6);
const page=pageUuid.replaceAll("-","");
const resource="https://synthetic.invalid/patchboard-private-mcp";
const START=1_798_000_000_000, created=START-10_000, initialSessionExpiry=START+600_000;
const PAGE="page:personalize";
const flow=Object.freeze({
  flowId:"fixture-provider-flow",subject:"viewer-a",sessionId:"session-fixture",sessionCreatedAtMs:created,
  clientId:"test-client-a",resource,resources:[resource],redirectUri:"https://synthetic-client.invalid/callback",
  scopes:[PAGE],expiresAtMs:START+590_000,
});
const selection={board,layerId:null,page};
const unavailable=/PAGE_(TWO_PHASE_APPROVAL|FIRST_CONSENT)_UNAVAILABLE/;
const iso=ms=>new Date(ms).toISOString();
const counts=db=>[
  db.prepare("SELECT COUNT(*) AS n FROM patchboard_page_original_consent").get().n,
  db.prepare("SELECT COUNT(*) AS n FROM patchboard_page_grant_provider_origin").get().n,
  db.prepare("SELECT COUNT(*) AS n FROM patchboard_oauth_grant").get().n,
  db.prepare("SELECT COUNT(*) AS n FROM fixture_provider_verification").get().n,
];
function fixture() {
  const path=mkdtempSync(join(tmpdir(),"dim0-page-two-phase-")), filename=join(path,"approval.sqlite");
  const db=new DatabaseSync(filename), observer=new DatabaseSync(filename,{readOnly:true});
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE session(id TEXT PRIMARY KEY,userId TEXT,createdAt TEXT,expiresAt TEXT);
    CREATE TABLE oauthConsent(referenceId TEXT,userId TEXT,clientId TEXT,scopes TEXT,resources TEXT);
    CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,user_id TEXT,client_id TEXT,board_id TEXT,
       grant_version INTEGER,revoked_at_ms INTEGER);
    CREATE TABLE patchboard_grant_disconnect_pending(grant_id TEXT PRIMARY KEY);
    CREATE TABLE fixture_provider_verification(id TEXT PRIMARY KEY, ref TEXT NOT NULL, stored_at_ms INTEGER NOT NULL)`);
  installAccountDeletionFence(db);
  installPageConsentAdapter(db);
  installPageGrantOriginSidecar(db);
  db.prepare("INSERT INTO session VALUES(?,?,?,?)").run(flow.sessionId,flow.subject,iso(created),iso(initialSessionExpiry));
  db.prepare("INSERT INTO oauthConsent VALUES(?,?,?,?,?)").run(uuid(80),"fixture-owner","board-client",'["board:read"]',JSON.stringify([resource]));
  const scope=new AsyncLocalStorage();
  const authority={
    verifiedAccountForSubject:async who=>who===flow.subject?account:null,
    readCanonicalEvidence:async(who,picked)=>who===account && picked.board===board && picked.page===page && picked.layerId===null
      ? {canonical:{...selection,account},board:{id:board,ownerId:other,visibility:"private",deleted:false},
         members:[{id:epoch,boardId:board,userId:account,role,roleVersion}],
         activeLifetimes:[{boardId:board,configEntityId:pageUuid,lifetimeId:currentLifetime,active:true}]}:null,
  };
  let now=START+137, currentLifetime=lifetime, role="viewer", roleVersion=1, routeCount=0, ref, mode="normal";
  const trace=[];
  const bridge={currentVerifiedContext:()=>scope.getStore()??null,completeVerifiedApproval:async()=>{
    routeCount++;
    const v=scope.getStore().verified;
    const consumed=adapter.consumeExactApproval(v);
    if(!consumed)return {kind:"no-code"};
    // The pinned provider copies/finalizes the app assertion around its own verified input.
    const providerVerified=Object.freeze({...v,scopes:Object.freeze([...v.scopes]),resources:Object.freeze([...v.resources])});
    const approval=Object.freeze({...consumed,verified:providerVerified});
    ref=approval.referenceId;
    if(mode==="no-provider-consent") {
      assert.equal(await adapter.readPendingApproval(approval),null);
      return {kind:"no-code"};
    }
    const addConsent=()=>db.prepare("INSERT INTO oauthConsent VALUES(?,?,?,?,?)").run(ref,v.subject,v.clientId,
      JSON.stringify(v.scopes),JSON.stringify(v.resources));
    addConsent();
    if(mode==="duplicate-provider-consent") addConsent();
    if(mode==="replace-before-code") currentLifetime=uuid(89);
    const pending=await adapter.readPendingApproval(approval);
    if(!pending)return {kind:"no-code"};
    assert.strictEqual(pending.approval,approval);
    trace.push("pending");
    assert.deepEqual(counts(observer),[0,0,0,0]);
    if(mode==="no-provider-verification") return {kind:"no-code"};
    const pendingAt=now;
    now+=20;
    const recordId=`fixture-${v.flowId}`;
    const storedAt=mode==="observation-before-storage"?now+1:Math.floor(now/1000)*1000;
    db.prepare("INSERT INTO fixture_provider_verification VALUES(?,?,?)").run(recordId,ref,storedAt);
    const persisted=observer.prepare("SELECT ref,stored_at_ms FROM fixture_provider_verification WHERE id=?").get(recordId);
    assert.deepEqual({...persisted},{ref,stored_at_ms:storedAt});
    const observed=mode==="observation-before-pending"?pendingAt-1:mode==="future-observation"?now+1:
      mode==="fractional-observation"?now-0.5:mode==="missing-observation"?undefined:now;
    const evidence=Object.freeze({
      kind:"stored-exact-authorization-verification",approval,verificationRecordId:recordId,
      verificationStoredAtMs:persisted.stored_at_ms,verificationObservedAtMs:observed,verificationExpiresAtMs:now+60_000,
    });
    assert.ok(mode==="observation-before-storage" || evidence.verificationStoredAtMs<pendingAt);
    trace.push("verified-provider-row");
    assert.deepEqual(counts(observer),[0,0,0,1]);
    if(mode==="disconnect-before-commit") db.prepare("INSERT INTO patchboard_grant_disconnect_pending VALUES(?)").run(ref);
    if(mode==="session-replaced-before-commit") db.prepare("UPDATE session SET createdAt=?").run(iso(created+1));
    if(mode==="replace-before-commit") currentLifetime=uuid(90);
    if(mode==="role-change-before-commit") { role="editor";roleVersion=2; }
    if(mode==="expire-code-before-commit") now=evidence.verificationExpiresAtMs;
    const callbackArgument=mode==="different-approval" ? Object.freeze({...evidence,approval:Object.freeze({...approval})}):evidence;
    const committed=await adapter.commitStoredApproval(callbackArgument);
    if(!committed)return {kind:"no-code"};
    assert.strictEqual(committed,evidence);
    trace.push("committed-app-origin");
    assert.deepEqual(counts(observer),[1,1,0,1]);
    // The test stores no credential; this is just a fixture marker for the deferred body.
    return {kind:"deferred-exact-page-code",proof:mode==="different-deferred-proof"?{...evidence}:evidence,
      response:{marker:"deferred fixture response"}};
  }};
  const adapter=createPageTwoPhaseApproval(db,resource,authority,{enabled:true,bridge,now:()=>now});
  assert.ok(adapter);
  return {db,observer,authority,adapter,counts:()=>counts(observer),trace,
    mode:m=>{mode=m;},calls:()=>routeCount,ref:()=>ref,
    prepare:(v=flow)=>scope.run({phase:"selection",verified:v},()=>adapter.prepare(selection)),
    finish:(ticket,decision="approve",v=flow)=>scope.run({phase:"decision",verified:v,decision},()=>adapter.finish(ticket)),
    close:()=>{observer.close();db.close();rmSync(path,{recursive:true,force:true});},
  };
}
const plan=(name,fn)=>test(name,async()=>{const f=fixture();try{await fn(f);}finally{f.close();}});

plan("millisecond pending and readback bracket rounded stored identity, slot releases only after sidecar commit",async f=>{
  const {ticket}=await f.prepare();
  assert.deepEqual(f.counts(),[0,0,0,0]);
  assert.deepEqual(await f.finish(ticket),{kind:"accepted",response:{marker:"deferred fixture response"}});
  assert.deepEqual(f.trace,["pending","verified-provider-row","committed-app-origin"]);
  assert.deepEqual(f.counts(),[1,1,0,1]);
  const stored=f.observer.prepare("SELECT ref,session_id,session_created_at_ms,grant_expires_at_ms FROM patchboard_page_grant_provider_origin").get();
  assert.deepEqual({...stored},{ref:f.ref(),session_id:flow.sessionId,session_created_at_ms:created,grant_expires_at_ms:initialSessionExpiry});
  assert.deepEqual(f.observer.prepare("SELECT scopes FROM oauthConsent WHERE referenceId=?").get(uuid(80)).scopes,'["board:read"]');
  await assert.rejects(f.finish(ticket),unavailable);
  assert.equal(f.calls(),1);
});

plan("retained Viewer-to-Editor membership preserves the exact Page approval",async f=>{
  const {ticket}=await f.prepare();
  f.mode("role-change-before-commit");
  assert.equal((await f.finish(ticket)).kind,"accepted");
  assert.deepEqual(f.counts(),[1,1,0,1]);
  const stored=f.observer.prepare("SELECT binding FROM patchboard_page_original_consent").get();
  assert.equal(JSON.parse(stored.binding).membershipEpoch,epoch);
});

plan("default off; standalone callbacks do not admit or create authority",async f=>{
  assert.equal(createPageTwoPhaseApproval(f.db,resource,f.authority),undefined);
  assert.equal(f.adapter.consumeExactApproval(flow),null);
  assert.equal(await f.adapter.readPendingApproval({}),null);
  assert.equal(await f.adapter.commitStoredApproval({}),null);
  assert.deepEqual(f.counts(),[0,0,0,0]);
});

plan("no offline, Board scope or unbound continuation; explicit decline creates no provider work", async f=>{
  assert.throws(()=>f.prepare({...flow,scopes:[PAGE,"offline_access"]}),unavailable);
  assert.throws(()=>f.prepare({...flow,scopes:[PAGE,"board:read"]}),unavailable);
  const {ticket}=await f.prepare();
  await assert.rejects(f.finish(ticket,"approve",{...flow,redirectUri:flow.redirectUri+"/variant"}),unavailable);
  assert.deepEqual(await f.finish(ticket,"decline"),{kind:"declined"});
  assert.equal(f.calls(),0);
  assert.deepEqual(f.counts(),[0,0,0,0]);
});

for (const mode of ["no-provider-consent","duplicate-provider-consent","replace-before-code","no-provider-verification"]) {
  plan(`does not release code without fresh, vetted, durable provider phase: ${mode}`,async f=>{
    const {ticket}=await f.prepare();
    f.mode(mode);
    await assert.rejects(f.finish(ticket),unavailable);
    assert.deepEqual(f.counts(),[0,0,0,0]);
    await assert.rejects(f.finish(ticket),unavailable);
  });
}
for (const mode of ["disconnect-before-commit","session-replaced-before-commit","replace-before-commit","expire-code-before-commit","different-approval",
  "observation-before-pending","future-observation","fractional-observation","missing-observation","observation-before-storage"]) {
  plan(`stored provider verification by itself cannot publish or admit: ${mode}`,async f=>{
    const {ticket}=await f.prepare();
    f.mode(mode);
    await assert.rejects(f.finish(ticket),unavailable);
    assert.deepEqual(f.counts(),[0,0,0,1]);
    await assert.rejects(f.finish(ticket),unavailable);
  });
}

plan("sidecar transaction failure rolls back both app rows and retains provider verification only",async f=>{
  f.db.exec(`CREATE TRIGGER reject_origin BEFORE INSERT ON patchboard_page_grant_provider_origin
    BEGIN SELECT RAISE(ABORT,'fixture origin transaction'); END`);
  const {ticket}=await f.prepare();
  await assert.rejects(f.finish(ticket),unavailable);
  assert.deepEqual(f.counts(),[0,0,0,1]);
});

plan("withholds even a response paired with copied evidence; no claim that committed sidecar rolled back",async f=>{
  const {ticket}=await f.prepare();
  f.mode("different-deferred-proof");
  await assert.rejects(f.finish(ticket),unavailable);
  assert.deepEqual(f.counts(),[1,1,0,1]);
  await assert.rejects(f.finish(ticket),unavailable);
});
