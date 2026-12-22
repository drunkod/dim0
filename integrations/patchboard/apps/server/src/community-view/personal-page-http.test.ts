import test from "node:test";
import assert from "node:assert/strict";
import {
  createPersonalPageReadHttp as make, PERSONAL_PAGE_READ_PATH as READ, PERSONAL_PAGE_WATCH_PATH as WATCH,
  type PageWatchAddress, type PersonalPageWatchPort, type VerifiedPageReadGrant,
} from "./personal-page-http.ts";
import type { Snapshot } from "../page-private-contract.ts";

const uuid = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const resource = "http://localhost/isolated/mcp";
const credentials = {
  a: { grantId:"grant-a", grantVersion:1, subjectId:"subject-a", clientId:"client-a", resource,
    accountId:uuid(1), boardId:uuid(2), pageId:uuid(3).replaceAll("-",""), layerId:null,
    membershipEpoch:uuid(4), lifetimeId:uuid(5), tokenScopes:["page:personalize"], expiresAtMs:Date.now()+60_000 },
  b: { grantId:"grant-b", grantVersion:1, subjectId:"subject-b", clientId:"client-b", resource,
    accountId:uuid(6), boardId:uuid(2), pageId:uuid(3).replaceAll("-",""), layerId:null,
    membershipEpoch:uuid(7), lifetimeId:uuid(5), tokenScopes:["page:personalize"], expiresAtMs:Date.now()+60_000 },
} satisfies Record<string, VerifiedPageReadGrant>;
const req = (path: string, key = "a", extra?: RequestInit) =>
  new Request("http://localhost" + path,
    { ...extra, headers: { authorization: `Fixture ${key}` } });
type Host = NonNullable<Parameters<typeof make>[0]>;
type Observer = Parameters<PersonalPageWatchPort["subscribe"]>[1];
function fixture() {
  const authorizations: string[] = [], readAccounts: string[] = [];
  const subscriptions = new Map<string,{address:PageWatchAddress;observer:Observer}>();
  const detached: string[] = [];
  const dead = new Set<string>();
  const byCredential = new Map<string, VerifiedPageReadGrant>([["Fixture a", credentials.a],["Fixture b", credentials.b]]);
  const states = new Map<string,Snapshot>([
    [credentials.a.accountId,{membershipEpoch:credentials.a.membershipEpoch,version:1,
      rules:{hideOptionalDescription:true,meetingPlace:"first"}}],
    [credentials.b.accountId,{membershipEpoch:credentials.b.membershipEpoch,version:0,
      rules:{hideOptionalDescription:false,meetingPlace:"normal"}}],
  ]);
  let beforeRead: ((g: VerifiedPageReadGrant) => Promise<void>) | undefined;
  const host: Host = {
    resource,
    async authorize(request) {
      const key = request.headers.get("authorization") ?? "";
      authorizations.push(key);
      return byCredential.get(key) ?? null;
    },
    isLiveGrant(g, scope) { assert.equal(scope,"page:personalize"); return !dead.has(g.grantId); },
    provider: {
      async read(g, reply) {
        const grant = g as VerifiedPageReadGrant;
        readAccounts.push(g.accountId);
        await beforeRead?.(grant);
        const snapshot = states.get(g.accountId);
        if (!snapshot) throw new Error("fixture no current membership");
        reply({ ...snapshot, privateBoardTitle:"not part of DTO" } as Snapshot);
      },
    },
    watch: {
      subscribe(address, observer) {
        assert.ok(Object.isFrozen(address));
        subscriptions.set(address.grantId,{address,observer});
        return () => { detached.push(address.grantId);subscriptions.delete(address.grantId); };
      },
    },
  };
  return { host, handler:make(host,{enabled:true}), byCredential, subscriptions, detached, dead, states,
    authorizations, readAccounts, beforeRead(fn: typeof beforeRead){beforeRead=fn;} };
}
const decoder = new TextDecoder();
const next = async (reader: ReadableStreamDefaultReader<Uint8Array>) => {
  const {done,value} = await reader.read();
  assert.equal(done,false);
  return decoder.decode(value);
};
const event = (version: number) => `event: page-version\ndata: {"version":${version}}\n\n`;

