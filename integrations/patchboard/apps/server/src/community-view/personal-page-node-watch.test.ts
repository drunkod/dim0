import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { Writable } from "node:stream";
import {
  createPersonalPageReadHttp, PERSONAL_PAGE_WATCH_PATH as WATCH, PERSONAL_PAGE_READ_PATH as READ,
  type PageWatchAddress, type PersonalPageWatchPort, type VerifiedPageReadGrant,
} from "./personal-page-http.ts";
import { createNodePersonalPageWatch as bridge, pipePageWatchBody } from "./personal-page-node-watch.ts";

const encoder = new TextEncoder();
const event = (version: number) => `event: page-version\ndata: {"version":${version}}\n\n`;
const sse = { "content-type":"text/event-stream; charset=utf-8" };
const origin = "https://configured.example.test";
function signal() {
  let fire = () => {};
  const wait = new Promise<void>(resolve => { fire = () => resolve(); });
  return { fire, wait };
}
async function loopback(t: TestContext, handle: Parameters<typeof bridge>[0]) {
  const watch = bridge(handle, origin);
  const server = createServer((req, res) => {
    void watch(req, res).then(matched => {
      if (!matched) { res.writeHead(410); res.end(); } // fixture stand-in for unchanged dispatch
    }).catch(error => res.destroy(error instanceof Error ? error : undefined));
  });
  const ready = once(server, "listening");
  server.listen(0, "127.0.0.1");
  await ready;
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  return `http://127.0.0.1:${addr.port}`;
}
async function untilEvent(reader: ReadableStreamDefaultReader<Uint8Array>) {
  const decoder = new TextDecoder();
  let text = "";
  while (!text.endsWith("\n\n")) {
    const {value,done} = await reader.read();
    assert.equal(done,false);
    text += decoder.decode(value,{stream:true});
  }
  return text;
}

test("Node bridge forwards the first version before upstream closes and keeps credentials opaque", {timeout:3000}, async t=>{
  const observed: {request?: Request; source?: ReadableStreamDefaultController<Uint8Array>} = {};
  const url = await loopback(t, async r=>{
    observed.request=r;
    return new Response(new ReadableStream({start(controller){
      observed.source=controller; controller.enqueue(encoder.encode(event(1)));
    }}),{headers:{...sse,"set-cookie":"placeholder=not-forwarded"}});
  });
  const response=await fetch(url+WATCH,{headers:{authorization:"Fixture input-a",cookie:"fixture=opaque"}});
  assert.equal(response.status,200);
  assert.equal(response.headers.get("content-type"),sse["content-type"]);
  assert.equal(response.headers.get("cache-control"),"no-store");
  assert.equal(response.headers.get("content-length"),null);
  assert.equal(response.headers.get("set-cookie"),null);
  assert.equal(observed.request?.url,origin+WATCH);
  assert.equal(observed.request?.headers.get("authorization"),"Fixture input-a");
  assert.equal(observed.request?.headers.get("cookie"),"fixture=opaque");
  const reader=response.body?.getReader();
  const source=observed.source;
  assert.ok(reader && source);
  assert.equal(await untilEvent(reader),event(1)); // upstream is still open here
  source.enqueue(encoder.encode(event(2))); source.close();
  assert.equal(await untilEvent(reader),event(2));
  assert.equal((await reader.read()).done,true);
  assert.equal(observed.request?.signal.aborted,false);
});

test("non-watch requests fall through; denied/wrong media never stream", {timeout:3000}, async t=>{
  let calls=0, canceled=0;
  const url=await loopback(t,async r=>{
    calls++;
    if (r.headers.get("authorization")==="Fixture error"){
      return new Response(new ReadableStream({ cancel(){canceled++;} }),{headers:{"content-type":"text/plain"}});
    }
    return new Response(null,{status:404});
  });
  for (const [path,method] of [[READ,"GET"],[WATCH+"?fixture=1","GET"],[WATCH,"POST"],["/api/boards","GET"]] as const){
    const res=await fetch(url+path,{method});assert.equal(res.status,410);
  }
  assert.equal(calls,0);
  const denied=await fetch(url+WATCH);
  assert.equal(denied.status,404);assert.equal(await denied.text(),"");
  const wrong=await fetch(url+WATCH,{headers:{authorization:"Fixture error"}});
  assert.equal(wrong.status,404);assert.equal(await wrong.text(),"");
  assert.equal(calls,2);assert.equal(canceled,1);
});

