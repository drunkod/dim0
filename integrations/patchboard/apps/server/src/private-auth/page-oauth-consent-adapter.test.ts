import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { installAccountDeletionFence } from "../account-adapters/account-deletion-fence.ts";
import {
  createPageConsentAdapter, installPageConsentAdapter, readOriginalPageConsent,
  type DeferredPageCode, type VerifiedPageConsentContext,
} from "./page-oauth-consent-adapter.ts";
import type { PageFirstConsentAuthority, PageFirstSelection, VerifiedPageFirstFlow } from "./page-oauth-first-consent.ts";
import { inspectPageIssuance } from "./page-oauth-issuance.ts";

const uuid = (n: number) => "00000000-0000-4000-8000-" + n.toString(16).padStart(12, "0");
const account = uuid(1), other = uuid(2), board = uuid(3), pageUuid = uuid(4), epoch = uuid(5), lifetime = uuid(6);
const page = pageUuid.replaceAll("-", "");
const resource = "https://synthetic.invalid/patchboard-private-mcp";
const START = 1_798_000_000_000;
const PAGE = "page:personalize";
const selection: PageFirstSelection = { board, layerId:null, page };
const code: VerifiedPageFirstFlow = {
  flowId: "provider-flow-1", subject: "viewer-a", sessionId: "ba-session-a",
  client: "test-client-a", resource, scopes:[PAGE], expiresAtMs:START+590_000,
};
const fail=/PAGE_(INTERACTIVE|FIRST)_CONSENT_UNAVAILABLE/;
type FixtureResponse = { syntheticResponseId: string };
type Mode = "normal" | "no-code" | "skip-callbacks" | "bad-client" | "bad-resource" | "bad-scope" |
  "duplicate" | "cross-context" | "bad-result-ref" | "deleted-session" | "late-unlink" | "fence-before-resume";
