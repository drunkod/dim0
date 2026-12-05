import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createFixtureUsageStore} from "./helpers/wave77-usage-store.ts";
import {syntheticScopeKey} from "./helpers/wave76-managed-policy.ts";
test("disposable usage records survive closing and reopening with exact account partition",async()=>{
  const root=await mkdtemp(join(tmpdir(),"wave77-usage-store-")),file=join(root,"usage.sqlite");
  let db=new DatabaseSync(file);
  const a={subjectId:"s-a",accountId:"a"},b={subjectId:"s-b",accountId:"b"};
  const key=syntheticScopeKey(a),run="00000000-0000-4000-8000-000000000001";
  const time=Date.UTC(2026,11,5,12),rule={window:"minute",bucket:"2026-12-05T12:00",limit:10};
  try{
    let store=createFixtureUsageStore(db);
    db.exec("BEGIN IMMEDIATE");
    assert.equal(store.increment(key,rule),1);assert.equal(store.increment(key,rule),2);
    store.recordAccepted(key,run,time,time+3600000);
    store.recordAccepted(key,undefined,time,time+3600000);
    db.exec("COMMIT");
    const before=store.snapshot(a);
    assert.deepEqual(before,{units:2,runs:[{runId:run,acceptedAt:time,expiresAt:time+3600000}],counters:[{window:"minute",bucket:rule.bucket,count:2}]});
    assert.deepEqual(store.snapshot(b),{units:0,runs:[],counters:[]});
    db.close();db=new DatabaseSync(file);store=createFixtureUsageStore(db);
    assert.deepEqual(store.snapshot(a),before);
    assert.equal(store.acceptedExpiry(key,run),time+3600000);
    assert.deepEqual(store.snapshot(b),{units:0,runs:[],counters:[]});
  }finally{db.close();await rm(root,{recursive:true,force:true})}
});
