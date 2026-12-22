import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { installAccountDeletionFence } from "../account-adapters/account-deletion-fence.ts";
import { inspectVerifiedPageRefresh } from "./page-oauth-refresh-boundary.ts";

const NOW = 1_798_000_000_000;
const iso = ms => new Date(ms).toISOString();
const resource = "https://fixture.invalid/patchboard-private-mcp";
const ss = ["page:personalize", "offline_access"];
const uuid = n => "00000000-0000-4000-8000-" + n.toString(16).padStart(12, "0");
const binding = { ref:"page-consent-fixture", subject:"account-token-fixture", client:"mcp-test",
  resource, account:uuid(1), board:uuid(2), layerId:null, page:uuid(3).replaceAll("-",""),
  lifetimeId:uuid(4), membershipEpoch:uuid(5) };

function fixture() {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE session(id TEXT PRIMARY KEY,userId TEXT,createdAt TEXT,expiresAt TEXT);"
    + "CREATE TABLE oauthConsent(referenceId TEXT,userId TEXT,clientId TEXT,scopes TEXT,resources TEXT);");
  installAccountDeletionFence(db);
  db.prepare("INSERT INTO session VALUES(?,?,?,?)").run(
    "session-fixture", binding.subject, iso(NOW - 1000), iso(NOW + 100_000));
  const consent = () => db.prepare("INSERT INTO oauthConsent VALUES(?,?,?,?,?)").run(
    binding.ref, binding.subject, binding.client, JSON.stringify(ss), JSON.stringify([resource]));
  consent();
  const event = { phase:"pre-rotate", grantFamily:"page", prior: {
    recordId:"verified-refresh-row", ref:binding.ref, subject:binding.subject, client:binding.client,
    sessionId:"session-fixture", expiresAtMs:NOW + 150_000, scopes:[...ss], resources:[resource],
  }, effectiveScopes:["page:personalize"], effectiveResources:[resource] };
  let clock = NOW, maxReads = 0, live = { ...binding }, beforeLive;
  const grant = { binding: { ...binding }, state:"active", sessionId:event.prior.sessionId,
    sessionCreatedAtMs:NOW - 1000, expiresAtMs:NOW + 300_000 };
  const host = { database: db, resource, readOriginalRefreshGrant: async ref => {
    maxReads++;
    return ref === binding.ref ? { ...grant, binding:{...grant.binding} } : null;
  }, liveBinding: async () => { await beforeLive?.(); return live && {...live}; } };
  return {
    db, event, host, grant, consent, live: v => { live = v; }, beforeLive: cb => { beforeLive = cb; },
    advance: delta => { clock += delta; }, reads: () => maxReads,
    inspect: (e=event, h=host) => inspectVerifiedPageRefresh(h,e,() => clock),
  };
}
const scenario = (name, body) => test(name, async () => {
  const f = fixture();
  try { await body(f); } finally { f.db.close(); }
});

