import assert from 'node:assert/strict';import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {chromium,expect} from '../../../../webui/node_modules/@playwright/test/index.mjs';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
const origin=process.env.PATCHBOARD_PRIVATE_ORIGIN,mcpURL=origin+'/patchboard-private-mcp',issuedTokens=new Map();const page=null;
async function discoverFromMcpResource(resourceUrl) {
  const challenge = await fetch(resourceUrl, { method: "GET", redirect: "manual" });
  assert.equal(challenge.status, 401, "MCP must challenge unauthenticated clients");
  const header = challenge.headers.get("www-authenticate") ?? "";
  const resourceMetadataMatch = header.match(/resource_metadata="([^"]+)"/);
  assert.ok(resourceMetadataMatch, "401 must advertise RFC 9728 resource metadata");
  const resourceMetadataUrl = new URL(resourceMetadataMatch[1]);
  assert.equal(resourceMetadataUrl.origin, new URL(resourceUrl).origin);
  const resourceResponse = await fetch(resourceMetadataUrl);
  assert.equal(resourceResponse.status, 200, "Protected resource metadata must be public");
  const resource = await resourceResponse.json();
  assert.equal(resource.resource, resourceUrl);
  assert.ok(Array.isArray(resource.authorization_servers) &&
    resource.authorization_servers.length, "Resource must advertise an issuer");
  const issuer = resource.authorization_servers[0];
  const issuerUrl = new URL(issuer);
  assert.equal(issuerUrl.origin, new URL(resourceUrl).origin);
  assert.ok(issuerUrl.pathname !== "/", "Test the RFC 8414 issuer-path rule");
  const metadataUrl = new URL(
    "/.well-known/oauth-authorization-server" + issuerUrl.pathname,
    issuerUrl.origin,
  );
  const metadataResponse = await fetch(metadataUrl);
  assert.equal(metadataResponse.status, 200,
    "RFC 8414 discovery failed at " + metadataUrl.href);
  const provider = await metadataResponse.json();
  assert.equal(provider.issuer, issuer, "OAuth metadata must preserve issuer");
  for (const endpoint of ["registration_endpoint","authorization_endpoint","token_endpoint"]) {
    assert.ok(typeof provider[endpoint] === "string", "Missing " + endpoint);
    assert.equal(new URL(provider[endpoint]).origin, issuerUrl.origin);
    assert.ok(new URL(provider[endpoint]).pathname.startsWith(issuerUrl.pathname + "/"),
      "Provider endpoint must belong to the discovered issuer path");
  }
  assert.ok(provider.code_challenge_methods_supported?.includes("S256"));
  const registrationEndpoint = new URL(provider.registration_endpoint);
  const tokenEndpoint = new URL(provider.token_endpoint);
  const authEndpoint = new URL(provider.authorization_endpoint);
  console.log("PRIVATE_OAUTH_DISCOVERY_FROM_MCP_ONLY_PASS", JSON.stringify({
    resourceMetadata: resourceMetadataUrl.href, issuer, metadataUrl: metadataUrl.href,
    registrationEndpoint: registrationEndpoint.href, tokenEndpoint: tokenEndpoint.href,
    authorizationEndpoint: authEndpoint.href,
  }));
  return provider;
}
const discoveredOAuth = await discoverFromMcpResource(mcpURL);
async function oauthGrant(grantScopes, targetPage = page, selectedBoardId) {
  const response = await fetch(discoveredOAuth.registration_endpoint, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "Patchboard OAuth acceptance",
      application_type: "native",
      redirect_uris: ["http://127.0.0.1:7432/callback"],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: grantScopes,
    }),
  });
  const registrationBody = await response.text();
  assert.equal(response.status, 201, registrationBody);
  const { client_id } = JSON.parse(registrationBody);
  assert.ok(client_id);

  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const state = randomUUID();
  const authorize = new URL(discoveredOAuth.authorization_endpoint);
  for (const [key, value] of Object.entries({
    response_type: "code", client_id,
    redirect_uri: "http://127.0.0.1:7432/callback",
    code_challenge: challenge, code_challenge_method: "S256",
    scope: grantScopes, state, resource: mcpURL,
  })) authorize.searchParams.set(key, value);
  // An existing Foldkit navigation may race OAuth's 302 on Linux.
  // A stale dashboard/login URL is NEVER evidence that a new OAuth flow
  // started. Require this newly registered client ID in the signed URL.
  const expectedConsentRedirect = location => location.origin === origin &&
    location.searchParams.get("client_id") === client_id &&
    (location.pathname === "/patchboard-private/" ||
      location.pathname === "/patchboard-private/oauth-consent");
  // Allow any prior sign-out or Foldkit redirect to settle before beginning
  // this unique OAuth client request. Never interpret a stale URL as consent.
  await targetPage.waitForLoadState("domcontentloaded");
  let arrived = false;
  for (let attempt = 0; attempt < 4 && !arrived; attempt++) {
    try {
      await targetPage.goto(authorize.href, { waitUntil: "domcontentloaded" });
    } catch (error) {
      if (!/ERR_ABORTED|interrupted by another navigation/.test(String(error))) throw error;
    }
    try {
      await targetPage.waitForURL(expectedConsentRedirect, { timeout: 4500 });
      arrived = true;
    } catch {
      if (attempt === 3) throw new Error("OAuth redirect not reached for selected client");
    }
  }
  if (new URL(targetPage.url()).pathname === "/patchboard-private/") {
    await expect(targetPage.getByRole("heading", { name: "Sign in to your private board" }))
      .toBeVisible({ timeout: 15000 });
    await targetPage.getByRole("button", { name: "Sign in with passkey" }).click();
  }
  await expect(targetPage.getByRole("heading", { name: "Authorize a Patchboard connection" }))
    .toBeVisible({ timeout: 15000 });
  assert.ok(targetPage.url().includes("/patchboard-private/oauth-consent"));
  assert.ok((await targetPage.textContent("main")).includes(grantScopes.split(" ")[0]));
  assert.ok(selectedBoardId, "OAuth consent must select one board");
  await targetPage.getByLabel("Approved board").selectOption(selectedBoardId);
  await targetPage.getByRole("button", { name: "Authorize selected board" }).click();
  await targetPage.waitForURL(u => u.hostname === "127.0.0.1" && u.port === "7432",
    { timeout: 9000, waitUntil: "commit" });
  const callback = new URL(targetPage.url());
  assert.equal(callback.searchParams.get("state"), state);
  const code = callback.searchParams.get("code");
  assert.ok(code, callback.toString());
  const result = await fetch(discoveredOAuth.token_endpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code", code, client_id,
      redirect_uri: "http://127.0.0.1:7432/callback",
      code_verifier: verifier, resource: mcpURL,
    }),
  });
  const raw = await result.text();
  assert.equal(result.status, 200, raw);
  const tokens = JSON.parse(raw);
  assert.ok(tokens.access_token && tokens.token_type.toLowerCase() === "bearer");
  issuedTokens.set(tokens.access_token, {
    refreshToken: tokens.refresh_token, clientId: client_id,
  });
  console.log("OAUTH_CODE_PKCE_CONSENT_PASS", JSON.stringify({
    scope: grantScopes, tokenExpiresIn: tokens.expires_in,
  }));
  return tokens.access_token;
}

