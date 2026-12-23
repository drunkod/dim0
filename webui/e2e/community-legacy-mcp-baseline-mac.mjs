/** #397 legacy Board OAuth/MCP baseline. Real native passkey + Jazz and official MCP SDK; only isolated loopback. */
import assert from "node:assert/strict";
import {spawn,execFileSync} from "node:child_process";
import {randomUUID,randomBytes,createHash} from "node:crypto";
import {createServer} from "node:net";
import {mkdtemp,mkdir,writeFile,access} from "node:fs/promises";
import {createWriteStream} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {createRequire} from "node:module";
import {readCoexistenceContract,goldenBoardNames,discoverResource,verifyMountedCoexistence} from "./community-mcp-coexistence-contract.mjs";
const root=resolve(process.env.DIM0_QA_PROJECT||new URL("../../",import.meta.url).pathname),backendTree=resolve(process.env.DIM0_QA_BACKEND||root),web=join(root,"webui"),server=join(backendTree,"integrations/patchboard/apps/server");
const {chromium,expect}=createRequire(join(web,"package.json"))("@playwright/test");
const serverRequire=createRequire(join(server,"package.json"));
const {Client}=serverRequire("@modelcontextprotocol/sdk/client/index.js");
const {StreamableHTTPClientTransport}=serverRequire("@modelcontextprotocol/sdk/client/streamableHttp.js");
const {discoverOAuthServerInfo}=serverRequire("@modelcontextprotocol/sdk/client/auth.js");
const rev=(d,r)=>execFileSync("git",["rev-parse",r],{cwd:d,encoding:"utf8"}).trim(),sha=rev(root,"HEAD");
assert.equal(rev(root,"HEAD:integrations/patchboard"),rev(backendTree,"HEAD:integrations/patchboard"),"backend tree mismatch");
const fixture=await mkdtemp(join(tmpdir(),"dim0-board-mcp-baseline-store-")),evidence=process.env.DIM0_QA_EVIDENCE?resolve(process.env.DIM0_QA_EVIDENCE):await mkdtemp(join(tmpdir(),"dim0-board-mcp-baseline-evidence-"));
await mkdir(evidence,{recursive:true,mode:0o700});
const port=()=>new Promise((yes,no)=>{const s=createServer().once("error",no);s.listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(()=>yes(p))})});
const ui=await port();let back=await port();while(ui===back)back=await port();
const origin="http://localhost:"+ui,base=origin+"/patchboard-private/api/";
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!(/^(PATCHBOARD_|DIM0_|VITE_|JAZZ_|DATABASE_URL$|APP_PORT$|PORT$|BETTER_AUTH_|.*_PROXY$)/i.test(k))));
Object.assign(env,{PATCHBOARD_PRIVATE_ROOT:fixture,PATCHBOARD_PRIVATE_ORIGIN:origin,PATCHBOARD_PRIVATE_DEV:"1",PATCHBOARD_PRIVATE_DIM0_ONLY:"1",PATCHBOARD_PRIVATE_PORT:String(back),VITE_DIM0_JAZZ_CANVAS:"1",VITE_DIM0_COMMUNITY_PAGE:"1",BETTER_AUTH_TELEMETRY:"0",DO_NOT_TRACK:"1",CI:"1"});
const mountedContract=process.env.DIM0_QA_PAGE_CONTRACT?await readCoexistenceContract(process.env.DIM0_QA_PAGE_CONTRACT,origin):null;
if(mountedContract)Object.assign(env,mountedContract.fixtureFlags);
let stage="start";const jobs=[],checks=[],errors=[];let browser;const actors=[];
const mark=(s,details={})=>{checks.push({check:s,...details});console.log(s,JSON.stringify(details))};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function spawnJob(name,cwd,args){const log=createWriteStream(join(fixture,name+".log"),{mode:0o600});const p=spawn(process.execPath,args,{cwd,env,stdio:["ignore","pipe","pipe"]});p.stdout.pipe(log,{end:false});p.stderr.pipe(log,{end:false});p.once("close",()=>log.end());jobs.push(p);return p}
const done=p=>new Promise(r=>p.exitCode===null?p.once("exit",r):r(p.exitCode));
async function health(p,url){for(let i=0;i<150;i++){assert.equal(p.exitCode,null,"service exited "+p.exitCode);try{const r=await fetch(url,{signal:AbortSignal.timeout(600)});if(r.ok)return}catch{}await sleep(250)}throw Error("service unavailable "+url)}
async function starts(){const dev=process.env.DIM0_QA_DEV==="1";if(!dev)await access(join(web,"dist/index.html"));assert.equal(await done(spawnJob("migration",server,["node_modules/auth/dist/index.mjs","migrate","--config","./src/private-auth/auth.ts","--yes"])),0,"Better Auth migration failed");const b=spawnJob("server",server,["--import","tsx","src/private-demo.ts"]); await health(b,"http://127.0.0.1:"+back+"/health");const f=spawnJob("ui",web,["node_modules/vite/bin/vite.js",...(dev?[]:["preview"]),"--host","127.0.0.1","--port",String(ui),"--strictPort"]);await health(f,origin+"/signup")}
async function actor(label,owner){const context=await browser.newContext({viewport:{width:1366,height:850},deviceScaleFactor:1,serviceWorkers:"block"});
await context.route("**/*",route=>{const u=new URL(route.request().url());if(u.origin==="http://127.0.0.1:7432"&&u.pathname==="/callback")return route.fulfill({status:200,body:"Synthetic OAuth callback"});return u.origin===origin||["data:","blob:"].includes(u.protocol)?route.continue():route.abort()});const page=await context.newPage();page.setDefaultTimeout(45000);page.on("pageerror",e=>errors.push(label+":"+e.name+" "+e.message.substring(0,200)));actors.push({page,label});const cdp=await context.newCDPSession(page);await cdp.send("WebAuthn.enable");const {authenticatorId}=await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
if(owner){const {credentials}=await owner.cdp.send("WebAuthn.getCredentials",{authenticatorId:owner.authenticatorId});assert.equal(credentials.length,1);await cdp.send("WebAuthn.addCredential",{authenticatorId,credential:credentials[0]});await page.goto(origin+"/signin",{waitUntil:"domcontentloaded",timeout:45000});await page.getByRole("button",{name:"Sign in with passkey",exact:true}).click()}else{await page.goto(origin+"/signup",{waitUntil:"domcontentloaded",timeout:45000});await page.getByRole("button",{name:"Create account with passkey",exact:true}).click()}await expect(page).toHaveURL(origin+"/boards",{timeout:60000});
const me=await api({context},"me");assert.ok(me.signedIn&&me.accountId);const a={context,page,me,label,cdp,authenticatorId};return a}
async function raw(a,path,data){const r=data===undefined?await a.context.request.get(base+path):await a.context.request.post(base+path,{data,headers:{origin,referer:origin+"/"}});return {status:r.status(),body:await r.json()}}
async function api(a,path,data){const r=await raw(a,path,data);assert.ok(r.status>=200&&r.status<300,path+" returned "+r.status+" "+(r.body?.error??""));return r.body}

