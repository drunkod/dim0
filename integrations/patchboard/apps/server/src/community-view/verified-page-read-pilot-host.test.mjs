import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";

const asModule=s=>"data:text/javascript,"+encodeURIComponent(s);
const source=readFileSync(new URL("../canvas-entity-service.ts",import.meta.url),"utf8");
const limits=readFileSync(new URL("../../../../packages/jazz-schema/canvas-folder-limits.json",import.meta.url),"utf8");
const first=source.indexOf("export const canvasEntityIdPattern"), last=source.indexOf("/** Explicit approval",first);
const names=["export class CanvasInvalid","export class CanvasPermissionDenied","export function jazzCanvasStorageId",
  "export function projectCanvasEntity","export function isCanvasFolder","export async function resolveCanvasFolderPath"];
const leaf="import {app} from '@patchboard/jazz-schema'; const folderLimits="+limits+";\n"+
  source.slice(first,last)+names.map(n=>{
    const start=source.indexOf(n);assert.ok(start>=0);
    return source.slice(start,source.indexOf("\n}\n",start)+2);
  }).join("\n");
const canvas=asModule(stripTypeScriptTypes(leaf));
const schema=asModule("export const app=new Proxy({},{get:(_,name)=>({name,where:match=>({name,match})})})");
const jazz=asModule("export class PersistedWriteRejectedError extends Error {}");
const hook=registerHooks({resolve(s,c,next){
  if(s.endsWith("/canvas-entity-service.ts"))return {shortCircuit:true,url:canvas};
  if(s==="jazz-tools")return {shortCircuit:true,url:jazz};
  if(s==="@patchboard/jazz-schema")return {shortCircuit:true,url:schema};
  return next(s,c);
}});
const {createVerifiedPageReadPilotHost:make}=await import("./verified-page-read-pilot-host.ts");
const {createPersonalPageReadHttp,PERSONAL_PAGE_READ_PATH:READ,PERSONAL_PAGE_WATCH_PATH:WATCH}=
  await import("./personal-page-http.ts");
const {personalSettingsId}=await import("../personal-page-jazz-storage.ts");
hook.deregister();

const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const resource="http://localhost/isolated/mcp";
const A={grantId:id(1),grantVersion:1,subjectId:"a-subject",clientId:"client-a",resource,
  accountId:id(2),boardId:id(3),layerId:null,pageId:id(4).replaceAll("-",""),
  membershipEpoch:id(5),lifetimeId:id(6),expiresAtMs:Date.now()+60_000,tokenScopes:["page:personalize"]};
const B={...A,grantId:id(7),subjectId:"b-subject",clientId:"client-b",accountId:id(8),membershipEpoch:id(9)};
const req=(path,credential="a")=>new Request("http://localhost"+path,{headers:{authorization:"Fixture "+credential}});
const own=(g)=>({ binding:{ref:g.grantId,subject:g.subjectId,client:g.clientId,resource:g.resource,
  account:g.accountId,board:g.boardId,layerId:g.layerId,page:g.pageId,membershipEpoch:g.membershipEpoch,lifetimeId:g.lifetimeId},
  scopes:["page:personalize"]});
const cred=g=>({grantId:g.grantId,grantVersion:g.grantVersion,subjectId:g.subjectId,clientId:g.clientId,
  resource:g.resource,expiresAtMs:g.expiresAtMs,tokenScopes:g.tokenScopes});
const prefs=(g,version,hide)=>({ id:personalSettingsId(g),accountId:g.accountId,boardId:g.boardId,pageId:g.pageId,
  membershipEpoch:g.membershipEpoch,lifetimeId:g.lifetimeId,version,hideOptionalDescription:hide,
  meetingPlace:hide?"first":"normal" });
