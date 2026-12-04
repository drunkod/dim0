import assert from "node:assert/strict";

/** Measure actual HTTP /api/me, recording only status, elapsed time and
 * identity-presence booleans. Never persist account IDs, cookies or headers. */
export function watchSessionResponses(page){
  const responses=[];
  const onResponse=response=>{
    if(new URL(response.url()).pathname==="/patchboard-private/api/me")responses.push(response.status());
  };
  page.on("response",onResponse);
  return {responses,stop:()=>page.off("response",onResponse)};
}
export async function verifySession(page,phase,save,expectedAccount){
  const result=await page.evaluate(async()=>{
    const start=performance.now();
    const response=await fetch("/patchboard-private/api/me",{credentials:"include",cache:"no-store"});
    const elapsedMs=Math.round(performance.now()-start);
    const body=await response.json().catch(()=>({}));
    return {status:response.status,elapsedMs,signedIn:body.signedIn===true,hasId:typeof body.id==="string",hasAccount:typeof body.accountId==="string",accountId:body.accountId};
  });
  const {accountId,...safe}=result;
  await save("wave52-me-"+phase,{phase,...safe,accountMatches:expectedAccount===undefined?null:accountId===expectedAccount});
  assert.equal(result.status,200);
  assert.ok(result.signedIn&&result.hasId&&result.hasAccount);
  if(expectedAccount!==undefined)assert.equal(accountId,expectedAccount);
  return {accountId,observation:safe};
}
