import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createFixtureUsageStore} from "./helpers/wave77-usage-store.ts";
import {fixtureRunId,fixtureScope as a,otherScope as b,fixtureClock,runUsageWorkers} from "./helpers/wave77-usage-race.mjs";

test("two processes for the same run record one accepted unit and restart retains it",{timeout:90000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"wave77-same-run-")),file=join(root,"usage.sqlite");
  const read=scope=>{const db=new DatabaseSync(file);try{return createFixtureUsageStore(db).snapshot(scope)}finally{db.close()}};
  try{
    assert.deepEqual(read(a),{units:0,runs:[],counters:[]});
    const runId=fixtureRunId(1),job={scope:a,runId};
    const results=await runUsageWorkers(file,[job,job]);
    assert.deepEqual(results.map(x=>x.status),[200,200]);
    assert.deepEqual(results.map(x=>x.providerCalls),[1,1]);
    assert.notEqual(results[0].pid,results[1].pid);
    const accepted=read(a);assert.deepEqual(accepted.runs,[{runId,acceptedAt:fixtureClock,expiresAt:fixtureClock+3600000}]);
    assert.equal(accepted.units,1);assert.equal(accepted.counters.length,3);assert.ok(accepted.counters.every(x=>x.count===1));
    const [replay]=await runUsageWorkers(file,[job],fixtureClock+1000);
    assert.ok(results.every(x=>x.pid!==replay.pid));assert.equal(replay.status,200);assert.equal(replay.providerCalls,1);
    assert.deepEqual(read(a),accepted);
    const [other]=await runUsageWorkers(file,[{scope:b,runId}],fixtureClock+1000);
    assert.equal(other.status,200);assert.equal(other.providerCalls,1);
    assert.deepEqual(read(a),accepted);assert.equal(read(b).units,1);assert.equal(read(b).runs[0].runId,runId);
    console.log("WAVE77_SAME_RUN_RACE "+JSON.stringify({initialStatuses:results.map(x=>x.status),initialWorkerPids:results.map(x=>x.pid),restartWorkerPid:replay.pid,accountA:accepted,accountB:read(b),providerCallsBeforeRestart:2,providerCallsAfterRestart:1,independentOtherAccount:true}));
  }finally{await rm(root,{recursive:true,force:true})}
});
