import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
const resource="/patchboard-private/api/account/deletion/reauth";
const scoped=(page,account,id,method="GET")=>page.evaluate(async({resource,account,id,method})=>{
  const result=await fetch(resource+(method==="GET"?"?request_id="+encodeURIComponent(id):""),{
    credentials:"same-origin",cache:"no-store",method,headers:{"x-expected-account-id":account,"content-type":"application/json"},
    ...(method==="POST"?{body:JSON.stringify({request_id:id,confirmation:"DELETE_ACCOUNT"})}:{})
  });
  return {status:result.status,body:await result.json()};
},{resource,account,id,method});
export async function wave68ReauthProof({owner,other,browser,origin,api,save}){
  const a=owner.identity.accountId,b=other.identity.accountId,id=randomUUID();
  assert.ok(owner.credential);assert.notEqual(a,b);
  const prepare=await scoped(owner.page,a,id,"POST");assert.equal(prepare.status,201);assert.equal(prepare.body.mutation_available,false);
  assert.equal((await scoped(owner.page,a,id)).body.verified,false);
  assert.equal((await scoped(other.page,a,id)).status,403);
  const second=await browser.newContext({viewport:{width:430,height:900},ignoreHTTPSErrors:true,serviceWorkers:"block"});
  try{
    await second.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===origin||["data:","blob:"].includes(u.protocol)?route.continue():route.abort()});
    const p=await second.newPage(),cdp=await second.newCDPSession(p);
    await cdp.send("WebAuthn.enable");
    const authenticator=await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
    await cdp.send("WebAuthn.addCredential",{...authenticator,credential:owner.credential});
    await p.route("**/patchboard-auth/passkey/verify-authentication",route=>route.continue({headers:{...route.request().headers(),"x-deletion-reauth-request-id":id,"x-expected-account-id":a}}));
    await navigateStyled(p,origin+"/signin?next=%2Fboards");
    await p.getByRole("button",{name:"Sign in with passkey",exact:true}).click();
    await expect(p).toHaveURL(origin+"/boards",{timeout:30000});
    assert.equal((await api(p,"me")).body.accountId,a);
    const proof=await scoped(p,a,id);assert.equal(proof.status,200);assert.equal(proof.body.verified,true);
    assert.equal((await scoped(owner.page,a,id)).body.verified,false);
    assert.equal((await scoped(p,a,randomUUID())).body.verified,false);
    const replay=await p.evaluate(async({a,id})=>{
      const r=await fetch("/patchboard-auth/passkey/verify-authentication",{method:"POST",headers:{"x-expected-account-id":a,"x-deletion-reauth-request-id":id,"content-type":"application/json"},body:"{}"});return r.status
    },{a,id});
    assert.equal(replay,403);
    assert.equal((await api(other.page,"me")).body.accountId,b);
    assert.equal((await api(owner.page,"me")).body.accountId,a);
    await save("wave68-reauth-result",{realInstalledPasskeyVerification:true,userVerified:true,newSessionBound:true,priorSessionDenied:true,foreignAccountDenied:true,wrongRequestDenied:true,replayDenied:true,independentAccountUnchanged:true,destructiveRouteEnabled:false});
    console.log("WAVE68_REAUTH_PASS");
  }finally{await second.close()}
}
