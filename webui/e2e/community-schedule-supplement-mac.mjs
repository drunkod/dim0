/** Real Jazz/Better Auth. Candidate checkout + its production build (dev optional for preparation).
 * Run DIM0_QA_PROJECT=<absolute candidate> DIM0_QA_BACKEND=<source-identical checkout with deps> node community-schedule-supplement-mac.mjs
 * Two synthetic passkey accounts, three isolated contexts, ephemeral loopback ports/stores. No personal profiles. */
import assert from "node:assert/strict";
import { openBoardSettings, checkReadOnlySurface } from "./community-board-settings.mjs";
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
const fixture=await mkdtemp(join(tmpdir(),"dim0-community-gate-")),evidence=process.env.DIM0_QA_EVIDENCE?resolve(process.env.DIM0_QA_EVIDENCE):await mkdtemp(join(tmpdir(),"dim0-community-evidence-"));
await mkdir(evidence,{recursive:true,mode:0o700});
const port=()=>new Promise((yes,no)=>{const s=createServer().once("error",no);s.listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(()=>yes(p))})});
const ui=await port();let back=await port();while(ui===back)back=await port();
const origin="http://localhost:"+ui,base=origin+"/patchboard-private/api/";
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!(/^(PATCHBOARD_|DIM0_|VITE_|JAZZ_|DATABASE_URL$|APP_PORT$|PORT$|BETTER_AUTH_|.*_PROXY$)/i.test(k))));
Object.assign(env,{PATCHBOARD_PRIVATE_ROOT:fixture,PATCHBOARD_PRIVATE_ORIGIN:origin,PATCHBOARD_PRIVATE_DEV:"1",PATCHBOARD_PRIVATE_DIM0_ONLY:"1",PATCHBOARD_PRIVATE_PORT:String(back),VITE_DIM0_JAZZ_CANVAS:"1",VITE_DIM0_COMMUNITY_PAGE:"1",DIM0_COMMUNITY_SCHEDULE_SUPPLEMENT:"1",VITE_DIM0_COMMUNITY_SCHEDULE_SUPPLEMENT:"1",BETTER_AUTH_TELEMETRY:"0",DO_NOT_TRACK:"1",CI:"1"});
let stage="start";const jobs=[],checks=[],errors=[];let browser;const actors=[];
const mark=(s,details={})=>{checks.push({check:s,...details});console.log(s,JSON.stringify(details))};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function spawnJob(name,cwd,args){const log=createWriteStream(join(fixture,name+".log"),{mode:0o600});const p=spawn(process.execPath,args,{cwd,env,stdio:["ignore","pipe","pipe"]});p.stdout.pipe(log,{end:false});p.stderr.pipe(log,{end:false});p.once("close",()=>log.end());jobs.push(p);return p}
const done=p=>new Promise(r=>p.exitCode===null?p.once("exit",r):r(p.exitCode));
async function health(p,url){for(let i=0;i<150;i++){assert.equal(p.exitCode,null,"service exited "+p.exitCode);try{const r=await fetch(url,{signal:AbortSignal.timeout(600)});if(r.ok)return}catch{}await sleep(250)}throw Error("service unavailable "+url)}
async function starts(){const dev=process.env.DIM0_QA_DEV==="1";if(!dev)await access(join(web,"dist/index.html"));assert.equal(await done(spawnJob("migration",server,["node_modules/auth/dist/index.mjs","migrate","--config","./src/private-auth/auth.ts","--yes"])),0,"Better Auth migration failed");const b=spawnJob("server",server,["--import","tsx","src/private-demo.ts"]); await health(b,"http://127.0.0.1:"+back+"/health");const f=spawnJob("ui",web,["node_modules/vite/bin/vite.js",...(dev?[]:["preview"]),"--host","127.0.0.1","--port",String(ui),"--strictPort"]);await health(f,origin+"/signup")}
async function actor(label,owner){const context=await browser.newContext({viewport:{width:1366,height:850},deviceScaleFactor:1,serviceWorkers:"block"});
await context.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===origin||["data:","blob:"].includes(u.protocol)?route.continue():route.abort()});const page=await context.newPage();page.setDefaultTimeout(11000);page.on("pageerror",e=>errors.push(label+":"+e.name+" "+e.message.substring(0,200)));actors.push({page,label});const cdp=await context.newCDPSession(page);await cdp.send("WebAuthn.enable");const {authenticatorId}=await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
if(owner){const {credentials}=await owner.cdp.send("WebAuthn.getCredentials",{authenticatorId:owner.authenticatorId});assert.equal(credentials.length,1);await cdp.send("WebAuthn.addCredential",{authenticatorId,credential:credentials[0]});await page.goto(origin+"/signin");await page.getByRole("button",{name:"Sign in with passkey",exact:true}).click()}else{await page.goto(origin+"/signup");await page.getByRole("button",{name:"Create account with passkey",exact:true}).click()}await expect(page).toHaveURL(origin+"/boards",{timeout:30000});
const me=await api({context},"me");assert.ok(me.signedIn&&me.accountId);const a={context,page,me,label,cdp,authenticatorId};return a}
async function raw(a,path,data){const r=data===undefined?await a.context.request.get(base+path):await a.context.request.post(base+path,{data,headers:{origin,referer:origin+"/"}});return {status:r.status(),body:await r.json()}}
async function api(a,path,data){const r=await raw(a,path,data);assert.ok(r.status>=200&&r.status<300,path+" returned "+r.status+" "+(r.body?.error??""));return r.body}
const choose=async(p,label)=>{await p.getByRole("button",{name:"Change view",exact:true}).click();await p.getByRole("menuitem",{name:label,exact:true}).click()};
const getBlock=(p,mode,block)=>p.locator('[data-community-page="'+mode+'"] li[data-block-id="'+block+'"][data-entity-id][data-entity-version]');
async function fields(p,mode,block,id,v,expected){const li=getBlock(p,mode,block);await expect(li).toHaveAttribute("data-entity-id",id,{timeout:16000});await expect(li).toHaveAttribute("data-entity-version",String(v),{timeout:16000});await expect(li).toContainText(expected,{timeout:16000})}
const snap=(p,name)=>p.screenshot({path:join(evidence,name+".png"),animations:"disabled",timeout:20000});
const writeCount=p=>{let count=0;p.on("request",r=>{if(r.method()!=="GET"&&/\/canvas\/(?:update|patch|write-note|create|delete)$/.test(new URL(r.url()).pathname))count++});return()=>count};
try{await run()}catch(error){process.exitCode=1;for(const a of actors){try{await snap(a.page,"failure-"+a.label);await writeFile(join(evidence,"failure-"+a.label+"-roles.txt"),await a.page.locator("body").ariaSnapshot(),{mode:0o600})}catch{}}const safe=String(error?.message||error).split("\n").slice(0,7).join(" ").replace(/https?:\/\/[^\s]+/g,"[url]").replace(/[A-Za-z0-9_-]{43,}/g,"[redacted]");console.error("FAIL at",stage,safe);checks.push({failed:stage,error:safe})}finally{await browser?.close().catch(()=>{});for(const p of jobs.reverse()){if(p.exitCode===null&&p.signalCode===null){p.kill("SIGTERM");await Promise.race([done(p),sleep(2200)]);if(p.exitCode===null&&p.signalCode===null)p.kill("SIGKILL")}}await writeFile(join(evidence,"summary.json"),JSON.stringify({sha,checks,errors},null,2),{mode:0o600})}


