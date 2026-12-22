import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { requestsPersonalPage, inspectPageIssuance, PERSONAL_PAGE_SCOPE as PAGE } from "./page-oauth-issuance.ts";
import type { VerifiedPageMint } from "./page-oauth-issuance.ts";

const resource = "https://synthetic.invalid/patchboard-private-mcp";
const b = {ref:"g",subject:"user-a",client:"client",resource,account:"jazz-a",board:"b",layerId:null,page:"0123456789abcdef0123456789abcdef",membershipEpoch:"m1"};
const code: VerifiedPageMint = {kind:"code",binding:b,effectiveScopes:[PAGE]};
const refresh: VerifiedPageMint = {kind:"refresh",binding:b,effectiveScopes:[PAGE],prior:{binding:b,scopes:[PAGE,"offline_access"]}};
const fixture = () => {
  const database = new DatabaseSync(":memory:");
  database.exec("CREATE TABLE oauthConsent(referenceId TEXT,userId TEXT,clientId TEXT,scopes TEXT,resources TEXT)");
  database.prepare("INSERT INTO oauthConsent VALUES(?,?,?,?,?)").run(b.ref,b.subject,b.client,JSON.stringify([PAGE,"offline_access"]),JSON.stringify([resource]));
  return {database, resource, liveBinding: async (_ref: string) => b};
};

test("Board-only consent and narrower ordinary scope untouched; Page-mixed or body-only never routes to Board consent", () => {
  assert.equal(requestsPersonalPage({oauth_query:"scope=board%3Aread+board%3Awrite",scope:"board:read"}),false);
  for(const body of [{oauth_query:"scope=board%3Aread&scope=page%3Apersonalize"},{oauth_query:"scope=page%3Apersonalize+offline_access",scope:"board:read"},{scope:PAGE}])
    assert.equal(requestsPersonalPage(body),true);
});

test("Page-free effective scope uses normal path even without a host",async()=>{
  assert.equal(await inspectPageIssuance(undefined,{...code,effectiveScopes:["board:read"]}),"not-page");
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
    assert.equal(await inspectPageIssuance({...h,liveBinding:async()=>nested},{...code,binding:nested}),"page-only");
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
