/** Test-only coexistence gate, used by community-legacy-mcp-baseline-mac.mjs
 * after the native Page scope is mounted. No production imports, Save, Watch,
 * or operator-specific route guesses. Supply the reviewed ops contract. */
import assert from "node:assert/strict";
import {createHash,randomBytes,randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";

const PAGE="page:personalize";
const BOARD=["board:read","board:write"];
const CODE_ERRORS=new Set(["invalid_scope","invalid_target","invalid_request","access_denied","unauthorized_client","invalid_client_metadata"]);
const sorted=a=>[...a].sort();
const scopes=value=>Array.isArray(value)?value:typeof value==="string"?value.trim().split(/\s+/).filter(Boolean):[];

export async function readCoexistenceContract(path,origin){
 const c=JSON.parse(await readFile(path,"utf8"));
 for(const k of ["mcpResourcePath","consentPath","boardSelectLabel","pageSelectLabel","approveButton","readTool","saveTool"]){
  assert.ok(typeof c[k]==="string"&&c[k].trim(),"reviewed mounted Page contract required: "+k);
 }
 for(const k of ["mcpResourcePath","consentPath"]){
  assert.ok(c[k].startsWith("/")&&!c[k].startsWith("//")&&!/[?#]/.test(c[k]),k);
  assert.equal(new URL(c[k],origin).origin,origin);
 }
 assert.notEqual(c.readTool,c.saveTool);
 const flags=c.fixtureFlags??{};
 assert.ok(flags&&typeof flags==="object"&&!Array.isArray(flags));
 for(const [key,value] of Object.entries(flags)){
  assert.match(key,/^(PATCHBOARD_|DIM0_|VITE_)/);
  assert.ok(["0","1","true","false"].includes(value),"reviewed feature flag must use a Boolean value: "+key);
  // Only test-feature flags from reviewed contract; never redirect fixture
  // stores, authentication, server origins or network listeners.
  assert.ok(!/(ROOT|DIR|ORIGIN|URL|PORT|HOST|SECRET|TOKEN|PASSWORD|KEY|DB|STORE|PATH|LISTEN)/i.test(key),"unsafe fixture override: "+key);
 }
 return Object.freeze({...c,fixtureFlags:Object.freeze({...flags})});
}

export async function goldenBoardNames(path){
 const g=JSON.parse(await readFile(path,"utf8"));
 assert.equal(g.sha,"c66ec47d7a346a01a26613d8105fbe8f1136f4c5");
 const read=g.checks.find(c=>c.check==="viewer tools/list"&&c.scope==="board:read").names;
 const write=g.checks.find(c=>c.check==="editor tools/list"&&c.scope==="board:read board:write").names;
 assert.equal(read.length,12);assert.equal(write.length,34);
 return Object.freeze({read:Object.freeze(sorted(read)),write:Object.freeze(sorted(write))});
}

export async function listNames(client){
 const names=[];let cursor,iterations=0;
 do{
  assert.ok(++iterations<=10,"tools/list pagination did not end");
  const result=await client.listTools(cursor?{cursor}:{});
  names.push(...result.tools.map(t=>t.name));cursor=result.nextCursor;
 }while(cursor);
 assert.equal(new Set(names).size,names.length);
 return sorted(names);
}

export async function discoverResource(discover,resource,origin,expectedScopes){
 const unauth=await fetch(resource,{redirect:"manual"});assert.equal(unauth.status,401);
 const header=unauth.headers.get("www-authenticate")||"";
 assert.match(header,/resource_metadata=/);
 const discovery=await discover(resource);
 assert.equal(discovery.resourceMetadata?.resource,resource);
 const provider=discovery.authorizationServerMetadata;
 assert.ok(provider);assert.equal(new URL(provider.issuer).origin,origin);
 for(const name of ["registration_endpoint","authorization_endpoint","token_endpoint"]){
  assert.equal(new URL(provider[name]).origin,origin);
 }
 assert.ok(provider.code_challenge_methods_supported.includes("S256"));
 for(const scope of expectedScopes)assert.ok(provider.scopes_supported?.includes(scope),"issuer scope not advertised: "+scope);
 const resourceScopes=discovery.resourceMetadata?.scopes_supported;
 if(resourceScopes)for(const scope of expectedScopes)assert.ok(resourceScopes.includes(scope),"resource scope not advertised: "+scope);
 return {provider,resourceScopes,issuerScopes:provider.scopes_supported};
}

function confirmedClaims(token,provider,resource,wanted){
 assert.ok(typeof token==="string"&&token.split(".").length===3);
 const claims=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8"));
 assert.equal(claims.iss,provider.issuer);
 assert.deepEqual(Array.isArray(claims.aud)?claims.aud:[claims.aud],[resource]);
 assert.deepEqual(sorted(scopes(claims.scope)),sorted(wanted));
 assert.ok(typeof claims.patchboard_grant_id==="string"&&claims.patchboard_grant_id.length>0);
 return claims;
}
export {confirmedClaims};

async function register(provider,callbackURL,resource,scope){
 const response=await fetch(provider.registration_endpoint,{method:"POST",headers:{"content-type":"application/json"},
  body:JSON.stringify({client_name:"Synthetic DIM0 scope coexistence",application_type:"native",redirect_uris:[callbackURL],
   token_endpoint_auth_method:"none",grant_types:["authorization_code"],response_types:["code"],scope,resources:[resource]})});
 return response;
}
function makeAuthorization(provider,registration,callbackURL,resource,scope){
 const verifier=randomBytes(32).toString("base64url"), state=randomUUID(), authorize=new URL(provider.authorization_endpoint);
 for(const [key,value] of Object.entries({response_type:"code",client_id:registration.client_id,redirect_uri:callbackURL,
  code_challenge:createHash("sha256").update(verifier).digest("base64url"),code_challenge_method:"S256",scope,state,resource}))authorize.searchParams.set(key,value);
 return {authorize,verifier,state};
}

/** Same actual logged-in Viewer, independent explicitly selected Page grant.
 * No MCP Save or browser watch here: that is the native acceptance lane. */
async function pageGrant({actor,provider,contract,resource,origin,callbackURL,board,canonical,expect}){
 const response=await register(provider,callbackURL,resource,PAGE);
 assert.equal(response.status,201,"native Page registration rejected");
 const registration=await response.json();assert.ok(registration.client_id);
 const {authorize,verifier,state}=makeAuthorization(provider,registration,callbackURL,resource,PAGE);
 const consent=await actor.context.newPage();
 try{
  await consent.goto(authorize.href,{waitUntil:"domcontentloaded",timeout:45000});
  await consent.waitForURL(u=>u.origin===origin&&u.pathname===contract.consentPath&&u.searchParams.get("client_id")===registration.client_id,{timeout:30000});
  const intent=new URL(consent.url());assert.ok(intent.searchParams.get("_ba_verified_consent"));
  assert.equal(intent.searchParams.has("code"),false);
  assert.ok((await consent.locator("body").innerText()).includes(PAGE),"original Page permission not visible");
  await consent.getByLabel(contract.boardSelectLabel,{exact:true}).selectOption(board);
  await consent.getByLabel(contract.pageSelectLabel,{exact:true}).selectOption(canonical);
  await consent.getByRole("button",{name:contract.approveButton,exact:true}).click();
  await consent.waitForURL(u=>u.origin===new URL(callbackURL).origin&&u.pathname==="/callback",{timeout:30000});
  const callback=new URL(consent.url());assert.equal(callback.searchParams.get("state"),state);
  const code=callback.searchParams.get("code");assert.ok(code);
  const token=await fetch(provider.token_endpoint,{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},
   body:new URLSearchParams({grant_type:"authorization_code",code,client_id:registration.client_id,redirect_uri:callbackURL,code_verifier:verifier,resource})});
  assert.equal(token.status,200,"Page token endpoint refused exact consent");
  const body=await token.json();assert.equal(body.token_type.toLowerCase(),"bearer");
  assert.equal(body.refresh_token,undefined);assert.equal(body.id_token,undefined);
  const claims=confirmedClaims(body.access_token,provider,resource,[PAGE]);
  assert.deepEqual(scopes(body.scope??claims.scope),[PAGE]);
  return {token:body.access_token,claims};
 }finally{await consent.close()}
}
async function errorCode(response){
 const body=await response.json().catch(()=>null);
 const code=body?.error;
 return typeof code==="string"&&CODE_ERRORS.has(code)?code:null;
}
function callbackError(url,callbackURL,state){
 const callback=new URL(url);
 if(callback.origin!==new URL(callbackURL).origin||callback.pathname!=="/callback")return null;
 assert.equal(callback.searchParams.get("state"),state);
 assert.equal(callback.searchParams.has("code"),false,"forbidden request minted an authorization code");
 const code=callback.searchParams.get("error");
 return CODE_ERRORS.has(code)?code:null;
}

/** Negative grant: accept only explicit OAuth refusal, not timeout/network
 * failure. Preserve exact registered redirect/PKCE and current actor. If the
 * provider routes to real consent, exercise its reviewed controls and require
 * an explicit rejection before any code is minted. */
async function denyGrant({actor,provider,contract,registeredResource,requestedResource,scope,origin,callbackURL,board,canonical}){
 const registrationResponse=await register(provider,callbackURL,registeredResource,scope);
 if(registrationResponse.status>=400&&registrationResponse.status<500){
  const code=await errorCode(registrationResponse);
  assert.ok(code,"DCR rejected for an unrecognized reason");return {at:"registration",code};
 }
 assert.equal(registrationResponse.status,201);
 const registration=await registrationResponse.json();assert.ok(registration.client_id);
 const {authorize,state}=makeAuthorization(provider,registration,callbackURL,requestedResource,scope);
 const page=await actor.context.newPage();
 try{
  const result=await page.goto(authorize.href,{waitUntil:"domcontentloaded",timeout:45000});
  const callback=callbackError(page.url(),callbackURL,state);if(callback)return {at:"authorization",code:callback};
  if(result?.status()>=400&&result.status()<500){
   const code=await errorCode(result);assert.ok(code,"authorization rejected for an unrecognized reason");return {at:"authorization",code};
  }
  const current=new URL(page.url());
  assert.equal(current.origin,origin);assert.equal(current.searchParams.has("code"),false);
  // A legacy Board picker or the exact reviewed Page picker is the only
  // anticipated consent route. Never approve a different page or account.
  assert.ok(current.pathname===contract.consentPath||current.pathname==="/patchboard-private/oauth-consent");
  const pageSelect=page.getByLabel(contract.pageSelectLabel,{exact:true});
  const hasPageSelect=(await pageSelect.count())>0;
  if(hasPageSelect){
   await page.getByLabel(contract.boardSelectLabel,{exact:true}).selectOption(board);
   await pageSelect.selectOption(canonical);
  }else await page.getByLabel("Approved board",{exact:true}).selectOption(board);
  const approve=page.getByRole("button",{name:hasPageSelect?contract.approveButton:"Authorize selected board",exact:true});
  const pendingResponse=page.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).origin===origin&&/consent/i.test(new URL(r.url()).pathname),{timeout:30000});
  await approve.click();
  const response=await pendingResponse;
  if(response.status()>=400&&response.status()<500){
   const code=await errorCode(response);assert.ok(code,"consent rejected for an unrecognized reason");return {at:"consent",code};
  }
  await page.waitForURL(u=>u.origin===new URL(callbackURL).origin&&u.pathname==="/callback",{timeout:30000});
  const code=callbackError(page.url(),callbackURL,state);
  assert.ok(code,"forbidden scope/resource reached consent without explicit refusal");return {at:"consent",code};
 }finally{await page.close()}
}

