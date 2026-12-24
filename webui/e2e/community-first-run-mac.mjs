/** Real Jazz/Better Auth. Candidate checkout + its production build (dev optional for preparation).
 * Run DIM0_QA_PROJECT=<absolute candidate> DIM0_QA_BACKEND=<source-identical checkout with deps> node community-registry-mac.mjs
 * Two synthetic passkey accounts, three isolated contexts, ephemeral loopback ports/stores. No personal profiles. */
import assert from "node:assert/strict";
import { openBoardSettings, closeBoardSettings } from "./community-board-settings.mjs";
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
Object.assign(env,{PATCHBOARD_PRIVATE_ROOT:fixture,PATCHBOARD_PRIVATE_ORIGIN:origin,PATCHBOARD_PRIVATE_DEV:"1",PATCHBOARD_PRIVATE_DIM0_ONLY:"1",PATCHBOARD_PRIVATE_PORT:String(back),VITE_DIM0_JAZZ_CANVAS:"1",VITE_DIM0_COMMUNITY_PAGE:"1",BETTER_AUTH_TELEMETRY:"0",DO_NOT_TRACK:"1",CI:"1"});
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
 assert.ok(process.env.DIM0_QA_CHROMIUM,"select the preinstalled Chromium executable via DIM0_QA_CHROMIUM");
 browser=await chromium.launch({headless:true,executablePath:process.env.DIM0_QA_CHROMIUM,
   args:["--disable-background-networking","--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND"]});
 stage="first run on an empty private board";
 const A=await actor("organizer"),B=await actor("participant"),A2=await actor("preview",A);
 const editor=A.page, viewer=B.page, preview=A2.page;
 const title="Велоклуб · Первая страница",board=(await api(A,"boards",{title})).board_id;
 const inv=await api(A,"invite",{board_id:board,role:"viewer"});
 await api(B,"join",{board_id:board,token:new URL(inv.invite_url).searchParams.get("invite")});
 const read=()=>api(A,"canvas?board_id="+board), config=x=>x.entities.filter(r=>r.payload?.label?.markdown?.trim()==="DIM0 Community Page");
 assert.deepEqual((await read()).entities,[]);
 const url=origin+"/boards/"+board, ready=p=>expect(p.getByRole("button",{name:"Change view",exact:true})).toBeVisible({timeout:20000});
 await Promise.all([editor.goto(url),viewer.goto(url)]);await Promise.all([ready(editor),ready(viewer)]);
 await choose(editor,"Page");await choose(viewer,"Page");
 const setup=p=>p.getByRole("button",{name:"Configure page",exact:true});
 const form=editor.getByRole("form",{name:"Page settings",exact:true});
 const writes=writeCount(editor), viewerWrites=writeCount(viewer);
 await expect(setup(viewer)).toHaveCount(0);
 await expect(editor.getByText("Page not yet configured",{exact:true})).toBeVisible();
 await expect(viewer.getByText("Page not yet configured",{exact:true})).toHaveCount(0);
 await expect(setup(editor)).toHaveCount(0);await expect(editor.getByRole("button",{name:"Page settings",exact:true})).toHaveCount(0);
 await openBoardSettings(editor);await setup(editor).click();await expect(form).toBeVisible();await snap(editor,"wave6-empty-board");
 await form.getByRole("button",{name:"Close and keep draft",exact:true}).click();
 await expect(form).toHaveCount(0);await closeBoardSettings(editor);
 assert.equal(writes(),0);assert.deepEqual((await read()).entities,[]);
 mark("empty private board has settings for organizer only; opening and closing writes nothing");
 stage="seed an ordinary note and opt-in Applet through the typed QA fixture API";
 const item=randomUUID(),app=randomUUID();
 const add=(id,n,t,md,x,y)=>api(A,"canvas/write-note",{board_id:board,id,note_type:n,title:t,markdown:md,x,y});
 await add(item,"rectangle","Встреча в парке","Сбор в 10:30",0,0);
 await add(app,"applet","Предпросмотр","<Widget data={{ communityPage: true }}><div /></Widget>",400,0);
 await preview.goto(url+"?center="+app);await ready(preview);
 const original=(await read()).entities.find(r=>r.id===item);
 assert.ok(original);assert.equal(config(await read()).length,0);
 let reloads=0;const reload=()=>reloads++;viewer.on("domcontentloaded",reload);preview.on("domcontentloaded",reload);
 stage="first explicit save creates one configuration and no copy of note";
 await openBoardSettings(editor);await setup(editor).click();
 const first=form.getByRole("group",{name:"Block 1",exact:true});
 if(!await first.count())await form.getByRole("button",{name:"Add block",exact:true}).click();
 await first.getByRole("combobox",{name:"Note",exact:true}).selectOption({label:"Встреча в парке"});
 await snap(editor,"wave6-first-configuration");
 assert.equal(writes(),0);assert.equal(config(await read()).length,0);
 await form.getByRole("button",{name:"Save view",exact:true}).click();
 await expect.poll(async()=>config(await read()).length,{timeout:16000}).toBe(1);
 const snapshot=await read();assert.equal(snapshot.entities.length,3);
 assert.deepEqual(snapshot.entities.find(r=>r.id===item),original);
 for(const [p,mode] of [[viewer,"full"],[preview,"preview"]]){
   const rows=p.locator('[data-community-page="'+mode+'"] li[data-entity-id]');
   await expect(rows).toHaveCount(1,{timeout:16000});
   await expect(rows.first()).toHaveAttribute("data-entity-id",item);
   await expect(rows.first()).toHaveAttribute("data-entity-version",String(original.version));
   await expect(rows.first()).toContainText("Встреча в парке");
 }
 assert.equal(reloads,0);assert.equal(viewerWrites(),0);assert.equal(writes(),1);
 assert.deepEqual(errors,[],"uncaught browser JavaScript error");assert.equal(rev(root,"HEAD"),sha,"candidate changed during run");
 await snap(viewer,"wave6-first-published-view");
 mark("one saved configuration appears in Page and Applet without duplicate entities or browser reload");
}