test("default closed, no Save and no interception of Board/Applet", async () => {
  const f=fixture();
  assert.equal((await make(f.host)(req(READ)))?.status,404);
  assert.equal(await f.handler(req("/api/boards/example")),undefined);
  assert.equal(await f.handler(req("/api/applet")),undefined);
  assert.equal(READ,"/patchboard-private/api/personal-page/v1");
  assert.equal(WATCH,"/patchboard-private/api/personal-page/v1/watch");
  assert.equal(await f.handler(req("/api/private/personal-page")),undefined);
  assert.equal(await f.handler(req("/api/private/personal-page/watch")),undefined);
  assert.equal((await f.handler(req(READ,"a",{method:"POST"})))?.status,404);
  assert.equal((await f.handler(req(READ+"?accountId=not-a-source")))?.status,404);
  assert.equal(f.authorizations.length,0);
  assert.equal(f.readAccounts.length,0);
});

test("GET A/B uses exact server grants and returns only private settings", async () => {
  const f=fixture();
  const a=await f.handler(req(READ));
  const b=await f.handler(req(READ,"b"));
  assert.equal(a?.status,200);assert.equal(b?.status,200);
  assert.equal(a?.headers.get("cache-control"),"no-store");
  assert.deepEqual(await a?.json(), f.states.get(credentials.a.accountId));
  assert.deepEqual(await b?.json(), f.states.get(credentials.b.accountId));
  assert.deepEqual(f.readAccounts,[credentials.a.accountId,credentials.b.accountId]);
});

test("unknown, expired, wrong-resource, stale and broad grants fail closed", async () => {
  const f=fixture();
  const sparse = new Array<string>(2); sparse[0] = "page:personalize";
  for (const invalid of [
    {...credentials.a,expiresAtMs:Date.now()-1},
    {...credentials.a,resource:"http://other.invalid/mcp"},
    {...credentials.a,lifetimeId:""},
    {...credentials.a,tokenScopes:["board:read","page:personalize"]},
    {...credentials.a,tokenScopes:["board:write"]},
    {...credentials.a,tokenScopes:["page:personalize","page:personalize"]},
    {...credentials.a,tokenScopes:sparse},
  ]) {
    f.byCredential.set("Fixture invalid",invalid);
    assert.equal((await f.handler(req(READ,"invalid")))?.status,404);
  }
  assert.equal((await f.handler(req(WATCH,"none")))?.status,404);
  f.dead.add(credentials.a.grantId);
  assert.equal((await f.handler(req(READ)))?.status,404);
  assert.equal(f.readAccounts.length,0);
  assert.equal(f.subscriptions.size,0);
});

test("provider's changed membership is not reused as a watch or read", async () => {
  const f=fixture();
  f.states.set(credentials.a.accountId,{...f.states.get(credentials.a.accountId)!,membershipEpoch:uuid(9)});
  assert.equal((await f.handler(req(READ)))?.status,404);
  assert.equal((await f.handler(req(WATCH)))?.status,404);
  assert.equal(f.subscriptions.size,0);
});

