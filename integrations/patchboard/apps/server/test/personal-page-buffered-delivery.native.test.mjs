import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import {
  installGrantAdmissionLedger, revokeVerifiedSubjectGrant,
} from "../src/account-adapters/grant-admission.ts";
import {
  createPersonalPageReadHttp, PERSONAL_PAGE_READ_PATH as READ,
} from "../src/community-view/personal-page-http.ts";
import { createPrivateDemoPersonalPageEntry } from "../src/community-view/private-demo-page-entry.ts";

const uuid=n=>"00000000-0000-4000-8000-"+n.toString(16).padStart(12,"0");
const pause=()=>{
  let fire;
  const wait=new Promise(resolve=>{fire=resolve;});
  return {wait,fire};
};
const grantKeys=["grantId","grantVersion","subjectId","clientId","resource","accountId","boardId","pageId",
  "layerId","membershipEpoch","lifetimeId","expiresAtMs"];
const same=(left,right)=>grantKeys.every(key=>left[key]===right[key])&&
  JSON.stringify(left.tokenScopes)===JSON.stringify(right.tokenScopes);

function authority(sql,origin){
  const resource=origin+"/fixture-mcp", boardId=uuid(10), pageId=uuid(11).replaceAll("-","");
  const each=(label,n)=>({grantId:uuid(n),grantVersion:1,subjectId:"synthetic-viewer-"+label,
    clientId:"synthetic-client-"+label,resource,accountId:uuid(n+10),boardId,pageId,layerId:null,
    membershipEpoch:uuid(n+20),lifetimeId:uuid(99),expiresAtMs:Date.now()+60_000,tokenScopes:["page:personalize"]});
  const a=each("a",1),b=each("b",2);
  const aPayload={membershipEpoch:a.membershipEpoch,version:4,rules:{hideOptionalDescription:true,meetingPlace:"first"}};
  const bPayload={membershipEpoch:b.membershipEpoch,version:9,rules:{hideOptionalDescription:false,meetingPlace:"normal"}};
  const bindings=new Map([[a.grantId,a],[b.grantId,b]]);
  const approvals=[];
  let unavailable=false;
  sql.exec("CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,client_id TEXT NOT NULL,board_id TEXT NOT NULL,created_at_ms INTEGER NOT NULL,revoked_at_ms INTEGER)");
  installGrantAdmissionLedger(sql);
  for(const g of [a,b])sql.prepare(`INSERT INTO patchboard_oauth_grant
    (id,user_id,client_id,board_id,created_at_ms,revoked_at_ms,grant_version) VALUES(?,?,?,?,?,NULL,1)`)
    .run(g.grantId,g.subjectId,g.clientId,g.boardId,Date.now());
  const host={resource,async authorize(r){
    const value=r.headers.get("authorization");
    if(value==="Fixture A")return bindings.get(a.grantId);
    if(value==="Fixture B")return bindings.get(b.grantId);
    return null;
  },isLiveGrant(g,scope){
    if(unavailable)throw Error("synthetic authority unavailable");
    approvals.push(g);
    assert.ok(Object.isFrozen(g)&&Object.isFrozen(g.tokenScopes));
    const exact=bindings.get(g.grantId);
    if(scope!=="page:personalize"||!exact||!same(g,exact)||sql.isTransaction)return false;
    return !!sql.prepare(`SELECT 1 FROM patchboard_oauth_grant WHERE id=? AND user_id=? AND client_id=? AND board_id=?
      AND grant_version=? AND revoked_at_ms IS NULL`).get(g.grantId,g.subjectId,g.clientId,g.boardId,g.grantVersion);
  },provider:{async read(grant,reply){return reply(grant.grantId===a.grantId?aPayload:bPayload);}}};
  return {a,b,aPayload,bPayload,host,approvals,unavailable:()=>{unavailable=true;}};
}

