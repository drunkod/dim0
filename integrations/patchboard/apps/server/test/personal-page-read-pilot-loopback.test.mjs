/**
 * Disposable Page Read/Watch pilot, not a launch target. Run only with node --test.
 * The only listener is an ephemeral loopback socket. No real credentials or OAuth.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { DatabaseSync } from "node:sqlite";

const asModule=s=>"data:text/javascript,"+encodeURIComponent(s);
const source=readFileSync(new URL("../src/canvas-entity-service.ts",import.meta.url),"utf8");
const limits=readFileSync(new URL("../../../packages/jazz-schema/canvas-folder-limits.json",import.meta.url),"utf8");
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
const {createVerifiedPageReadPilotHost}=await import("../src/community-view/verified-page-read-pilot-host.ts");
const {createPrivateDemoPersonalPageEntry}=await import("../src/community-view/private-demo-page-entry.ts");
const {PERSONAL_PAGE_READ_PATH:READ,PERSONAL_PAGE_WATCH_PATH:WATCH}=await import("../src/community-view/personal-page-http.ts");
const {personalSettingsId}=await import("../src/personal-page-jazz-storage.ts");
const {installGrantAdmissionLedger}=await import("../src/account-adapters/grant-admission.ts");
const {createPersonalDisconnectConsumer}=await import("../src/account-adapters/personal-disconnect-control.ts");
const {disconnectAfterMcpWritesDrain}=await import("../src/account-adapters/grant-write-drain.ts");
hook.deregister();

const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const event=version=>`event: page-version\ndata: {"version":${version}}`;
const fixtureHeader=k=>({authorization:"Fixture-only "+k});
function upstreamView(g,version,hide){
  return {id:personalSettingsId(g),accountId:g.accountId,boardId:g.boardId,pageId:g.pageId,
    membershipEpoch:g.membershipEpoch,lifetimeId:g.lifetimeId,version,hideOptionalDescription:hide,
    meetingPlace:hide?"first":"normal"};
}
function syntheticJazz(a,b){
  const page={id:uid(4),boardId:a.boardId,kind:"node",deleted:false,version:1,updatedBy:a.accountId,
    payload:{id:a.pageId,graphUid:a.boardId,type:"note",parentId:null,style:{type:"text"},
      label:{markdown:"DIM0 Community Page"},
      content:{markdown:JSON.stringify({blocks:[{blockId:"one",entityId:uid(10),fields:["title"]}]})}}};
  const card={...page,id:uid(10),payload:{...page.payload,id:uid(10),label:{markdown:"Card"}}};
  const rows={boards:[{id:a.boardId,ownerId:uid(11),visibility:"private"}],boardDeletionReceipts:[],
    boardMembers:[a,b].map(g=>({id:g.membershipEpoch,userId:g.accountId,boardId:g.boardId,role:"viewer",roleVersion:1})),
    canvasEntities:[page,card],pageConfigLifetimes:[{id:uid(12),boardId:a.boardId,configEntityId:uid(4),lifetimeId:a.lifetimeId,active:true}],
    pagePersonalSettings:[upstreamView(a,4,true),upstreamView(b,9,false)]};
  const db={async serializableTransaction(run){
    const snapshot=structuredClone(rows);
    const select=q=>snapshot[q.name].filter(row=>Object.entries(q.match).every(([k,v])=>row[k]===v));
    const value=await run({one:async q=>select(q)[0]??null,all:async q=>select(q)}); // read-only double
    return {value,wait:async()=>{}};
  }};
  return {db,rows,advance(g){rows.pagePersonalSettings.find(r=>r.accountId===g.accountId).version++;}};
}

function readStream(response) {
  const reader=response.body.getReader(), decoder=new TextDecoder();
  let buffer="";
  return {async event(){
    while(!buffer.includes("\n\n")){
      const {done,value}=await reader.read();
      if(done){assert.equal(buffer,"");return null;}
      buffer+=decoder.decode(value,{stream:true});
    }
    const split=buffer.indexOf("\n\n"), text=buffer.slice(0,split);buffer=buffer.slice(split+2);
    return text;
  },close:()=>reader.cancel()};
}

test("disposable same-origin pilot: A/B first versions, transport reload and committed A Disconnect", {timeout:8000}, async t=>{
  // Same synchronous claim/fallthrough; not the production private-demo startup.
  const sourceEntry=readFileSync(new URL("../src/private-demo.ts",import.meta.url),"utf8");
  assert.match(sourceEntry,/enabled: false/);
  assert.match(sourceEntry,/return personalPageEntry\?\.\(request, response\) \|\|\s*handlePrivateCanvasStream/);
  const sql=new DatabaseSync(":memory:");
  sql.exec(`CREATE TABLE patchboard_oauth_grant (
    id TEXT PRIMARY KEY, user_id TEXT, client_id TEXT, board_id TEXT, revoked_at_ms INTEGER)`);
  installGrantAdmissionLedger(sql);
  const shutdown=new AbortController();
  let entry;
  let boardDispatches=0;
  const server=createServer((req,res)=>{
    if(entry?.(req,res))return;
    if(req.url==="/patchboard-private/api/boards" && req.method==="GET"){
      boardDispatches++;res.writeHead(204);res.end();return;
    }
    res.writeHead(404);res.end();
  });
  const ready=once(server,"listening");
  server.listen(0,"127.0.0.1");
  t.after(async()=>{
    shutdown.abort();server.closeAllConnections();
    if(server.listening)await new Promise((resolve,reject)=>server.close(err=>err?reject(err):resolve()));
    sql.close();
  });
  await ready;
  const address=server.address();assert.ok(address&&typeof address==="object"&&address.address==="127.0.0.1");
  const origin=`http://127.0.0.1:${address.port}`,resource=origin+"/patchboard-private-mcp";
  const a={grantId:uid(1),grantVersion:1,subjectId:"fixture-subject-a",clientId:"fixture-client-a",resource,
    accountId:uid(2),boardId:uid(3),layerId:null,pageId:uid(4).replaceAll("-",""),
    membershipEpoch:uid(5),lifetimeId:uid(6),expiresAtMs:Date.now()+60_000,tokenScopes:["page:personalize"]};
  const b={...a,grantId:uid(7),subjectId:"fixture-subject-b",clientId:"fixture-client-b",accountId:uid(8),membershipEpoch:uid(9)};
  const original=new Map([a,b].map(g=>[g.grantId,{binding:{ref:g.grantId,subject:g.subjectId,client:g.clientId,resource,
    account:g.accountId,board:g.boardId,page:g.pageId,layerId:g.layerId,membershipEpoch:g.membershipEpoch,lifetimeId:g.lifetimeId},
    scopes:["page:personalize"]}]));
  for(const g of [a,b])sql.prepare("INSERT INTO patchboard_oauth_grant VALUES(?,?,?,?,NULL,?)").run(
    g.grantId,g.subjectId,g.clientId,g.boardId,g.grantVersion);
  const jazzDouble=syntheticJazz(a,b);
  const disconnectPort=createPersonalDisconnectConsumer(sql);
  const outgoing=new Map(), drops=new Map(), waiters=[];
  const counts=g=>drops.get(g.grantId)??0;
  const waitDetached=(g,n)=>counts(g)>=n ? Promise.resolve() :
    new Promise(resolve=>waiters.push({grantId:g.grantId,n,resolve}));
  const authority={resource,async verifyPageCredential(r){
    const marker=r.headers.get("authorization");
    const g=marker==="Fixture-only a"?a:marker==="Fixture-only b"?b:null;
    if(!g)return null;
    const {grantId,grantVersion,subjectId,clientId,expiresAtMs,tokenScopes}=g;
    return {grantId,grantVersion,subjectId,clientId,resource,expiresAtMs,tokenScopes};
  },readOriginalPageConsent:ref=>original.get(ref)??null,isCurrentPageGrant(g){
    if(sql.isTransaction||g.resource!==resource)return false;
    return !!sql.prepare(`SELECT 1 FROM patchboard_oauth_grant
      WHERE id=? AND user_id=? AND client_id=? AND board_id=? AND grant_version=? AND revoked_at_ms IS NULL
      AND id NOT IN (SELECT grant_id FROM patchboard_grant_disconnect_pending)`)
      .get(g.grantId,g.subjectId,g.clientId,g.boardId,g.grantVersion);
  },addressedWatch:{subscribe(addr,observer){
    assert.ok(!outgoing.has(addr.grantId),"same viewer must first detach on reload");
    outgoing.set(addr.grantId,{addr,observer});
    let terminal=false;
    const detach=disconnectPort.bindVerified({id:addr.grantId,userId:addr.subjectId,clientId:addr.clientId,
      boardId:addr.boardId,grantVersion:addr.grantVersion},{
      terminal(){terminal=true;observer.terminal(addr);return true;},
      eof(){if(!terminal)observer.terminal(addr);},
    });
    return ()=>{
      detach.dispose();outgoing.delete(addr.grantId);
      const n=(drops.get(addr.grantId)??0)+1;drops.set(addr.grantId,n);
      for(const wait of waiters)if(wait.grantId===addr.grantId&&n>=wait.n)wait.resolve();
    };
  }}};
  const host=createVerifiedPageReadPilotHost(jazzDouble.db,authority,{enabled:true});assert.ok(host);
  entry=createPrivateDemoPersonalPageEntry({publicOrigin:origin,shutdown:shutdown.signal,enabled:true,
    verifiedHost:host,verifyOuterOrigin:(req,expected)=>req.headers.host===new URL(expected).host});assert.ok(entry);

  const get=(path,key,opts={})=>fetch(origin+path,{...opts,headers:key?fixtureHeader(key):{}});
  async function open(key){
    const abort=new AbortController();
    const res=await get(WATCH,key,{signal:abort.signal});
    assert.equal(res.status,200);assert.equal(res.headers.get("content-type"),"text/event-stream; charset=utf-8");
    return {...readStream(res),abort};
  }
  assert.equal((await get("/patchboard-private/api/boards")).status,204);
  assert.equal((await get(READ)).status,404);
  const snapA=await (await get(READ,"a")).json(), snapB=await (await get(READ,"b")).json();
  assert.deepEqual(snapA,{membershipEpoch:a.membershipEpoch,version:4,rules:{hideOptionalDescription:true,meetingPlace:"first"}});
  assert.deepEqual(snapB,{membershipEpoch:b.membershipEpoch,version:9,rules:{hideOptionalDescription:false,meetingPlace:"normal"}});
  const firstA=await open("a"), watchB=await open("b");
  assert.deepEqual(await Promise.all([firstA.event(),watchB.event()]),[event(4),event(9)]);
  t.diagnostic("first SSE versions: A=4, B=9; private Read snapshots distinct");

  firstA.abort.abort();await waitDetached(a,1);
  assert.equal(sql.prepare("SELECT revoked_at_ms FROM patchboard_oauth_grant WHERE id=?").get(a.grantId).revoked_at_ms,null);
  assert.deepEqual(await (await get(READ,"a")).json(),snapA);
  const reloadedA=await open("a");assert.equal(await reloadedA.event(),event(4));
  jazzDouble.advance(a);const nextA=outgoing.get(a.grantId);nextA.observer.change(nextA.addr);
  assert.equal(await reloadedA.event(),event(5));
  t.diagnostic("HTTP reload: ordinary transport abort did not revoke A; A reopened at v4, received addressed v5");

  const receipt=await disconnectAfterMcpWritesDrain(sql,a.subjectId,{grantId:a.grantId,clientId:a.clientId,
    expectedVersion:a.grantVersion,requestId:"fixture-disconnect"},{committedDisconnect:disconnectPort});
  assert.equal(receipt.id,a.grantId);assert.equal(receipt.committedVersion,2);
  assert.equal(await reloadedA.event(),null);await waitDetached(a,2);
  assert.ok(outgoing.has(b.grantId));assert.equal(counts(b),0);
  assert.equal((await get(READ,"a")).status,404);assert.equal((await get(WATCH,"a")).status,404);
  jazzDouble.advance(b);const nextB=outgoing.get(b.grantId);nextB.observer.change(nextB.addr);
  assert.equal(await watchB.event(),event(10));
  assert.deepEqual(await (await get(READ,"b")).json(),{...snapB,version:10});
  assert.equal((await get("/patchboard-private/api/boards")).status,204);
  assert.equal(boardDispatches,2);
  await watchB.close();await waitDetached(b,1);
  t.diagnostic("committed SQLite Disconnect closed only A, denied new A GET/Watch; B continued to v10; Board dispatch unchanged");
});