function fixture() {
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE session(id TEXT PRIMARY KEY,userId TEXT,createdAt TEXT,expiresAt TEXT)");
  db.prepare("INSERT INTO session VALUES(?,?,?,?)").run(
    code.sessionId,code.subject,new Date(START-10_000).toISOString(),new Date(START+600_000).toISOString(),
  );
  db.exec("CREATE TABLE oauthConsent(referenceId TEXT,userId TEXT,clientId TEXT,scopes TEXT,resources TEXT)");
  db.prepare("INSERT INTO oauthConsent VALUES(?,?,?,?,?)").run(uuid(80),code.subject,code.client,JSON.stringify(["board:read"]),JSON.stringify([resource]));
  installAccountDeletionFence(db);
  installPageConsentAdapter(db);
  const scope=new AsyncLocalStorage<VerifiedPageConsentContext>();
  const authority: PageFirstConsentAuthority={
    verifiedAccountForSubject:async who=>who===code.subject?account:null,
    readCanonicalEvidence:async (who,picked)=> who===account&&picked.board===board&&picked.page===page&&picked.layerId===null
      ? { canonical:{...selection,account},board:{id:board,ownerId:other,visibility:"private",deleted:false},
          members:[{id:epoch,boardId:board,userId:account,role:"viewer",roleVersion:1}],
          activeLifetimes:[{boardId:board,configEntityId:pageUuid,lifetimeId:lifetime,active:true}] } : null,
  };
  let mode: Mode="normal";
  let calls=0;
  let previousRef="";
  const written: string[]=[];
  const withPhase=<T>(flow:VerifiedPageFirstFlow,phase:"selection"|"record"|"resume",work:()=>T) =>
    scope.run({phase,flow,interactiveFirstConsent:true},work);
  const completeVerifiedApproval = async (): Promise<DeferredPageCode<FixtureResponse>>=>{
    calls++;
    const outer=scope.getStore()!;
    const flow=outer.flow;
    if (mode==="skip-callbacks") return {kind:"code",ref:uuid(81),flowId:flow.flowId,response:{syntheticResponseId:flow.flowId}};
    if (mode==="cross-context") {
      // A bridge cannot drop an invalid callback and then claim the correct one succeeded.
      assert.throws(()=>withPhase({...flow,flowId:"different"}, "record",()=>adapter.consentReferenceId()), fail);
    }
    const ref=withPhase(flow,"record",()=>adapter.consentReferenceId());
    previousRef=ref;written.push(ref);
    const insert=db.prepare("INSERT INTO oauthConsent VALUES(?,?,?,?,?)");
    insert.run(ref,flow.subject,mode==="bad-client"?"wrong-client":flow.client,
      JSON.stringify(mode==="bad-scope"?[PAGE,"board:read"]:flow.scopes),
      JSON.stringify([mode==="bad-resource"?"https://different.invalid":flow.resource]));
    if(mode==="duplicate") insert.run(ref,flow.subject,flow.client,JSON.stringify(flow.scopes),JSON.stringify([flow.resource]));
    if(mode==="no-code") return {kind:"no-code"};
    await Promise.resolve();
    if(mode==="fence-before-resume") db.prepare("INSERT INTO patchboard_account_deletion_intent VALUES (?,?,?,'fenced',?)")
      .run(flow.subject,account,"consent-fence",START);
    assert.equal(withPhase(flow,"resume",()=>adapter.consentReferenceId()),ref);
    if(mode==="late-unlink") db.prepare("DELETE FROM oauthConsent WHERE referenceId=?").run(ref);
    if(mode==="deleted-session") db.prepare("DELETE FROM session WHERE id=?").run(flow.sessionId);
    return {kind:"code",ref:mode==="bad-result-ref"?uuid(88):ref,flowId:flow.flowId,response:{syntheticResponseId:flow.flowId}};
  };
  const maybe=createPageConsentAdapter(db,resource,authority,{
    enabled:true,now:()=>START,bridge:{currentVerifiedContext:()=>scope.getStore()??null,completeVerifiedApproval},
  });
  assert.ok(maybe);
  const adapter=maybe;
  const prepare=(flow:VerifiedPageFirstFlow=code, picked=selection) =>withPhase(flow,"selection",()=>adapter.prepare(picked));
  const finish=(ticket:string,decision:"approve"|"decline"="approve",flow:VerifiedPageFirstFlow=code)=>
    scope.run({phase:"decision",flow,decision,interactiveFirstConsent:true},()=>adapter.finish(ticket));
  return {db,scope,adapter,authority,prepare,finish,withPhase,setMode:(m:Mode)=>{mode=m;},calls:()=>calls,ref:()=>previousRef,written};
}
const originals=(h:ReturnType<typeof fixture>) =>
  h.db.prepare("SELECT * FROM patchboard_page_original_consent ORDER BY flow_id").all();

test("default closed, no provider-phase evidence, or invalid exact selection cannot start",async()=>{
  const h=fixture();try{
    assert.equal(createPageConsentAdapter(h.db,resource,h.authority),undefined);
    assert.throws(()=>h.adapter.prepare(selection),fail);
    assert.throws(()=>h.adapter.consentReferenceId(),fail);
    assert.throws(()=>h.scope.run({phase:"decision",flow:code,decision:"approve",interactiveFirstConsent:true},
      ()=>h.adapter.prepare(selection)),fail);
    const noninteractive={phase:"selection",flow:code,interactiveFirstConsent:false} as unknown as VerifiedPageConsentContext;
    assert.throws(()=>h.scope.run(noninteractive,()=>h.adapter.prepare(selection)),fail);
    await assert.rejects(h.prepare(code,{...selection,page:uuid(88)}),fail);
    assert.throws(()=>h.prepare({...code,scopes:["board:read"]}),fail);
    assert.throws(()=>h.prepare({...code,scopes:[PAGE,"board:write"]}),fail);
    assert.equal(h.calls(),0);
    assert.equal(originals(h).length,0);
  }finally{h.db.close();}
});

