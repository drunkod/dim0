/** Real loopback app proof. No provider, Jazz, route, or UI mock. */
import assert from "node:assert/strict";
import {spawn,execFileSync} from "node:child_process";
import {createHash,randomBytes,randomUUID} from "node:crypto";
import {createServer} from "node:net";
import {createServer as createHttpServer} from "node:http";
import {mkdtemp,mkdir,readFile,writeFile,rm,access} from "node:fs/promises";
import {createWriteStream} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve,dirname} from "node:path";
import {createRequire} from "node:module";
import {pathToFileURL} from "node:url";
assert.ok(process.env.DIM0_QA_PROJECT && process.env.DIM0_QA_SHA,"Explicit isolated project and exact SHA required");
const root=resolve(process.env.DIM0_QA_PROJECT),web=join(root,"webui"),server=join(root,"integrations/patchboard/apps/server");
const rev=(ref)=>execFileSync("git",["rev-parse",ref],{cwd:root,encoding:"utf8"}).trim();
const sha=rev("HEAD");
assert.equal(sha,process.env.DIM0_QA_SHA,"candidate SHA mismatch");
assert.equal(execFileSync("git",["status","--porcelain","--untracked-files=no"],{cwd:root,encoding:"utf8"}).trim(),"","tracked candidate must be clean");
const webRequire=createRequire(join(web,"package.json")),mcpRequire=createRequire(join(server,"package.json"));
const {chromium,expect}=webRequire("@playwright/test");
const {Client}=await import(pathToFileURL(mcpRequire.resolve("@modelcontextprotocol/sdk/client/index.js")).href);
const {StreamableHTTPClientTransport}=await import(pathToFileURL(mcpRequire.resolve("@modelcontextprotocol/sdk/client/streamableHttp.js")).href);
const {discoverOAuthServerInfo}=await import(pathToFileURL(mcpRequire.resolve("@modelcontextprotocol/sdk/client/auth.js")).href);
const fixture=await mkdtemp(join(tmpdir(),"dim0-private-page-e2e-"));
const evidence=await mkdtemp(join(tmpdir(),"dim0-private-page-evidence-"));
await mkdir(evidence,{recursive:true,mode:0o700});
const port=()=>new Promise((yes,no)=>{const s=createServer().once("error",no);s.listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(()=>yes(p))})});
const ui=await port();let back=await port();while(ui===back)back=await port();
const origin="http://localhost:"+ui,base=origin+"/patchboard-private/api/";
let mcpURL=origin+"/patchboard-private-mcp";
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!(/^(PATCHBOARD_|DIM0_|VITE_|JAZZ_|DATABASE_URL$|APP_PORT$|PORT$|BETTER_AUTH_|.*_PROXY$|STRIPE_|SASH_AI_|DAYTONA_|.*API_KEY$)/i.test(k))));
Object.assign(env,{PATCHBOARD_PRIVATE_ROOT:fixture,PATCHBOARD_PRIVATE_ORIGIN:origin,PATCHBOARD_PRIVATE_DEV:"1",PATCHBOARD_PRIVATE_DIM0_ONLY:"1",PATCHBOARD_PRIVATE_PORT:String(back),VITE_DIM0_JAZZ_CANVAS:"1",VITE_DIM0_COMMUNITY_PAGE:"1",DIM0_COMMUNITY_SCHEDULE_SUPPLEMENT:"1",VITE_DIM0_COMMUNITY_SCHEDULE_SUPPLEMENT:"1",BETTER_AUTH_TELEMETRY_ENABLED:"false",DO_NOT_TRACK:"1",CI:"1"});
let stage="start",browser,callbackServer,client,clientB,contract,callbackURL;const jobs=[],checks=[],errors=[];
const mark=(s,details={})=>{checks.push({check:s,...details});console.log(s,JSON.stringify(details))};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function spawnJob(name,cwd,args){const log=createWriteStream(join(fixture,name+".log"),{mode:0o600});const p=spawn(process.execPath,args,{cwd,env,stdio:["ignore","pipe","pipe"],detached:true});p.stdout.pipe(log,{end:false});p.stderr.pipe(log,{end:false});p.once("close",()=>log.end());jobs.push(p);return p}
const done=p=>new Promise(r=>p.exitCode===null&&p.signalCode===null?p.once("exit",r):r(p.exitCode));
async function health(p,url){for(let i=0;i<150;i++){assert.equal(p.exitCode,null,"service exited "+p.exitCode);try{const r=await fetch(url,{signal:AbortSignal.timeout(600)});if(r.ok)return}catch{}await sleep(250)}throw Error("service unavailable "+url)}
async function starts(){const dev=process.env.DIM0_QA_DEV==="1";if(!dev)await access(join(web,"dist/index.html"));assert.equal(await done(spawnJob("migration",server,["node_modules/auth/dist/index.mjs","migrate","--config","./src/private-auth/auth.ts","--yes"])),0,"Better Auth migration failed");const b=spawnJob("server",server,["--import","tsx","src/private-demo.ts"]); await health(b,"http://127.0.0.1:"+back+"/health");const f=spawnJob("ui",web,["node_modules/vite/bin/vite.js",...(dev?[]:["preview"]),"--host","127.0.0.1","--port",String(ui),"--strictPort"]);await health(f,origin+"/signup")}
function blocked(s){const e=Error(s);e.code="DIM0_PAGE_BLOCKED";throw e}
async function discover(){
 stage="MCP resource discovery";
 const challenge=await fetch(mcpURL,{redirect:"manual"});assert.equal(challenge.status,401);
 const header=challenge.headers.get("www-authenticate")??"";
 const metadataURL=new URL(header.match(/resource_metadata="([^"]+)"/)?.[1]??"");
 assert.equal(metadataURL.origin,origin);
 const r=await fetch(metadataURL);assert.equal(r.status,200);const resource=await r.json();assert.equal(resource.resource,mcpURL);
 const issuer=new URL(resource.authorization_servers[0]);assert.equal(issuer.origin,origin);assert.notEqual(issuer.pathname,"/");
 const meta=await fetch(new URL("/.well-known/oauth-authorization-server"+issuer.pathname,origin));assert.equal(meta.status,200);
 const provider=await meta.json();assert.equal(provider.issuer,issuer.href);assert.ok(provider.code_challenge_methods_supported.includes("S256"));
 for(const k of ["registration_endpoint","authorization_endpoint","token_endpoint"]){const u=new URL(provider[k]);assert.equal(u.origin,origin);assert.ok(u.pathname.startsWith(issuer.pathname+"/"))}
 const sdk=await discoverOAuthServerInfo(mcpURL);assert.equal(sdk.authorizationServerMetadata?.issuer,provider.issuer);assert.equal(sdk.resourceMetadata?.resource,mcpURL);
 mark("real MCP RFC9728/RFC8414 and SDK discovery", {pageScopeAdvertised:provider.scopes_supported?.includes("page:personalize")===true,resourcePageScope:resource.scopes_supported?.includes("page:personalize")===true});
 if(!provider.scopes_supported?.includes("page:personalize"))blocked("provider does not advertise page:personalize; no Page grant or tool proof can run");
 return provider;
}
async function readContract(){
 if(!process.env.DIM0_QA_PAGE_CONTRACT)blocked("Supply reviewed current Page consent/tool/browser GET contract; no tool/route names inferred");
 const c=JSON.parse(await readFile(process.env.DIM0_QA_PAGE_CONTRACT,"utf8"));
 for(const k of ["mcpResourcePath","consentPath","boardSelectLabel","pageSelectLabel","approveButton","readTool","saveTool","browserReadPath","staleErrorCode"])assert.ok(typeof c[k]==="string"&&c[k].trim(),k);
 assert.ok((c.mcpResourcePath==="/patchboard-private-mcp"||c.mcpResourcePath.startsWith("/patchboard-private/"))&&!c.mcpResourcePath.includes("?")&&!c.mcpResourcePath.includes("#"));
 assert.equal(new URL(c.mcpResourcePath,origin).origin,origin);
 assert.ok(c.consentPath.startsWith("/patchboard-private/"));assert.ok(c.browserReadPath.startsWith("/patchboard-private/api/"));assert.ok(!c.browserReadPath.includes("?"));
 assert.notEqual(c.readTool,c.saveTool);
 for(const k of ["readResultPath","receiptResultPath","browserVersionPath"])assert.ok(Array.isArray(c[k])&&c[k].every(x=>typeof x==="string"&&x!=="__proto__"),k);
 // Explicit approved opt-in only. Do not copy ambient env or invent runtime authority.
 for(const key of Object.keys(c.fixtureFlags??{})){assert.match(key,/^(?:DIM0_|VITE_DIM0_|PATCHBOARD_PRIVATE_)[A-Z0-9_]+$/);
  assert.ok(!Object.hasOwn(env,key),"fixture flag may not override isolation "+key);assert.equal(c.fixtureFlags[key],"1")}
 return c;
}
async function callback(){
 callbackServer=createHttpServer((req,res)=>{if(req.method!=="GET"||!req.url?.startsWith("/callback?")){res.writeHead(404).end();return}
  res.writeHead(200,{"content-type":"text/plain; charset=utf-8","cache-control":"no-store"}).end("Synthetic OAuth callback");});
 await new Promise((ok,no)=>callbackServer.once("error",no).listen(0,"127.0.0.1",ok));
 callbackURL="http://127.0.0.1:"+callbackServer.address().port+"/callback";
}
async function actor(label){
 const context=await browser.newContext({locale:"en-US",viewport:{width:1366,height:850},deviceScaleFactor:1,serviceWorkers:"block"});
 await context.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===origin||u.origin===new URL(callbackURL).origin&&u.pathname==="/callback"||["data:","blob:"].includes(u.protocol)?route.continue():route.abort()});
 const page=await context.newPage();page.setDefaultTimeout(11000);page.on("pageerror",e=>errors.push(label+":"+e.name));
 const cdp=await context.newCDPSession(page);await cdp.send("WebAuthn.enable");await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
 await page.goto(origin+"/signup");await page.getByRole("button",{name:"Create account with passkey",exact:true}).click();
 await expect(page).toHaveURL(origin+"/boards",{timeout:30000});
 const me=await api({context},"me");assert.ok(me.signedIn&&me.accountId);return {context,page,me,label};
}
async function raw(a,path,data,headers={}){
 const h={origin,referer:origin+"/",...headers};
 const r=data===undefined?await a.context.request.get(base+path,{headers:h}):await a.context.request.post(base+path,{data,headers:h});
 return {status:r.status(),body:await r.json()};
}
async function api(a,path,data,headers){const r=await raw(a,path,data,headers);assert.ok(r.status>=200&&r.status<300,path+" returned "+r.status);return r.body}
const choose=async(p,label)=>{await p.getByRole("button",{name:"Change view",exact:true}).click();await p.getByRole("menuitem",{name:label,exact:true}).click()};
const getBlock=(p,mode,id)=>p.locator('[data-community-page="'+mode+'"] li[data-entity-id="'+id+'"]');
const sortedCanvas=async(a,board)=>{const r=await api(a,"canvas?board_id="+board);return r.entities.sort((a,b)=>a.id.localeCompare(b.id))};
const resultValue=(v,path)=>path.reduce((x,k)=>x?.[k],v);
function toolJSON(r){assert.notEqual(r.isError,true,"MCP tool reported error");if(r.structuredContent)return r.structuredContent;assert.equal(r.content?.length,1);assert.equal(r.content[0].type,"text");return JSON.parse(r.content[0].text)}
async function newGrant(provider,viewer,board,canonical){
 stage="real Page-specific S256 consent";
 const r=await fetch(provider.registration_endpoint,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({client_name:"Synthetic DIM0 Page proof",application_type:"native",redirect_uris:[callbackURL],token_endpoint_auth_method:"none",grant_types:["authorization_code"],response_types:["code"],scope:"page:personalize",resources:[mcpURL]})});
 assert.equal(r.status,201,"native Page registration rejected");const {client_id}=await r.json();assert.ok(client_id);
 const verifier=randomBytes(32).toString("base64url"),challenge=createHash("sha256").update(verifier).digest("base64url"),state=randomUUID();
 const authorize=new URL(provider.authorization_endpoint);for(const [k,v] of Object.entries({response_type:"code",client_id,redirect_uri:callbackURL,code_challenge:challenge,code_challenge_method:"S256",scope:"page:personalize",state,resource:mcpURL}))authorize.searchParams.set(k,v);
 // Keep original native Page mounted. Consent uses a separate same-session tab.
 const consent=await viewer.context.newPage();
 try{
  await consent.goto(authorize.href,{waitUntil:"domcontentloaded"});
  await consent.waitForURL(u=>u.origin===origin&&u.pathname===contract.consentPath&&u.searchParams.get("client_id")===client_id,{timeout:15000});
  const consentURL=new URL(consent.url());assert.ok(consentURL.searchParams.get("_ba_verified_consent"),"provider protected consent marker missing");assert.equal(consentURL.searchParams.has("code"),false,"authorization code minted before consent");
  assert.ok((await consent.locator("body").innerText()).includes("page:personalize"),"Page scope not displayed in real consent");
  await consent.getByLabel(contract.boardSelectLabel,{exact:true}).selectOption(board);
  await consent.getByLabel(contract.pageSelectLabel,{exact:true}).selectOption(canonical);
  await consent.getByRole("button",{name:contract.approveButton,exact:true}).click();
  await consent.waitForURL(u=>u.origin===new URL(callbackURL).origin&&u.pathname==="/callback",{timeout:15000});
  const result=new URL(consent.url());assert.equal(result.searchParams.get("state"),state);const code=result.searchParams.get("code");assert.ok(code,"actual OAuth callback code required");
  const token=await fetch(provider.token_endpoint,{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"authorization_code",code,client_id,redirect_uri:callbackURL,code_verifier:verifier,resource:mcpURL})});
  assert.equal(token.status,200,"Page token endpoint rejected code");const tokens=await token.json();
  assert.ok(typeof tokens.access_token==="string"&&tokens.token_type.toLowerCase()==="bearer");assert.equal(tokens.refresh_token,undefined);assert.equal(tokens.id_token,undefined);
  assert.equal(tokens.access_token.split(".").length,3,"published Page pilot uses signed JWT bearer");
  const claims=JSON.parse(Buffer.from(tokens.access_token.split(".")[1],"base64url").toString("utf8"));
  assert.equal(claims.iss,provider.issuer);assert.deepEqual(Array.isArray(claims.aud)?claims.aud:[claims.aud],[mcpURL]);
  assert.ok(typeof claims.patchboard_grant_id==="string"&&claims.patchboard_grant_id.length>0,"original verified Page lineage missing");
  assert.equal(claims.scope,"page:personalize");
  const scope=tokens.scope??claims.scope;
  assert.deepEqual(typeof scope==="string"?scope.trim().split(/\s+/):scope,["page:personalize"],"token must have only personal scope");
  mark("Viewer OAuth consent and actual S256 token exchange: page:personalize only");
  return tokens.access_token;
 }finally{await consent.close()}
}
function watchReads(a,board,canonical){const seen=[],bad=[],pending=new Set();let maxPending=0,total=0;
 const matches=r=>new URL(r.url()).origin===origin&&new URL(r.url()).pathname===contract.browserReadPath;
 a.page.on("request",async r=>{if(!matches(r))return;total++;pending.add(r);maxPending=Math.max(maxPending,pending.size);const h=await r.allHeaders(),u=new URL(r.url());
  if(r.method()!=="GET"||h.authorization||h["x-expected-account-id"]!==a.me.accountId||!h.cookie)bad.push("wrong browser read authority/method");
  if(u.searchParams.getAll("board_id").length!==1||u.searchParams.get("board_id")!==board||
   u.searchParams.getAll("page_id").length!==1||u.searchParams.get("page_id")!==canonical||
   [...u.searchParams.keys()].some(k=>k!=="board_id"&&k!=="page_id"))bad.push("wrong canonical root Page selection");
 });
 a.page.on("requestfailed",r=>{if(matches(r))pending.delete(r)});
 a.page.on("requestfinished",r=>{if(matches(r))pending.delete(r)});
 a.page.on("response",async r=>{if(!matches(r))return;try{
  if(r.status()===200){const headers=await r.allHeaders();if(!headers["cache-control"]?.includes("no-store"))bad.push("missing no-store");
   const b=await r.json();seen.push({at:performance.now(),version:resultValue(b,contract.browserVersionPath),membershipEpoch:b.membershipEpoch,lifetimeId:b.lifetimeId,hide:b.rules?.hideOptionalDescription});
  }}catch{bad.push("browser read response unavailable")}});
 return {seen,bad,total:()=>total,assertBound:()=>assert.ok(maxPending<=1,"personal polling requests overlapped")};
}
const snap=(p,name)=>p.screenshot({path:join(evidence,name+".png"),animations:"disabled",timeout:20000});
async function run(){
 if(process.env.DIM0_QA_PAGE_CONTRACT){contract=await readContract();mcpURL=new URL(contract.mcpResourcePath,origin).href;Object.assign(env,contract.fixtureFlags??{})}
 await starts();const provider=await discover();contract??=await readContract();
 if(process.env.DIM0_QA_PREFLIGHT==="1"){mark("preflight only: scope advertised, actual Save not attempted");return}
 assert.ok(process.env.DIM0_QA_CHROMIUM,"explicit synthetic Chromium executable required");
 await callback();browser=await chromium.launch({headless:true,executablePath:process.env.DIM0_QA_CHROMIUM,args:["--disable-background-networking","--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND"]});
 stage="synthetic organizer and two distinct viewers";
 const O=await actor("organizer"),A=await actor("viewer-a"),B=await actor("viewer-b");
 assert.equal(new Set([O.me.accountId,A.me.accountId,B.me.accountId]).size,3);
 const board=(await api(O,"boards",{title:"Synthetic private Page acceptance"})).board_id;
 for(const v of [A,B]){const invite=await api(O,"invite",{board_id:board,role:"viewer"});await api(v,"join",{board_id:board,token:new URL(invite.invite_url).searchParams.get("invite")});assert.equal((await api(v,"canvas?board_id="+board)).role,"viewer")}
 const frame=randomUUID(),ride=randomUUID(),config=randomUUID(),applet=randomUUID();
 const required="Meet at south gate (required).",extra="Private Page fixture optional prose.";
 const begin="2027-01-15T10:00:00+05:00";
 const body="Начало: "+begin+"\nКонец: 2027-01-15T13:00:00+05:00\n"+required;
 const note=(id,type,caption,md,x,y)=>api(O,"canvas/write-note",{board_id:board,id,note_type:type,title:caption,markdown:md,x,y});
 await note(frame,"slide","Ride frame","",0,0);await note(ride,"rectangle","Bike ride",body,150,100);
 await note(config,"text","DIM0 Community Page",JSON.stringify({template:"schedule",frameId:frame,timeZone:"Asia/Yekaterinburg"}),0,650);
 await note(applet,"applet","Shared preview","<Widget data={{ communityPage: true }}><div /></Widget>",1020,0);
 const save=await api(O,"canvas/community-schedule-event",{board_id:board,entity_id:ride,expected_version:1,request_id:randomUUID(),config_id:config,expected_config_version:1,field_patch:{schedule_optional_description:extra}},{"x-expected-account-id":O.me.accountId});
 assert.equal(save.version,2);assert.equal(save.payload.content.markdown,body);assert.deepEqual(save.payload.communityScheduleV1,{optionalDescription:extra});
 const baseline=await sortedCanvas(O,board),url=origin+"/boards/"+board;
 const readsA=watchReads(A,board,config),readsB=watchReads(B,board,config),readsO=watchReads(O,board,config);
 await Promise.all([O.page.goto(url+"?center="+applet),A.page.goto(url),B.page.goto(url)]);
 for(const v of [O,A,B])await expect(v.page.getByRole("button",{name:"Change view",exact:true})).toBeVisible({timeout:20000});
 await choose(A.page,"Page");await choose(B.page,"Page");
 const rowA=getBlock(A.page,"full",ride),rowB=getBlock(B.page,"full",ride),rowO=getBlock(O.page,"preview",ride);
 const shared=async(row,show=true)=>{await expect(row).toHaveAttribute("data-entity-version","2",{timeout:17000});await expect(row).toContainText(required);await expect(row.locator("time").first()).toHaveAttribute("datetime",new Date(begin).toISOString());if(show)await expect(row).toContainText(extra);else await expect(row).not.toContainText(extra)};
 for(const row of [rowA,rowB,rowO])await shared(row);
 const nav=[];A.page.on("domcontentloaded",()=>nav.push("A"));B.page.on("domcontentloaded",()=>nav.push("B"));O.page.on("domcontentloaded",()=>nav.push("O"));
 for(const v of [A,B])await snap(v.page,"before-"+v.label);
 const token=await newGrant(provider,A,board,config);
 const tokenB=await newGrant(provider,B,board,config);
 stage="MCP SDK Page authority";
 client=new Client({name:"dim0-synthetic-page-proof",version:"1.0"});
 await client.connect(new StreamableHTTPClientTransport(new URL(mcpURL),{requestInit:{headers:{Authorization:"Bearer "+token}}}));
 const tools=(await client.listTools()).tools.map(t=>t.name).sort();
 assert.deepEqual(tools,[contract.readTool,contract.saveTool].sort(),"Page-only bearer must expose exactly two agreed tools, not board tools");
 clientB=new Client({name:"dim0-synthetic-page-viewer-b",version:"1.0"});
 await clientB.connect(new StreamableHTTPClientTransport(new URL(mcpURL),{requestInit:{headers:{Authorization:"Bearer "+tokenB}}}));
 assert.deepEqual((await clientB.listTools()).tools.map(t=>t.name).sort(),tools);
 const get=async(c=client)=>resultValue(toolJSON(await c.callTool({name:contract.readTool,arguments:{}})),contract.readResultPath);
 const initial=await get();assert.equal(initial.version,0);assert.equal(initial.rules.hideOptionalDescription,false);assert.equal(initial.rules.meetingPlace,"normal");assert.match(initial.membershipEpoch,/^[a-f0-9-]{36}$/i);
 const initialB=await get(clientB);assert.equal(initialB.version,0);assert.notEqual(initialB.membershipEpoch,initial.membershipEpoch);
 await A.page.bringToFront();
 await expect.poll(()=>readsA.seen.some(r=>r.version===0&&r.membershipEpoch===initial.membershipEpoch&&r.hide===false&&typeof r.lifetimeId==="string"),{timeout:8000}).toBe(true);
 const lifetime=readsA.seen.find(r=>r.version===0&&r.membershipEpoch===initial.membershipEpoch).lifetimeId;assert.match(lifetime,/^[a-f0-9-]{36}$/i);
 const hide={membershipEpoch:initial.membershipEpoch,expectedVersion:0,requestId:randomUUID(),rules:{hideOptionalDescription:true,meetingPlace:"normal"}};
 const callSave=async command=>{const out=toolJSON(await client.callTool({name:contract.saveTool,arguments:command}));assert.equal(out.kind,"committed","only confirmed persistence receipt is accepted");return resultValue(out,contract.receiptResultPath)};
 const receiptCheck=(receipt,command,version)=>{assert.equal(receipt.requestId,command.requestId);assert.equal(receipt.membershipEpoch,initial.membershipEpoch);assert.equal(receipt.version,version);assert.equal(receipt.changed,true)};
 stage="hide OptionalDescription through actual MCP Save";
 const first=await callSave(hide);const ack=performance.now();receiptCheck(first,hide,1);
 await expect(rowA).not.toContainText(extra,{timeout:3000});const latency=Math.round(performance.now()-ack);assert.ok(latency<=3000,"ACK-to-DOM >3s: "+latency);
 await shared(rowA,false);await expect.poll(()=>readsA.seen.some(r=>r.version===1&&r.membershipEpoch===initial.membershipEpoch&&r.lifetimeId===lifetime&&r.hide===true),{timeout:1000}).toBe(true);
 await B.page.bringToFront();await expect.poll(()=>readsB.seen.some(r=>r.version===0&&r.membershipEpoch===initialB.membershipEpoch&&r.lifetimeId===lifetime&&r.hide===false),{timeout:8000}).toBe(true);await shared(rowB);
 await O.page.bringToFront();await shared(rowO);assert.deepEqual(await get(clientB),initialB);assert.deepEqual(await sortedCanvas(O,board),baseline);
 assert.deepEqual(nav,[],"Page or Applet reloaded before requested reload");
 assert.equal(readsO.total(),0,"Applet must not attempt to read personal settings");
 for(const reads of [readsA,readsB,readsO]){assert.deepEqual(reads.bad,[]);reads.assertBound()}
 await snap(A.page,"hidden-viewer-a");await snap(B.page,"unchanged-viewer-b");await snap(O.page,"unchanged-applet");
 mark("real MCP commit to already mounted A Page only",{ackToDomMs:latency,aVersion:1,bVersion:0,sharedEntitiesUnchanged:true});
 const replay=await callSave(hide);assert.deepEqual(replay,first);assert.equal((await get()).version,1);assert.deepEqual(await sortedCanvas(O,board),baseline);
 stage="stale personal CAS";
 const stale={...hide,requestId:randomUUID(),rules:{hideOptionalDescription:false,meetingPlace:"normal"}};
 let staleCode=false;try{const r=await client.callTool({name:contract.saveTool,arguments:stale});staleCode=r.isError===true&&JSON.stringify(r).includes(contract.staleErrorCode)}catch(error){staleCode=String(error?.message??"").includes(contract.staleErrorCode)}
 assert.equal(staleCode,true,"expected explicit stale CAS denial, not transport failure");assert.equal((await get()).version,1);assert.equal((await get()).rules.hideOptionalDescription,true);
 stage="reload A proves personal persistence";
 await A.page.bringToFront();await A.page.reload();await expect(A.page.getByRole("button",{name:"Change view",exact:true})).toBeVisible({timeout:20000});
 if(await A.page.locator('[data-community-page="full"]').count()===0)await choose(A.page,"Page");
 await shared(rowA,false);assert.equal((await get()).rules.hideOptionalDescription,true);
 stage="actual MCP reset";
 const reset={...hide,expectedVersion:1,requestId:randomUUID(),rules:{hideOptionalDescription:false,meetingPlace:"normal"}};
 const resetReceipt=await callSave(reset);const resetAck=performance.now();receiptCheck(resetReceipt,reset,2);
 await expect(rowA).toContainText(extra,{timeout:3000});const resetMs=Math.round(performance.now()-resetAck);assert.ok(resetMs<=3000);
 await shared(rowA);await shared(rowB);await shared(rowO);assert.deepEqual(await sortedCanvas(O,board),baseline);
 assert.equal((await get()).version,2);assert.deepEqual(await get(clientB),initialB);assert.equal(readsO.total(),0);
 assert.deepEqual(errors,[],"uncaught browser JavaScript error");assert.equal(rev("HEAD"),sha);
 mark("real MCP reset and reload persistence",{resetAckToDomMs:resetMs,sharedEntitiesUnchanged:true});
 stage="actual hidden browser Page aborts in-flight poll and rebinds";
 // Delay exactly one real outgoing GET; no synthetic response, no mocked
 // visibility property, no dispatchEvent, no access token in the browser.
 // A genuine tab switch must yield real document.visibilityState=hidden.
 const match=u=>u.origin===origin&&u.pathname===contract.browserReadPath;
 let release,heldRequest,entered;
 const barrier=new Promise(r=>release=r),held=new Promise(r=>entered=r);
 await A.page.route(match,async route=>{
  heldRequest=route.request();entered();await barrier;
  try{await route.continue()}catch{/* A real aborted request has no live route */}
 },{times:1});
 let background;
 try{
  await Promise.race([held,sleep(6500).then(()=>{throw Error("actual Page poll was not observed")})]);
  const aborted=A.page.waitForEvent("requestfailed",{predicate:r=>r===heldRequest,timeout:6500}).catch(()=>null);
  const beforeHidden=readsA.total();
  background=await A.context.newPage();
  await background.goto(origin+"/boards");await background.bringToFront();
  try{await expect.poll(()=>A.page.evaluate(()=>document.visibilityState),{timeout:1700}).toBe("hidden")}
  catch{blocked("headless browser did not produce actual hidden Page; visibility gate requires real browser window state")}
  release();
  const stopped=await aborted;
  assert.ok(stopped&&stopped.failure()?.errorText?.includes("ERR_ABORTED"),"in-flight personal GET did not abort on real hidden visibility");
  const count=readsA.total();assert.equal(count,beforeHidden,"another poll dispatched during hide");await sleep(2500);assert.equal(await A.page.evaluate(()=>document.visibilityState),"hidden");
  assert.equal(readsA.total(),count,"personal polling continued while document was hidden");
  const visibleAt=performance.now();await background.close();background=undefined;await A.page.bringToFront();
  await expect.poll(()=>A.page.evaluate(()=>document.visibilityState),{timeout:2500}).toBe("visible");
  await expect.poll(()=>readsA.total()>count,{timeout:5000}).toBe(true);
  await expect.poll(()=>readsA.seen.some(r=>r.at>=visibleAt&&r.version===2&&r.membershipEpoch===initial.membershipEpoch&&r.lifetimeId===lifetime&&r.hide===false),{timeout:5000}).toBe(true);
  await shared(rowA);await shared(rowB);await shared(rowO);assert.deepEqual(await sortedCanvas(O,board),baseline);
  readsA.assertBound();assert.deepEqual(readsA.bad,[]);assert.equal(readsO.total(),0);
  mark("real hidden tab: in-flight GET aborted, no hidden polling, fresh visible binding");
 }finally{release();if(background)await background.close().catch(()=>{});await A.page.unroute(match).catch(()=>{})}
 assert.equal(rev("HEAD"),sha);
}
let status="pass";
try{await run()}catch(error){status=error?.code==="DIM0_PAGE_BLOCKED"?"blocked":"fail";process.exitCode=status==="blocked"?2:1;
 // Never print provider payloads, cookies, authorization URLs, or callback codes.
 const safe=""+(error?.message??"unknown");const redacted=safe.split("\n").slice(0,3).join(" ").replace(/https?:\/\/[^\s]+/g,"[url]").replace(/[A-Za-z0-9_.-]{32,}/g,"[redacted]");
 console.error(status.toUpperCase()+" at "+stage+": "+redacted);checks.push({stage,status,detail:redacted})
}finally{
 await client?.close().catch(()=>{});await clientB?.close().catch(()=>{});await browser?.close().catch(()=>{});
 if(callbackServer)await new Promise(r=>callbackServer.close(r));
 for(const p of jobs.reverse()){if(p.exitCode===null&&p.signalCode===null){try{process.kill(-p.pid,"SIGTERM")}catch{}await Promise.race([done(p),sleep(3000)]);if(p.exitCode===null&&p.signalCode===null){try{process.kill(-p.pid,"SIGKILL")}catch{}await done(p)}}}
 const finalStatus=process.env.DIM0_QA_PREFLIGHT==="1"&&status==="pass"?"preflight-pass":status;
 await writeFile(join(evidence,"summary.json"),JSON.stringify({sha,status:finalStatus,checks,errors},null,2),{mode:0o600});
 // Keep only sanitized evidence, never the temporary Better Auth or Jazz store.
 await rm(fixture,{recursive:true,force:true,maxRetries:5,retryDelay:200});
 console.log("QA_SUMMARY",join(evidence,"summary.json"),finalStatus,sha);
}
