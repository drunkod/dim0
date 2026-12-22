import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {installAccountDeletionFence} from "../account-adapters/account-deletion-fence.ts";
import {createPageBearerAuthority} from "./page-oauth-bearer-authority.ts";

const resource = "https://fixture.invalid/patchboard-private-mcp", scope = "page:personalize";
const now = 1_798_000_000_000, created=now-1000, session="original-session";
const iso = ms => new Date(ms).toISOString();
const uuid = n => "00000000-0000-4000-8000-" + n.toString(16).padStart(12,"0");
const binding = {ref:"page-grant",subject:"user-a",client:"client-a",resource,
  account:uuid(1),board:uuid(2),layerId:null,page:uuid(3).replaceAll("-",""),
  membershipEpoch:uuid(4),lifetimeId:uuid(5)};
const request = new Request("https://fixture.invalid/personal-page");
const verified = {aud:resource,scope,sub:binding.subject,client_id:binding.client,azp:binding.client,
  sid:session,exp:(now+60_000)/1000,patchboard_grant_id:binding.ref};

function fixture() {
  const db = new DatabaseSync(":memory:");
  installAccountDeletionFence(db);
  db.exec(`CREATE TABLE session(id TEXT PRIMARY KEY,userId TEXT,createdAt TEXT,expiresAt TEXT);
    CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,user_id TEXT,client_id TEXT,board_id TEXT,
       grant_version INTEGER,revoked_at_ms INTEGER);
    CREATE TABLE patchboard_grant_disconnect_pending(grant_id TEXT PRIMARY KEY);
    CREATE TABLE oauthConsent(referenceId TEXT,userId TEXT,clientId TEXT,scopes TEXT,resources TEXT)`);
  db.prepare("INSERT INTO session VALUES(?,?,?,?)").run(session,binding.subject,iso(created),iso(now+40_000));
  db.prepare("INSERT INTO patchboard_oauth_grant VALUES(?,?,?,?,?,NULL)").run(binding.ref,binding.subject,binding.client,binding.board,2);
  const allow = () => db.prepare("INSERT INTO oauthConsent VALUES(?,?,?,?,?)").run(
    binding.ref,binding.subject,binding.client,JSON.stringify([scope]),JSON.stringify([resource]));
  allow();
  let original={binding:{...binding},scopes:[scope],sessionId:session,sessionCreatedAtMs:created,expiresAtMs:now+50_000};
  let reads=0, mode="verify", claims={...verified};
  const host={database:db,resource,readOriginalPageConsent(ref){reads++;return ref===binding.ref?original:null;},
    async verifyResource(given,consume,options) {
      assert.equal(given,request);
      assert.deepEqual(options,{resource,requiredScopes:[scope]});
      if(mode==="reject") return new Response(null,{status:401});
      if(mode==="empty") return new Response(null,{status:204});
      if(mode==="throw") throw Error("verifier not available");
      if(mode==="replace") return consume(new Request(given.url),claims);
      const ack=consume(given,claims);
      if(mode==="duplicate") consume(given,claims);
      return ack;
    }};
  const authorize=createPageBearerAuthority(host,{enabled:true,now:()=>now});
  return {db,host,allow,readCount:()=>reads,mode:v=>{mode=v;},
    original:v=>{if(v===undefined)return original; original=v;},
    auth:async(patch={})=>{claims={...verified,...patch};return authorize(request);}};
}

const plan = (name, fn) => test(name, async () => {
  const f=fixture();try { await fn(f); } finally {f.db.close();}
});