test("explicit normal approval publishes only its fresh ref after exact provider row and durable Page snapshot",async()=>{
  const h=fixture();try{
    const pending=await h.prepare();
    assert.equal(originals(h).length,0);
    assert.equal(h.calls(),0);
    const out=await h.finish(pending.ticket);
    assert.deepEqual(out,{kind:"accepted",response:{syntheticResponseId:code.flowId}});
    const ref=h.ref(), saved=readOriginalPageConsent(h.db,ref);
    assert.ok(saved && ref!==uuid(80));
    assert.deepEqual(saved.binding,{...selection,account,ref,subject:code.subject,client:code.client,resource,membershipEpoch:epoch,lifetimeId:lifetime});
    assert.deepEqual(saved.scopes,[PAGE]);
    assert.deepEqual(h.db.prepare("SELECT scopes FROM oauthConsent WHERE referenceId=?").get(uuid(80))?.scopes,JSON.stringify(["board:read"]));
    assert.equal(readOriginalPageConsent(h.db,uuid(80)),null);
    assert.equal(originals(h).length,1);
    // Existing guard consumes the same structural binding, not a second application authority.
    assert.equal(await inspectPageIssuance({database:h.db,resource,
      originalConsentBinding:async id=>readOriginalPageConsent(h.db,id)?.binding??null,
      liveBinding:async()=>saved.binding},{kind:"code",binding:saved.binding,authorizedScopes:saved.scopes,effectiveScopes:saved.scopes}),"page-only");
    await assert.rejects(h.finish(pending.ticket),fail);
    assert.throws(()=>h.adapter.consentReferenceId(),fail);
  }finally{h.db.close();}
});

test("decline or mismatched context never reaches provider and does not create original consent",async()=>{
  const h=fixture();try{
    const pending=await h.prepare();
    await assert.rejects(h.finish(pending.ticket,"approve",{...code,client:"another-client"}),fail);
    await assert.rejects(h.finish(pending.ticket,"approve",{...code,scopes:[PAGE,"offline_access"]}),fail);
    assert.deepEqual(await h.finish(pending.ticket,"decline"),{kind:"declined"});
    await assert.rejects(h.finish(pending.ticket,"approve"),fail);
    assert.equal(h.calls(),0);
    assert.equal(originals(h).length,0);
  }finally{h.db.close();}
});

for (const mode of ["no-code","skip-callbacks","bad-client","bad-resource","bad-scope","duplicate",
                    "cross-context","bad-result-ref","deleted-session","late-unlink","fence-before-resume"] as const) {
  test("withholds provider response and original binding: "+mode,async()=>{
    const h=fixture();try{
      const pending=await h.prepare();
      h.setMode(mode);
      await assert.rejects(h.finish(pending.ticket),fail);
      assert.equal(originals(h).length,0);
      assert.equal(h.calls(),1);
      await assert.rejects(h.finish(pending.ticket),fail);
      assert.throws(()=>h.withPhase(code,"resume",()=>h.adapter.consentReferenceId()),fail);
    }finally{h.db.close();}
  });
}

test("two simultaneous explicit approvals remain isolated at async provider callbacks",async()=>{
  const h=fixture();try{
    const two={...code,flowId:"second-flow",scopes:[PAGE,"offline_access"]};
    const p1=await h.prepare();
    const p2=await h.prepare(two);
    const [a,b]=await Promise.all([h.finish(p1.ticket),h.finish(p2.ticket,"approve",two)]);
    assert.deepEqual([a,b],[{kind:"accepted",response:{syntheticResponseId:code.flowId}},
      {kind:"accepted",response:{syntheticResponseId:two.flowId}}]);
    assert.equal(new Set(h.written).size,2);
    assert.deepEqual(originals(h).map(x=>JSON.parse(String(x.scopes))),[[PAGE],[PAGE,"offline_access"]]);
  }finally{h.db.close();}
});
