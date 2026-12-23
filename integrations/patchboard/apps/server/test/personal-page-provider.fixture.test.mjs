import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { installGrantAdmissionLedger } from "../src/account-adapters/grant-admission.ts";
import { createPagePersonalizationWriteFence } from "../src/account-adapters/personal-page-write-fence.ts";
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";

const asModule = s => "data:text/javascript," + encodeURIComponent(s);
const source = readFileSync(new URL("../src/canvas-entity-service.ts", import.meta.url), "utf8");
const first = source.indexOf("export const canvasEntityIdPattern");
const last = source.indexOf("/** Explicit approval", first);
const names = ["export class CanvasInvalid", "export class CanvasPermissionDenied", "export function jazzCanvasStorageId",
  "export function projectCanvasEntity", "export function isCanvasFolder", "export async function resolveCanvasFolderPath"];
const leaf = "import {app} from '@patchboard/jazz-schema'; const folderLimits={maxDepth:2};\n" +
  source.slice(first, last) + names.map(n => {
    const start = source.indexOf(n); assert.ok(start >= 0);
    return source.slice(start, source.indexOf("\n}\n", start) + 2);
  }).join("\n");
const canvas = asModule(stripTypeScriptTypes(leaf));
const jazz = asModule("export class PersistedWriteRejectedError extends Error {}");
const schema = asModule("export const app=new Proxy({},{get:(_,name)=>({name,where:match=>({name,match})})})");
const hook = registerHooks({ resolve(s, c, next) {
  if(s.endsWith("/canvas-entity-service.ts")) return {shortCircuit:true,url:canvas};
  if(s==="jazz-tools") return {shortCircuit:true,url:jazz};
  if(s==="@patchboard/jazz-schema") return {shortCircuit:true,url:schema};
  return next(s,c);
} });
const { createPersonalPageProvider: make } = await import("../src/personal-page-provider.ts");
const { PersistedWriteRejectedError } = await import("jazz-tools");
const { disconnectAfterMcpWritesDrain } = await import("../src/account-adapters/grant-write-drain.ts");
hook.deregister();

const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12,"0");
const A = Object.freeze({ accountId:id(1), boardId:id(2), pageId:id(3).replaceAll("-",""), layerId:null,
  lifetimeId:id(4), membershipEpoch:id(5), grantId:id(6), grantVersion:1, subjectId:id(1), clientId:id(7),
  resource:"http://localhost/isolated", expiresAtMs:Date.now()+60_000, tokenScopes:["page:personalize"] });
const B = Object.freeze({ ...A, accountId:id(8), membershipEpoch:id(9), subjectId:id(8), grantId:id(10) });
const cmd = (p=A) => ({ membershipEpoch:p.membershipEpoch, requestId:"req", expectedVersion:0,
  rules:{hideOptionalDescription:true,meetingPlace:"first"} });
