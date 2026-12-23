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
const {createNativePersonalPageSave}=await import("../src/personal-page-native-save.ts");
const {projectPrivateAttemptWitness}=await import("../src/account-adapters/personal-page-attempt-witness.ts");
const {createPageWriteReconciliationClassifier}=await import("../src/account-adapters/personal-page-write-reconciliation.ts");
const {readVerifiedPersonalPageBinding}=await import("../src/community-view/personal-page-binding.ts");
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
    pagePersonalSettings:[],pagePersonalReceipts:[],pagePersonalSaveAttempts:[] };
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

// Actual new native-save composition + actual SQLite fence; the Jazz
// transaction and schema access remain the existing in-memory fixture double.
const storeId="fixture-private-native-store-qa";
const bindingOf=p=>({accountId:p.accountId,boardId:p.boardId,pageId:p.pageId,layerId:p.layerId,
  membershipEpoch:p.membershipEpoch,lifetimeId:p.lifetimeId});
const grantOf=p=>({grantId:p.grantId,grantVersion:p.grantVersion,subjectId:p.subjectId,
  clientId:p.clientId,resource:p.resource,expiresAtMs:p.expiresAtMs,tokenScopes:p.tokenScopes,binding:bindingOf(p)});
function actualNativeSave(f){
  return createNativePersonalPageSave(f.db,f.fence,{
    async resolveCanonicalPageInTransaction(tx,target) {
      const current=await readVerifiedPersonalPageBinding(tx,{...target,expectedLifetimeId:A.lifetimeId});
      return {accountId:current.accountId,boardId:current.boardId,pageId:current.pageId};
    },
  },{enabled:true,authorityStoreId:storeId});
}
const oldLease=f=>f.sql.prepare("SELECT * FROM patchboard_mcp_write_lease").get();
const exactWitness=f=>({...f.rows().pagePersonalSaveAttempts[0],layerId:f.rows().pagePersonalSaveAttempts[0].layerId??null});
const classify=(store,w,lease)=>createPageWriteReconciliationClassifier({
  storeId:store,readClosedOriginalAttempt:()=>projectPrivateAttemptWitness(store,w),
})(lease);

test("native Save unknown after commit leaves actual SQL claim and exact witness; retry records only its own replay",async t=>{
  const f=fixture(t),save=actualNativeSave(f),g=grantOf(A);
  assert.ok(save);
  f.after=()=>{throw Error("transport lost confirmation after synthetic Jazz commit");};
  const lost=await save(g,cmd());assert.deepEqual(lost,{kind:"unknown"});
  assert.equal(f.leaseCount(),1);
  assert.equal(f.rows().pagePersonalSettings.length,1);assert.equal(f.rows().pagePersonalReceipts.length,1);
  assert.equal(f.rows().pagePersonalSaveAttempts.length,1);
  const original=oldLease(f), witness=exactWitness(f), claim=JSON.parse(original.operation_identity).nativeClaim;
  assert.deepEqual(claim,{authorityStoreId:storeId,clientId:A.clientId,resource:A.resource,grantVersion:A.grantVersion});
  assert.equal(witness.id,original.id);assert.equal(witness.version,1);assert.equal(witness.businessReplay,false);
  assert.equal(classify(storeId,witness,original).outcome,"committed");
  const receiptBefore=structuredClone(f.rows().pagePersonalReceipts),settingsBefore=structuredClone(f.rows().pagePersonalSettings);
  f.after=undefined;
  const retry=await save(g,cmd());
  assert.deepEqual(retry,{kind:"committed",receipt:{membershipEpoch:A.membershipEpoch,requestId:"req",version:1,changed:true},leaseReleased:true});
  assert.deepEqual(f.rows().pagePersonalReceipts,receiptBefore);assert.deepEqual(f.rows().pagePersonalSettings,settingsBefore);
  assert.equal(f.rows().pagePersonalSaveAttempts.length,2);
  assert.deepEqual(exactWitness(f),witness);
  const later=f.rows().pagePersonalSaveAttempts[1];assert.equal(later.businessReplay,true);assert.notEqual(later.id,witness.id);
  assert.equal(classify(storeId,{...later,layerId:null},original).kind,"hold");
  assert.deepEqual(oldLease(f),original,"retry must not release unknown original without authoritative reconciliation");
});
test("native Save differing digest for existing requestId is definitely rejected before staging",async t=>{
  const f=fixture(t),save=actualNativeSave(f),g=grantOf(A);
  assert.equal((await save(g,cmd())).kind,"committed");
  const altered={...cmd(),rules:{hideOptionalDescription:false,meetingPlace:"normal"}};
  const result=await save(g,altered);
  t.diagnostic(JSON.stringify({result,leases:f.leaseCount(),witnesses:f.rows().pagePersonalSaveAttempts.length}));
  assert.deepEqual(result,{kind:"rejected",leaseReleased:true});
  assert.equal(f.leaseCount(),0);assert.equal(f.rows().pagePersonalReceipts.length,1);
  assert.equal(f.rows().pagePersonalSaveAttempts.length,1);assert.equal(f.rows().pagePersonalSettings[0].version,1);
  const stopped=await disconnectAfterMcpWritesDrain(f.sql,A.subjectId,{grantId:A.grantId,clientId:A.clientId,
    expectedVersion:A.grantVersion,requestId:"after_digest_conflict"},{maxWaitMs:25,pollMs:5});
  assert.equal(stopped.committedVersion,2);
});
test("recovery requires witness store and verified grant metadata match exact SQL nativeClaim",async t=>{
  const f=fixture(t),save=actualNativeSave(f);
  f.after=()=>{throw Error("lost acknowledgement");};
  assert.deepEqual(await save(grantOf(A),cmd()),{kind:"unknown"});
  const lease=oldLease(f),w=exactWitness(f), claim=JSON.parse(lease.operation_identity).nativeClaim;
  assert.ok(claim);
  assert.equal(classify(storeId,w,lease).outcome,"committed");
  // Wrong store may be supplied by an incorrectly bound recovery worker even
  // if it presents an otherwise matching lease key; the durable claim wins.
  const wrongStore="wrong-private-store";
  const wrongClaims=[
    ["store",classify(wrongStore,{...w,authorityStoreId:wrongStore},lease)],
    ["client",classify(storeId,{...w,clientId:"wrong-client"},lease)],
    ["resource",classify(storeId,{...w,resource:"http://localhost/wrong-resource"},lease)],
    ["version",classify(storeId,{...w,grantVersion:w.grantVersion+1},lease)],
  ].map(([label,decision])=>[label,decision.kind]);
  t.diagnostic(JSON.stringify({claim,wrongClaims}));
  assert.deepEqual(wrongClaims,[["store","hold"],["client","hold"],["resource","hold"],["version","hold"]]);
});
