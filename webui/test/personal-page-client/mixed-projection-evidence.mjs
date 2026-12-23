import assert from "node:assert/strict";
/** Synthetic mixed-role observation accounting. Never issues any requests. */
export function verifyMixedProjectionTrace(events) {
 const surfaces=new Map(),personal=new Map(),pending=new Map(),seen=new Map();
 let shared=null,scopeId=null;
 const personalKey=s=>JSON.stringify([s.actor,s.scopeId,s.bindingKey]);
 const eligible=s=>s.admission==="allowed"&&s.view==="Page"&&["Viewer","Editor"].includes(s.role)&&s.binding==="valid"&&typeof s.bindingKey==="string"&&s.bindingKey.length>0;
 for(const e of events) {
  switch(e.kind) {
   case "surface":
    assert.ok(["Viewer","Editor","Organizer","Owner"].includes(e.role)&&["Page","Board","Applet"].includes(e.view),"unknown role/surface");
    assert.ok(["allowed","denied","unknown"].includes(e.admission),"unknown admission");
    assert.ok(["valid","absent","denied","stale","revoked"].includes(e.binding),"unknown binding");
    assert.ok(typeof e.scopeId==="string"&&e.scopeId,"one confirmed shared scope required");
    scopeId??=e.scopeId;assert.equal(e.scopeId,scopeId,"mixed trace must cover one shared scope");
    surfaces.set(e.id,e);seen.delete(e.id);break;
   case "shared-change":
    assert.ok(Number.isSafeInteger(e.version)&&e.version>=0&&typeof e.fingerprint==="string","invalid shared source observation");
    assert.ok(!shared||e.version>=shared.version,"shared source regressed");
    shared=e;break;
   case "personal-change":
    const admitted=[...surfaces.values()].find(s=>s.actor===e.actor&&s.scopeId===e.scopeId&&s.bindingKey===e.bindingKey&&eligible(s));
    assert.ok(admitted,"personal change without admitted role/binding");
    assert.ok(Number.isSafeInteger(e.version)&&e.version>=0&&typeof e.fingerprint==="string","invalid personal source observation");
    personal.set(personalKey(admitted),e);break;
   case "read-start": {
    const s=surfaces.get(e.surfaceId);
    assert.ok(s&&eligible(s),"personal request on shared or ineligible surface");
    assert.ok(!pending.has(s.actor),"same actor overlapping personal request");
    pending.set(s.actor,{surfaceId:e.surfaceId,id:e.id});break;
   }
   case "read-end": {
    const s=surfaces.get(e.surfaceId),r=s&&pending.get(s.actor);
    assert.ok(r&&r.id===e.id&&r.surfaceId===e.surfaceId,"unobserved personal request end");
    pending.delete(s.actor);break;
   }
   case "observe": {
    const s=surfaces.get(e.surfaceId);assert.ok(s,"unobserved surface");
    if(s.admission!=="allowed"){
     assert.equal(e.sharedVisible,false,"protected projection shown without admission");
     assert.equal(e.personal,null,"private projection shown without admission");
    }else{
     assert.ok(shared&&e.sharedVisible===true,"available shared baseline missing");
     assert.equal(e.sharedVersion,shared.version,"shared revision not propagated");
     assert.equal(e.sharedFingerprint,shared.fingerprint,"shared source changed independently");
     const p=eligible(s)?personal.get(personalKey(s)):null;
     assert.deepEqual(e.personal,p?{version:p.version,fingerprint:p.fingerprint}:null,"mixed role or actor projection drift");
    }
    seen.set(e.surfaceId,e);break;
   }
   case "barrier":
    for(const [id,s] of surfaces){
     const latest=seen.get(id);assert.ok(latest,"surface absent at convergence barrier");
     if(s.admission==="allowed"){
      assert.equal(latest.sharedVersion,shared?.version,"shared update not observed at barrier");
      const p=eligible(s)?personal.get(personalKey(s)):null;
      assert.deepEqual(latest.personal,p?{version:p.version,fingerprint:p.fingerprint}:null,"personal update not observed at barrier");
     }
    }
    break;
   default:assert.fail("unknown projection observation");
  }
 }
 assert.equal(pending.size,0,"personal request not finished");
 return true;
}
