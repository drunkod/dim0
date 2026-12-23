/** Production flag-OFF regression with two synthetic Jazz accounts on loopback.
 * Build with VITE_DIM0_JAZZ_CANVAS=1 VITE_DIM0_COMMUNITY_PAGE=0, then use an explicit
 * DIM0_QA_CHROMIUM and a source-identical DIM0_QA_BACKEND with existing dependencies. */
import assert from "node:assert/strict";
import {spawn,execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {createServer} from "node:net";
import {mkdtemp,mkdir,writeFile,access} from "node:fs/promises";
import {createWriteStream} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {createRequire} from "node:module";
const root=resolve(process.env.DIM0_QA_PROJECT||new URL("../../",import.meta.url).pathname),backendTree=resolve(process.env.DIM0_QA_BACKEND||root),web=join(root,"webui"),server=join(backendTree,"integrations/patchboard/apps/server");
const {chromium,expect}=createRequire(join(web,"package.json"))("@playwright/test");
const rev=(d,r)=>execFileSync("git",["rev-parse",r],{cwd:d,encoding:"utf8"}).trim(),sha=rev(root,"HEAD");
assert.equal(rev(root,"HEAD:integrations/patchboard"),rev(backendTree,"HEAD:integrations/patchboard"),"backend tree mismatch");
const fixture=await mkdtemp(join(tmpdir(),"dim0-community-off-")),evidence=process.env.DIM0_QA_EVIDENCE?resolve(process.env.DIM0_QA_EVIDENCE):await mkdtemp(join(tmpdir(),"dim0-community-evidence-"));
await mkdir(evidence,{recursive:true,mode:0o700});
const port=()=>new Promise((yes,no)=>{const s=createServer().once("error",no);s.listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(()=>yes(p))})});
const ui=await port();let back=await port();while(ui===back)back=await port();
assert.ok(process.env.DIM0_QA_CHROMIUM, "Explicit Mac Chromium executable required");
const origin="http://localhost:"+ui,base=origin+"/patchboard-private/api/";
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!(/^(PATCHBOARD_|DIM0_|VITE_|JAZZ_|DATABASE_URL$|APP_PORT$|PORT$|BETTER_AUTH_|.*_PROXY$)/i.test(k))));
Object.assign(env,{PATCHBOARD_PRIVATE_ROOT:fixture,PATCHBOARD_PRIVATE_ORIGIN:origin,PATCHBOARD_PRIVATE_DEV:"1",PATCHBOARD_PRIVATE_DIM0_ONLY:"1",PATCHBOARD_PRIVATE_PORT:String(back),VITE_DIM0_JAZZ_CANVAS:"1",VITE_DIM0_COMMUNITY_PAGE:"0",BETTER_AUTH_TELEMETRY:"0",DO_NOT_TRACK:"1",CI:"1"});
let stage="start";const jobs=[],checks=[],errors=[];let browser;const actors=[];
const mark=(s,details={})=>{checks.push({check:s,...details});console.log(s,JSON.stringify(details))};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function spawnJob(name,cwd,args){const log=createWriteStream(join(fixture,name+".log"),{mode:0o600});const p=spawn(process.execPath,args,{cwd,env,stdio:["ignore","pipe","pipe"]});p.stdout.pipe(log,{end:false});p.stderr.pipe(log,{end:false});p.once("close",()=>log.end());jobs.push(p);return p}
const done=p=>new Promise(r=>p.exitCode===null?p.once("exit",r):r(p.exitCode));
async function health(p,url){for(let i=0;i<150;i++){assert.equal(p.exitCode,null,"service exited "+p.exitCode);try{const r=await fetch(url,{signal:AbortSignal.timeout(600)});if(r.ok)return}catch{}await sleep(250)}throw Error("service unavailable "+url)}
async function starts(){const dev=process.env.DIM0_QA_DEV==="1";const out=resolve(process.env.DIM0_QA_DIST||join(web,"dist"));if(!dev)await access(join(out,"index.html"));assert.equal(await done(spawnJob("migration",server,["node_modules/auth/dist/index.mjs","migrate","--config","./src/private-auth/auth.ts","--yes"])),0,"Better Auth migration failed");const b=spawnJob("server",server,["--import","tsx","src/private-demo.ts"]); await health(b,"http://127.0.0.1:"+back+"/health");const f=spawnJob("ui",web,["node_modules/vite/bin/vite.js",...(dev?[]:["preview","--outDir",out]),"--host","127.0.0.1","--port",String(ui),"--strictPort"]);await health(f,origin+"/signup")}
async function actor(label,owner){const context=await browser.newContext({viewport:{width:1366,height:850},deviceScaleFactor:1,serviceWorkers:"block"});
await context.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===origin||["data:","blob:"].includes(u.protocol)?route.continue():route.abort()});const page=await context.newPage();page.setDefaultTimeout(11000);page.on("pageerror",e=>errors.push(label+":"+e.name+" "+e.message.substring(0,200)));actors.push({page,label});const cdp=await context.newCDPSession(page);await cdp.send("WebAuthn.enable");const {authenticatorId}=await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
if(owner){const {credentials}=await owner.cdp.send("WebAuthn.getCredentials",{authenticatorId:owner.authenticatorId});assert.equal(credentials.length,1);await cdp.send("WebAuthn.addCredential",{authenticatorId,credential:credentials[0]});await page.goto(origin+"/signin");await page.getByRole("button",{name:"Sign in with passkey",exact:true}).click()}else{await page.goto(origin+"/signup");await page.getByRole("button",{name:"Create account with passkey",exact:true}).click()}await expect(page).toHaveURL(origin+"/boards",{timeout:30000});
const me=await api({context},"me");assert.ok(me.signedIn&&me.accountId);const a={context,page,me,label,cdp,authenticatorId};return a}
async function raw(a,path,data){const r=data===undefined?await a.context.request.get(base+path):await a.context.request.post(base+path,{data,headers:{origin,referer:origin+"/"}});return {status:r.status(),body:await r.json()}}
async function api(a,path,data){const r=await raw(a,path,data);assert.ok(r.status>=200&&r.status<300,path+" returned "+r.status+" "+(r.body?.error??""));return r.body}
const choose=async(p,label)=>{await p.getByRole("button",{name:"Change view",exact:true}).click();await p.getByRole("menuitem",{name:label,exact:true}).click()};

