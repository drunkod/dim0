import assert from "node:assert/strict";

/** Called only for failed turns in the controlled interpreter journey. These
 * assert actual tool responses and canonical inventory, not arbitrary model behavior. */
export function assertFailedCodeResult(phase,result){
  assert.ok(result&&typeof result.error==="string"&&result.error.length>0);
  assert.notEqual(result.ok,true);
  assert.ok(result.stdout===undefined||result.stdout==="");
  if(phase==="timeout")assert.match(result.error,/time limit/i);
  else if(phase==="unavailable"){assert.equal(result.error,"tool_error");assert.equal(result.tool,"code_interpreter");assert.match(result.message,/Code service request failed \(503\)/i);}
  else throw Error("Unexpected negative interpreter phase");
}
export async function assertFailedCodeSave({phase,inventory,turn,requests,writes,expectedRequests,existing}){
  const before=await inventory(),count=writes.length;
  assert.deepEqual(before,[existing]);
  await turn(phase,"Allow once",requests.length);
  assert.equal(requests.length,expectedRequests);
  assert.equal(writes.length,count);
  assert.deepEqual(await inventory(),before);
  return {phase,unchanged:true,entityId:existing.id,version:existing.version,noCanvasWrite:true};
}
