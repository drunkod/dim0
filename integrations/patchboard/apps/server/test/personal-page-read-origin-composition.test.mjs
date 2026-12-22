/** Temporary loopback only. Supplies synthetic verified provider evidence, not
 * a token, provider configuration, production mount, or fallback credential. */
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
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
const jazzModule=asModule("export class PersistedWriteRejectedError extends Error {}");
const hook=registerHooks({resolve(s,c,next){
  if(s.endsWith("/canvas-entity-service.ts"))return {shortCircuit:true,url:canvas};
  if(s==="jazz-tools")return {shortCircuit:true,url:jazzModule};
  if(s==="@patchboard/jazz-schema")return {shortCircuit:true,url:schema};
  return next(s,c);
}});
const {createPageReadBearerHost:compose}=await import("../src/private-auth/page-read-bearer-host.ts");
const {createPrivateDemoPersonalPageEntry}=await import("../src/community-view/private-demo-page-entry.ts");
const {PERSONAL_PAGE_READ_PATH:READ,PERSONAL_PAGE_WATCH_PATH:WATCH}=await import("../src/community-view/personal-page-http.ts");
const {personalSettingsId}=await import("../src/personal-page-jazz-storage.ts");
const {installGrantAdmissionLedger}=await import("../src/account-adapters/grant-admission.ts");
const {installPageConsentAdapter}=await import("../src/private-auth/page-oauth-consent-adapter.ts");
const sidecar=new URL("../src/private-auth/page-oauth-grant-origin.ts",import.meta.url);
const hasSidecar=existsSync(sidecar);
const originApi=hasSidecar ? await import(sidecar.href) : null;
const activation=new URL("../src/private-auth/page-oauth-grant-activation.ts",import.meta.url);
const activationApi=existsSync(activation) ? await import(activation.href) : null;
const {readVerifiedPersonalPageBinding}=await import("../src/community-view/personal-page-binding.ts");
const {app}=await import("@patchboard/jazz-schema");
hook.deregister();

const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const SCOPE="page:personalize";
const auth={authorization:"Fixture sealed evidence"};
function syntheticJazz(binding){
  const g={accountId:binding.account,boardId:binding.board,pageId:binding.page,
    membershipEpoch:binding.membershipEpoch,lifetimeId:binding.lifetimeId};
  const page={id:uid(4),boardId:g.boardId,kind:"node",deleted:false,version:1,updatedBy:g.accountId,
    payload:{id:g.pageId,graphUid:g.boardId,type:"note",parentId:null,style:{type:"text"},
      label:{markdown:"DIM0 Community Page"},
      content:{markdown:JSON.stringify({blocks:[{blockId:"one",entityId:uid(10),fields:["title"]}]})}}};
  const card={...page,id:uid(10),payload:{...page.payload,id:uid(10),label:{markdown:"Card"}}};
  const rows={boards:[{id:g.boardId,ownerId:uid(11),visibility:"private"}],boardDeletionReceipts:[],
    boardMembers:[{id:g.membershipEpoch,userId:g.accountId,boardId:g.boardId,role:"viewer",roleVersion:1}],
    canvasEntities:[page,card],pageConfigLifetimes:[{id:uid(12),boardId:g.boardId,configEntityId:uid(4),lifetimeId:g.lifetimeId,active:true}],
    pagePersonalSettings:[{id:personalSettingsId(g),...g,version:1,hideOptionalDescription:true,meetingPlace:"first"}]};
  const f={jazzReads:0,after:undefined};
  const db={async serializableTransaction(run){
    f.jazzReads++;
    const snapshot=structuredClone(rows);
    const select=q=>snapshot[q.name].filter(row=>Object.entries(q.match).every(([k,v])=>row[k]===v));
    const value=await run({one:async q=>select(q)[0]??null,all:async q=>select(q)});
    return {value,wait:async()=>{const after=f.after;f.after=undefined;after?.();}};
  }};
  return Object.assign(f,{db,rows});
}

