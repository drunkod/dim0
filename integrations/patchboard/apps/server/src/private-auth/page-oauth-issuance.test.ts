import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { requestsPersonalPage, inspectPageIssuance, PERSONAL_PAGE_SCOPE as PAGE } from "./page-oauth-issuance.ts";
import type { VerifiedPageMint } from "./page-oauth-issuance.ts";

const resource = "https://synthetic.invalid/patchboard-private-mcp";
const b = {ref:"g",subject:"user-a",client:"client",resource,account:"00000000-0000-4000-8000-000000000003",board:"00000000-0000-4000-8000-000000000004",layerId:null,page:"0123456789abcdef0123456789abcdef",lifetimeId:"00000000-0000-4000-8000-000000000001",membershipEpoch:"00000000-0000-4000-8000-000000000005"};
const code: VerifiedPageMint = {kind:"code",binding:b,authorizedScopes:[PAGE],effectiveScopes:[PAGE]};
const refresh: VerifiedPageMint = {kind:"refresh",binding:b,effectiveScopes:[PAGE],prior:{binding:b,scopes:[PAGE,"offline_access"]}};
const fixture = () => {
  const database = new DatabaseSync(":memory:");
  database.exec("CREATE TABLE oauthConsent(referenceId TEXT,userId TEXT,clientId TEXT,scopes TEXT,resources TEXT)");
  database.prepare("INSERT INTO oauthConsent VALUES(?,?,?,?,?)").run(b.ref,b.subject,b.client,JSON.stringify([PAGE,"offline_access"]),JSON.stringify([resource]));
  return {database, resource, originalConsentBinding: async (_ref: string) => b, liveBinding: async (_ref: string) => b};
};

test("Board-only consent and narrower ordinary scope untouched; Page-mixed or body-only never routes to Board consent", () => {
  assert.equal(requestsPersonalPage({oauth_query:"scope=board%3Aread+board%3Awrite",scope:"board:read"}),false);
  for(const body of [{oauth_query:"scope=board%3Aread&scope=page%3Apersonalize"},{oauth_query:"scope=page%3Apersonalize+offline_access",scope:"board:read"},{scope:PAGE}])
    assert.equal(requestsPersonalPage(body),true);
});

test("Page-free effective scope uses normal path even without a host",async()=>{
  assert.equal(await inspectPageIssuance(undefined,{...code,authorizedScopes:["board:read"],effectiveScopes:["board:read"]}),"not-page");
  assert.equal(await inspectPageIssuance(undefined,code),"deny");
});
test("isolated provider-shaped code and rotation can authorize Page alone, without board permissions",async()=>{
  const h=fixture();try{
    assert.equal(await inspectPageIssuance(h,code),"page-only");
    assert.equal(await inspectPageIssuance(h,refresh),"page-only");
    for(const scope of ["board:read","board:write","table:create"]) {
      assert.equal(await inspectPageIssuance(h,{...code,effectiveScopes:[PAGE,scope]}),"deny");
    }
  }finally{h.database.close();}
});
test("rotation cannot acquire offline permission or change original reference, account, page, or lifetime",async()=>{
  const h=fixture();try{
    for(const k of Object.keys(b)) assert.equal(await inspectPageIssuance(h,{...refresh,prior:{...refresh.prior,binding:{...b,[k]:"other"}}}),"deny");
    assert.equal(await inspectPageIssuance(h,{...refresh,prior:{binding:b,scopes:[PAGE]}}),"deny");
    h.database.prepare("UPDATE oauthConsent SET scopes=?").run(JSON.stringify([PAGE]));
    assert.equal(await inspectPageIssuance(h,refresh),"deny"); // downscoped output still needs approved offline rotation
    assert.equal(await inspectPageIssuance(h,code),"page-only"); // interactive no-refresh grant remains valid
  }finally{h.database.close();}
});
test("root and non-root have explicit, distinct bindings; compact Page IDs are accepted",async()=>{
  const h=fixture();try{
    const nested={...b,layerId:"0123456789abcdef0123456789abcdef"};
    assert.equal(await inspectPageIssuance({...h,originalConsentBinding:async()=>nested,liveBinding:async()=>nested},{...code,binding:nested}),"page-only");
    assert.equal(await inspectPageIssuance(h,{...code,binding:nested}),"deny");
    assert.equal(await inspectPageIssuance(h,{...refresh,prior:{...refresh.prior,binding:nested}}),"deny");
    assert.equal(await inspectPageIssuance(h,{...code,binding:{...b,layerId:""}}),"deny");
  }finally{h.database.close();}
});
test("live consent is exact: wrong subject, client, board-only row, duplicate or wrong resource cannot substitute",async()=>{
  const h=fixture();try{
    for(const sql of ["UPDATE oauthConsent SET userId='B'","UPDATE oauthConsent SET clientId='other'","UPDATE oauthConsent SET referenceId='other'","UPDATE oauthConsent SET scopes='[\"board:read\"]'","UPDATE oauthConsent SET resources='[]'","UPDATE oauthConsent SET scopes='broken'","INSERT INTO oauthConsent SELECT * FROM oauthConsent"]) {
      h.database.exec("SAVEPOINT change");h.database.exec(sql);
      assert.equal(await inspectPageIssuance(h,code),"deny");h.database.exec("ROLLBACK TO change; RELEASE change");
    }
  }finally{h.database.close();}
});
test("absent or revoked canonical binding, changed membership epoch, or missing provider table denies",async()=>{
  const h=fixture();try{
    assert.equal(await inspectPageIssuance({...h,liveBinding:async()=>null},refresh),"deny");
    assert.equal(await inspectPageIssuance({...h,liveBinding:async()=>({...b,membershipEpoch:"m2"})},code),"deny");
    h.database.exec("DROP TABLE oauthConsent");
    assert.equal(await inspectPageIssuance(h,code),"deny");
  }finally{h.database.close();}
});

