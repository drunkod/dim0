import assert from "node:assert/strict";
/** Synthetic observation checker; complements cancellation/activation trace checks.
 * Only actual applied/displayed personal snapshots advance the high-water mark.
 * Merely received stale/out-of-order responses may be discarded by the UI. */
export function verifyPersonalVersionTrace(events) {
 let active=null,visible=true;
 const high=new Map();
 function key(b) {
  assert.ok(b&&typeof b==="object","binding required");
  for(const k of ["accountId","boardId","noteId","lifetimeId","membershipEpoch"])
   assert.ok(typeof b[k]==="string"&&b[k].length>0,"complete binding required");
  assert.ok(b.layerId==null||typeof b.layerId==="string"&&b.layerId.length>0,"invalid layer");
  return JSON.stringify([b.accountId,b.boardId,b.noteId,b.layerId??null,b.lifetimeId,b.membershipEpoch]);
 }
 for(const e of events) {
  if(e.kind==="activate"){assert.ok(Number.isSafeInteger(e.generation)&&e.generation>=0,"activation generation required");active={key:key(e.binding),generation:e.generation};continue}
  if(e.kind==="visibility"){assert.equal(typeof e.visible,"boolean");visible=e.visible;continue}
  if(e.kind==="deactivate"){active=null;continue}
  assert.ok(e.kind==="response"||e.kind==="apply","unknown version observation");
  const k=key(e.binding);
  assert.ok(Number.isSafeInteger(e.version)&&e.version>=0,"invalid snapshot version");
  if(e.kind==="response")continue;
  assert.ok(visible&&active?.key===k&&e.generation===active.generation,"snapshot applied outside current visible binding or generation");
  assert.ok(typeof e.projectionFingerprint==="string"&&e.projectionFingerprint.length>0,"projection fingerprint required");
  const previous=high.get(k);
  assert.ok(!previous||e.version>=previous.version,"personal projection version regressed");
  if(previous?.version===e.version)assert.equal(e.projectionFingerprint,previous.fingerprint,"same-version projection diverged");
  high.set(k,{version:e.version,fingerprint:e.projectionFingerprint});
 }
 return true;
}
