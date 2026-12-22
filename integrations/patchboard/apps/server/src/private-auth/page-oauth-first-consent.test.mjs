import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { installAccountDeletionFence } from "../account-adapters/account-deletion-fence.ts";
import { installPageFirstConsentIntents, pageFirstConsent } from "./page-oauth-first-consent.ts";

const uuid = n => "00000000-0000-4000-8000-" + n.toString(16).padStart(12, "0");
const account = uuid(1), other = uuid(2), board = uuid(3), pageUuid = uuid(4),
  epoch = uuid(5), lifetime = uuid(6), folder = uuid(7).replaceAll("-", "");
const page = pageUuid.replaceAll("-", "");
const origin = "https://synthetic.invalid/patchboard-private-mcp";
const START = 1_798_000_000_000;
const picked = { board, layerId: null, page };
const code = { flowId: "provider-flow-1", subject: "viewer-a", sessionId: "ba-session-a",
  client: "test-client-a", resource: origin, scopes: ["page:personalize"], expiresAtMs: START + 590_000 };
const failure = { message: "PAGE_FIRST_CONSENT_UNAVAILABLE" };
function fixture(path = ":memory:") {
  let time = START, releaseLookup;
  const db = new DatabaseSync(path);
  db.exec("PRAGMA busy_timeout=1000; CREATE TABLE session(id TEXT PRIMARY KEY,userId TEXT,createdAt TEXT,expiresAt TEXT)");
  db.prepare("INSERT INTO session VALUES(?,?,?,?)").run(
    code.sessionId, code.subject, new Date(START - 10_000).toISOString(), new Date(START + 600_000).toISOString());
  installAccountDeletionFence(db);
  installPageFirstConsentIntents(db);
  const proof = {
    canonical: { account, ...picked },
    board: { id: board, ownerId: other, visibility: "private", deleted: false },
    members: [{ id: epoch, boardId: board, userId: account, role: "viewer", roleVersion: 1 }],
    activeLifetimes: [{ boardId: board, configEntityId: pageUuid, lifetimeId: lifetime, active: true }],
  };
  const host = {
    verifiedAccountForSubject: async subject => subject === code.subject ? account : null,
    readCanonicalEvidence: async () => {
      if (releaseLookup) await releaseLookup;
      return structuredClone(proof);
    },
  };
  return {
    api: pageFirstConsent(db, origin, host, () => time),
    db, proof, host, clock: () => time, advance: ms => { time += ms; },
    hold: promise => { releaseLookup = promise; },
  };
}
const records = (db) => db.prepare("SELECT * FROM patchboard_page_first_consent_intent ORDER BY flow_id").all();