const browser=await chromium.launch({executablePath:process.env.QA_CHROME||'/usr/bin/chromium',headless:true});
assert.equal(new URL(origin).hostname,'localhost');
const form='<Widget><div><input placeholder="Draft" /><button>Save</button></div></Widget>';
async function actor(){const ctx=await browser.newContext(), p=await ctx.newPage(), cdp=await ctx.newCDPSession(p);
 await cdp.send('WebAuthn.enable');await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
 await ctx.route('http://127.0.0.1:7432/**',route=>route.fulfill({status:200,body:'QA callback'}));
 await p.goto(origin+process.env.QA_393_PAGE);await p.getByRole('button',{name:'Register synthetic user'}).click();await expect(p.locator('#register')).toHaveText('Registered',{timeout:15000});
 return p;}
async function call(p,path,data){return p.evaluate(async ({path,data})=>{const r=await fetch('/patchboard-private/api/'+path,data?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}:{});if(!r.ok)throw Error(path.split('?')[0]+': HTTP '+r.status); return r.json();},{path,data});}
async function conn(token){const c=new Client({name:'dim0-393-positive',version:'1'},{capabilities:{}});await c.connect(new StreamableHTTPClientTransport(new URL(mcpURL),{requestInit:{headers:{authorization:'Bearer '+token}}}));return c;}
async function tool(c,name,args){const reply=await c.callTool({name,arguments:args});if(reply.isError)throw Error(name+': '+reply.content[0].text);return JSON.parse(reply.content[0].text);}
try {const owner=await actor(), viewer=await actor();console.log('PASS synthetic owner/viewer passkey');
 const {board_id:b}=await call(owner,'boards',{title:'#393 isolated explicit form'});
 const inv=await call(owner,'invite',{board_id:b,role:'viewer'});await call(viewer,'join',{board_id:b,token:new URL(inv.invite_url).searchParams.get('invite')});
 const writer=await conn(await oauthGrant('board:read board:write',owner,b));
 try{
 const list=await writer.listTools();assert.ok(['learn_generate_applet','write_note'].every(n=>list.tools.some(t=>t.name===n)));
 await tool(writer,'learn_generate_applet',{board_id:b});
 const n=randomUUID(), ent=await tool(writer,'write_note',{board_id:b,parent_id:null,id:n,note_type:'applet',x:30,y:40,title:'Explicit save form',markdown:form});assert.equal(ent.id,n);
 const applets=await tool(writer,'list_canvas_entities',{board_id:b,parent_id:null});assert.equal(applets.entities.length,1);assert.equal(applets.entities[0].id,n);
 console.log('PASS scoped SDK learn/write_note single canonical Applet ROOT');
 const url=origin+process.env.QA_393_PAGE+'?board='+b+'&note='+n;
 let writes=[];owner.on('request',req=>{if(req.method()==='POST'&&new URL(req.url()).pathname==='/patchboard-private/api/applet-state')writes.push(req.postDataJSON())}); for(const p of [owner,viewer]){await p.goto(url);await expect(p.locator('section')).toBeVisible({timeout:10000});}
 assert.equal(await owner.locator('body').getAttribute('data-role'),'owner');assert.equal(await viewer.locator('body').getAttribute('data-role'),'viewer');
 const card=owner.getByRole('region',{name:'Applet card'});assert.equal(await card.getAttribute('data-selected'),'false');
 await card.click({position:{x:10,y:10}});await expect(card).toHaveAttribute('data-selected','true');await owner.getByRole('textbox').click();
 await owner.keyboard.type('Fresh ordinary text');await owner.waitForTimeout(650);
 assert.equal(writes.length,0);assert.equal((await call(viewer,'applet-state?board_id='+b+'&note_id='+n)).version,0);
 await owner.getByRole('button',{name:'Save',exact:true}).click();
 await expect(owner.locator('#saved')).toHaveText('Fresh ordinary text');assert.equal(writes.length,1);
 assert.deepEqual(writes[0],{board_id:b,note_id:n,expected_version:0,value:{saved:'Fresh ordinary text'}});await viewer.reload();
 const reopened=await call(viewer,'applet-state?board_id='+b+'&note_id='+n); assert.deepEqual(reopened.value,{saved:'Fresh ordinary text'}); assert.equal(reopened.version,1); await expect(viewer.locator('#saved')).toHaveText('Fresh ordinary text');await expect(viewer.locator('#ver')).toHaveText('1');await expect(viewer.getByRole('button',{name:'Save',exact:true})).toBeDisabled();assert.equal(writes.length,1);
 console.log('PASS real Effect 4.2 + browser pointer/select/type without force; zero draft POST; one 0->1 CAS; independent reopened authorized Viewer sees saved value');
 }finally{await writer.close()}
}finally{await browser.close()}
