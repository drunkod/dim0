import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createFixtureUsageStore} from "./helpers/wave77-usage-store.ts";
import {createDurableManagedMeter} from "./helpers/wave77-durable-meter.ts";
import {createSyntheticManagedPolicy} from "./helpers/wave76-managed-policy.ts";
import {fixtureRunId,fixtureScope as a,otherScope as b,fixtureClock,runUsageWorkers} from "./helpers/wave77-usage-race.mjs";

test("last Free minute allowance is admitted exactly once across two processes",{timeout:90000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"wave77-last-allowance-")),file=join(root,"usage.sqlite");
  const read=scope=>{const db=new DatabaseSync(file);try{return createFixtureUsageStore(db).snapshot(scope)}finally{db.close()}};
  const clock=()=>fixtureClock;
  try{
    const db=new DatabaseSync(file);
    try{
      const store=createFixtureUsageStore(db),policy=createSyntheticManagedPolicy([{...a,billingEnabled:true,row:null}],[],clock);
      const meter=createDurableManagedMeter(store,policy.entitlement,clock);
      for(let i=0;i<9;i++)assert.equal(meter.charge(a,fixtureRunId(i)).status,200);
      assert.equal(store.snapshot(a).units,9);
    }finally{db.close()}
    const runIds=[fixtureRunId(9),fixtureRunId(10)];
    const results=await runUsageWorkers(file,runIds.map(runId=>({scope:a,runId})));
    const winner=results.find(r=>r.status===200),loser=results.find(r=>r.status===429);
    assert.ok(winner&&loser);assert.equal(winner.providerCalls,1);assert.equal(loser.providerCalls,0);
    const after=read(a);assert.equal(after.units,10);assert.equal(after.runs.length,10);
    assert.ok(after.runs.some(x=>x.runId===winner.runId));assert.ok(!after.runs.some(x=>x.runId===loser.runId));
    assert.deepEqual(after.counters.map(x=>[x.window,x.count]),[["day",10],["minute",11],["month",10]]);
    const [refused]=await runUsageWorkers(file,[{scope:a,runId:loser.runId}],fixtureClock+1000);
    assert.equal(refused.status,429);assert.equal(refused.providerCalls,0);
    const afterRetry=read(a);assert.equal(afterRetry.units,10);assert.deepEqual(afterRetry.runs,after.runs);
    assert.deepEqual(afterRetry.counters.map(x=>[x.window,x.count]),[["day",10],["minute",12],["month",10]]);
    const [replay]=await runUsageWorkers(file,[{scope:a,runId:winner.runId}],fixtureClock+1000);
    assert.equal(replay.status,200);assert.equal(replay.providerCalls,1);assert.deepEqual(read(a),afterRetry);
    assert.deepEqual(read(b),{units:0,runs:[],counters:[]});
    console.log("WAVE77_LAST_ALLOWANCE_RACE "+JSON.stringify({winner:{runId:winner.runId,status:winner.status,providerCalls:winner.providerCalls},loser:{runId:loser.runId,status:loser.status,providerCalls:loser.providerCalls},acceptedUnits:after.units,counters:after.counters,refusedRetry:refused.status,replayedWinner:replay.status,afterRetryCounters:afterRetry.counters,unchangedOtherAccount:true}));
  }finally{await rm(root,{recursive:true,force:true})}
});
