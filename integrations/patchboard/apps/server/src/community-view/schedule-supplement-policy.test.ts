import {test} from "node:test";
import assert from "node:assert/strict";
import {admitScheduleEvent,ordinarySchedulePayload,scheduleFieldWrite,scheduleFingerprint,scheduleSlot} from "./schedule-supplement-policy.ts";

const boardId="board", configId="config", frameId="frame", id="event", expectedConfigVersion=2;
const scope={boardId,id,configId,expectedConfigVersion};
const longBody="Начало: 2027-01-03T10:00:00Z\nМесто сбора: южные ворота\n"+"я".repeat(4000);
const text=(markdown:string)=>({markdown});
const geom=(x:number,y:number,w:number,h:number)=>({nodePosition:{position:{x,y}},nodeSize:{size:{width:w,height:h}}});
function row(id:string,kind:string,props:Record<string,unknown>,version=1){
  return {id,boardId,kind:"node",version,payload:{id,graphUid:boardId,type:"note",style:{type:kind},...props} as Record<string,unknown>};
}
const cfg=row(configId,"text",{label:text("DIM0 Community Page"),content:text(JSON.stringify({template:"schedule",frameId,timeZone:"UTC"}))},2);
const frame=row(frameId,"slide",{properties:geom(0,0,20,20)});
const event=row(id,"rectangle",{properties:geom(0,0,2,2),content:text(longBody),label:text("Велопоездка")});
const edit=(r:typeof event,payload:Record<string,unknown>)=>({...r,payload:{...r.payload,...payload}});
const admitted=(e=event,f=frame,c=cfg)=>admitScheduleEvent([c,f,e],scope);

test("only the current root schedule and a note whose center is inside its saved frame are admitted",()=>{
  assert.equal(admitted(),"ok");
  assert.equal(admitted(edit(event,{properties:geom(18,18,2,2)})),"ok");
  assert.equal(admitted(edit(event,{properties:geom(19,18,2,2)})),"unavailable");
  assert.equal(admitted(edit(event,{parentId:"other"})),"unavailable");
  assert.equal(admitted(edit(event,{sheetParentId:"other"})),"unavailable");
  assert.equal(admitted(edit(event,{graphUid:"other"})),"unavailable");
  assert.equal(admitted(edit(event,{style:{type:"applet"}})),"unavailable");
  assert.equal(admitted(event,edit(frame,{parentId:"other"})),"unavailable");
});

test("wrong, duplicate, stale and malformed shared compositions fail closed",()=>{
  assert.equal(admitScheduleEvent([cfg,frame,event],{...scope,configId:"other"}),"unavailable");
  assert.equal(admitScheduleEvent([cfg,frame,event],{...scope,expectedConfigVersion:77}),"stale");
  assert.equal(admitScheduleEvent([cfg,{...cfg,id:"duplicate",payload:{...cfg.payload,id:"duplicate"}},frame,event],scope),"unavailable");
  for(const spec of [{template:"chronicle",frameId,timeZone:"UTC"},{template:"schedule",frameId,timeZone:"Bad/Zone"},
    {template:"schedule",frameId,timeZone:"UTC",extra:true}]){
    assert.equal(admitted(event,frame,edit(cfg,{content:text(JSON.stringify(spec))})),"unavailable");
  }
});

test("atomic date+supplement and supplement-only preserve unrelated long text",()=>{
  const supplementary="После поездки будут фотографии.";
  assert.deepEqual(scheduleFieldWrite(text(longBody),supplementary),{markdown:longBody,slot:{optionalDescription:supplementary}});
  const later=longBody.replace("10:00","10:30");
  assert.deepEqual(scheduleFieldWrite(text(longBody),supplementary,later),{markdown:later,slot:{optionalDescription:supplementary}});
  assert.deepEqual(scheduleFieldWrite(text(longBody),null),{markdown:longBody,slot:null});
  assert.equal(admitScheduleEvent([cfg,frame,edit(event,{content:text("Будущее событие")})],scope,later),"ok");
  for(const bad of ["","  ","😎".repeat(257)])assert.equal(scheduleFieldWrite(text(longBody),bad),null);
});

test("no receipt-backed payload can be generated from an invalid event time, invalid end or oversized body",()=>{
  for(const body of ["Только текст","Начало: 2027-02-29T10:30Z","Начало: 2027-01-03T10:30",
    "Начало: 2027-01-03T10:30Z\nКонец: 2027-01-03T10:00Z",longBody+"x".repeat(16000)]){
    assert.equal(scheduleFieldWrite(text(body),"supplement"),null);
    assert.equal(admitted(edit(event,{content:text(body)})),"unavailable");
  }
});

test("old whole writes retain the slot, but neither a create nor an ordinary update can set or erase it",()=>{
  const old:Record<string,unknown>={...event.payload,[scheduleSlot]:{optionalDescription:"Optional"}};
  const moved={...event.payload,properties:geom(2,2,2,2)};
  assert.deepEqual(ordinarySchedulePayload(old,moved),{...moved,[scheduleSlot]:old[scheduleSlot]});
  assert.deepEqual(ordinarySchedulePayload(old,{...moved,[scheduleSlot]:{optionalDescription:"Optional"}}),{...moved,[scheduleSlot]:old[scheduleSlot]});
  assert.equal(ordinarySchedulePayload(null,old),null);
  assert.equal(ordinarySchedulePayload(moved,old),null);
  assert.equal(ordinarySchedulePayload(old,{...moved,[scheduleSlot]:null}),null);
  assert.equal(ordinarySchedulePayload(old,{...moved,[scheduleSlot]:{optionalDescription:"different"}}),null);
  assert.equal(ordinarySchedulePayload(null,moved),moved);
});

test("a receipt fingerprint binds entity, shared configuration, versions, supplement and atomic body",()=>{
  const f=(body?:string)=>scheduleFingerprint(boardId,id,1,configId,2,"Supplement",body);
  const a=f();
  assert.match(a,/^[0-9a-f]{64}$/);assert.equal(a,f());
  for(const other of [f(longBody),scheduleFingerprint(boardId,id,1,configId,2,null),
    scheduleFingerprint(boardId,id,1,configId,3,"Supplement"),scheduleFingerprint(boardId,id,2,configId,2,"Supplement"),
    scheduleFingerprint(boardId,id,1,"other",2,"Supplement"),scheduleFingerprint(boardId,"other",1,configId,2,"Supplement")])
    assert.notEqual(a,other);
});
