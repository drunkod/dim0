import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { Readable } from "node:stream";
import { createContext, SourceTextModule, SyntheticModule } from "node:vm";
import test from "node:test";

const origin = "https://synthetic.invalid";
const board = "00000000-0000-4000-8000-000000000001";
// Exercise the source HTTP handler unchanged with synthetic auth/Jazz ports.
// This is NOT a Better Auth or Jazz run. No networking or credential creation.
async function fixture() {
  const sources = {};
  const calls = [];
  const ctx = createContext({ URL, URLSearchParams, Headers, Request, Response, Buffer, console });
  for (const name of ["http", "page-oauth-issuance"]) {
    const source = await readFile(new URL("./"+name+".ts",import.meta.url),"utf8");
    sources[name] = new SourceTextModule(stripTypeScriptTypes(source),{context:ctx});
  }
  const bindings = {
    "./auth.ts":{auth:{api:{getSession:async()=>({user:{id:"synthetic-a"}})},handler:async req=>{
      calls.push("provider"); const body=await req.json();
      return Response.json({url:origin+"/done?"+(body.accept?"code=test-code":"error=access_denied")});
    }}},
    "./config.ts":{privateAuthConfig:()=>({origin})},
    "../qa-https-catalog-profile.ts":{qaHttpsCatalogProfile:()=>null},
    "./db.ts":{privateAuthDatabase:()=>({})},
    "./member-directory.ts":{tryRememberJazzMemberIdentity:()=>{}},
    "./enrollment.ts":{EnrollmentLimitReached:class extends Error{},newRegistrationIntent:()=>{}},
    "./oauth-ui.ts":{oauthConsentPage:()=>{}},
    "@patchboard/jazz-schema":{app:{}},
    "./grants.ts":{createPendingGrant:()=>{calls.push("board-grant");return "g";},discardGrant:()=>calls.push("discard"),
      grantBoardForConsent:async()=>{calls.push("board-consent");},withConsentGrant:async(_id,fn)=>fn()},
    "../stripe-test-webhook.ts":{stripeTestWebhookRequest:()=>{}},
    "../account-adapters/account-deletion-reauth.ts":{verifyDeletionPasskeyRequest:()=>{}},
    "../account-adapters/account-deletion-fence.ts":{deletionFenced:()=>false},
    "../account-adapters/account-native-work.ts":{runNativeAccountRequest:async(_db,_id,_req,fn)=>fn()},
  };
  await sources.http.link(async spec=>{
    if (spec === "./page-oauth-issuance.ts") return sources["page-oauth-issuance"];
    const values=bindings[spec];
    assert.ok(values, "Unexpected import "+spec);
    return new SyntheticModule(Object.keys(values), function(){for(const [key,value] of Object.entries(values))this.setExport(key,value);},{context:ctx});
  });
  await sources.http.evaluate();
  return {calls,send:async(body)=>{
    const bytes=Buffer.from(JSON.stringify(body));
    const req=Object.assign(Readable.from([bytes]),{url:"/patchboard-auth/oauth2/consent",method:"POST",
      headers:{origin,"content-type":"application/json"}});
    return await new Promise((resolve,reject)=>{
      const res={statusCode:0,setHeader(){},end(data){resolve({status:this.statusCode,body:JSON.parse(data.toString())});},writeHead(s){this.statusCode=s;}};
      if (!sources.http.namespace.handlePrivateAuth(req,res,{},async()=>"jazz-a",async()=>{throw Error("unexpected afterAuth");})) reject(Error("unhandled"));
    });
  }};
}

test("actual consent handler blocks Page-only before any Board grant or provider invocation",async()=>{
  const h=await fixture(); const r=await h.send({accept:true,board_id:board,oauth_query:"scope=page%3Apersonalize&client_id=c"});
  assert.deepEqual(r,{status:400,body:{error:"invalid_scope"}});assert.deepEqual(h.calls,[]);
});
test("actual consent handler leaves ordinary Board issuance on its original path",async()=>{
  const h=await fixture(); const r=await h.send({accept:true,board_id:board,oauth_query:"scope=board%3Aread&client_id=c"});
  assert.equal(r.status,200);assert.deepEqual(h.calls,["board-consent","board-grant","provider"]);
});
test("actual consent handler still forwards explicit decline without creating any grant",async()=>{
  const h=await fixture(); const r=await h.send({accept:false,oauth_query:"scope=page%3Apersonalize&client_id=c"});
  assert.equal(r.status,200);assert.deepEqual(h.calls,["provider"]);
});