function fixture(t) {
  const f = { emitted:[], jazzTxs:0, seenLeases:[] };
  const sql = new DatabaseSync(":memory:"); t.after(()=>sql.close());
  sql.exec(`CREATE TABLE patchboard_oauth_grant (
    id TEXT PRIMARY KEY, user_id TEXT, client_id TEXT, board_id TEXT, revoked_at_ms INTEGER);
    CREATE TABLE oauthConsent(referenceId TEXT,userId TEXT,clientId TEXT,scopes TEXT,resources TEXT);
    CREATE TABLE fixture_lease_audit (id TEXT);`);
  installGrantAdmissionLedger(sql);
  sql.exec(`CREATE TRIGGER fixture_one_lease AFTER INSERT ON patchboard_mcp_write_lease
    BEGIN INSERT INTO fixture_lease_audit VALUES (new.id); END;`);
  for (const p of [A,B]) {
    sql.prepare("INSERT INTO patchboard_oauth_grant VALUES(?,?,?,?,NULL,?)").run(
      p.grantId,p.subjectId,p.clientId,p.boardId,p.grantVersion);
    sql.prepare("INSERT INTO oauthConsent VALUES(?,?,?,?,?)").run(
      p.grantId,p.subjectId,p.clientId,JSON.stringify(p.tokenScopes),JSON.stringify([p.resource]));
  }
  const pending = p=>sql.prepare("SELECT 1 FROM patchboard_grant_disconnect_pending WHERE grant_id=?").get(p.grantId);
  const markPending = (p=A)=>sql.prepare("INSERT INTO patchboard_grant_disconnect_pending VALUES(?,?,?,?,?,?)")
    .run(p.grantId,p.subjectId,p.clientId,p.grantVersion,"fixture:pending",Date.now());
  const leaseCount = ()=>sql.prepare("SELECT count(*) AS n FROM patchboard_mcp_write_lease").get().n;
  const leaseAttempts = ()=>sql.prepare("SELECT count(*) AS n FROM fixture_lease_audit").get().n;
  const bindingKeys = ["accountId","boardId","pageId","layerId","membershipEpoch","lifetimeId"];
  const fence = createPagePersonalizationWriteFence(sql,{
    resource:A.resource,
    matchesOriginalGrantLocked(g) {
      assert.equal(sql.isTransaction,true);
      const original=[A,B].find(p=>p.grantId===g.grantId);
      return original!==undefined && g.subjectId===original.subjectId && g.clientId===original.clientId &&
        bindingKeys.every(k=>g.binding[k]===original[k]);
    },
    isDefinitiveJazzRejection:error=>error instanceof PersistedWriteRejectedError,
  },{enabled:true});
  const page = {id:id(3),boardId:A.boardId,deleted:false,version:1,kind:"node",updatedBy:A.accountId,
    payload:{id:A.pageId,graphUid:A.boardId,type:"note",style:{type:"text"},label:{markdown:"DIM0 Community Page"},
      content:{markdown:JSON.stringify({blocks:[{blockId:"one",entityId:id(12),fields:["title"]}]})}}};
  const card = {...page,id:id(12),payload:{...page.payload,id:id(12),label:{markdown:"Card"}}};
  let rows = { boards:[{id:A.boardId,visibility:"private",ownerId:id(11)}],
    canvasEntities:[page,card], boardDeletionReceipts:[],
    boardMembers:[A,B].map(p=>({id:p.membershipEpoch,boardId:p.boardId,userId:p.accountId,role:"viewer",roleVersion:1})),
    pageConfigLifetimes:[{id:id(13),boardId:A.boardId,configEntityId:id(3),active:true,lifetimeId:A.lifetimeId}],
    pagePersonalSettings:[],pagePersonalReceipts:[] };
  const db = { async serializableTransaction(run) {
    f.jazzTxs++; f.seenLeases.push(leaseCount()); f.onTx?.();
    const staged = structuredClone(rows);
    const select = q=>staged[q.name].filter(row=>Object.entries(q.match).every(([key,v])=>row[key]===v));
    const value = await run({one:async q=>select(q)[0]??null,all:async q=>select(q),
      insert:(t,data,{id})=>{assert.ok(!staged[t.name].some(row=>row.id===id));staged[t.name].push({id,...data})},
      update:(t,id,d)=>{Object.assign(staged[t.name].find(r=>r.id===id),d)}});
    const after = f.after;
    return {value,wait:async()=>{if(f.reject)throw new PersistedWriteRejectedError(); rows=staged; after?.();}};
  }};
  const authority = { assertLiveGrant(p,s) {
    assert.equal(s,"page:personalize"); assert.ok(Object.isFrozen(p));
    if(pending(p)) throw Error("DISCONNECTED");
  }};
  return Object.assign(f,{db,sql,authority,fence,leaseCount,leaseAttempts,markPending,rows:()=>rows,
    reply:v=>{f.emitted.push(v);}});
}
const provider = f=>make(f.db,f.authority,{enabled:true,verifiedWriteFence:f.fence});
test("default disabled and no Save on read-only composition",async t=>{
  const f=fixture(t);assert.equal(make(f.db,f.authority),undefined);
  const p=make(f.db,f.authority,{enabled:true});assert.equal(p.save,undefined);
  await p.read(A,f.reply);assert.equal(f.emitted[0].version,0);
  assert.equal(f.leaseAttempts(),0);
});
test("one real SQLite lease per Save; compact Page and two Viewer settings stay separate",async t=>{
  const f=fixture(t),p=provider(f);
  assert.deepEqual(await p.save(A,cmd(),f.reply),{kind:"committed",leaseReleased:true,reply:"attempted"});
  assert.equal(f.seenLeases[0],1);assert.equal(f.leaseAttempts(),1);assert.equal(f.leaseCount(),0);
  assert.equal(f.rows().pagePersonalSettings[0].pageId,A.pageId);
  await p.read(B,f.reply);assert.equal(f.emitted.at(-1).version,0);
  f.rows().boardMembers[0].id=id(14);
  await assert.rejects(p.read(A,f.reply),/PAGE_MEMBERSHIP_CHANGED/);
  assert.equal(f.emitted.length,2);
});
test("Page recreation does not rebind; blocked durable admission never starts a write",async t=>{
  const f=fixture(t),p=provider(f);
  f.rows().pageConfigLifetimes[0].lifetimeId=id(15);
  await assert.rejects(p.read(A,f.reply),/PAGE_LIFETIME_CHANGED/);
  const before=f.jazzTxs;
  assert.deepEqual(await p.save({...A,grantVersion:2},cmd(),f.reply),{kind:"denied"});
  assert.equal(f.jazzTxs,before);assert.equal(f.rows().pagePersonalReceipts.length,0);
  assert.equal(f.leaseAttempts(),0);assert.equal(f.emitted.length,0);
});
test("write admitted before Pending can finish exactly once; reply withheld, no new Save",async t=>{
  const f=fixture(t),p=provider(f);
  f.onTx=()=>{f.onTx=undefined; f.markPending();};
  assert.deepEqual(await p.save(A,cmd(),f.reply),{kind:"committed",leaseReleased:true,reply:"unconfirmed"});
  assert.equal(f.rows().pagePersonalReceipts.length,1);assert.equal(f.leaseAttempts(),1);
  assert.equal(f.leaseCount(),0);assert.equal(f.emitted.length,0);
  await assert.rejects(p.save(A,cmd(),f.reply),/DISCONNECTED/); assert.equal(f.leaseAttempts(),1);
});
test("lost acknowledgement retains original lease; typed rejection releases only new attempt",async t=>{
  const f=fixture(t),p=provider(f);
  f.after=()=>{throw Error("transport lost confirmation")};
  assert.deepEqual(await p.save(A,cmd(),f.reply),{kind:"unknown"});
  assert.equal(f.leaseCount(),1);assert.equal(f.leaseAttempts(),1);assert.equal(f.rows().pagePersonalReceipts.length,1);
  f.after=undefined; f.reject=true;
  assert.deepEqual(await p.save(A,cmd(),f.reply),{kind:"rejected",leaseReleased:true});
  assert.equal(f.leaseCount(),1);assert.equal(f.leaseAttempts(),2);assert.equal(f.emitted.length,0);
});
test("failed lease cleanup retains committed fact without sending a reply",async t=>{
  const f=fixture(t),p=provider(f);
  f.sql.exec(`CREATE TRIGGER fixture_fail_delete BEFORE DELETE ON patchboard_mcp_write_lease
    BEGIN SELECT RAISE(ABORT,'fixture'); END;`);
  assert.deepEqual(await p.save(A,cmd(),f.reply),{kind:"committed",leaseReleased:false,reply:"unconfirmed"});
  assert.equal(f.leaseCount(),1);assert.equal(f.leaseAttempts(),1);assert.equal(f.emitted.length,0);
  assert.equal(f.rows().pagePersonalReceipts.length,1);
});