function fixture(){
  const f={calls:[],settingsReads:[],detached:[],subscriptions:new Map(),credentials:new Map(),
    original:new Map(),dead:new Set(),outage:false,grants:[A,B]};
  for(const [key,g] of [["a",A],["b",B]]) {
    f.credentials.set("Fixture "+key,cred(g));f.original.set(g.grantId,own(g));
  }
  const page={id:id(4),boardId:A.boardId,kind:"node",deleted:false,version:1,updatedBy:A.accountId,
    payload:{id:A.pageId,graphUid:A.boardId,type:"note",parentId:null,style:{type:"text"},
      label:{markdown:"DIM0 Community Page"},
      content:{markdown:JSON.stringify({blocks:[{blockId:"one",entityId:id(10),fields:["title"]}]})}}};
  const card={...page,id:id(10),payload:{...page.payload,id:id(10),label:{markdown:"Card"}}};
  const rows={boards:[{id:A.boardId,ownerId:id(11),visibility:"private"}],boardDeletionReceipts:[],
    boardMembers:[A,B].map(g=>({id:g.membershipEpoch,userId:g.accountId,boardId:g.boardId,role:"viewer",roleVersion:1})),
    canvasEntities:[page,card],pageConfigLifetimes:[{id:id(12),boardId:A.boardId,configEntityId:id(4),lifetimeId:A.lifetimeId,active:true}],
    pagePersonalSettings:[prefs(A,1,true),prefs(B,3,false)]};
  const db={async serializableTransaction(run){
    const snapshot=structuredClone(rows);
    const select=q=>{
      if(q.name==="pagePersonalSettings") f.settingsReads.push(q.match.id);
      return snapshot[q.name].filter(row=>Object.entries(q.match).every(([k,v])=>row[k]===v));
    };
    const value=await run({one:async q=>select(q)[0]??null,all:async q=>select(q)}); // no mutation API in fixture
    return {value,wait:async()=>{const after=f.after;f.after=undefined;after?.();}};
  }};
  const authority={resource,async verifyPageCredential(r){
    const key=r.headers.get("authorization");f.calls.push(key);
    return f.credentials.get(key)??null;
  },readOriginalPageConsent(ref){if(f.outage)throw Error("fixture unavailable");return f.original.get(ref)??null;},
  isCurrentPageGrant(g){return !f.dead.has(g.grantId)&&f.grants.some(p=>p.grantId===g.grantId&&
    p.grantVersion===g.grantVersion&&p.subjectId===g.subjectId&&p.clientId===g.clientId&&p.resource===g.resource);},
  addressedWatch:{subscribe(addr,observer){
    assert.ok(Object.isFrozen(addr));
    f.subscriptions.set(addr.grantId,{addr,observer});
    return ()=>{f.detached.push(addr.grantId);f.subscriptions.delete(addr.grantId);};
  }}};
  const host=make(db,authority,{enabled:true});assert.ok(host);
  return Object.assign(f,{db,authority,host,handler:createPersonalPageReadHttp(host,{enabled:true}),rows});
}
const event=version=>`event: page-version\ndata: {"version":${version}}\n\n`;
async function next(reader){
  const r=await reader.read();assert.equal(r.done,false);
  return new TextDecoder().decode(r.value);
}

test("default off and no Board fallback; unknown and broadened credential scopes are rejected",async()=>{
  const f=fixture();assert.equal(make(f.db,f.authority),undefined);
  assert.equal(await f.handler(req("/patchboard-private/api/boards")),undefined);
  assert.equal((await f.handler(req(READ+"?page=not-authority")))?.status,404);
  assert.equal(f.calls.length,0);
  for(const tokenScopes of [["board:read"],["page:personalize","board:write"],["page:personalize","offline_access"]]){
    f.credentials.set("Fixture other",{...cred(A),tokenScopes});
    assert.equal((await f.handler(req(READ,"other")))?.status,404);
  }
  assert.equal((await f.handler(req(READ,"unknown")))?.status,404);
  assert.deepEqual(f.settingsReads,[]);
});

test("A and B read their own exact personal settings through actual provider and canonical Jazz reader",async()=>{
  const f=fixture();
  const a=await f.handler(req(READ)), b=await f.handler(req(READ,"b"));
  assert.equal(a.status,200);assert.equal(b.status,200);
  assert.deepEqual(await a.json(),{membershipEpoch:A.membershipEpoch,version:1,
    rules:{hideOptionalDescription:true,meetingPlace:"first"}});
  assert.deepEqual(await b.json(),{membershipEpoch:B.membershipEpoch,version:3,
    rules:{hideOptionalDescription:false,meetingPlace:"normal"}});
  assert.deepEqual(f.settingsReads,[personalSettingsId(A),personalSettingsId(B)]);
});

test("trusted original selection wins; changed credential identity, rejoin and recreated lifetime fail closed",async()=>{
  const f=fixture();
  f.credentials.set("Fixture other",{...cred(A),accountId:B.accountId,pageId:id(13)});
  assert.equal((await f.handler(req(READ,"other")))?.status,200); // extra claims never select a Page
  assert.deepEqual(f.settingsReads,[personalSettingsId(A)]);
  for(const altered of [{subjectId:B.subjectId},{clientId:B.clientId},{grantVersion:2},{resource:"http://other.invalid/mcp"}]){
    f.credentials.set("Fixture other",{...cred(A),...altered});
    assert.equal((await f.handler(req(READ,"other")))?.status,404);
  }
  f.rows.boardMembers[0].role="editor";f.rows.boardMembers[0].roleVersion=2;
  const retained=await f.handler(req(READ));assert.equal(retained.status,200);assert.equal((await retained.json()).version,1);
  f.rows.boardMembers[0].id=id(14);
  assert.equal((await f.handler(req(READ)))?.status,404);
  f.rows.boardMembers[0].id=A.membershipEpoch;
  f.rows.pageConfigLifetimes[0].lifetimeId=id(15);
  assert.equal((await f.handler(req(READ)))?.status,404);
});

test("a grant that becomes revoked after the first Jazz read cannot emit a snapshot",async()=>{
  const f=fixture();
  f.after=()=>f.dead.add(A.grantId);
  const a=await f.handler(req(READ));
  assert.equal(a.status,404);assert.equal(await a.text(),"");
  assert.equal((await f.handler(req(READ,"b"))).status,200);
});