test("verified selection stores a pending intent, never a provider consent; confirms exactly one matching immutable Page ref", async () => {
  const h=fixture();try{
    const created = await h.api.begin(code,picked);
    assert.deepEqual(Object.keys(created).sort(), ["expiresAtMs","selection","ticket"]);
    assert.equal(created.expiresAtMs, START+300_000);
    assert.equal(created.ticket.length,43);
    assert.equal(records(h.db).length,1);
    assert.equal(records(h.db)[0].decision,"pending");
    assert.ok(!JSON.stringify(records(h.db)).includes(created.ticket));
    const reply = await h.api.finish(code,created.ticket,true);
    assert.equal(reply.kind,"confirmed");
    assert.equal(Object.keys(reply).includes("token"),false);
    assert.deepEqual({...reply.binding,ref:undefined},{...picked,ref:undefined,subject:code.subject,client:code.client,resource:origin,account,membershipEpoch:epoch,lifetimeId:lifetime});
    assert.match(reply.binding.ref,/^[0-9a-f-]{36}$/);
    assert.deepEqual(reply.scopes,["page:personalize"]);
    assert.equal(records(h.db)[0].decision,"confirmed");
    await assert.rejects(h.api.finish(code,created.ticket,true),failure);
    await assert.rejects(h.api.begin(code,picked),failure);
    assert.equal(h.db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name='oauthConsent'").get().n,0);
  }finally{h.db.close();}
});

test("wrong exact flow, session, subject, client, resource, authorization expiry or scopes do not consume pending selection",async()=>{
  const h=fixture();try{
    const { ticket } = await h.api.begin(code,picked);
    for(const override of [{flowId:"other"}, {sessionId:"other"}, {subject:"other"}, {client:"other"},
      {resource:"https://other.invalid"}, {expiresAtMs:code.expiresAtMs-1}, {scopes:["offline_access"]},
      {scopes:["page:personalize","offline_access"]}, {scopes:["page:personalize","board:read"]}]) {
      await assert.rejects(h.api.finish({...code,...override},ticket,true),failure);
      assert.equal(records(h.db)[0].decision,"pending");
    }
    await assert.rejects(h.api.finish(code,"invalid-ticket",true),failure);
    await assert.rejects(h.api.finish(code,ticket,"true"),failure);
    assert.equal((await h.api.finish(code,ticket,true)).kind,"confirmed");
  }finally{h.db.close();}
});

test("no pending intent when subject, session, authorization, scope or target is untrusted", async()=>{
  const h=fixture();try{
    for (const override of [{subject:"user-b"}, {sessionId:"other"}, {flowId:"/not-a-trusted-id"}, {client:" "},
      {expiresAtMs:START}, {expiresAtMs:START+600_001}, {scopes:["offline_access"]},
      {scopes:["page:personalize","board:read"]}, {scopes:["page:personalize","board:write"]},
      {scopes:["page:personalize","page:personalize"]}]) {
      await assert.rejects(h.api.begin({...code,...override},picked),failure);
    }
    for (const override of [{board:uuid(20)}, {page:uuid(21)}, {layerId:folder}, {layerId:undefined}]) {
      await assert.rejects(h.api.begin(code,{...picked,...override}),failure);
    }
    assert.equal(records(h.db).length,0);
  }finally{h.db.close();}
});

test("Page chooser verifies canonical account, private/nondeleted non-owner board, exact membership and unique active lifetime",async()=>{
  const h=fixture();try{
    const snapshot=structuredClone(h.proof);
    const bad=(f)=>{Object.assign(h.proof,structuredClone(snapshot));f(h.proof);return h.api.begin(code,picked)};
    for(const mutate of [
      p=>p.canonical.account=other, p=>p.canonical.layerId=folder, p=>p.board.visibility="public",
      p=>p.board.deleted=true, p=>p.board.ownerId=account, p=>p.board.id=uuid(22),
      p=>p.members=[], p=>p.members.push({...p.members[0]}), p=>p.members[0].role="admin",
      p=>p.members[0].role="agent", p=>p.members[0].roleVersion=0, p=>p.members[0].userId=other,
      p=>p.members[0].boardId=uuid(23), p=>p.activeLifetimes=[], p=>p.activeLifetimes.push({...p.activeLifetimes[0]}),
      p=>p.activeLifetimes[0].active=false, p=>p.activeLifetimes[0].configEntityId=uuid(24),
      p=>p.activeLifetimes[0].lifetimeId="incorrect", p=>p.activeLifetimes[0].boardId=uuid(25)]) {
      await assert.rejects(bad(mutate),failure);
    }
    assert.equal(records(h.db).length,0);
  }finally{h.db.close();}
});

test("confirmed target revalidates same Page generation and membership epoch; retained Viewer-to-Editor role change isn't a rejoin", async()=>{
  const h=fixture();try{
    const {ticket}=await h.api.begin(code,picked);
    h.proof.members[0].id=uuid(26);
    await assert.rejects(h.api.finish(code,ticket,true),failure);
    h.proof.members[0].id=epoch;h.proof.activeLifetimes[0].lifetimeId=uuid(27);
    await assert.rejects(h.api.finish(code,ticket,true),failure);
    h.proof.activeLifetimes[0].lifetimeId=lifetime;h.proof.members[0].role="editor";h.proof.members[0].roleVersion++;
    const confirmed=await h.api.finish(code,ticket,true);
    assert.equal(confirmed.binding.membershipEpoch,epoch);
    assert.equal(confirmed.binding.lifetimeId,lifetime);
  }finally{h.db.close();}
});

test("fresh distinct flow can approve new lifetime after recreation while the old flow remains unavailable",async()=>{
  const h=fixture();try{
    const {ticket}=await h.api.begin(code,picked);
    h.proof.activeLifetimes[0].lifetimeId=uuid(28);
    await assert.rejects(h.api.finish(code,ticket,true),failure);
    await assert.rejects(h.api.begin(code,picked),failure);
    const next={...code,flowId:"fresh-flow-2",scopes:["page:personalize","offline_access"]};
    const fresh=await h.api.begin(next,picked);
    const result=await h.api.finish({...next,scopes:[...next.scopes].reverse()},fresh.ticket,true);
    assert.equal(result.kind,"confirmed");
    assert.equal(result.binding.lifetimeId,uuid(28));
    assert.deepEqual(result.scopes,["page:personalize","offline_access"]);
  }finally{h.db.close();}
});

test("an explicit decline consumes the exact pending attempt without exposing a binding",async()=>{
  const h=fixture();try{
    const {ticket}=await h.api.begin(code,picked);
    h.proof.activeLifetimes=[];
    assert.deepEqual(await h.api.finish(code,ticket,false),{kind:"declined"});
    assert.equal(records(h.db)[0].decision,"declined");
    await assert.rejects(h.api.finish(code,ticket,true),failure);
    await assert.rejects(h.api.finish(code,ticket,false),failure);
    await assert.rejects(h.api.begin(code,picked),failure);
  }finally{h.db.close();}
});

test("pending expiration cannot reopen a still-signed authorization transaction",async()=>{
  const h=fixture();try{
    const {ticket}=await h.api.begin(code,picked);
    h.advance(300_000);
    await assert.rejects(h.api.finish(code,ticket,true),failure);
    await assert.rejects(h.api.begin(code,picked),failure);
    h.advance(290_000);
    const fresh={...code,flowId:"later-new-attempt",expiresAtMs:START+599_000};
    await h.api.begin(fresh,picked);
    assert.deepEqual(records(h.db).map(row=>row.flow_id),["later-new-attempt"]);
  }finally{h.db.close();}
});

test("replaced or deleted auth session, or active account-deletion fence, denies confirmation",async()=>{
  for (const changed of [
    db=>db.prepare("UPDATE session SET createdAt=?").run(new Date(START-9999).toISOString()),
    db=>db.exec("DELETE FROM session"),
    db=>db.prepare("INSERT INTO patchboard_account_deletion_intent VALUES (?,?,?,'fenced',?)").run(code.subject,account,"deletion1",START),
  ]){
    const h=fixture();try{
      const {ticket}=await h.api.begin(code,picked); changed(h.db);
      await assert.rejects(h.api.finish(code,ticket,true),failure);
      assert.equal(records(h.db)[0].decision,"pending");
    }finally{h.db.close();}
  }
});

test("two SQLite connections that saw the same pending intent admit exactly one confirmation",async()=>{
  const folder=mkdtempSync(join(tmpdir(),"dim0-first-consent-"));
  const file=join(folder,"synthetic.sqlite");
  const h=fixture(file);const second=new DatabaseSync(file);
  try{
    const {ticket}=await h.api.begin(code,picked);
    let release, both, calls=0;
    const barrier=new Promise(r=>release=r);
    const bothChecked=new Promise(r=>both=r);
    const host={...h.host,readCanonicalEvidence:async()=>{
      if(++calls===2)both();
      await barrier; return structuredClone(h.proof);
    }};
    const one=pageFirstConsent(h.db,origin,host,h.clock);
    const two=pageFirstConsent(second,origin,host,h.clock);
    const promises=[one.finish(code,ticket,true),two.finish(code,ticket,true)];
    const all=Promise.allSettled(promises);
    await bothChecked; release();
    const results=await all;
    assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
    assert.equal(results.filter(x=>x.status==="rejected").length,1);
    assert.equal(results.find(x=>x.status==="rejected").reason.message,failure.message);
    assert.equal(records(second)[0].decision,"confirmed");
    await assert.rejects(two.finish(code,ticket,true),failure);
  }finally{second.close();h.db.close();rmSync(folder,{recursive:true,force:true});}
});

test("session fence or pending-ticket expiry during async canonical check is caught by the final SQLite check",async()=>{
  for (const change of [
    h=>h.db.prepare("INSERT INTO patchboard_account_deletion_intent VALUES (?,?,?,'fenced',?)").run(code.subject,account,"deletion2",START),
    h=>h.advance(300_000),
  ]){
    const h=fixture();try{
      const {ticket}=await h.api.begin(code,picked);
      const host={...h.host,readCanonicalEvidence:async()=>{
        change(h); return structuredClone(h.proof);
      }};
      await assert.rejects(pageFirstConsent(h.db,origin,host,h.clock).finish(code,ticket,true),failure);
      assert.equal(records(h.db)[0].decision,"pending");
    }finally{h.db.close();}
  }
});

test("nested original folder and compact Page are preserved; confirm doesn't trust a changed account map",async()=>{
  const h=fixture();try{
    h.proof.canonical.layerId=folder;
    const {ticket}=await h.api.begin(code,{...picked,layerId:folder});
    const moved={...h.host,verifiedAccountForSubject:async()=>other};
    await assert.rejects(pageFirstConsent(h.db,origin,moved,h.clock).finish(code,ticket,true),failure);
    const yes=await h.api.finish(code,ticket,true);
    assert.equal(yes.binding.layerId,folder);
    assert.equal(yes.binding.page,page);
  }finally{h.db.close();}
});
