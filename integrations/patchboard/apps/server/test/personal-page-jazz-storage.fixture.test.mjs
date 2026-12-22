import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks,stripTypeScriptTypes} from "node:module";
import {readFileSync} from "node:fs";
const asModule=s=>"data:text/javascript,"+encodeURIComponent(s);
// Isolate the exact two leaf exports of the base Canvas service; the rest imports native deps.
const canvas=readFileSync(new URL("../src/canvas-entity-service.ts",import.meta.url),"utf8");
const slice=(from,to)=>{const a=canvas.indexOf(from),b=canvas.indexOf(to,a);assert.ok(a>=0&&b>a);return canvas.slice(a,b)};
const idPort=stripTypeScriptTypes("class CanvasInvalid extends Error{};"+
  slice("export const canvasEntityIdPattern","/** Explicit approval")+slice("export function jazzCanvasStorageId","/** Reject mismatched"));
const hook=registerHooks({resolve(s,c,next){
  if(s==="./canvas-entity-service.ts")return {shortCircuit:true,url:asModule(idPort)};
  if(s==="jazz-tools")return {shortCircuit:true,url:asModule("export class PersistedWriteRejectedError extends Error {}")};
  if(s==="@patchboard/jazz-schema")return {shortCircuit:true,url:asModule("export const app=new Proxy({},{get:(_,name)=>({name,where:match=>({name,match})})})")};
  return next(s,c);
}});
const {createPersonalPageJazzStorage:make,personalSettingsId}=await import("../src/personal-page-jazz-storage.ts");
hook.deregister();
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const A=Object.freeze({accountId:id(1),boardId:id(2),pageId:id(3),layerId:id(4),lifetimeId:id(5),membershipEpoch:id(6)});
const B=Object.freeze({...A,accountId:id(7),membershipEpoch:id(8)});
const settings={hideOptionalDescription:true,meetingPlace:"first"}, plain={hideOptionalDescription:false,meetingPlace:"normal"};
const cmd=(p=A,extras={})=>({membershipEpoch:p.membershipEpoch,requestId:"req_1",expectedVersion:0,rules:settings,...extras});
function setup(canonical=A){
  let rows={boards:[{id:A.boardId,ownerId:id(11)}],boardDeletionReceipts:[],
    boardMembers:[A,B].map(p=>({id:p.membershipEpoch,userId:p.accountId,boardId:p.boardId,role:"viewer",roleVersion:1})),
    pageConfigLifetimes:[{id:id(12),boardId:A.boardId,configEntityId:A.pageId,active:true,lifetimeId:A.lifetimeId}],
    pagePersonalSettings:[],pagePersonalReceipts:[]};
  const f={grant:true,waitAction:null};
  const select=(rs,q)=>rs[q.name].filter(row=>Object.entries(q.match).every(([key,v])=>row[key]===v));
  const db={async serializableTransaction(run){
    const working=structuredClone(rows);
    const tx={all:async q=>select(working,q),one:async q=>select(working,q)[0]??null,
      insert:(t,data,{id})=>{assert.ok(!working[t.name].some(row=>row.id===id));working[t.name].push({id,...data})},
      update:(t,id,d)=>{Object.assign(working[t.name].find(r=>r.id===id),d)}};
    f.usedTx=tx;
    const value=await run(tx);
    if(f.beforeHandle){f.beforeHandle=false;throw Error("transport before handle")}
    return {value,wait:async()=>{rows=working; const after=f.waitAction;f.waitAction=null;after?.()}};
  }};
  const host={checkOriginalGrant(p,purpose){assert.equal(purpose,"page:personalize");if(!f.grant)throw Error("DISCONNECTED")},
    async resolveCanonicalPageInTransaction(tx,p){assert.equal(tx,f.usedTx);if(p.layerId!==canonical.layerId || p.pageId!==canonical.pageId)
      throw Error("PAGE_CANONICAL_UNAVAILABLE");return {accountId:p.accountId,boardId:p.boardId,pageId:p.pageId}}};
  return Object.assign(f,{db,host,rows:()=>rows,store:make(db,host,{enabled:true})});
}
test("default disabled and caller cannot pass identity/lifetime in command",async()=>{
  const f=setup(); assert.equal(make(f.db,f.host),undefined);
  await assert.rejects(f.store.save(A,{...cmd(),lifetimeId:id(44)}),/INVALID_PAGE_COMMAND/);
  assert.equal(f.rows().pagePersonalReceipts.length,0);
});
test("A and B isolated; exact replay after newer version returns original receipt; changed input rejected",async()=>{
  const f=setup(),r=await f.store.save(A,cmd());
  assert.deepEqual(r,{persisted:true,receipt:{membershipEpoch:A.membershipEpoch,requestId:"req_1",version:1,changed:true}});
  await f.store.save(A,cmd(A,{expectedVersion:1,requestId:"next",rules:plain}));
  assert.deepEqual(await f.store.save(A,cmd()),r);
  await assert.rejects(f.store.save(A,cmd(A,{expectedVersion:1})),/REQUEST_ID_CONFLICT/);
  await assert.rejects(f.store.save(A,cmd(A,{requestId:"stale"})),/STALE_VERSION/);
  assert.deepEqual((await f.store.read(B)).rules,plain);
  await f.store.save(B,cmd(B));assert.notEqual(personalSettingsId(A),personalSettingsId(B));
  assert.equal((await f.store.read(A)).version,2);assert.equal((await f.store.read(B)).version,1);
  assert.equal(f.rows().pagePersonalSettings.length,2);assert.equal(f.rows().pagePersonalReceipts.length,3);
});
test("ordinary role change preserves saved rules; actual rejoin rejects old grant, starts fresh",async()=>{
  const f=setup(),r=await f.store.save(A,cmd());
  Object.assign(f.rows().boardMembers[0],{role:"editor",roleVersion:2});
  assert.deepEqual((await f.store.read(A)).rules,settings);assert.deepEqual(await f.store.save(A,cmd()),r);
  const re={...A,membershipEpoch:id(55)};f.rows().boardMembers[0].id=re.membershipEpoch;
  await assert.rejects(f.store.read(A),/MEMBERSHIP_CHANGED/);await assert.rejects(f.store.save(A,cmd()),/MEMBERSHIP_CHANGED/);
  assert.equal((await f.store.read(re)).version,0);await f.store.save(re,cmd(re));
  assert.equal(f.rows().pagePersonalReceipts.length,2);
});
test("recreation cannot recover old settings/receipt; missing or duplicate active lifetime rejects before write",async()=>{
  const f=setup();await f.store.save(A,cmd());
  const old=f.rows().pageConfigLifetimes[0];old.active=false;
  await assert.rejects(f.store.save(A,cmd()),/LIFETIME_CHANGED/);
  const reborn={...A,lifetimeId:id(99)};f.rows().pageConfigLifetimes.push({...old,id:id(56),active:true,lifetimeId:reborn.lifetimeId});
  await assert.rejects(f.store.read(A),/LIFETIME_CHANGED/);
  assert.equal((await f.store.read(reborn)).version,0);
  await f.store.save(reborn,cmd(reborn)); assert.notEqual(personalSettingsId(reborn),personalSettingsId(A));
  assert.equal(f.rows().pagePersonalReceipts.length,2);
  f.rows().pageConfigLifetimes.push({...old,id:id(58),active:true});
  await assert.rejects(f.store.save(reborn,cmd(reborn)),/LIFETIME_CHANGED/);
  assert.equal(f.rows().pagePersonalReceipts.length,2);
});
test("no-change save persists only receipt; canonical mismatch or missing grant cannot write",async()=>{
  const f=setup();const r=await f.store.save(A,cmd(A,{rules:plain}));
  assert.deepEqual(r.receipt,{membershipEpoch:A.membershipEpoch,requestId:"req_1",version:0,changed:false});
  assert.equal(f.rows().pagePersonalSettings.length,0);
  await assert.rejects(f.store.save({...A,layerId:id(91)},cmd()),/CANONICAL_UNAVAILABLE/);
  f.grant=false;await assert.rejects(f.store.save(A,cmd()),/DISCONNECTED/);
  assert.equal(f.rows().pagePersonalReceipts.length,1);
});
test("wait fault is unknown, never automatically retries; confirmed commit remains confirmed after disconnect",async()=>{
  const f=setup();f.waitAction=()=>{throw Error("simulated lost acknowledgement")};
  await assert.rejects(f.store.save(A,cmd()),/COMMIT_OUTCOME_UNKNOWN/);
  assert.equal(f.rows().pagePersonalReceipts.length,1);
  const r=await f.store.save(A,cmd());assert.equal(r.receipt.version,1);
  f.waitAction=()=>{f.grant=false};
  const persisted=await f.store.save(A,cmd(A,{requestId:"next",expectedVersion:1,rules:plain}));
  assert.equal(persisted.persisted,true);assert.equal(persisted.receipt.version,2);
  await assert.rejects(f.store.read(A),/DISCONNECTED/); // no client delivery action in this module.
});
test("wrong lifetime on stored row fails closed, not a silently empty snapshot",async()=>{
 const f=setup(); await f.store.save(A,cmd());f.rows().pagePersonalSettings[0].lifetimeId=id(77);
 await assert.rejects(f.store.read(A),/PAGE_SCOPE_MISMATCH/);
 await assert.rejects(f.store.save(A,cmd()),/PAGE_SCOPE_MISMATCH/);
 assert.equal(f.rows().pagePersonalReceipts.length,1);
});
test("host transport fails after staging before handle: unknown, not denial",async()=>{
 const f=setup(); f.beforeHandle=true;await assert.rejects(f.store.save(A,cmd()),/COMMIT_OUTCOME_UNKNOWN/);
 assert.equal(f.rows().pagePersonalSettings.length,0); // fixture dropped staged transaction, caller cannot infer that.
});
test("role changed after first read transaction: deny stale response, fresh read preserves personal settings",async()=>{
 const f=setup();await f.store.save(A,cmd());
 f.waitAction=()=>Object.assign(f.rows().boardMembers[0],{role:"editor",roleVersion:2});
 await assert.rejects(f.store.read(A),/ROLE_CHANGED/);
 assert.deepEqual((await f.store.read(A)).rules,settings);
});
test("compact original ID and root/nested layer: sidecar uses Jazz UUID; exact raw identity is not aliased",async()=>{
 for(const layerId of [null,A.layerId.replaceAll("-","")]){
  const raw={...A,pageId:A.pageId.replaceAll("-",""),layerId};const f=setup(raw);
  assert.notEqual(personalSettingsId(A),personalSettingsId(raw));
  await f.store.save(raw,cmd(raw));assert.deepEqual((await f.store.read(raw)).rules,settings);
  assert.equal(f.rows().pagePersonalSettings[0].pageId,raw.pageId);
  assert.equal(f.rows().pagePersonalReceipts[0].pageId,raw.pageId);
  await assert.rejects(f.store.read({...raw,pageId:A.pageId}),/CANONICAL_UNAVAILABLE/);
 }
});