async function rejectCrossResource(connect,token,otherResource){
 let client;
 try{
  client=await connect(token,otherResource);
  await client.listTools();
 }catch(error){
  if(error?.name==="AssertionError")throw error;
  assert.ok([401,403].includes(error?.code)||[401,403].includes(error?.status)||
    /\b(?:401|403|unauthorized|forbidden)\b/i.test(String(error?.message??"")),
    "cross-resource rejection must be authorization failure, not transport timeout");
  return;
 }finally{await client?.close().catch(()=>{})}
 assert.fail("wrong-resource bearer reached tools/list");
}

export async function verifyMountedCoexistence({contract,golden,origin,boardResource,boardDiscovery,actor,board,canonical,callbackURL,
 boardGrant,viewerRead,editorGrant,discover,connect,deny,readArgs,patchArgs,expect,mark}){
 const pageResource=new URL(contract.mcpResourcePath,origin).href;
 const sameResource=pageResource===boardResource;
 const pageDiscovery=await discoverResource(discover,pageResource,origin,sameResource?[...BOARD,PAGE]:[PAGE]);
 if(!sameResource){
  assert.ok(Array.isArray(boardDiscovery.resourceScopes)&&Array.isArray(pageDiscovery.resourceScopes),"distinct resources must advertise their own scopes");
  assert.equal(boardDiscovery.resourceScopes.includes(PAGE),false);
  for(const s of BOARD)assert.equal(pageDiscovery.resourceScopes.includes(s),false);
 }
 mark("mounted resource discovery",{sameResource,boardResourcePath:new URL(boardResource).pathname,pageResourcePath:new URL(pageResource).pathname,
  boardIssuerScopes:boardDiscovery.issuerScopes,pageIssuerScopes:pageDiscovery.issuerScopes,boardResourceScopes:boardDiscovery.resourceScopes??null,pageResourceScopes:pageDiscovery.resourceScopes??null});
 assert.deepEqual(await listNames(viewerRead.client),golden.read);
 assert.deepEqual(await listNames(boardGrant.client),golden.write);
 assert.deepEqual(await listNames(editorGrant.client),golden.write);
 const checkedBoard=confirmedClaims(boardGrant.token,boardDiscovery.provider,boardResource,BOARD);
 const personal=await pageGrant({actor,provider:pageDiscovery.provider,contract,resource:pageResource,origin,callbackURL,board,canonical,expect});
 assert.equal(personal.claims.sub,checkedBoard.sub,"both synthetic grants belong to same Viewer");
 assert.notEqual(personal.claims.patchboard_grant_id,checkedBoard.patchboard_grant_id,"scope families must not reuse grant lineage");
 const pageClient=await connect(personal.token,pageResource);
 try{
  assert.deepEqual(await listNames(pageClient),sorted([contract.readTool,contract.saveTool]));
  // Retain concurrently live legacy inventory after separate Page consent.
  assert.deepEqual(await listNames(boardGrant.client),golden.write);
  await deny(boardGrant.client,contract.readTool,{}, {absent:true});
  await deny(pageClient,"get_canvas_entity",readArgs,{absent:true});
  await deny(pageClient,"patch_canvas_entity",patchArgs,{absent:true});
  if(!sameResource){
   await rejectCrossResource(connect,boardGrant.token,pageResource);
   await rejectCrossResource(connect,personal.token,boardResource);
  }
  const negative={actor,provider:pageDiscovery.provider,contract,registeredResource:pageResource,origin,callbackURL,board,canonical};
  const mixed=await denyGrant({...negative,requestedResource:pageResource,scope:"board:read page:personalize"});
  const wrongResource=sameResource?new URL("/patchboard-private/mcp-unapproved-resource",origin).href:boardResource;
  const wrong=await denyGrant({...negative,requestedResource:wrongResource,scope:PAGE});
  assert.deepEqual(await listNames(boardGrant.client),golden.write);
  assert.deepEqual(await listNames(pageClient),sorted([contract.readTool,contract.saveTool]));
  mark("coexisting Board and Page grant families preserve exact golden inventory; mixed and wrong-resource authorization explicitly rejected",
   {sameResource,legacyRead:golden.read.length,legacyWrite:golden.write.length,pageTools:sorted([contract.readTool,contract.saveTool]),mixed,wrong});
 }finally{await pageClient.close().catch(()=>{})}
}