// Cross-role acceptance of provider/SQL fence with the same synthetic Jazz fixture.
// This is intentionally not an OAuth/real Jazz/browser proof.
test("acceptance fixture: Viewer A hide/reset does not change Viewer B or shared Board/Applet source", async t => {
  const f=fixture(t), p=provider(f);
  const shared=()=>structuredClone({boards:f.rows().boards, canvasEntities:f.rows().canvasEntities,
    pageConfigLifetimes:f.rows().pageConfigLifetimes, boardMembers:f.rows().boardMembers});
  const initial=shared(), defaults={hideOptionalDescription:false,meetingPlace:"normal"};
  const read=async grant=>{let value; await p.read(grant,v=>{value=v});return value;};
  assert.deepEqual((await read(A)).rules,defaults);
  assert.deepEqual((await read(B)).rules,defaults);
  assert.equal((await p.save(A,cmd(),f.reply)).kind,"committed");
  assert.deepEqual(await read(A),{membershipEpoch:A.membershipEpoch,version:1,rules:cmd().rules});
  assert.deepEqual(await read(B),{membershipEpoch:B.membershipEpoch,version:0,rules:defaults});
  assert.deepEqual(shared(),initial,"personal Save cannot mutate organizer-owned source");
  assert.equal((await p.save(A,{...cmd(),requestId:"reset",expectedVersion:1,rules:defaults},f.reply)).kind,"committed");
  assert.deepEqual(await read(A),{membershipEpoch:A.membershipEpoch,version:2,rules:defaults});
  assert.deepEqual(await read(B),{membershipEpoch:B.membershipEpoch,version:0,rules:defaults});
  assert.deepEqual(shared(),initial,"personal reset cannot mutate shared Board/Applet source");
  assert.equal(f.rows().pagePersonalSettings.length,1);
  assert.equal(f.rows().pagePersonalReceipts.length,2);
  assert.equal(f.leaseCount(),0);
});