test("client disconnect aborts the Fetch request and cancels an outstanding Web read once", {timeout:3000}, async t=>{
  const fetchAbort=signal(), webCancel=signal();
  let cancels=0;
  const url=await loopback(t,async r=>{
    r.signal.addEventListener("abort",fetchAbort.fire,{once:true});
    return new Response(new ReadableStream({
      start(controller){controller.enqueue(encoder.encode(event(1)));},
      cancel(){cancels++;webCancel.fire();}, // otherwise does not react to r.signal
    }),{headers:sse});
  });
  const client = new AbortController();
  const response=await fetch(url+WATCH,{signal:client.signal});
  const reader=response.body?.getReader();assert.ok(reader);
  assert.equal(await untilEvent(reader),event(1));
  client.abort();
  await Promise.all([fetchAbort.wait,webCancel.wait]);
  assert.equal(cancels,1);
});

test("downstream backpressure bounds Web pulls and preserves all event bytes in order", {timeout:3000}, async ()=>{
  const count=8, writeStarted=signal();
  let produced=0;
  const gate: {release?: ()=>void} = {};
  const chunks: Buffer[]=[];
  const body=new ReadableStream<Uint8Array>({
    pull(controller){
      produced++;
      controller.enqueue(encoder.encode(event(produced)));
      if(produced===count) controller.close();
    },
  },{highWaterMark:0});
  const sink=new Writable({highWaterMark:1,write(chunk, _encoding, done) {
    chunks.push(Buffer.from(chunk));
    if(chunks.length===1){gate.release=()=>done();writeStarted.fire();}
    else done();
  }});
  const done=pipePageWatchBody(body,sink,new AbortController().signal);
  await writeStarted.wait;
  await new Promise<void>(resolve=>setImmediate(resolve));
  assert.ok(produced>=1 && produced<=2);
  assert.equal(chunks.length,1);
  assert.ok(gate.release);gate.release();await done;
  assert.equal(produced,count);
  assert.equal(Buffer.concat(chunks).toString(),Array.from({length:count},(_,i)=>event(i+1)).join(""));
  assert.equal(body.locked,false);
});

test("transport abort cancels the hanging reader even without a Fetch observer", {timeout:3000}, async ()=>{
  const pending=signal(), canceled=signal();
  const body=new ReadableStream<Uint8Array>({
    pull(){pending.fire();},
    cancel(){canceled.fire();},
  },{highWaterMark:0});
  const target=new Writable({write(_chunk,_encoding,done){done();}});
  const abort=new AbortController();
  const done=pipePageWatchBody(body,target,abort.signal);
  await pending.wait;abort.abort();
  await assert.rejects(done,{name:"AbortError"});
  await canceled.wait;
  assert.equal(body.locked,false);
});

test("real Page Fetch handler streams only authorized version hints through Node", {timeout:3000}, async t=>{
  const id=(n: number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
  const resource=origin+"/mcp";
  const grant:VerifiedPageReadGrant={grantId:"fixture-ref",grantVersion:1,subjectId:"fixture-subject",
    clientId:"fixture-client",resource,accountId:id(1),boardId:id(2),pageId:id(3).replaceAll("-",""),
    layerId:null,membershipEpoch:id(4),lifetimeId:id(5),expiresAtMs:Date.now()+60_000,tokenScopes:["page:personalize"]};
  type Observer=Parameters<PersonalPageWatchPort["subscribe"]>[1];
  const state:{address?:PageWatchAddress;observer?:Observer;version:number;detached:number}={version:1,detached:0};
  const page=createPersonalPageReadHttp({
    resource,async authorize(r){return r.headers.get("authorization")==="Fixture exact" ? grant : null;},
    isLiveGrant(g,scope){return scope==="page:personalize" && g.grantId===grant.grantId;},
    provider:{async read(g,reply){assert.equal(g.accountId,grant.accountId);return reply({
      membershipEpoch:grant.membershipEpoch,version:state.version,
      rules:{hideOptionalDescription:true,meetingPlace:"first"},
    });}},
    watch:{subscribe(address,observer){state.address=address;state.observer=observer;
      return ()=>{state.detached++;};}},
  },{enabled:true});
  const url=await loopback(t,page);
  assert.equal((await fetch(url+WATCH)).status,404);
  const response=await fetch(url+WATCH,{headers:{authorization:"Fixture exact"}});
  const reader=response.body?.getReader();assert.ok(reader);
  assert.equal(await untilEvent(reader),event(1));
  assert.ok(state.address && state.observer);
  state.version=2;state.observer.change(state.address);
  assert.equal(await untilEvent(reader),event(2));
  state.observer.terminal(state.address);
  assert.equal((await reader.read()).done,true);
  assert.equal(state.detached,1);
});
