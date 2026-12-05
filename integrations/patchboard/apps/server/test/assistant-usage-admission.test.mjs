import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createFixtureUsageStore} from "./helpers/wave77-usage-store.ts";
import {createDurableManagedMeter} from "./helpers/wave77-durable-meter.ts";
import {createSyntheticManagedPolicy} from "./helpers/wave76-managed-policy.ts";

const a={subjectId:"subject-a",accountId:"account-a"},b={subjectId:"subject-b",accountId:"account-b"};
const id=i=>"00000000-0000-4000-8000-"+i.toString(16).padStart(12,"0");
const fixture=()=>{
  const db=new DatabaseSync(":memory:");let now=Date.UTC(2026,11,5,12);
  const clock=()=>now,policy=createSyntheticManagedPolicy([{...a,billingEnabled:true,row:null},{...b,billingEnabled:true,row:null}],[],clock);
  const store=createFixtureUsageStore(db),meter=createDurableManagedMeter(store,policy.entitlement,clock);
  return {db,store,meter,advance:ms=>{now+=ms}};
};
const current=(m,window,bucket)=>m.snapshot(a).counters.find(x=>x.window===window&&x.bucket===bucket)?.count??0;
test("minute refusal increments only minute, accepted replay bypasses windows, rejection is not accepted",()=>{
  const f=fixture();try{
    for(let i=0;i<10;i++)assert.deepEqual(f.meter.charge(a,id(i)),{status:200,charged:true});
    for(let i=0;i<2;i++)assert.deepEqual(f.meter.charge(a,id(100)),{status:429,window:"minute"});
    assert.equal(current(f.meter,"minute","2026-12-05T12:00"),12);
    assert.equal(current(f.meter,"day","2026-12-05"),10);assert.equal(current(f.meter,"month","2026-12"),10);
    assert.deepEqual(f.meter.charge(a,id(0)),{status:200,charged:false});
    assert.equal(f.meter.snapshot(a).units,10);assert.equal(f.meter.snapshot(a).runs.length,10);
    assert.deepEqual(f.meter.charge(b,id(0)),{status:200,charged:true});
    assert.deepEqual(f.meter.charge({...a,accountId:b.accountId},id(0)),{status:403});
    assert.deepEqual(f.meter.snapshot({...a,accountId:b.accountId}),{units:0,runs:[],counters:[]});
    assert.throws(()=>f.meter.charge(a,"bad"),/INVALID_RUN_ID/);
    f.advance(60000);assert.deepEqual(f.meter.charge(a,id(100)),{status:200,charged:true});
    assert.equal(f.meter.snapshot(a).units,11);
  }finally{f.db.close()}
});
test("daily and monthly refusal commit preceding AND refused window increments",()=>{
  const f=fixture();try{
    // Five ten-run minutes reach the real Free daily limit.
    for(let minute=0;minute<5;minute++){for(let i=0;i<10;i++)assert.equal(f.meter.charge(a,id(minute*10+i)).status,200);f.advance(60000);}
    assert.deepEqual(f.meter.charge(a,id(51)),{status:429,window:"day"});
    assert.equal(current(f.meter,"minute","2026-12-05T12:05"),1);
    assert.equal(current(f.meter,"day","2026-12-05"),51);assert.equal(current(f.meter,"month","2026-12"),50);
    assert.equal(f.meter.snapshot(a).units,50);assert.equal(f.meter.snapshot(a).runs.length,50);
    // Seed exactly the real 750-unit monthly allowance across 15 UTC days
    // using valid admitted requests, not direct counter writes.
    f.advance(12*60*60*1000);
    for(let day=0;day<14;day++){
      for(let minute=0;minute<5;minute++){for(let i=0;i<10;i++)assert.equal(f.meter.charge(a,id(1000+day*50+minute*10+i)).status,200);f.advance(60000);}
      f.advance(24*60*60*1000-5*60000);
    }
    const before=f.meter.snapshot(a);assert.equal(before.units,750);
    for(let i=0;i<2;i++)assert.deepEqual(f.meter.charge(a,id(3000)),{status:429,window:"month"});
    const after=f.meter.snapshot(a);assert.equal(after.units,750);assert.deepEqual(after.runs,before.runs);
    assert.equal(current(f.meter,"minute","2026-12-20T00:05"),2);
    assert.equal(current(f.meter,"day","2026-12-20"),2);assert.equal(current(f.meter,"month","2026-12"),752);
  }finally{f.db.close()}
});
test("unexpected SQL failure rolls back partial increments and never admits",()=>{
  const f=fixture();try{
    f.db.exec("CREATE TRIGGER reject_fixture_month BEFORE INSERT ON wave77_usage_counter WHEN NEW.window='month' BEGIN SELECT RAISE(ABORT,'fixture fault'); END;");
    assert.throws(()=>f.meter.charge(a,id(1)),/fixture fault/);
    assert.deepEqual(f.meter.snapshot(a),{units:0,runs:[],counters:[]});
    f.db.exec("DROP TRIGGER reject_fixture_month");
    assert.deepEqual(f.meter.charge(a,id(1)),{status:200,charged:true});
  }finally{f.db.close()}
});