test("Node Read suppresses a fully buffered Page snapshot after an ordinary committed OAuth revoke", {timeout:8000}, async t=>{
  const sql=new DatabaseSync(":memory:");
  let entry;
  const server=createServer((req,res)=>{
    if(entry?.(req,res))return;
    res.writeHead(404).end();
  });
  const ready=once(server,"listening");
  server.listen(0,"127.0.0.1");
  await ready;
  t.after(async()=>{
    await new Promise((ok,fail)=>{
      server.close(error=>error?fail(error):ok());server.closeAllConnections();
    });
    sql.close();
  });
  const origin=`http://127.0.0.1:${server.address().port}`;
  const f=authority(sql,origin);
  entry=createPrivateDemoPersonalPageEntry({publicOrigin:origin,enabled:true,verifiedHost:f.host,
    verifyOuterOrigin:(req,expected)=>req.headers.host===new URL(expected).host});
  assert.ok(entry);
  const original=Response.json, bufferedFirstChunk=pause(), completeBody=pause();
  const encode=new TextEncoder();
  t.mock.method(Response,"json",(snapshot,options)=>{
    if(snapshot.membershipEpoch!==f.a.membershipEpoch)return original.call(Response,snapshot,options);
    const bytes=encode.encode(JSON.stringify(snapshot));
    const headers=new Headers(options.headers);
    headers.set("content-type","application/json");
    let next=0;
    // Legitimate slow body on the already admitted Read in this fixture only.
    // The second pull happens only after the Node bounded reader took byte 1.
    const body=new ReadableStream({async pull(controller){
      if(next++===0){controller.enqueue(bytes.slice(0,1));return;}
      bufferedFirstChunk.fire();
      await completeBody.wait;
      controller.enqueue(bytes.slice(1));controller.close();
    }},{highWaterMark:0});
    return new Response(body,{...options,headers});
  });

  const pending=fetch(origin+READ,{headers:{authorization:"Fixture A"}});
  try {
    await bufferedFirstChunk.wait;
    const before=f.approvals.length;
    const receipt=revokeVerifiedSubjectGrant(sql,f.a.subjectId,{
      grantId:f.a.grantId,clientId:f.a.clientId,expectedVersion:f.a.grantVersion,requestId:"ordinary-fixture-disconnect"});
    assert.equal(receipt.id,f.a.grantId);
    assert.equal(receipt.committedVersion,2);
    assert.equal(sql.isTransaction,false);
    completeBody.fire();
    const response=await pending;
    assert.equal(response.status,404);
    assert.equal(response.headers.get("cache-control"),"no-store");
    assert.equal(response.headers.get("content-type"),null);
    assert.equal(await response.text(),""); // no prefix, diagnostics or private JSON on failure
    assert.equal(f.approvals.length,before+1);
    assert.ok(same(f.approvals.at(-1),f.a),"the post-buffer recheck is for the original grant and recipient");
    const allowed=await fetch(origin+READ,{headers:{authorization:"Fixture B"}});
    assert.equal(allowed.status,200);
    assert.deepEqual(await allowed.json(),f.bPayload);
  } finally {completeBody.fire();}
});

test("in-process buffered proof is exact, one-shot and fails closed on authority loss",async()=>{
  const sql=new DatabaseSync(":memory:");
  try{
    const origin="http://127.0.0.1:49157";
    const f=authority(sql,origin);
    const fetchPage=createPersonalPageReadHttp(f.host,{enabled:true});
    const make=()=>new Request(origin+READ,{headers:{authorization:"Fixture A"}});
    const original=make(), other=make();
    const response=await fetchPage(original);
    assert.equal(response.status,200);
    assert.equal(fetchPage.verifyBufferedReadDelivery(new Response(null),original),false);
    assert.equal(fetchPage.verifyBufferedReadDelivery(response,other),false);
    const differentHandler=createPersonalPageReadHttp(f.host,{enabled:true});
    assert.equal(differentHandler.verifyBufferedReadDelivery(response,original),false);
    assert.equal(fetchPage.verifyBufferedReadDelivery(response,original),true);
    assert.equal(fetchPage.verifyBufferedReadDelivery(response,original),false);
    const next=make(), fresh=await fetchPage(next);
    assert.equal(fresh.status,200);
    f.unavailable();
    assert.equal(fetchPage.verifyBufferedReadDelivery(fresh,next),false);
    assert.equal(fetchPage.verifyBufferedReadDelivery(fresh,next),false);
  }finally{sql.close();}
});