const mcpURL=origin+"/patchboard-private-mcp", callbackURL="http://127.0.0.1:7432/callback";
let provider,boardDiscovery;const clients=[];
async function discovery(){
  if(mountedContract){
    const same=new URL(mountedContract.mcpResourcePath,origin).href===mcpURL;
    boardDiscovery=await discoverResource(discoverOAuthServerInfo,mcpURL,origin,same?["board:read","board:write","page:personalize"]:["board:read","board:write"]);
    provider=boardDiscovery.provider;
    mark("mounted ordinary OAuth resource discovery",{scopes:boardDiscovery.issuerScopes});
    return;
  }
  const unauth=await fetch(mcpURL,{redirect:"manual"});assert.equal(unauth.status,401);
  assert.match(unauth.headers.get("www-authenticate")||"",/resource_metadata=/);
  const discovered=await discoverOAuthServerInfo(mcpURL);
  assert.equal(discovered.resourceMetadata?.resource,mcpURL);
  provider=discovered.authorizationServerMetadata;
  assert.ok(provider);assert.equal(new URL(provider.issuer).origin,origin);
  for(const name of ["registration_endpoint","authorization_endpoint","token_endpoint"]){
    assert.equal(new URL(provider[name]).origin,origin);
  }
  assert.ok(provider.code_challenge_methods_supported.includes("S256"));
  const scopes=provider.scopes_supported||[];
  assert.ok(scopes.includes("board:read")&&scopes.includes("board:write"));
  assert.equal(scopes.includes("page:personalize"),false,"baseline must not expose unmounted Page scope");
  mark("ordinary OAuth resource discovery and supported scopes",{scopes});
}
async function grant(a,scope,board){
  const registration=await fetch(provider.registration_endpoint,{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({client_name:"Synthetic Board baseline",application_type:"native",redirect_uris:[callbackURL],
      token_endpoint_auth_method:"none",grant_types:["authorization_code"],response_types:["code"],scope})});
  assert.equal(registration.status,201,"dynamic client registration");
  const reg=await registration.json();assert.ok(reg.client_id);
  const verifier=randomBytes(32).toString("base64url"), state=randomUUID(), authorize=new URL(provider.authorization_endpoint);
  for(const [key,value] of Object.entries({response_type:"code",client_id:reg.client_id,redirect_uri:callbackURL,code_challenge:createHash("sha256").update(verifier).digest("base64url"),code_challenge_method:"S256",scope,state,resource:mcpURL}))authorize.searchParams.set(key,value);
  await a.page.goto(authorize.href,{waitUntil:"domcontentloaded"});
  await expect(a.page.getByRole("heading",{name:"Authorize a SashAI connection",exact:true})).toBeVisible({timeout:15000});
  assert.equal(new URL(a.page.url()).pathname,"/patchboard-private/oauth-consent");
  await a.page.getByLabel("Approved board").selectOption(board);
  await a.page.getByRole("button",{name:"Authorize selected board",exact:true}).click();
  await a.page.waitForURL(u=>u.origin==="http://127.0.0.1:7432"&&u.pathname==="/callback",{timeout:15000,waitUntil:"commit"});
  const callback=new URL(a.page.url());assert.equal(callback.searchParams.get("state"),state);
  const code=callback.searchParams.get("code");assert.ok(code);
  const response=await fetch(provider.token_endpoint,{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({grant_type:"authorization_code",code,client_id:reg.client_id,redirect_uri:callbackURL,code_verifier:verifier,resource:mcpURL})});
  assert.equal(response.status,200,"real OAuth token exchange");
  const token=await response.json();assert.ok(token.access_token&&token.token_type.toLowerCase()==="bearer");
  const mintedScope=token.scope||JSON.parse(Buffer.from(token.access_token.split(".")[1],"base64url")).scope;
  assert.equal(typeof mintedScope,"string");
  assert.deepEqual(mintedScope.split(/\s+/).sort(),scope.split(/\s+/).sort());
  const client=new Client({name:"dim0 synthetic ordinary Board baseline",version:"1.0"});
  clients.push(client);
  await client.connect(new StreamableHTTPClientTransport(new URL(mcpURL),{requestInit:{headers:{Authorization:"Bearer "+token.access_token}}}));
  const tools=[];let cursor;
  do{const result=await client.listTools(cursor?{cursor}:{});tools.push(...result.tools);cursor=result.nextCursor;}while(cursor);
  const names=tools.map(t=>t.name).sort();
  assert.equal(new Set(names).size,names.length);
  assert.ok(names.includes("get_canvas_entity"));
  assert.equal(names.includes("patch_canvas_entity"),scope.includes("board:write"));
  assert.ok(!names.some(n=>/personal[_-]?page|page[_-]?personaliz/i.test(n)));
  mark(a.label+" tools/list",{scope,names});
  return {client,names,token:token.access_token};
}
async function call(c,name,args){
  const r=await c.callTool({name,arguments:args});
  assert.ok(!r.isError,"unexpected MCP error for "+name);
  assert.equal(r.content.length,1);assert.equal(r.content[0].type,"text");
  return JSON.parse(r.content[0].text);
}
async function deny(c,name,args,{absent=false}={}){
  try{
    const r=await c.callTool({name,arguments:args});
    assert.equal(r.isError,true,"denial returned success: "+name);
    assert.ok(r.content.every(x=>x.type==="text"&&!x.text.includes('"data":')));
    if(!absent)assert.ok(r.content.some(x=>x.type==="text"&&x.text.includes("BOARD_ACCESS_DENIED")));
  }catch(error){
    if(!absent||error.name==="AssertionError")throw error;
    assert.ok([-32601,-32602].includes(error.code)||/unknown tool|tool.*not found/i.test(String(error)),"unexpected protocol failure");
  }
}
async function run(){
 console.log("QA_FIXTURE",fixture,"EVIDENCE",evidence,"SHA",sha);await starts();
 assert.ok(process.env.DIM0_QA_CHROMIUM,"preinstalled Chromium required");
 browser=await chromium.launch({headless:true,executablePath:process.env.DIM0_QA_CHROMIUM,args:["--disable-background-networking","--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND"]});
 stage="OAuth discovery";await discovery();
 stage="synthetic organizer, Viewer and Editor";const owner=await actor("organizer"),viewer=await actor("viewer"),editor=await actor("editor");
 const board=(await api(owner,"boards",{title:"Legacy MCP baseline"})).board_id,note=randomUUID();
 const other=(await api(owner,"boards",{title:"Unrelated synthetic board"})).board_id;
 const previousBody="Meeting place: South gate",newBody="Meeting place: North gate";
 await api(owner,"canvas/write-note",{board_id:board,id:note,note_type:"rectangle",title:"Legacy MCP note",markdown:previousBody,x:0,y:0});
 for(const [a,role] of [[viewer,"viewer"],[editor,"editor"]]){
   const invitation=(await api(owner,"invite",{board_id:board,role})).invite_url;
   const token=new URL(invitation).searchParams.get("invite");assert.ok(token);
   await api(a,"join",{board_id:board,token});
 }
 const readOwner=async()=>{const r=(await api(owner,"canvas?board_id="+board)).entities.find(x=>x.id===note);assert.ok(r);return r;};
 const before=await readOwner();
 const patch=(version)=>({board_id:board,entity_id:note,expected_version:version,request_id:randomUUID(),field_patch:{content_markdown:newBody}});
 const readArgs={board_id:board,entity_id:note};
 stage="actual Viewer board:read consent & tools";
 const viewerRead=await grant(viewer,"board:read",board);
 const read=await call(viewerRead.client,"get_canvas_entity",readArgs);
 assert.equal(read.id,note);assert.equal(read.version,before.version);assert.equal(read.payload.content.markdown,previousBody);
 await deny(viewerRead.client,"patch_canvas_entity",patch(before.version),{absent:true});
 await deny(viewerRead.client,"get_canvas_entity",{board_id:other,entity_id:note});
 assert.deepEqual(await readOwner(),before);
 stage="actual Viewer read/write-scope consent still denied by Jazz role";
 const viewerWrite=await grant(viewer,"board:read board:write",board);
 await deny(viewerWrite.client,"patch_canvas_entity",patch(before.version));
 assert.deepEqual(await readOwner(),before);
 stage="actual Editor read/write-scope consent & valid versioned MCP write";
 const editorWrite=await grant(editor,"board:read board:write",board);
 assert.deepEqual(editorWrite.names,viewerWrite.names,"scope determines descriptor inventory, live Jazz role determines authority");
 assert.ok(viewerRead.names.every(n=>editorWrite.names.includes(n)));
 const saved=await call(editorWrite.client,"patch_canvas_entity",patch(before.version));
 assert.equal(saved.id,note);assert.equal(saved.version,before.version+1);assert.equal(saved.payload.content.markdown,newBody);
 const updated=await call(viewerRead.client,"get_canvas_entity",readArgs);
 const ownerAfter=await readOwner();
 assert.equal(updated.version,ownerAfter.version);assert.equal(updated.version,before.version+1);
 assert.equal(updated.payload.content.markdown,newBody);assert.equal(ownerAfter.payload.content.markdown,newBody);
 mark("legacy read-only and cross-board denials; Viewer with write scope denied without mutation; non-owner Editor writes exactly one shared version; Viewer sees same note update",{beforeVersion:before.version,afterVersion:updated.version});
 if(mountedContract){
   stage="mounted coexistence: exact golden legacy inventory and isolated Page grant";
   const golden=await goldenBoardNames(join(root,"docs/qa/community-20261223/legacy-mcp-baseline-c66ec47.json"));
   // Create a separate supported schedule configuration only in this synthetic board.
   const frame=randomUUID(),ride=randomUUID(),canonical=randomUUID();
   const note=(id,type,caption,md,x,y)=>api(owner,"canvas/write-note",{board_id:board,id,note_type:type,title:caption,markdown:md,x,y});
   await note(frame,"slide","Synthetic ride frame","",0,300);
   await note(ride,"rectangle","Fixture ride","Начало: 2027-01-15T10:00:00+05:00\nКонец: 2027-01-15T13:00:00+05:00\nMeet at south gate.",150,400);
   await note(canonical,"text","DIM0 Community Page",JSON.stringify({template:"schedule",frameId:frame,timeZone:"Asia/Yekaterinburg"}),0,950);
   const legacyAfter=await readOwner();
   async function connect(token,resource){
    const c=new Client({name:"dim0 synthetic coexistence baseline",version:"1.0"});
    clients.push(c);
    await c.connect(new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{Authorization:"Bearer "+token}}}));
    return c;
   }
   await verifyMountedCoexistence({contract:mountedContract,golden,origin,boardResource:mcpURL,boardDiscovery,actor:viewer,board,canonical,callbackURL,
    boardGrant:viewerWrite,viewerRead,editorGrant:editorWrite,discover:discoverOAuthServerInfo,connect,deny,readArgs,patchArgs:patch(legacyAfter.version),expect,mark});
   assert.deepEqual(await readOwner(),legacyAfter,"scope family checks mutated the existing shared Board note");
 }
 assert.deepEqual(errors,[]);assert.equal(rev(root,"HEAD"),sha);
}
try{await run()}catch(error){process.exitCode=1;const safe=String(error?.message||error).split("\n").slice(0,7).join(" ").replace(/https?:\/\/[^\s]+/g,"[url]").replace(/[A-Za-z0-9_-]{43,}/g,"[redacted]");console.error("FAIL at",stage,safe);checks.push({failed:stage,error:safe})}finally{
 for(const c of clients){await c.close().catch(()=>{})}
 await browser?.close().catch(()=>{});
 for(const p of jobs.reverse()){if(p.exitCode===null&&p.signalCode===null){p.kill("SIGTERM");await Promise.race([done(p),sleep(2200)]);if(p.exitCode===null&&p.signalCode===null)p.kill("SIGKILL")}}
 await writeFile(join(evidence,"summary.json"),JSON.stringify({sha,checks,errors},null,2),{mode:0o600})
}
