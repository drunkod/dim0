import assert from "node:assert/strict";
/** Synthetic navigation observation adjunct. No browser, routing or requests. */
export function verifyPageNavigationTrace(events) {
 let nav=null,confirmed=null,active=null,pendingReset=null,equivalentIds=new Set();
 const scope=x=>JSON.stringify([x.boardId,x.layerId??null]);
 const target=x=>JSON.stringify([x.mode,x.boardId,x.layerId??null]);
 const eligible=()=>nav?.mode==="Page";
 for(const e of events) {
  switch(e.kind) {
   case "navigate": {
    assert.ok(["menu","history","folder"].includes(e.via),"navigation origin required");
    assert.ok(["Page","Board","Applet"].includes(e.mode),"unknown view mode");
    const same=nav&&target(e)===target(nav);
    if(same){
     assert.ok(!e.forceReset,"same target need not recreate personal source");
     equivalentIds.add(e.navId);nav={...nav,navId:e.navId};break;
    }
    assert.ok(!pendingReset,"previous changed source has not reset");
    if(active)pendingReset=active;
    active=null;confirmed=null;nav=e;equivalentIds=new Set([e.navId]);
    break;
   }
   case "source-reset":
    assert.ok(pendingReset&&e.generation===pendingReset.generation,"unexpected or wrong source reset");
    pendingReset=null;break;
   case "confirm":
    assert.ok(eligible()&&equivalentIds.has(e.navId)&&scope(e)===scope(nav),"stale or wrong locator confirmation");
    assert.ok(typeof e.noteId==="string"&&e.noteId,"canonical Note not confirmed");
    if(active)assert.equal(e.noteId,active.noteId,"active canonical target drift");
    confirmed=e;break;
   case "activate":
    assert.ok(eligible()&&confirmed&&!pendingReset&&!active,"activation requires confirmed target and cleared old source");
    assert.ok(equivalentIds.has(e.navId),"activation navigation drift");assert.equal(scope(e),scope(confirmed));assert.equal(e.noteId,confirmed.noteId);
    assert.ok(Number.isSafeInteger(e.generation)&&e.generation>=0);
    active=e;break;
   case "personal-request":
    assert.ok(eligible()&&confirmed&&active&&!pendingReset,"personal request outside confirmed Page");
    assert.equal(e.generation,active.generation);assert.equal(scope(e),scope(active));assert.equal(e.noteId,active.noteId);
    break;
   default:assert.fail("unknown navigation observation");
  }
 }
 assert.equal(pendingReset,null,"changed source reset not observed");
 return true;
}