scenario("pre-rotation Page decision requires matching provider row, explicit consent, live binding and original session", async f => {
  assert.equal(await f.inspect(), "page-only");
  assert.equal(await f.inspect({...f.event,effectiveScopes:[...ss]}), "page-only");
  assert.equal(f.reads(), 4);
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM oauthConsent").get().n,1);
});
scenario("verified ordinary Board follows existing policy for rotation and reuse without consulting the Page host", async f => {
  const ordinary = { ...f.event, grantFamily:"ordinary", prior:{...f.event.prior, ref:null,
    scopes:["board:read","offline_access"]}, effectiveScopes:["board:read"] };
  assert.equal(await f.inspect(ordinary), "ordinary");
  assert.equal(await f.inspect({...ordinary,phase:"reuse"}), "ordinary");
  assert.equal(f.reads(),0);
});
scenario("Page policy always refuses a cached replay before reading grant data", async f => {
  assert.equal(await f.inspect({...f.event,phase:"reuse"}),"deny");
  assert.equal(f.reads(),0);
});
scenario("provider family and scope shapes must agree; Page origin never falls through", async f => {
  for (const e of [
    {...f.event,grantFamily:"ordinary"},
    {...f.event,grantFamily:"unclassified"},
    {...f.event,effectiveScopes:["offline_access"]},
    {...f.event,effectiveScopes:[...ss,"board:read"]},
    {...f.event,effectiveScopes:["page:personalize","page:personalize"]},
    {...f.event,prior:{...f.event.prior,scopes:["page:personalize"]}},
    {...f.event,prior:{...f.event.prior,scopes:["offline_access"]}},
  ]) assert.equal(await f.inspect(e),"deny");
  assert.equal(f.reads(),0);
});
scenario("provider-approved resource must be exactly the original protected Page MCP resource", async f => {
  for (const e of [
    {...f.event,effectiveResources:[]},
    {...f.event,effectiveResources:[resource,"https://other.invalid/mcp"]},
    {...f.event,prior:{...f.event.prior,resources:[]}},
    {...f.event,prior:{...f.event.prior,resources:["https://other.invalid/mcp"]}},
  ]) assert.equal(await f.inspect(e),"deny");
});
scenario("prior token identifies the same immutable grant, subject, client and session", async f => {
  for(const field of [{recordId:""}, {ref:"other"}, {subject:"other"}, {client:"other"}, {sessionId:null}, {sessionId:"other"}]) {
    assert.equal(await f.inspect({...f.event,prior:{...f.event.prior,...field}}),"deny");
  }
  assert.equal(await f.inspect(),"page-only");
});
scenario("expired provider row, grant or original session denies", async f => {
  assert.equal(await f.inspect({...f.event,prior:{...f.event.prior,expiresAtMs:NOW}}),"deny");
  f.grant.expiresAtMs=NOW;
  assert.equal(await f.inspect(),"deny");
  f.grant.expiresAtMs=NOW+300_000;
  f.advance(100_000);
  assert.equal(await f.inspect(),"deny");
});
scenario("a different session, including reuse of its identifier, does not acquire Page authority", async f => {
  f.db.prepare("UPDATE session SET createdAt=?").run(iso(NOW - 999));
  assert.equal(await f.inspect(),"deny");
  f.db.prepare("UPDATE session SET createdAt=?,userId=?").run(iso(NOW - 1000),"different-subject");
  assert.equal(await f.inspect(),"deny");
});
scenario("grant loss, lifetime change, membership replacement or canonical Page mismatch deny", async f => {
  for (const state of ["pending","revoked"]) {
    f.grant.state=state;
    assert.equal(await f.inspect(),"deny");
  }
  f.grant.state="active";
  for (const live of [null,{...binding,lifetimeId:uuid(6)},{...binding,membershipEpoch:uuid(7)},
    {...binding,page:uuid(8).replaceAll("-","")}, {...binding,layerId:uuid(9)}]) {
    f.live(live);
    assert.equal(await f.inspect(),"deny");
  }
});
scenario("the stored original consent must be unambiguous and authorize the rotation", async f => {
  f.consent();
  assert.equal(await f.inspect(),"deny");
  f.db.exec("DELETE FROM oauthConsent");
  assert.equal(await f.inspect(),"deny");
  f.consent();
  f.db.prepare("UPDATE oauthConsent SET scopes=?").run(JSON.stringify(["page:personalize"]));
  assert.equal(await f.inspect(),"deny");
});
scenario("the final observation sees grant or account fences that changed during an async Page read", async f => {
  f.beforeLive(() => { f.grant.state = "revoked"; });
  assert.equal(await f.inspect(),"deny");
  f.grant.state = "active";
  f.beforeLive(() => { f.db.prepare("INSERT INTO patchboard_account_deletion_intent VALUES(?,?,?,?,?)")
    .run(binding.subject, binding.account, "intent-fixture", "fenced", NOW); });
  assert.equal(await f.inspect(),"deny");
});
scenario("missing authority and unavailable state fail closed", async f => {
  assert.equal(await inspectVerifiedPageRefresh(undefined, f.event, () => NOW),"deny");
  f.beforeLive(() => { throw Error("unavailable"); });
  assert.equal(await f.inspect(),"deny");
});