plan("the trusted adapter remains off by default",f=>{
  assert.equal(createPageBearerAuthority(f.host),undefined);
  assert.equal(createPageBearerAuthority(undefined,{enabled:true}),undefined);
});
plan("verified singleton audience and approved session emit only the exact frozen Page grant",async f=>{
  const g=await f.auth();
  assert.deepEqual(g,{grantId:binding.ref,grantVersion:2,subjectId:binding.subject,clientId:binding.client,
    resource,accountId:binding.account,boardId:binding.board,layerId:null,pageId:binding.page,
    membershipEpoch:binding.membershipEpoch,lifetimeId:binding.lifetimeId,
    expiresAtMs:now+40_000,tokenScopes:[scope]});
  assert.equal(Object.isFrozen(g)&&Object.isFrozen(g.tokenScopes),true);
  assert.deepEqual(await f.auth({aud:[resource]}),g);
});
plan("no authority without one authentic callback for this real request",async f=>{
  for(const mode of ["reject","empty","throw","replace","duplicate"]){f.mode(mode);assert.equal(await f.auth(),null);}
  assert.equal(f.readCount(),0);
});
plan("audience is exact, with no second audience, alias, or duplicate",async f=>{
  for(const aud of [[resource,"https://other.invalid"],[resource,resource],resource+"/",[],"https://other.invalid",undefined])
    assert.equal(await f.auth({aud}),null);
  assert.equal(f.readCount(),0);
});
plan("only exact online scope, complete verified subject/client/sid/ref and future expiry",async f=>{
  for(const patch of [{scope:"board:read"},{scope:scope+" offline_access"},{scope:scope+" "+scope},
    {scope:[scope]},{sub:""},{sid:undefined},{client_id:undefined},{azp:"wrong"},
    {patchboard_grant_id:undefined},{exp:now/1000},{exp:"1798001000"}]) assert.equal(await f.auth(patch),null);
});
plan("no fallback when the immutable reference or original subject/client/session differs",async f=>{
  for(const patch of [{patchboard_grant_id:"unknown"},{sub:"viewer-b"},
    {client_id:"client-b",azp:"client-b"},{sid:"other-session"}]) assert.equal(await f.auth(patch),null);
  f.original(null);
  assert.equal(await f.auth(),null);
});
plan("live session must match the creation marker and verified subject",async f=>{
  f.db.prepare("UPDATE session SET createdAt=?").run(iso(created+1));
  assert.equal(await f.auth(),null);
  f.db.prepare("UPDATE session SET createdAt=?,userId=?").run(iso(created),"someone-else");
  assert.equal(await f.auth(),null);
  f.db.prepare("UPDATE session SET userId=?,expiresAt=?").run(binding.subject,iso(now));
  assert.equal(await f.auth(),null);
});
plan("the immutable snapshot fixes scope, resource, shaped target and expiry",async f=>{
  const original=f.original();
  for(const patch of [{sessionId:"other"}, {sessionCreatedAtMs:created+1},
    {scopes:[scope,"board:read"]},{expiresAtMs:now},{binding:{...binding,resource:resource+"/"}},
    {binding:{...binding,board:uuid(9)}},{binding:{...binding,page:"not-a-canonical-id"}}]) {
    f.original({...original,...patch}); assert.equal(await f.auth(),null);
  }
});
plan("unique active provider consent matches exact singleton scope and resource",async f=>{
  f.allow(); assert.equal(await f.auth(),null);
  f.db.exec("DELETE FROM oauthConsent"); assert.equal(await f.auth(),null); f.allow();
  f.db.prepare("UPDATE oauthConsent SET resources=?").run(JSON.stringify([resource,"https://other.invalid"]));
  assert.equal(await f.auth(),null);
  f.db.prepare("UPDATE oauthConsent SET resources=?,scopes=?").run(JSON.stringify([resource]),"{");
  assert.equal(await f.auth(),null);
});
plan("pending Disconnect, revoked grant and account deletion deny fresh authority",async f=>{
  f.db.prepare("INSERT INTO patchboard_grant_disconnect_pending VALUES(?)").run(binding.ref);
  assert.equal(await f.auth(),null); f.db.exec("DELETE FROM patchboard_grant_disconnect_pending");
  f.db.prepare("UPDATE patchboard_oauth_grant SET revoked_at_ms=?").run(now);
  assert.equal(await f.auth(),null); f.db.exec("UPDATE patchboard_oauth_grant SET revoked_at_ms=NULL");
  f.db.prepare("INSERT INTO patchboard_account_deletion_intent VALUES(?,?,?,?,?)")
    .run(binding.subject,binding.account,"delete-fixture","fenced",now);
  assert.equal(await f.auth(),null);
});