async function run(){
 console.log("QA_FIXTURE",fixture,"EVIDENCE",evidence,"SHA",sha);await starts();
 assert.ok(process.env.DIM0_QA_CHROMIUM);
 browser=await chromium.launch({headless:true,executablePath:process.env.DIM0_QA_CHROMIUM,args:["--disable-background-networking","--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND"]});
 stage="synthetic organizer / viewer / second organizer";
 const A=await actor("organizer"),B=await actor("viewer"),C=await actor("second-organizer",A);
 assert.equal(A.me.accountId,C.me.accountId);assert.notEqual(A.me.accountId,B.me.accountId);
 mark("actual Better Auth passkeys on separate local accounts",{browser:browser.version()});
 const edit=A.page,part=B.page,preview=C.page,board=(await api(A,"boards",{title:"Synthetic schedule supplement"})).board_id;
 const inv=await api(A,"invite",{board_id:board,role:"viewer"});
 await api(B,"join",{board_id:board,token:new URL(inv.invite_url).searchParams.get("invite")});
 const frame=randomUUID(),ride=randomUUID(),config=randomUUID(),applet=randomUUID();
 const body="Начало: 2027-01-15T10:00:00+05:00\nКонец: 2027-01-15T13:00:00+05:00\nMeet at south gate (required).";
 const extra="Photos shared after the ride.";
 const note=(id,type,caption,md,x,y)=>api(A,"canvas/write-note",{board_id:board,id,note_type:type,title:caption,markdown:md,x,y});
 await note(frame,"slide","Ride frame","",0,0);
 await note(ride,"rectangle","Bike ride",body,150,100);
 await note(config,"text","DIM0 Community Page",JSON.stringify({template:"schedule",frameId:frame,timeZone:"Asia/Yekaterinburg"}),0,650);
 await note(applet,"applet","Shared preview","<Widget data={{ communityPage: true }}><div /></Widget>",1020,0);
 const record=async()=> (await api(A,"canvas?board_id="+board)).entities.find(row=>row.id===ride);
 const before=await record();assert.equal(before.version,1);assert.equal(before.payload.content.markdown,body);
 const url=origin+"/boards/"+board;
 await Promise.all([edit.goto(url),part.goto(url),preview.goto(url+"?center="+applet)]);
 const btn=(p,name)=>p.getByRole("button",{name,exact:true});
 for(const p of [edit,part,preview])await expect(btn(p,"Change view")).toBeVisible({timeout:20000});
 await choose(part,"Page");await choose(edit,"Page");
 for(const p of [edit,part]){
  for(const name of ["Configure page","Page settings","Edit event","Edit performance order","Add preview to board"])await expect(btn(p,name)).toHaveCount(0);
  await checkReadOnlySurface(expect,p.locator('[data-community-page="full"]'));
 }
 await openBoardSettings(edit);await btn(edit,"Edit event").click();
 const form=edit.getByRole("form",{name:"Event editor",exact:true});
 const additional=form.getByRole("textbox",{name:"Additional description (optional)"});
 await expect(additional).toBeVisible();
 const surfaces=[[part,"full"],[preview,"preview"]];
 const confirm=async(version,hasExtra)=>{
  for(const [p,mode] of surfaces){
   const row=getBlock(p,mode,ride);
   await expect(row).toHaveAttribute("data-entity-version",String(version),{timeout:17000});
   await expect(row).toHaveAttribute("data-entity-id",ride);
   await expect(row).toContainText("Meet at south gate (required).");
   await expect(row.locator("time").first()).toHaveAttribute("datetime",new Date("2027-01-15T10:00:00+05:00").toISOString());
   if(hasExtra)await expect(row).toContainText(extra);else await expect(row).not.toContainText(extra);
  }
 };
 await confirm(1,false);
 const reloads=[];for(const [p,mode] of surfaces)p.on("domcontentloaded",()=>reloads.push(mode));
 let writes=[];edit.on("request",r=>{if(r.method()==="POST"&&new URL(r.url()).pathname.endsWith("/canvas/community-schedule-event"))writes.push(r.postDataJSON())});
 stage="explicit Board save shared optional field";
 await additional.fill(extra);await confirm(1,false);assert.equal(writes.length,0);
 const savedResponse=edit.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname.endsWith("/canvas/community-schedule-event"));
 await btn(form,"Save event").click();assert.ok((await savedResponse).ok());await confirm(2,true);
 assert.equal(writes.length,1);assert.deepEqual(writes[0].field_patch,{schedule_optional_description:extra});
 const saved=await record();assert.equal(saved.payload.content.markdown,body);assert.deepEqual(saved.payload.communityScheduleV1,{optionalDescription:extra});assert.equal(saved.id,ride);
 await snap(part,"optional-supplement-page");await preview.locator('[data-community-page="preview"]').first().screenshot({path:join(evidence,"optional-supplement-applet.png"),animations:"disabled"});
 mark("same shared entity and optional prose update Page/Applet after one explicit writer command; original meeting/time/body retained");
 stage="legacy full update cannot erase reserved slot";
 const {communityScheduleV1:reserved,...oldPayload}=saved.payload;
 await api(C,"canvas/update",{board_id:board,entity_id:ride,expected_version:2,payload:{...oldPayload,label:{markdown:"Bike ride, renamed"}}});
 await confirm(3,true);const updated=await record();assert.deepEqual(updated.payload.communityScheduleV1,reserved);assert.equal(updated.payload.content.markdown,body);
 stage="viewer cannot call the dedicated writer";
 const denied=await B.context.request.post(base+"canvas/community-schedule-event",{data:{...writes[0],expected_version:3,request_id:randomUUID()},headers:{origin,referer:origin+"/","x-expected-account-id":B.me.accountId}});
 assert.equal(denied.status(),403);assert.equal((await record()).version,3);
 stage="explicit clear";
 await btn(edit,"Edit event").click();await expect(form.getByRole("textbox",{name:"Additional description (optional)"})).toHaveValue(extra);
 await form.getByRole("checkbox",{name:"Remove saved additional description"}).check();
 const clearedResponse=edit.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname.endsWith("/canvas/community-schedule-event"));
 await btn(form,"Save event").click();assert.ok((await clearedResponse).ok());
 await confirm(4,false);assert.equal(writes.length,2);assert.deepEqual(writes[1].field_patch,{schedule_optional_description:null});
 const cleared=await record();assert.equal(cleared.payload.content.markdown,body);assert.equal(Object.hasOwn(cleared.payload,"communityScheduleV1"),false);
 assert.deepEqual(reloads,[]);assert.deepEqual(errors,[],"uncaught browser JavaScript error");assert.equal(rev(root,"HEAD"),sha,"candidate changed during run");
 mark("old client update preserved slot, Viewer rejected, explicit clear removes only slot; no reload, no JS error");
}