test("addressed watch sends only versions; unrelated hints and terminal never cross to B", {timeout:3000}, async () => {
  const f=fixture();
  const ar=(await f.handler(req(WATCH)))?.body?.getReader();
  const br=(await f.handler(req(WATCH,"b")))?.body?.getReader();
  assert.ok(ar && br);
  assert.equal(await next(ar),event(1));assert.equal(await next(br),event(0));
  const a=f.subscriptions.get(credentials.a.grantId), b=f.subscriptions.get(credentials.b.grantId);
  assert.ok(a && b);
  const oldA=f.states.get(credentials.a.accountId), oldB=f.states.get(credentials.b.accountId);
  assert.ok(oldA && oldB);
  const countB=f.readAccounts.filter(x=>x===credentials.b.accountId).length;
  f.states.set(credentials.a.accountId,{...oldA,version:2});
  const newA=next(ar), newB=next(br);
  b.observer.change(a.address);
  a.observer.change(a.address);
  assert.equal(await newA,event(2));
  assert.equal(f.readAccounts.filter(x=>x===credentials.b.accountId).length,countB);
  b.observer.terminal(a.address);
  a.observer.terminal(a.address);
  assert.equal((await ar.read()).done,true);
  f.states.set(credentials.b.accountId,{...oldB,version:1});
  b.observer.change(b.address);
  assert.equal(await newB,event(1));
  assert.deepEqual(f.detached,[credentials.a.grantId]);
  await br.cancel();
});

test("closing the addressed subscription during a reread cannot send a late version", {timeout:3000}, async () => {
  const f=fixture();
  const r=(await f.handler(req(WATCH)))?.body?.getReader();assert.ok(r);
  assert.equal(await next(r),event(1));
  const a=f.subscriptions.get(credentials.a.grantId);assert.ok(a);
  const signal = () => {
    let resolve = () => {};
    const promise = new Promise<void>(done => { resolve = () => done(); });
    return {promise,resolve};
  };
  const began=signal(), finish=signal();
  f.beforeRead(async()=>{began.resolve();await finish.promise;});
  const current=f.states.get(credentials.a.accountId);assert.ok(current);
  f.states.set(credentials.a.accountId,{...current,version:2});
  const late=r.read();
  a.observer.change(a.address);
  await began.promise;
  a.observer.terminal(a.address);
  finish.resolve();
  assert.equal((await late).done,true);
  assert.deepEqual(f.detached,[credentials.a.grantId]);
});

test("watch abort detaches once; no subscription without the watch host", {timeout:3000}, async () => {
  const f=fixture();
  const {watch: _watch, ...readOnly}=f.host;
  assert.equal((await make(readOnly,{enabled:true})(req(WATCH)))?.status,404);
  const owner=new AbortController();
  const r=(await f.handler(req(WATCH,"a",{signal:owner.signal})))?.body?.getReader();assert.ok(r);
  assert.equal(await next(r),event(1));
  owner.abort();assert.equal((await r.read()).done,true);
  assert.deepEqual(f.detached,[credentials.a.grantId]);
});

test("subscribe-then-read avoids a preflight gap and coalesces duplicate versions", {timeout:3000}, async () => {
  const f=fixture(), port=f.host.watch;assert.ok(port);
  const versions=f.states.get(credentials.a.accountId);assert.ok(versions);
  const h=make({...f.host,watch:{subscribe(address,observer){
    const detach=port.subscribe(address,observer);
    f.states.set(credentials.a.accountId,{...versions,version:2});
    return detach;
  }}},{enabled:true});
  const r=(await h(req(WATCH)))?.body?.getReader();assert.ok(r);
  assert.equal(await next(r),event(2));
  const a=f.subscriptions.get(credentials.a.grantId);assert.ok(a);
  let emitted=false;
  const waiting=next(r).then(v=>{emitted=true;return v;});
  a.observer.change(a.address);
  await new Promise<void>(resolve=>setImmediate(resolve));
  assert.equal(emitted,false);
  f.states.set(credentials.a.accountId,{...versions,version:3});
  a.observer.change(a.address);a.observer.change(a.address);
  assert.equal(await waiting,event(3));
  await r.cancel();
});

test("an idle watch closes on grant expiry without a delivery or terminal hint", {timeout:3000}, async () => {
  const f=fixture();
  f.byCredential.set("Fixture a",{...credentials.a,expiresAtMs:Date.now()+750});
  const r=(await f.handler(req(WATCH)))?.body?.getReader();assert.ok(r);
  assert.equal(await next(r),event(1));
  assert.equal((await r.read()).done,true);
  assert.deepEqual(f.detached,[credentials.a.grantId]);
});
