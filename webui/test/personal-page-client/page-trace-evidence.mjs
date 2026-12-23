import assert from "node:assert/strict";
export function verifyPageTrace(events) {
 let active=null,visible=true;
 const requests=new Map();
 const locator=e=>JSON.stringify([e.accountId,e.boardId,e.noteId,e.layerId??null]);
 const invalidate=()=>{for(const r of requests.values())if(!r.committed){r.invalid=true;if(r.pending)r.mustAbort=true}};
 for(const e of events) {
  if(e.kind==="activate"){
   assert.ok(Number.isSafeInteger(e.generation)&&e.generation>=0);
   if(active){
    assert.ok(e.generation>=active.generation,"generation regressed");
    assert.ok(locator(e)===locator(active)||e.generation>active.generation,"context changed without generation");
    if(e.generation!==active.generation)invalidate();
   }
   active=e;continue;
  }
  if(e.kind==="visibility"){
   assert.equal(typeof e.visible,"boolean");
   visible=e.visible;if(!visible)invalidate();
   continue;
  }
  if(e.kind==="start"){
   assert.ok(active&&visible,"request started without visible activation");
   assert.equal(e.generation,active.generation,"request stale at start");
   assert.equal(locator(e),locator(active),"request locator mismatch");
   assert.ok(!requests.has(e.id),"duplicate request id");
   assert.ok(![...requests.values()].some(r=>r.pending),"overlapping request");
   requests.set(e.id,{...e,pending:true,committed:false,invalid:false,mustAbort:false,aborted:false,response:false});
   continue;
  }
  const r=requests.get(e.id);assert.ok(r,"unobserved request");
  if(e.kind==="abort"){assert.ok(!r.committed,"abort after commit");r.aborted=true;r.invalid=true;r.pending=false;}
  else if(e.kind==="response"){assert.equal(typeof e.ok,"boolean");assert.ok(!r.response,"duplicate response");r.response=true;r.ok=e.ok;}
  else if(e.kind==="finish"){assert.ok(r.response||r.aborted,"finish without response or abort");r.pending=false;}
  else if(e.kind==="commit"){
   assert.ok(active&&visible&&r.response&&r.ok&&!r.invalid&&!r.aborted&&!r.committed,"invalid personal projection commit");
   assert.equal(r.generation,active.generation);assert.equal(locator(r),locator(active));
   r.committed=true;
  } else assert.fail("unknown trace event");
 }
 for(const r of requests.values())assert.ok(!r.mustAbort||r.aborted,"missing observed abort");
 return true;
}
