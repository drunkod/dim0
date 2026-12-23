import assert from "node:assert/strict";
/** Synthetic observer only. No fetching, timers, auth, or production retries. */
export function verifyBootstrapRecoveryTrace(events) {
 let visible=true,active=null,lastGeneration=-1,freshMe=null,binding=null,latestBootstrap=null;
 const calls=new Map();
 const locator=x=>JSON.stringify([x.accountId,x.boardId,x.noteId,x.layerId??null]);
 const current=x=>active&&x.generation===active.generation&&locator(x)===locator(active);
 for (const e of events) {
  switch(e.kind) {
   case "visibility":
    assert.equal(typeof e.visible,"boolean");
    visible=e.visible;
    if(!visible){active=null;freshMe=null;binding=null;latestBootstrap=null;}
    break;
   case "activate":
    assert.ok(visible,"activation while hidden");
    assert.ok(Number.isSafeInteger(e.generation)&&e.generation>lastGeneration,"fresh activation generation required");
    for(const k of ["accountId","boardId","noteId"])assert.ok(typeof e[k]==="string"&&e[k],"incomplete activation");
    assert.ok(e.layerId==null||typeof e.layerId==="string"&&e.layerId.length>0,"invalid layer");
    lastGeneration=e.generation;active=e;freshMe=null;binding=null;latestBootstrap=null;
    break;
   case "me":
    assert.ok(visible&&active&&e.generation===active.generation&&e.signedIn===true,"fresh signed-in account required");
    assert.equal(e.accountId,active.accountId,"account drift");
    freshMe=e;break;
   case "bootstrap-start":
    assert.ok(visible&&current(e)&&freshMe?.generation===active.generation,"bootstrap without visible revalidated activation");
    assert.ok(!calls.has(e.id),"duplicate bootstrap id");
    binding=null;latestBootstrap=e.id;
    calls.set(e.id,{...e,result:null});
    break;
   case "bootstrap-result": {
    const call=calls.get(e.id);assert.ok(call&&!call.result,"unobserved or duplicate bootstrap result");
    assert.ok(Number.isSafeInteger(e.status)&&e.status>=100&&e.status<=599,"invalid HTTP status");
    call.result=e;break;
   }
   case "binding-accept": {
    const call=calls.get(e.id);assert.ok(visible&&call&&e.id===latestBootstrap&&current(call)&&freshMe?.generation===active.generation,"obsolete bootstrap cannot bind");
    assert.equal(call.result?.status,200,"non-success bootstrap cannot bind");
    assert.ok(current(e),"binding locator drift");
    assert.equal(locator(call.result.binding),locator(active),"bootstrap response locator drift");
    for(const k of ["lifetimeId","membershipEpoch"]){
     assert.ok(typeof e[k]==="string"&&e[k],"incomplete durable binding");
     assert.equal(e[k],call.result.binding[k],"binding receipt drift");
    }
    binding=e;break;
   }
   case "read-start":
    assert.ok(visible&&current(e)&&binding,"read before visible authorized binding");
    for(const k of ["lifetimeId","membershipEpoch"])assert.equal(e[k],binding[k],"read binding drift");
    break;
   default: assert.fail("unknown bootstrap recovery observation");
  }
 }
 return true;
}