const snap=(p,name)=>p.screenshot({path:join(evidence,name+".png"),animations:"disabled",timeout:20000});
async function run(){
 await starts();
 browser=await chromium.launch({executablePath:process.env.DIM0_QA_CHROMIUM,headless:true,
   args:["--disable-background-networking","--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND"]});
 stage="synthetic organizer and viewer";
 const A=await actor("organizer"),B=await actor("viewer");assert.notEqual(A.me.accountId,B.me.accountId);
 mark("two real accounts",{browser:browser.version()});
 const board=(await api(A,"boards",{title:"Feature OFF smoke"})).board_id;
 const invite=await api(A,"invite",{board_id:board,role:"viewer"});
 await api(B,"join",{board_id:board,token:new URL(invite.invite_url).searchParams.get("invite")});
 assert.equal((await api(B,"canvas?board_id="+board)).role,"viewer");
 const note=(id,note_type,title,markdown,x)=>api(A,"canvas/write-note",{board_id:board,id,note_type,title,markdown,x,y:0});
 await note(randomUUID(),"applet","Ordinary Applet",'<Widget><div>Ordinary JSX is running</div></Widget>',0);
 await note(randomUUID(),"applet","Opted-in Applet",'<Widget data={{ communityPage: true }}><div>Opted-in JSX fallback</div></Widget>',380);
 await note(randomUUID(),"text","DIM0 Community Page",JSON.stringify({
  template:"chronicle",frameId:randomUUID(),timeZone:"Asia/Yekaterinburg",
 }),-360);
 const requests=[];
 for (const {page,label} of [A,B]){
  stage=label+" ordinary applet and mode switches";
  page.on("request",r=>{const path=new URL(r.url()).pathname;if(path.startsWith("/patchboard-private/api/personal-page/")||["/patchboard-private/api/canvas/community-chronicle","/patchboard-private/api/community/personal-view"].includes(path))requests.push({label,path})});
  await page.goto(origin+"/boards/"+board);
  const control=page.getByRole("button",{name:"Change view",exact:true});
  await expect(control).toBeVisible({timeout:20000});
  const ordinary=page.getByText("Ordinary JSX is running",{exact:true});
  await expect(ordinary).toBeVisible();
  await expect(page.getByRole("button",{name:"Page settings",exact:true})).toHaveCount(0);
  await expect(page.getByText("Opted-in JSX fallback",{exact:true})).toBeVisible();
  await control.click();
  await expect(page.getByRole("menuitem")).toHaveText(["Board","Files","List"]);
  await page.getByRole("menuitem",{name:"Files",exact:true}).click();
  await expect(ordinary).toHaveCount(0);
  await choose(page,"List");
  await expect(ordinary).toHaveCount(0);
  await choose(page,"Board");
  await expect(ordinary).toBeVisible();
  await expect(page.locator("[data-community-page]")).toHaveCount(0);
  await snap(page,"feature-off-"+label);
  mark(label+" retains Board, Files, List and ordinary JSX; no Page markup");
 }
 await sleep(2500);assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
 mark("zero Chronicle/personal-view/private Page HTTP requests or uncaught browser errors");
}
try{await run()}catch(error){process.exitCode=1;for(const a of actors){try{await snap(a.page,"failure-"+a.label);await writeFile(join(evidence,"failure-"+a.label+"-roles.txt"),await a.page.locator("body").ariaSnapshot(),{mode:0o600})}catch{}}const safe=String(error?.message||error).split("\n").slice(0,7).join(" ").replace(/https?:\/\/[^\s]+/g,"[url]").replace(/[A-Za-z0-9_-]{43,}/g,"[redacted]");console.error("FAIL at",stage,safe);checks.push({failed:stage,error:safe})}finally{await browser?.close().catch(()=>{});for(const p of jobs.reverse()){if(p.exitCode===null&&p.signalCode===null){p.kill("SIGTERM");await Promise.race([done(p),sleep(2200)]);if(p.exitCode===null&&p.signalCode===null)p.kill("SIGKILL")}}await writeFile(join(evidence,"summary.json"),JSON.stringify({sha,checks,errors},null,2),{mode:0o600})}