test("addressed Watch never uses B's hints or terminal as A authority", {timeout:3000}, async()=>{
  const f=fixture();
  const ar=(await f.handler(req(WATCH))).body.getReader();
  const br=(await f.handler(req(WATCH,"b"))).body.getReader();
  assert.equal(await next(ar),event(1));assert.equal(await next(br),event(3));
  const a=f.subscriptions.get(A.grantId), b=f.subscriptions.get(B.grantId);
  assert.equal(a.addr.lifetimeId,A.lifetimeId);assert.equal(b.addr.membershipEpoch,B.membershipEpoch);
  const readsForB=()=>f.settingsReads.filter(id=>id===personalSettingsId(B)).length;
  const old=readsForB();
  f.rows.pagePersonalSettings[0].version=2;
  const outA=next(ar),outB=next(br);
  b.observer.change(a.addr);a.observer.change(a.addr);
  assert.equal(await outA,event(2));assert.equal(readsForB(),old);
  f.dead.add(A.grantId);
  b.observer.terminal(a.addr);a.observer.change(a.addr);
  assert.equal((await ar.read()).done,true);assert.deepEqual(f.detached,[A.grantId]);
  f.rows.pagePersonalSettings[1].version=4;b.observer.change(b.addr);assert.equal(await outB,event(4));
  await br.cancel();assert.deepEqual(f.detached,[A.grantId,B.grantId]);
});

test("changed or unavailable original authority withholds new reads and addressed output", {timeout:3000}, async()=>{
  const f=fixture();
  const ar=(await f.handler(req(WATCH))).body.getReader();assert.equal(await next(ar),event(1));
  const a=f.subscriptions.get(A.grantId);
  f.original.set(A.grantId,{...own(A),binding:{...own(A).binding,lifetimeId:id(16)}});
  a.observer.change(a.addr);assert.equal((await ar.read()).done,true);
  f.outage=true;assert.equal((await f.handler(req(READ,"b")))?.status,404);
});

test("synchronous terminal during addressed attachment detaches exactly once without a live Watch",async()=>{
  const f=fixture();
  let detached=0;
  const host=make(f.db,{...f.authority,addressedWatch:{
    subscribe(address,observer){observer.terminal(address);return ()=>{detached++;};},
  }},{enabled:true});
  const response=await createPersonalPageReadHttp(host,{enabled:true})(req(WATCH));
  assert.equal(response.status,404);assert.equal(await response.text(),"");assert.equal(detached,1);
});

// Synthetic verified credentials, two grants for the SAME logical private
// context. Browser first-party credential exchange is not implemented here.
test("same private settings row, separate grants: addressed delivery and independent retirement", {timeout:3000}, async()=>{
  const f=fixture(), other={...A,grantId:id(20),clientId:"browser-fixture-client"};
  f.grants.push(other);f.credentials.set("Fixture other",cred(other));f.original.set(other.grantId,own(other));
  assert.equal(personalSettingsId(other),personalSettingsId(A));
  assert.notEqual(personalSettingsId(other),personalSettingsId(B));
  const ar=(await f.handler(req(WATCH))).body.getReader();
  const or=(await f.handler(req(WATCH,"other"))).body.getReader();
  const br=(await f.handler(req(WATCH,"b"))).body.getReader();
  try {
    assert.equal(await next(ar),event(1));assert.equal(await next(or),event(1));assert.equal(await next(br),event(3));
    const a=f.subscriptions.get(A.grantId),o=f.subscriptions.get(other.grantId),b=f.subscriptions.get(B.grantId);
    assert.notEqual(a.addr.grantId,o.addr.grantId);
    const before=f.settingsReads.length;
    f.rows.pagePersonalSettings[0].version=2;
    const outA=next(ar),outO=next(or),outB=next(br);
    // Negative routing control: an event addressed to the MCP grant alone
    // must not be interpreted by another independently authorized watch.
    o.observer.change(a.addr);b.observer.change(a.addr);
    a.observer.change(a.addr);
    assert.equal(await outA,event(2));
    assert.deepEqual(f.settingsReads.slice(before),[personalSettingsId(A)]);
    // The production publisher must fan out by trusted private row identity
    // and re-address the hint to each currently admitted watch, never reuse A.
    o.observer.change(o.addr);assert.equal(await outO,event(2));
    assert.deepEqual(f.settingsReads.slice(before),[personalSettingsId(A),personalSettingsId(other)]);
    f.dead.add(A.grantId);
    o.observer.terminal(a.addr);b.observer.terminal(a.addr);a.observer.terminal(a.addr);
    assert.equal((await ar.read()).done,true);assert.deepEqual(f.detached,[A.grantId]);
    assert.equal((await f.handler(req(READ))).status,404);
    const retained=await f.handler(req(READ,"other"));assert.equal(retained.status,200);assert.equal((await retained.json()).version,2);
    f.rows.pagePersonalSettings[0].version=3;
    const nextO=next(or);o.observer.change(o.addr);assert.equal(await nextO,event(3));
    f.rows.pagePersonalSettings[1].version=4;b.observer.change(b.addr);assert.equal(await outB,event(4));
  } finally {await Promise.all([ar.cancel(),or.cancel(),br.cancel()]);}
});