test("release gate: losing stale CAS must settle and not strand OAuth Disconnect", async t => {
  const f=fixture(t),p=provider(f);
  assert.equal((await p.save(A,cmd(),f.reply)).kind,"committed");
  const sharedBefore=structuredClone(f.rows().canvasEntities);
  const stale=await p.save(A,{...cmd(),requestId:"stale_second_tab",
    rules:{hideOptionalDescription:false,meetingPlace:"normal"}},f.reply);
  assert.notEqual(stale.kind,"committed");
  assert.equal(f.rows().pagePersonalSettings[0].version,1,"stale tab cannot overwrite");
  assert.equal(f.rows().pagePersonalReceipts.length,1,"stale tab must not create receipt");
  assert.deepEqual(f.rows().canvasEntities,sharedBefore);
  let disconnect, disconnectError;
  try {
    disconnect=await disconnectAfterMcpWritesDrain(f.sql,A.subjectId,{grantId:A.grantId,
      clientId:A.clientId,expectedVersion:A.grantVersion,requestId:"after_stale_cas"},
      {maxWaitMs:25,pollMs:5});
  } catch(error) { disconnectError=String(error); }
  const state=f.sql.prepare("SELECT grant_version,revoked_at_ms FROM patchboard_oauth_grant WHERE id=?").get(A.grantId);
  t.diagnostic(JSON.stringify({stale,leaseCount:f.leaseCount(),disconnect,disconnectError,state}));
  assert.equal(stale.kind,"rejected","definite business CAS rejection must not be reported as ambiguous");
  assert.equal(f.leaseCount(),0,"definitive rejection must settle only its own lease");
  assert.equal(disconnect?.committedVersion,2,"post-CAS Disconnect must commit, not remain pending");
  assert.notEqual(state.revoked_at_ms,null);
  await p.read(B,f.reply);
  assert.equal(f.emitted.at(-1).version,0);
});
