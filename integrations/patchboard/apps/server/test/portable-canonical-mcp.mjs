/** Manual #268/#57 read-only qualification on a disposable copy of the
 * stopped, synthetic canonical E2E proof. Reuses the repository OAuth proof
 * helpers and official MCP client. No previous auth DB, session or runtime. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {createHash,randomBytes,randomUUID} from "node:crypto";
import {readFile,writeFile,mkdir,mkdtemp,cp,stat} from "node:fs/promises";
import {createWriteStream} from "node:fs";
import {join,resolve,dirname,basename} from "node:path";
import {fileURLToPath} from "node:url";
import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {once} from "node:events";
const here=dirname(fileURLToPath(import.meta.url)),serverDir=resolve(here,".."),repo=resolve(serverDir,"../../../.."),web=join(repo,"webui");
const required=n=>{const s=process.env[n];assert.ok(s,n+" required");return s;};
const proofRoot=resolve(required("PORTABLE_MCP_PROOF")),priorDist=resolve(required("PORTABLE_MCP_WEB_DIST"));
assert.ok(basename(proofRoot).startsWith("dim0-268-canonical-e2e-"));
assert.ok((await stat(join(priorDist,"index.html"))).isFile());
const require=createRequire(required("PORTABLE_MCP_PLAYWRIGHT_PACKAGE"));
const {chromium,expect}=require("@playwright/test");
const {Client}=require("@modelcontextprotocol/sdk/client/index.js");
const {StreamableHTTPClientTransport}=require("@modelcontextprotocol/sdk/client/streamableHttp.js");
const {discoverOAuthServerInfo}=require("@modelcontextprotocol/sdk/client/auth.js");
const helium=required("PORTABLE_MCP_HELIUM"),parent=required("PORTABLE_MCP_PARENT");
const root=await mkdtemp(join(parent,"dim0-268-mcp-read-"));
console.log("MCP_READ_EVIDENCE_ROOT",root);
const store=join(root,"store"),evidence=join(root,"evidence"),source=join(proofRoot,"store","jazz"),dest=join(store,"jazz");
for(const d of [dest,evidence,join(root,"home"),join(root,"tmp")])await mkdir(d,{recursive:true,mode:0o700});
const native=JSON.parse(await readFile(join(proofRoot,"evidence","acceptance.json"),"utf8"));
assert.equal(native.results.length,2);
const board=native.board,hash=b=>createHash("sha256").update(b).digest("hex");
const sourceDigest=hash(await readFile(join(source,"jazz.sqlite")));
for(const f of ["jazz.sqlite-wal","jazz.sqlite-shm"])await assert.rejects(stat(join(source,f)),{code:"ENOENT"});
for(const name of ["app-id","store-id","blob-store","blobs","jazz.sqlite"])await cp(join(source,name),join(dest,name),{recursive:true,preserveTimestamps:true,errorOnExist:true,force:false});
assert.equal(hash(await readFile(join(dest,"jazz.sqlite"))),sourceDigest);
const freePort=async()=>{const s=createServer();s.listen(0,"127.0.0.1");await once(s,"listening");const p=s.address().port;await new Promise(r=>s.close(r));return p;};
const frontendPort=Number(required("PORTABLE_MCP_FRONTEND_PORT")),backendPort=await freePort(),origin="http://localhost:"+frontendPort,mcpURL=origin+"/patchboard-private-mcp";
const env={PATH:process.env.PATH,HOME:join(root,"home"),TMPDIR:join(root,"tmp"),CI:"1",
 PATCHBOARD_PRIVATE_ROOT:store,PATCHBOARD_PRIVATE_DEV:"1",PATCHBOARD_PRIVATE_ORIGIN:origin,PATCHBOARD_PRIVATE_PORT:String(backendPort),PATCHBOARD_PRIVATE_DIM0_ONLY:"1",
 VITE_DIM0_JAZZ_CANVAS:"1",VITE_API_URL:origin,DIM0_JAZZ_PUBLIC_HOST:"localhost",APP_PORT:String(frontendPort),VITE_BILLING_ENABLED:"0",
 DIM0_268_PORTABLE_ENABLE:"1",DIM0_268_PORTABLE_BOARD_ID:board,DIM0_268_PORTABLE_STORE:store};
const children=new Set(),checks=[],proof=[];let browser,backend,generation=0,viewer,otherBoard,before,after,revoked,discoveredOAuth,page;
const issuedTokens=new Map();
const save=()=>writeFile(join(evidence,"acceptance.json"),JSON.stringify({board,checks,proof,before,after,revoked,sourceDigest,executorConfigured:false},null,2));
async function mark(name){checks.push(name);console.log("PASS",name);await save();}
function start(command,args,cwd,name,input){
 const log=createWriteStream(join(root,name+".log"),{flags:"a",mode:0o600});
 const proc=spawn(command,args,{cwd,env,stdio:[input===undefined?"ignore":"pipe","pipe","pipe"]});children.add(proc);
 proc.stdout.pipe(log,{end:false});proc.stderr.pipe(log,{end:false});
 proc.on("close",()=>{children.delete(proc);log.end();});
 if(input!==undefined)proc.stdin.end(JSON.stringify(input));
 return proc;
}
async function done(proc,label){const [code]=proc.exitCode!==null?[proc.exitCode]:await once(proc,"exit");assert.equal(code,0,label);}
async function ready(url,proc){for(let i=0;i<100;i++){if(proc.exitCode!==null)throw Error("startup exit "+proc.exitCode+" "+url);try{const r=await fetch(url,{signal:AbortSignal.timeout(1500)});if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,500));}throw Error("startup timeout "+url);}
async function stop(proc,label){if(!proc||proc.exitCode!==null)return;proc.kill("SIGTERM");const [code]=await Promise.race([once(proc,"exit"),new Promise((_,no)=>{const t=setTimeout(()=>no(Error(label+" stop timeout")),20000);t.unref();})]);assert.equal(code,0,label);}
async function startBackend(){generation++;backend=start(process.execPath,["--import","tsx","src/private-demo.ts"],serverDir,"backend-"+generation);await ready("http://127.0.0.1:"+backendPort+"/health",backend);}
const headers={"content-type":"application/json","origin":origin};
async function fixture(phase){
 const proc=start(process.execPath,["--import","tsx","test/helpers/portable-mcp-fixture.mjs",phase],serverDir,"fixture-"+phase,{root,store,board,viewer});
 await done(proc,"fixture "+phase);const log=await readFile(join(root,"fixture-"+phase+".log"),"utf8");
 const row=log.split("\n").find(x=>x.startsWith("MCP_READ_SNAPSHOT "));assert.ok(row);return JSON.parse(row.slice("MCP_READ_SNAPSHOT ".length));
}
async function signup(){
 const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:"block"});
 await ctx.route("**/*",route=>{const u=new URL(route.request().url());if(u.origin==="http://127.0.0.1:7432")return route.fulfill({status:200,body:"OAuth test callback"});return u.origin===origin||["data:","blob:","about:"].includes(u.protocol)?route.continue():route.abort();});
 const page=await ctx.newPage();await page.goto(origin+"/signup",{waitUntil:"domcontentloaded",timeout:45000});
 const cdp=await ctx.newCDPSession(page);await cdp.send("WebAuthn.enable");await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
 await page.bringToFront();await page.getByRole("button",{name:"Create account with passkey",exact:true}).click();
 await expect(page).toHaveURL(origin+"/boards",{timeout:45000});
 const response=await ctx.request.get(origin+"/patchboard-private/api/me");assert.equal(response.status(),200);
 const identity=await response.json();assert.ok(identity.signedIn&&identity.accountId);return {ctx,page,account:identity.accountId};
}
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
  await expect(targetPage.getByRole("heading", { name: "Authorize a SashAI connection" }))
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
function clientWithToken(token) {
  const client = new Client({ name: "patchboard-oauth-proof", version: "1.0" });
  return { client, connect: () => client.connect(new StreamableHTTPClientTransport(
    new URL(mcpURL), { requestInit: { headers: { Authorization: "Bearer " + token } } },
  )) };
}
async function connect(credential){
 const session=clientWithToken(credential);
 await session.connect();
 return session.client;
}
const get="get_portable_analyzer_run",chunk="read_portable_analyzer_report_chunk";
async function call(c,name,args){
 const r=await c.callTool({name,arguments:args});assert.equal(r.isError,undefined,"unexpected error: "+name);
 assert.equal(r.content.length,1);assert.equal(r.content[0].type,"text");return JSON.parse(r.content[0].text);
}
async function deny(c,name,args){
 try{const r=await c.callTool({name,arguments:args});assert.equal(r.isError,true,"denial returned data");assert.ok(r.content.every(x=>x.type==="text"&&!x.text.includes('"data":')));}
 catch(e){if(e?.name==="AssertionError")throw e;assert.ok([-32601,-32602].includes(e.code)||/unknown tool|tool.*not found/i.test(String(e)),"unexpected protocol failure: "+String(e));}
}
async function readAll(c,phase){
 const listed=(await c.listTools()).tools;
 for(const n of [get,chunk])assert.equal(listed.find(x=>x.name===n)?.annotations?.readOnlyHint,true);
 assert.deepEqual(listed.filter(x=>x.name.includes("portable_analyzer")).map(x=>x.name).sort(),[get,chunk].sort());
 for(const run of native.results){
  const metadata=await call(c,get,{board_id:board,run_id:run.run_id});
  for(const [k,v] of Object.entries({board_id:board,run_id:run.run_id,mode:run.mode,execution_id:run.execution_id,request_id:run.request_id,status:"completed"}))assert.equal(metadata[k],v);
  assert.equal(metadata.reports.length,3);assert.equal(metadata.analyzer_sha256,"a8c8f87d47bc078357f31e4504ed628b80fc189828a89329ca3a341fcdb39fbd");
  if(run.mode==="Prepared")assert.equal(metadata.prepared.version,1);else assert.equal(metadata.prepared,null);
  for(const report of run.reports){
   const descriptor=metadata.reports.find(x=>x.id===report.id);
   assert.deepEqual(descriptor,{id:report.id,name:report.name,mime:report.mime,bytes:report.bytes,sha256:report.sha256});
   const original=await readFile(join(proofRoot,"evidence",run.role+"-"+run.mode+"-"+report.name));
   assert.equal(original.length,report.bytes);assert.equal(hash(original),report.sha256);
   let offset=0,parts=[];do{
    const p=await call(c,chunk,{board_id:board,run_id:run.run_id,artifact_id:report.id,offset,length:4096});
    assert.equal(p.artifact_id,report.id);assert.equal(p.run_id,run.run_id);assert.equal(p.offset,offset);
    assert.equal(p.encoding,"base64");assert.equal(p.byte_length,report.bytes);assert.equal(p.sha256,report.sha256);assert.equal(p.mime,descriptor.mime);
    const bytes=Buffer.from(p.data,"base64");assert.equal(bytes.toString("base64"),p.data);assert.equal(bytes.length,p.chunk_byte_length);assert.equal(hash(bytes),p.chunk_sha256);assert.ok(bytes.length>0&&bytes.length<=4096);
    parts.push(bytes);const next=offset+bytes.length;assert.equal(p.next_offset,next===report.bytes?null:next);offset=p.next_offset;
   }while(offset!==null);
   const full=Buffer.concat(parts);assert.deepEqual(full,original);assert.equal(hash(full),report.sha256);
   await writeFile(join(evidence,phase+"-"+run.mode+"-"+report.name),full,{mode:0o600});
   proof.push({phase,mode:run.mode,runId:run.run_id,artifactId:report.id,name:report.name,bytes:full.length,sha256:hash(full),chunks:parts.length});
  }
 }
}
try{
 await done(start(join(serverDir,"node_modules/.bin/auth"),["migrate","--config","./src/private-auth/auth.ts","--yes"],serverDir,"auth-migrate"),"auth migrate");
 await startBackend();
 const frontend=start(join(web,"node_modules/.bin/vite"),["preview","--outDir",priorDist,"--host","127.0.0.1","--port",String(frontendPort),"--strictPort"],web,"frontend");await ready(origin+"/",frontend);
 browser=await chromium.launch({executablePath:helium,headless:true,args:["--no-first-run","--no-default-browser-check","--disable-background-networking","--no-proxy-server","--host-resolver-rules=MAP localhost 127.0.0.1"]});
 const actor=await signup();viewer=actor.account;page=actor.page;
 const other=await actor.ctx.request.post(origin+"/patchboard-private/api/boards",{headers,data:{title:"Unrelated synthetic grant board"}});assert.equal(other.status(),201);otherBoard=(await other.json()).board_id;assert.ok(otherBoard&&otherBoard!==board);
 await page.goto("about:blank");await stop(backend,"before membership setup");
 before=await fixture("admit");await startBackend();
 discoveredOAuth=await discoverFromMcpResource(mcpURL);
 const discovery=await discoverOAuthServerInfo(mcpURL);assert.equal(discovery.resourceMetadata?.resource,mcpURL);assert.equal(discovery.authorizationServerUrl,discoveredOAuth.issuer);
 const readGrant=await oauthGrant("board:read",page,board),otherGrant=await oauthGrant("board:read",page,otherBoard),writeGrant=await oauthGrant("board:write",page,board);
 await mark("fresh passkey Viewer, three real PKCE consent-bound OAuth grants");
 let c=await connect(readGrant);
 const first=native.results[0],second=native.results[1],args={board_id:board,run_id:first.run_id};
 const readArgs={...args,artifact_id:first.reports[0].id,offset:0,length:1024};
 try{
  await readAll(c,"before-restart");
  await deny(c,get,{...args,board_id:otherBoard});await deny(c,chunk,{...readArgs,artifact_id:second.reports[0].id});
  await deny(c,chunk,{...readArgs,length:16385});await deny(c,chunk,{...readArgs,length:0});await deny(c,chunk,{...readArgs,offset:-1});await deny(c,chunk,{...readArgs,offset:first.reports[0].bytes});
  const html=first.reports.find(r=>r.name==="impact-report.html");
  const maximum=await call(c,chunk,{...args,artifact_id:html.id,offset:0,length:16384});assert.equal(maximum.chunk_byte_length,16384);assert.equal(maximum.next_offset,16384);
  const last=await call(c,chunk,{...args,artifact_id:html.id,offset:html.bytes-1,length:16384});assert.equal(last.chunk_byte_length,1);assert.equal(last.next_offset,null);
 }finally{await c.close();}
 await mark("Viewer read: 6/6 exact native IDs and bytes, max-size and EOF boundaries, cross-run and board denial");
 for(const [grant,label] of [[otherGrant,"other board grant"],[writeGrant,"no board:read scope"]]){
  const denied=await connect(grant);try{assert.ok(!(await denied.listTools()).tools.some(x=>x.name===get||x.name===chunk));await deny(denied,get,args);await deny(denied,chunk,readArgs);}finally{await denied.close();}
  await mark(label+" denied metadata and bytes");
 }
 await page.goto("about:blank");await stop(backend,"restart read");
 after=await fixture("inspect");assert.deepEqual(after,before);await startBackend();
 c=await connect(readGrant);try{await readAll(c,"after-restart");}finally{await c.close();}
 await mark("same OAuth grant after restart: 6/6 original bytes; canonical and canvas snapshots unchanged");
 await stop(backend,"before revocation");revoked=await fixture("revoke");assert.deepEqual(revoked,before);await startBackend();
 c=await connect(readGrant);try{await deny(c,get,args);await deny(c,chunk,{...readArgs,offset:1024});}finally{await c.close();}
 await mark("same grant after Jazz membership removal: metadata and subsequent bytes denied");
 await stop(backend,"after revoked read");const final=await fixture("inspect");assert.deepEqual(final,before);
 assert.equal(hash(await readFile(join(source,"jazz.sqlite"))),sourceDigest);
 for(let i=1;i<=generation;i++)assert.ok(!(await readFile(join(root,"backend-"+i+".log"),"utf8")).includes("PORTABLE_MAC_EXECUTOR_DISPATCH"));
 assert.equal(proof.length,12);
 await mark("zero analyzer executions, zero canonical or canvas mutations; source proof untouched; no legacy business-data source");
 console.log("PORTABLE_MCP_CANONICAL_READ_PASS",JSON.stringify({runs:2,files:6,reads:proof.length,checks:checks.length,backendProcesses:generation}));
}catch(e){console.error("PORTABLE_MCP_CANONICAL_READ_FAIL",String(e));await save();if(browser){let i=0;for(const ctx of browser.contexts())for(const p of ctx.pages()){await p.screenshot({path:join(evidence,"failure-"+(++i)+".png")}).catch(()=>{});}}process.exitCode=1;}
finally{if(browser)await browser.close().catch(()=>{});for(const proc of [...children])await stop(proc,"fixture child").catch(()=>{proc.kill("SIGKILL");});}
