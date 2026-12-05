import test from "node:test";
import assert from "node:assert/strict";
import {createLocalActivityTracker,acceptLocalActivitySnapshot,observeAuthorizedLocalCall} from "./helpers/wave80-activity-tracker.ts";

const a="synthetic-board-a",b="synthetic-board-b",create="create_canvas_entity",update="update_canvas_entity";
function fixture(bounds={}){
  let clock=100;
  const tracker=createLocalActivityTracker({epoch:"fixture-epoch",now:()=>clock,staleAfterMs:1000,maxBoards:4,maxHandlesPerBoard:4,...bounds});
  return {tracker,advance:ms=>{clock+=ms}};
}
test("two admitted overlapping callbacks have independent exact completion and safe labels",async()=>{
  const {tracker}=fixture();
  const unknown=tracker.snapshot(a);assert.equal(unknown.status,"unknown");assert.equal(unknown.active_count,0);
  let releaseA,releaseB;
  const gateA=new Promise(resolve=>{releaseA=resolve}),gateB=new Promise(resolve=>{releaseB=resolve});
  const resultA={kind:"committed",id:"synthetic-a",payload:"private fixture content"};
  const resultB={kind:"replayed",id:"synthetic-b"};
  let domainCalls=0;
  const opA=observeAuthorizedLocalCall(tracker,a,create,async()=>{domainCalls++;await gateA;return resultA},r=>r.kind);
  const opB=observeAuthorizedLocalCall(tracker,a,update,async()=>{domainCalls++;await gateB;return resultB},r=>r.kind);
  const overlap=tracker.snapshot(a);assert.equal(overlap.status,"active");assert.equal(overlap.active_count,2);
  assert.equal(tracker.snapshot(b).status,"unknown");
  releaseA();assert.equal(await opA,resultA);
  const one=tracker.snapshot(a);assert.equal(one.status,"active");assert.equal(one.active_count,1);assert.equal(one.last_result,"committed");assert.equal(one.last_tool,create);
  releaseB();assert.equal(await opB,resultB);
  const recent=tracker.snapshot(a);assert.equal(recent.status,"recent");assert.equal(recent.active_count,0);assert.equal(recent.last_result,"replayed");assert.equal(recent.last_tool,update);
  assert.ok(unknown.seq<overlap.seq&&overlap.seq<one.seq&&one.seq<recent.seq);
  assert.equal(domainCalls,2);
  assert.deepEqual(Object.keys(recent).sort(),["active_count","board_id","epoch","last_result","last_tool","seq","status"]);
  assert.ok(!JSON.stringify(recent).includes("private fixture content"));
});
test("stale handles and uncertainty never become false idle; exact late finish and bounded retention",()=>{
  const {tracker,advance}=fixture({maxBoards:2,maxHandlesPerBoard:2});
  const first=tracker.begin(a,create);assert.ok(first);
  advance(900);
  const second=tracker.begin(a,update);assert.ok(second);
  advance(101);
  const stale=tracker.snapshot(a);assert.equal(stale.status,"unknown");assert.equal(stale.active_count,1);
  // A stale but outstanding handle still consumes a slot; no silent drop.
  assert.equal(tracker.begin(a,create),null);assert.equal(tracker.snapshot(a).status,"unknown");
  first.complete("committed");first.complete("failed");first.close();
  assert.equal(tracker.snapshot(a).active_count,1);
  second.close();second.complete("committed");second.close();
  const uncertain=tracker.snapshot(a);assert.equal(uncertain.status,"unknown");assert.equal(uncertain.active_count,0);assert.equal(uncertain.last_result,"unknown");
  const later=tracker.begin(a,create);assert.ok(later);later.complete("committed");
  assert.equal(tracker.snapshot(a).status,"unknown");assert.equal(tracker.snapshot(a).last_result,"unknown");
  const other=tracker.begin(b,update);assert.ok(other);assert.equal(tracker.begin("overflow",create),null);
  advance(1001);
  assert.equal(tracker.snapshot(a).status,"unknown");assert.equal(tracker.snapshot(a).last_result,undefined);
  assert.equal(tracker.snapshot(b).status,"unknown");
  const newBoard=tracker.begin("overflow",create);assert.ok(newBoard);
  other.complete("failed");assert.equal(tracker.snapshot(b).status,"recent");assert.equal(tracker.snapshot(b).last_result,"failed");
  newBoard.close();assert.equal(tracker.snapshot("overflow").last_result,"unknown");
});
test("out of order or wrong board/epoch observations cannot replace latest accepted snapshot",()=>{
  const {tracker}=fixture();const initial=tracker.snapshot(a),handle=tracker.begin(a,create);
  const active=tracker.snapshot(a);handle.complete("committed");const done=tracker.snapshot(a);
  assert.equal(acceptLocalActivitySnapshot(null,initial,a,initial.epoch),initial);
  assert.equal(acceptLocalActivitySnapshot(initial,active,a,initial.epoch),active);
  assert.equal(acceptLocalActivitySnapshot(active,done,a,initial.epoch),done);
  assert.equal(acceptLocalActivitySnapshot(done,active,a,initial.epoch),done);
  assert.equal(acceptLocalActivitySnapshot(done,done,a,initial.epoch),done);
  assert.equal(acceptLocalActivitySnapshot(done,tracker.snapshot(b),a,initial.epoch),done);
  const restarted=fixture({epoch:"new-process"}).tracker.snapshot(a);
  assert.equal(restarted.status,"unknown");assert.equal(acceptLocalActivitySnapshot(done,restarted,a,initial.epoch),done);
  assert.equal(acceptLocalActivitySnapshot(null,restarted,a,"new-process"),restarted);
  assert.equal(acceptLocalActivitySnapshot(null,{...restarted,seq:0},a,"new-process"),null);
});
test("telemetry or classifier failures preserve exact operation value/error and never retry",async()=>{
  const value={id:"synthetic-result"},error=Error("synthetic original failure");
  let calls=0;
  for(const tracker of [
    {begin:()=>{throw Error("telemetry begin")}},
    {begin:()=>({complete:()=>{throw Error("telemetry complete")},close:()=>{throw Error("telemetry close")}})},
    {begin:()=>({complete:()=>{},close:()=>{throw Error("telemetry close")}})},
    {begin:()=>null},
  ]){
    const output=await observeAuthorizedLocalCall(tracker,a,create,async()=>{calls++;return value},()=>"committed");
    assert.equal(output,value);
    await assert.rejects(()=>observeAuthorizedLocalCall(tracker,a,update,async()=>{calls++;throw error},()=>"committed"),e=>e===error);
  }
  const {tracker}=fixture();
  assert.equal(await observeAuthorizedLocalCall(tracker,a,create,async()=>{calls++;return value},()=>{throw Error("classifier failure")}),value);
  assert.equal(tracker.snapshot(a).status,"unknown");assert.equal(tracker.snapshot(a).last_result,"unknown");
  await assert.rejects(()=>observeAuthorizedLocalCall(tracker,b,update,async()=>{calls++;throw error},()=>"committed",()=>{throw Error("classify failure")}),e=>e===error);
  assert.equal(tracker.snapshot(b).status,"unknown");
  assert.equal(calls,10);
  console.log("WAVE80_LOCAL_ACTIVITY_TRACKER_PASS "+JSON.stringify({overlap:true,exactHandles:true,staleUnknown:true,epochGuard:true,telemetryFailuresNonAuthoritative:true,underlyingCalls:calls,externalClient:false,productionBinding:false}));
});
