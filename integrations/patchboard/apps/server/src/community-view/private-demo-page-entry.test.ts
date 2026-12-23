import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer, request, type ServerResponse } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { installGrantAdmissionLedger, revokeVerifiedSubjectGrant } from "../account-adapters/grant-admission.ts";
import {
  createPrivateDemoPersonalPageEntry as make, readBoundedPageSnapshot,
} from "./private-demo-page-entry.ts";
import {
  PERSONAL_PAGE_READ_PATH as READ, PERSONAL_PAGE_WATCH_PATH as WATCH,
  type VerifiedPageReadGrant,
} from "./personal-page-http.ts";

type Options = Parameters<typeof make>[0];
const uid=(n: number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const event1="event: page-version\ndata: {\"version\":1}\n\n";
const directOrigin: NonNullable<Options["verifyOuterOrigin"]> =
  (req, expected) => req.headers.host === new URL(expected).host;
function signal() {
  let fire = () => {};
  const wait = new Promise<void>(resolve => { fire = () => resolve(); });
  return { fire, wait };
}
async function loopback(t: TestContext, build: (origin: string)=>ReturnType<typeof make>, observe?: (out:ServerResponse)=>void) {
  let entry: ReturnType<typeof make>;
  const server=createServer((req,out)=>{
    observe?.(out);
    if(entry?.(req,out)) return;
    out.writeHead(410,{"x-fixture-dispatch":"legacy"});out.end("existing dispatcher");
  });
  const ready=once(server,"listening");
  server.listen(0,"127.0.0.1");await ready;
  t.after(() => new Promise<void>((resolve,reject)=>{
    server.close(error=>error?reject(error):resolve());
    server.closeAllConnections();
  }));
  const addr=server.address();assert.ok(addr && typeof addr==="object");
  const origin=`http://127.0.0.1:${addr.port}`;
  entry=build(origin);
  return origin;
}
function syntheticHost(origin: string) {
  const resource=origin+"/mcp";
  const grant:VerifiedPageReadGrant={grantId:"fixture-ref",grantVersion:1,subjectId:"fixture-subject",
    clientId:"fixture-client",resource,accountId:uid(1),boardId:uid(2),pageId:uid(3).replaceAll("-",""),
    layerId:null,membershipEpoch:uid(4),lifetimeId:uid(5),expiresAtMs:Date.now()+60_000,tokenScopes:["page:personalize"]};
  const seen:string[]=[];
  const detached=signal();
  let stops=0;
  const host: NonNullable<Options["verifiedHost"]> = {
    resource,async authorize(r){
      seen.push(r.url);
      const credential=r.headers.get("authorization");
      if(credential==="Fixture exact") return grant;
      if(credential==="Fixture board-only") return {...grant,tokenScopes:["board:read"]};
      return null;
    },
    isLiveGrant(g, scope){return scope==="page:personalize" && g.grantId===grant.grantId;},
    provider:{async read(g,reply){assert.equal(g.accountId,grant.accountId);return reply({
      membershipEpoch:grant.membershipEpoch,version:1,
      rules:{hideOptionalDescription:true,meetingPlace:"first"},
    });}},
    watch:{subscribe(address){assert.equal(address.accountId,grant.accountId);
      return ()=>{stops++;detached.fire();};}},
  };
  return {host,seen,detached,stops:()=>stops};
}

test("private-demo is explicitly off and cannot be enabled without both host ports", async t=>{
  const code=readFileSync(new URL("../private-demo.ts",import.meta.url),"utf8");
  assert.match(code,/createPrivateDemoPersonalPageEntry\(\{\s*publicOrigin: config\.origin,\s*shutdown: readStreams\.signal,\s*enabled: false,\s*\}\)/);
  assert.match(code,/return personalPageEntry\?\.\(request, response\) \|\|\s*handlePrivateCanvasStream/);
  const x=syntheticHost("http://fixture.invalid");
  assert.equal(make({publicOrigin:"unused",enabled:true}),undefined);
  assert.equal(make({publicOrigin:"unused",enabled:true,verifiedHost:x.host}),undefined);
  const origin=await loopback(t,publicOrigin=>make({publicOrigin,verifiedHost:x.host,verifyOuterOrigin:directOrigin}));
  for(const path of [READ,WATCH,"/patchboard-private/api/boards"]){
    const res=await fetch(origin+path);assert.equal(res.status,410);
    assert.equal(res.headers.get("x-fixture-dispatch"),"legacy");
    await res.text();
  }
  assert.equal(x.seen.length,0);
});

test("exact GET only; Board routing and missing/broad credentials remain closed", async t=>{
  const seen:string[]=[];
  const origin=await loopback(t,publicOrigin=>{
    const f=syntheticHost(publicOrigin);
    return make({publicOrigin,enabled:true,verifiedHost:f.host,verifyOuterOrigin(req,expected){
      seen.push(req.url??"");return directOrigin(req,expected);
    }});
  });
  for (const [path,method] of [[READ+"?fixture=1","GET"],[READ,"POST"],[WATCH,"HEAD"],
    ["/patchboard-private/api/boards","GET"],["/patchboard-private-mcp","GET"]] as const){
    const res=await fetch(origin+path,{method});assert.equal(res.status,410);await res.text();
  }
  assert.deepEqual(seen,[]);
  assert.equal((await fetch(origin+READ)).status,404);
  assert.equal((await fetch(origin+READ,{headers:{authorization:"Fixture board-only"}})).status,404);
  const ok=await fetch(origin+READ,{headers:{authorization:"Fixture exact",origin,"sec-fetch-site":"same-origin"}});
  assert.equal(ok.status,200);assert.equal(ok.headers.get("cache-control"),"no-store");
  assert.ok(Number(ok.headers.get("content-length"))<=2048);
  assert.deepEqual(await ok.json(),{membershipEpoch:uid(4),version:1,
    rules:{hideOptionalDescription:true,meetingPlace:"first"}});
  assert.deepEqual(seen,[READ,READ,READ]);
});

test("configured Host/origin gate cannot be replaced by forwarded request hints", async t=>{
  const log:string[]=[];
  const origin=await loopback(t,publicOrigin=>{
    const f=syntheticHost(publicOrigin);
    return make({publicOrigin,enabled:true,verifyOuterOrigin:directOrigin,verifiedHost:{...f.host,
      async authorize(r){log.push(r.url);return f.host.authorize(r);}}});
  });
  for(const headers of [
    {authorization:"Fixture exact",origin:"http://foreign.invalid"},
    {authorization:"Fixture exact","sec-fetch-site":"cross-site"},
  ]) assert.equal((await fetch(origin+READ,{headers})).status,404);
  const status=await new Promise<number|undefined>((resolve,reject)=>{
    const req=request(origin+READ,{headers:{host:"foreign.invalid","x-forwarded-host":new URL(origin).host,
      authorization:"Fixture exact"}},res=>{res.resume();resolve(res.statusCode);});
    req.once("error",reject);req.end();
  });
  assert.equal(status,404);assert.deepEqual(log,[]);
});

test("shutdown closes only its leased read/watch socket, clearing the Page watch", {timeout:3000}, async t=>{
  const shutdown=new AbortController();
  const stopped=signal();
  const state: {fixture?: ReturnType<typeof syntheticHost>} = {};
  const origin=await loopback(t,publicOrigin=>{
    const x=syntheticHost(publicOrigin);state.fixture=x;
    return make({publicOrigin,enabled:true,shutdown:shutdown.signal,verifiedHost:{...x.host,watch:{
      subscribe(address,observer){
        const detach=x.host.watch?.subscribe(address,observer);
        return ()=>{detach?.();stopped.fire();};
      },
    }},verifyOuterOrigin:directOrigin});
  });
  const res=await fetch(origin+WATCH,{headers:{authorization:"Fixture exact"}});
  assert.equal(res.status,200);
  const reader=res.body?.getReader();assert.ok(reader);
  const got=await reader.read();assert.equal(new TextDecoder().decode(got.value),event1);
  shutdown.abort();await stopped.wait;
  await assert.rejects(reader.read());
  assert.equal(state.fixture?.stops(),1);
  const again=await fetch(origin+WATCH,{headers:{authorization:"Fixture exact"}});
  assert.equal(again.status,404);
  assert.equal((await fetch(origin+"/patchboard-private/api/boards")).status,410);
});

test("bounded Read rejects a too-large snapshot without waiting for EOF", {timeout:1500}, async ()=>{
  let canceled=0;
  const large=new ReadableStream<Uint8Array>({
    start(controller){controller.enqueue(new Uint8Array(2049));},
    cancel(){canceled++;},
  });
  await assert.rejects(readBoundedPageSnapshot(large,new AbortController().signal),/PAGE_SNAPSHOT_UNAVAILABLE/);
  assert.equal(canceled,1);assert.equal(large.locked,false);
});

test("passive shutdown aborts the Fetch signal of a Read still awaiting its host", {timeout:3000}, async t=>{
  const shutdown=new AbortController(), began=signal(), canceled=signal(), release=signal();
  const origin=await loopback(t,publicOrigin=>{
    const f=syntheticHost(publicOrigin);
    return make({publicOrigin,enabled:true,shutdown:shutdown.signal,verifyOuterOrigin:directOrigin,
      verifiedHost:{...f.host,async authorize(r){
        r.signal.addEventListener("abort",canceled.fire,{once:true});
        began.fire();await release.wait;return f.host.authorize(r);
      }}});
  });
  const result=assert.rejects(fetch(origin+READ,{headers:{authorization:"Fixture exact"}}));
  try {
    await began.wait;shutdown.abort();
    await Promise.all([result,canceled.wait]);
  } finally { release.fire(); }
});

// A response object is not yet a socket write. Prove the committed ledger
// revocation boundary between Fetch's last live check and Node's buffered GET.
test("release gate: committed grant revoke before Node sends headers withholds private snapshot", {timeout:3000}, async t=>{
  const sql=new DatabaseSync(":memory:");t.after(()=>sql.close());
  sql.exec("CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,user_id TEXT,client_id TEXT,board_id TEXT,created_at_ms INTEGER NOT NULL,revoked_at_ms INTEGER)");
  installGrantAdmissionLedger(sql);
  sql.prepare("INSERT INTO patchboard_oauth_grant(id,user_id,client_id,board_id,created_at_ms,revoked_at_ms,grant_version) VALUES(?,?,?,?,?,NULL,1)")
    .run("fixture-ref","fixture-subject","fixture-client",uid(2),Date.now());
  let checks=0, sentBeforeRevoke:boolean|undefined, response:ServerResponse|undefined;
  let receipt:ReturnType<typeof revokeVerifiedSubjectGrant>|undefined;
  const origin=await loopback(t,publicOrigin=>{
    const f=syntheticHost(publicOrigin);
    return make({publicOrigin,enabled:true,verifyOuterOrigin:directOrigin,verifiedHost:{...f.host,
      isLiveGrant(g,scope) {
        const live=f.host.isLiveGrant(g,scope) && !!sql.prepare("SELECT 1 FROM patchboard_oauth_grant WHERE id=? AND grant_version=? AND revoked_at_ms IS NULL").get(g.grantId,g.grantVersion);
        if(live && ++checks===4) {
          queueMicrotask(()=>{
            sentBeforeRevoke=response?.headersSent;
            receipt=revokeVerifiedSubjectGrant(sql,g.subjectId,{grantId:g.grantId,clientId:g.clientId,
              expectedVersion:g.grantVersion,requestId:"fixture-before-node-write"});
          });
        }
        return live;
      },
    }});
  },out=>{response=out;});
  const result=await fetch(origin+READ,{headers:{authorization:"Fixture exact"}});
  const body=await result.text();
  t.diagnostic(JSON.stringify({checks,sentBeforeRevoke,receipt,responseStatus:result.status,privateRulesSent:body.includes("hideOptionalDescription")}));
  assert.equal(receipt?.committedVersion,2,"real committed revoke receipt must exist");
  assert.equal(sentBeforeRevoke,false,"revocation happened before any Node response headers");
  assert.equal((await fetch(origin+READ,{headers:{authorization:"Fixture exact"}})).status,404);
  assert.equal(result.status,404,"private response not yet sent at commit must fail closed");
  assert.equal(body,"");
});