test("recreating config for the same Note invalidates old code and refresh; only new consent authorizes it",async()=>{
  const h=fixture();try{
    const recreated={...b,lifetimeId:"00000000-0000-4000-8000-000000000002"};
    const sameRef={...h,liveBinding:async()=>recreated};
    assert.equal(await inspectPageIssuance(sameRef,code),"deny");
    assert.equal(await inspectPageIssuance(sameRef,refresh),"deny");

    // Even if a caller re-resolves both exchange inputs from the newly live config,
    // the original immutable consent snapshot must keep the old reference bound.
    assert.equal(await inspectPageIssuance(sameRef,{...code,binding:recreated}),"deny");
    assert.equal(await inspectPageIssuance(sameRef,{...refresh,binding:recreated,prior:{...refresh.prior,binding:recreated}}),"deny");

    const fresh={...recreated,ref:"fresh-consent"};
    h.database.prepare("INSERT INTO oauthConsent SELECT ?,userId,clientId,scopes,resources FROM oauthConsent WHERE referenceId=?").run(fresh.ref,b.ref);
    const freshRef={...h,
      originalConsentBinding:async(ref: string)=>ref===fresh.ref ? fresh : b,
      liveBinding:async(ref: string)=>ref===fresh.ref ? fresh : recreated,
    };
    assert.equal(await inspectPageIssuance(freshRef,{...code,binding:fresh}),"page-only");
    assert.equal(await inspectPageIssuance(freshRef,{...refresh,binding:fresh,prior:{...refresh.prior,binding:fresh}}),"page-only");
    assert.equal(await inspectPageIssuance(freshRef,refresh),"deny");
  }finally{h.database.close();}
});

test("matching Better Auth row alone does not substitute for the original lifetime snapshot",async()=>{
  const h=fixture();try{
    assert.equal(await inspectPageIssuance({...h,originalConsentBinding:async()=>null},code),"deny");
    assert.equal(await inspectPageIssuance({...h,originalConsentBinding:async()=>null},refresh),"deny");
    const {lifetimeId: _missing,...legacy}=b;
    assert.equal(await inspectPageIssuance({...h,originalConsentBinding:async()=>legacy as typeof b},code),"deny");
    const invalid={...code,binding:{...b,lifetimeId:" "}};
    assert.equal(await inspectPageIssuance(h,invalid),"deny");
  }finally{h.database.close();}
});

test("Page-origin code or refresh cannot fall through as an ordinary token after scope attenuation", async()=>{
  const h=fixture();try{
    for(const effectiveScopes of [[],["offline_access"],["board:read"],["board:write"]]){
      assert.equal(await inspectPageIssuance(h,{...code,authorizedScopes:[PAGE,"offline_access"],effectiveScopes}),"deny");
      assert.equal(await inspectPageIssuance(h,{...refresh,effectiveScopes}),"deny");
    }
    assert.equal(await inspectPageIssuance(undefined,{...code,authorizedScopes:["board:read"],effectiveScopes:["board:read"]}),"not-page");
    assert.equal(await inspectPageIssuance(undefined,{...refresh,prior:{binding:b,scopes:["board:read","offline_access"]},effectiveScopes:["board:read"]}),"not-page");
  }finally{h.database.close();}
});

test("a Page scope cannot be acquired after a Board-only authorization or refresh", async()=>{
  const h=fixture();try{
    assert.equal(await inspectPageIssuance(h,{...code,authorizedScopes:["board:read"]}),"deny");
    assert.equal(await inspectPageIssuance(h,{...refresh,prior:{binding:b,scopes:["board:read","offline_access"]}}),"deny");
    assert.equal(await inspectPageIssuance(h,{...code,authorizedScopes:[PAGE,"board:read"]}),"deny");
  }finally{h.database.close();}
});

test("code cannot acquire offline rotation from a saved Page-only consent when final output omitted offline", async()=>{
  const h=fixture();try{
    h.database.prepare("UPDATE oauthConsent SET scopes=?").run(JSON.stringify([PAGE]));
    assert.equal(await inspectPageIssuance(h,{...code,authorizedScopes:[PAGE,"offline_access"]}),"deny");
    assert.equal(await inspectPageIssuance(h,code),"page-only");
  }finally{h.database.close();}
});

test("malformed server-owned Jazz identity is not a valid match even when all observations agree", async()=>{
  const h=fixture();try{
    for(const key of ["account","board","page","layerId","lifetimeId","membershipEpoch"] as const){
      const wrong={...b,[key]:"invalid-id"};
      assert.equal(await inspectPageIssuance({...h,originalConsentBinding:async()=>wrong,liveBinding:async()=>wrong},{...code,binding:wrong}),"deny");
    }
  }finally{h.database.close();}
});
