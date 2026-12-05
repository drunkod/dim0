import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createFixtureUsageStore} from "./helpers/wave77-usage-store.ts";
import {createDurableManagedMeter} from "./helpers/wave77-durable-meter.ts";
import {usageRules} from "./helpers/wave77-usage-clock.ts";

const a={subjectId:"s",accountId:"a"},id=i=>"00000000-0000-4000-8000-"+i.toString(16).padStart(12,"0");
const free={plan:"free",billingEnabled:true,cycle:null};
test("dedup expiry exact millisecond, no renewal and UTC minute/day/month rollover",()=>{
  const db=new DatabaseSync(":memory:");let now=Date.UTC(2026,11,31,23,59,59,999);
  const start=now,store=createFixtureUsageStore(db),meter=createDurableManagedMeter(store,()=>free,()=>now);
  try{
    assert.deepEqual(meter.charge(a,id(1)),{status:200,charged:true});
    now++;assert.deepEqual(meter.charge(a,id(2)),{status:200,charged:true});
    const snapshot=store.snapshot(a);
    assert.deepEqual(snapshot.counters,[
      {window:"day",bucket:"2026-12-31",count:1},{window:"day",bucket:"2027-01-01",count:1},
      {window:"minute",bucket:"2026-12-31T23:59",count:1},{window:"minute",bucket:"2027-01-01T00:00",count:1},
      {window:"month",bucket:"2026-12",count:1},{window:"month",bucket:"2027-01",count:1}]);
    now=start+3599999;
    assert.deepEqual(meter.charge(a,id(1)),{status:200,charged:false});
    assert.deepEqual(store.snapshot(a),snapshot);
    now++;
    assert.deepEqual(meter.charge(a,id(1)),{status:200,charged:true});
    const final=store.snapshot(a);assert.equal(final.units,3);
    assert.deepEqual(final.runs.find(x=>x.runId===id(1)),{runId:id(1),acceptedAt:now,expiresAt:now+3600000});
  }finally{db.close()}
});
test("billing cycle boundary requires current bounds; fresh cycle gets independent counter",()=>{
  const db=new DatabaseSync(":memory:"),start=Date.UTC(2026,10,15),end=Date.UTC(2026,11,15),next=Date.UTC(2027,0,15);
  let now=end-1,ent={...free,cycle:{start,end}};
  const store=createFixtureUsageStore(db),meter=createDurableManagedMeter(store,()=>ent,()=>now);
  try{
    assert.equal(meter.charge(a,id(1)).status,200);const before=store.snapshot(a);
    now=end;
    assert.throws(()=>meter.charge(a,id(2)),/FIXTURE_CYCLE_NOT_CURRENT/);
    assert.deepEqual(store.snapshot(a),before);
    ent={...free,cycle:{start:end,end:next}};
    assert.deepEqual(meter.charge(a,id(1)),{status:200,charged:false});
    assert.deepEqual(meter.charge(a,id(2)),{status:200,charged:true});
    const months=store.snapshot(a).counters.filter(x=>x.window==="month");
    assert.deepEqual(months,[{window:"month",bucket:JSON.stringify([start,end]),count:1},{window:"month",bucket:JSON.stringify([end,next]),count:1}]);
    assert.equal(store.snapshot(a).units,2);
  }finally{db.close()}
});
test("uncapped windows skipped, no run ID charged for every admitted call",()=>{
  const now=Date.UTC(2026,11,5,12),db=new DatabaseSync(":memory:");
  const store=createFixtureUsageStore(db),oss={plan:"plus",billingEnabled:false,cycle:null},plus={...oss,billingEnabled:true};
  const meter=createDurableManagedMeter(store,()=>oss,()=>now);
  try{
    assert.deepEqual(usageRules(plus,now).map(x=>[x.window,x.limit]),[["minute",40],["day",1000]]);
    assert.deepEqual(usageRules(oss,now).map(x=>[x.window,x.limit]),[["minute",60]]);
    for(let i=0;i<2;i++)assert.deepEqual(meter.charge(a),{status:200,charged:true});
    assert.deepEqual(store.snapshot(a),{units:2,runs:[],counters:[{window:"minute",bucket:"2026-12-05T12:00",count:2}]});
  }finally{db.close()}
});