test("fresh sidecar Origin alone grants nothing; committed exact grant activates read and fences late output",
  { timeout:8000, skip:hasSidecar && activationApi ? false : "requires exact Page sidecar and activation patches" }, async t=>{
  assert.ok(originApi && activationApi);
  const ledger=new DatabaseSync(":memory:");
  ledger.exec(`CREATE TABLE session(id TEXT PRIMARY KEY,userId TEXT,createdAt TEXT,expiresAt TEXT);
    CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,user_id TEXT,client_id TEXT,board_id TEXT,created_at_ms INTEGER NOT NULL,revoked_at_ms INTEGER);
    CREATE TABLE oauthConsent(referenceId TEXT,userId TEXT,clientId TEXT,scopes TEXT,resources TEXT)`);
  installGrantAdmissionLedger(ledger);
  installPageConsentAdapter(ledger);
  originApi.installPageGrantOriginSidecar(ledger);
  const shutdown=new AbortController();
  let entry;
  let boardCalls=0;
  const server=createServer((req,res)=>{
    if(entry?.(req,res))return;
    if(req.url==="/patchboard-private/api/boards"){boardCalls++;res.writeHead(204);res.end();return;}
    res.writeHead(404);res.end();
  });
  const ready=once(server,"listening");server.listen(0,"127.0.0.1");
  t.after(async()=>{
    shutdown.abort();server.closeAllConnections();
    if(server.listening)await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
    ledger.close();
  });
  await ready;
  const addr=server.address();assert.ok(addr&&typeof addr==="object"&&addr.address==="127.0.0.1");
  const origin=`http://127.0.0.1:${addr.port}`, resource=origin+"/patchboard-private-mcp";
  const binding={ref:uid(1),subject:"fixture-page-subject",client:"fixture-page-client",resource,
    account:uid(2),board:uid(3),layerId:null,page:uid(4).replaceAll("-",""),membershipEpoch:uid(5),lifetimeId:uid(6)};
  const now=Date.now(), sessionId="fixture-session", stamp=now-1000, expiry=now+120_000;
  ledger.prepare("INSERT INTO session VALUES(?,?,?,?)").run(
    sessionId,binding.subject,new Date(stamp).toISOString(),new Date(expiry).toISOString());
  ledger.prepare("INSERT INTO oauthConsent VALUES(?,?,?,?,?)").run(
    binding.ref,binding.subject,binding.client,JSON.stringify([SCOPE]),JSON.stringify([resource]));
  const approved=originApi.createPageGrantOriginSidecar(ledger,resource,{enabled:true,provider:{
    verifiedFreshApproval:()=>({phase:"fresh-confirmed-authorization-code",flowId:"fixture-flow",
      binding,scopes:[SCOPE],sessionId,sessionCreatedAtMs:stamp,flowExpiresAtMs:expiry,grantExpiresAtMs:expiry}),
  }});
  assert.ok(approved && approved.persistFreshApproval());
  assert.equal(approved.readOriginalPageConsent(binding.ref),null);
  const jazz=syntheticJazz(binding);
  let stream, detach=0;
  const verifyResource=async (req,verified,config)=>{
    assert.deepEqual(config,{resource,requiredScopes:[SCOPE]});
    assert.ok([origin+READ,origin+WATCH].includes(req.url));
    if(req.headers.get("authorization")!==auth.authorization)return new Response(null,{status:401});
    return verified(req,{aud:resource,scope:SCOPE,sub:binding.subject,client_id:binding.client,
      sid:sessionId,exp:Math.floor(expiry/1000),patchboard_grant_id:binding.ref});
  };
  assert.equal(compose({jazz:jazz.db,ledger,resource,verifyResource,verifiedOrigin:approved}),undefined);
  const host=compose({jazz:jazz.db,ledger,resource,verifyResource,verifiedOrigin:approved,enabled:true,
    addressedWatch:{subscribe(addr,observer){stream={addr,observer};return ()=>{detach++;};}}});
  assert.ok(host);
  entry=createPrivateDemoPersonalPageEntry({publicOrigin:origin,shutdown:shutdown.signal,enabled:true,verifiedHost:host,
    verifyOuterOrigin:(req,expected)=>req.headers.host===new URL(expected).host});
  assert.ok(entry);
  const get=(path,headers=auth)=>fetch(origin+path,{headers});
  const board=await get("/patchboard-private/api/boards");
  assert.equal(board.status,204);assert.equal(boardCalls,1);
  assert.equal((await get(READ)).status,404);assert.equal(jazz.jazzReads,0);
  ledger.exec("BEGIN IMMEDIATE");
  try {
    // Negative control only: deliberately uncommitted fixture state is never authority.
    ledger.prepare(`INSERT INTO patchboard_oauth_grant
      (id,user_id,client_id,board_id,created_at_ms,grant_version,revoked_at_ms) VALUES(?,?,?,?,?,1,NULL)`)
      .run(binding.ref,binding.subject,binding.client,binding.board,now);
    assert.equal((await get(READ)).status,404);assert.equal(jazz.jazzReads,0);
  } finally { ledger.exec("ROLLBACK"); }
  assert.equal(approved.readOriginalPageConsent(binding.ref),null);
  const activate=activationApi.createPageGrantActivation(ledger,resource,{enabled:true,authority:{
    // This is a standalone provider-confirmed context double, not a code, token or mint.
    verifiedInitialCode:()=>({phase:"verified-normalized-initial-code",family:"page",grantType:"authorization_code",
      ref:binding.ref,subject:binding.subject,client:binding.client,sessionId,
      authorizedScopes:[SCOPE],effectiveScopes:[SCOPE],authorizedResources:[resource],effectiveResources:[resource],
      providerWillMintRefresh:false}),
    async readLiveBinding(original){
      const read=await jazz.db.serializableTransaction(async tx=>{
        const current=await readVerifiedPersonalPageBinding(tx,{
          accountId:original.account,boardId:original.board,layerId:original.layerId,pageId:original.page,
          expectedLifetimeId:original.lifetimeId,
        });
        const member=await tx.one(app.boardMembers.where({
          id:original.membershipEpoch, boardId:current.boardId, userId:current.accountId,
        }));
        if (!member || !["viewer","editor"].includes(member.role)) return null;
        return {...original,account:current.accountId,board:current.boardId,layerId:current.layerId,
          page:current.pageId,lifetimeId:current.lifetimeId,membershipEpoch:member.id};
      });
      await read.wait();
      return read.value;
    },
  }});
  assert.ok(activate);
  const active=await activate(); // only real activation writes the committed fixture grant
  assert.ok(active);assert.equal(active.grantId,binding.ref);assert.equal(active.grantVersion,1);
  assert.ok(approved.readOriginalPageConsent(binding.ref));
  assert.equal((await get(READ,{})).status,404);
  const good=await get(READ);assert.equal(good.status,200);
  assert.deepEqual(await good.json(),{membershipEpoch:binding.membershipEpoch,version:1,
    rules:{hideOptionalDescription:true,meetingPlace:"first"}});
  const watch=await get(WATCH);assert.equal(watch.status,200);
  const reader=watch.body.getReader();
  let firstEvent="";
  const decode=new TextDecoder();
  while(!firstEvent.endsWith("\n\n")){
    const r=await reader.read();assert.equal(r.done,false);firstEvent+=decode.decode(r.value,{stream:true});
  }
  assert.equal(firstEvent,'event: page-version\ndata: {"version":1}\n\n');
  assert.equal(stream.addr.grantVersion,1);
  jazz.after=()=>ledger.prepare("UPDATE patchboard_oauth_grant SET grant_version=2 WHERE id=?").run(binding.ref);
  const raced=await get(READ);
  assert.equal(raced.status,404);assert.equal(await raced.text(),"");
  stream.observer.change(stream.addr);assert.equal((await reader.read()).done,true);assert.equal(detach,1);
  ledger.prepare("UPDATE patchboard_oauth_grant SET revoked_at_ms=? WHERE id=?").run(Date.now(),binding.ref);
  assert.equal((await get(READ)).status,404);assert.equal((await get(WATCH)).status,404);
  t.diagnostic("fresh Origin, missing/uncommitted ledger grant: 404; actual fixture activation v1: Read 200 + SSE v1");
  t.diagnostic("version bumped during Jazz Read: no response data; old Watch EOF; revoked row denied; Board unchanged");
});
