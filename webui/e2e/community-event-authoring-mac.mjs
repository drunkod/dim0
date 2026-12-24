/** Real Jazz/Better Auth. Candidate checkout + its production build (dev optional for preparation).
 * Run DIM0_QA_PROJECT=<absolute candidate> DIM0_QA_BACKEND=<source-identical checkout with deps> node community-registry-mac.mjs
 * Two synthetic passkey accounts, three isolated contexts, ephemeral loopback ports/stores. No personal profiles. */
import assert from "node:assert/strict";
import { openBoardSettings, closeBoardSettings, checkReadOnlySurface } from "./community-board-settings.mjs";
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
const title="Велоклуб · Воскресная поездка",scheduled=t=>"Сбор в "+t+" у Северных ворот. Стартуем вместе.",meeting=randomUUID(),routeId=randomUUID(),applet=randomUUID(),cfg=randomUUID();


async function run(){console.log("QA_FIXTURE",fixture,"EVIDENCE",evidence,"SHA",sha);await starts();
browser=await chromium.launch({headless:true,...(process.env.DIM0_QA_CHROMIUM?{executablePath:process.env.DIM0_QA_CHROMIUM}:{}),args:["--disable-background-networking","--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND"]});
stage="passkey actors";const A=await actor("A1"),B=await actor("B"),A2=await actor("A2",A);assert.notEqual(A.me.accountId,B.me.accountId);assert.equal(A.me.accountId,A2.me.accountId);const session=async a=>(await a.context.cookies(origin)).find(c=>c.name.includes("session_token"))?.value;assert.ok(await session(A));assert.notEqual(await session(A),await session(A2));const OP=A.page,PP=B.page;mark("two real Better Auth users, three isolated contexts",{browser:browser.version()});
stage="create private board and viewer";const board=(await api(A,"boards",{title})).board_id;assert.ok(board);const inv=await api(A,"invite",{board_id:board,role:"viewer"});const token=new URL(inv.invite_url).searchParams.get("invite");assert.ok(token);await api(B,"join",{board_id:board,token});assert.equal((await api(B,"canvas?board_id="+board)).role,"viewer");assert.equal((await api(A,"canvas?board_id="+board)).role,"owner");
const note=(id,n,t,md,x,y)=>api(A,"canvas/write-note",{board_id:board,id,note_type:n,title:t,markdown:md,x,y});
await note(meeting,"rectangle","Встреча",scheduled("10:00"),0,0);await note(routeId,"rectangle","Маршрут","18 км вдоль реки. Финиш в 12:00 у моста.",0,300);
const blocks=[{blockId:"meeting",entityId:meeting,fields:["title","text"]},{blockId:"route",entityId:routeId,fields:["title","text"]},{blockId:"departure",entityId:meeting,fields:["text"]}];
await note(cfg,"text","DIM0 Community Page",JSON.stringify({blocks}),0,560);
const url=origin+"/boards/"+board, ow=writeCount(OP),vw=writeCount(PP);await Promise.all([OP.goto(url),PP.goto(url)]);
await expect(OP.getByRole("button",{name:"Change view"})).toBeVisible({timeout:20000});await expect(PP.getByRole("button",{name:"Change view"})).toBeVisible({timeout:20000});
stage="standalone Page";await choose(PP,"Page");await expect(PP.getByRole("heading",{name:title})).toBeVisible();const sc=await PP.locator('button:visible').evaluateAll(bs=>bs.map(b=>b.getAttribute("aria-label")||b.innerText));assert.ok(sc.includes("Change view"));await expect(PP.getByRole("button",{name:"Configure page",exact:true})).toHaveCount(0);mark("native Page shell only",{buttons:sc});await snap(PP,"01-page-no-applet");
const legacy=process.env.DIM0_QA_BASELINE==="1";if(!legacy){await fields(PP,"full","meeting",meeting,1,"10:00");mark("standalone Page shows actual record without any Applet on board")}else{mark("baseline no Applet declared",{rendersStandaloneContent:(await PP.locator("[data-community-page=full] li").count())>0})}
stage="shared declaration";const jsx="<Widget data={"+JSON.stringify({communityPage:legacy?{blocks}:true})+"}><div /></Widget>";
await note(applet,"applet","Предпросмотр участника",jsx,320,0);
await fields(PP,"full","meeting",meeting,1,"10:00");await fields(OP,"preview","meeting",meeting,1,"10:00");mark("shared Page + Applet 10:00");
await snap(PP,"08-page-at-1000");
await OP.locator("[data-community-page=preview]").first().screenshot({path:join(evidence,"09-applet-at-1000.png"),animations:"disabled"});
stage="ordinary edit and visual";const rec=async(id)=>{const s=await api(A,"canvas?board_id="+board);return s.entities.find(e=>e.id===id)};
assert.equal((await rec(meeting)).version,1);const patch=(time,ver)=>api(A2,"canvas/patch",{board_id:board,entity_id:meeting,expected_version:ver,request_id:randomUUID(),field_patch:{content_markdown:scheduled(time)}});
await A2.page.goto(url+"?center="+meeting);await expect(A2.page.getByRole("button",{name:"Change view"})).toBeVisible({timeout:20000});const writer=await startEditor(A2.page,await rec(meeting));await expect(writer).toHaveValue(scheduled("10:00"));await writer.fill(scheduled("10:30"));await expect(writer).toHaveValue(scheduled("10:30"));await writer.press("Escape");await expect.poll(async()=>(await rec(meeting)).version,{timeout:16000}).toBe(2);assert.equal((await rec(meeting)).payload.content.markdown,scheduled("10:30"));for(const [p,mode] of [[PP,"full"],[OP,"preview"]]){await fields(p,mode,"meeting",meeting,2,"10:30");await fields(p,mode,"departure",meeting,2,"10:30");await fields(p,mode,"route",routeId,1,"18 км")}
await snap(PP,"02-participant-page-desktop");await snap(OP,"03-organizer-canvas-preview");await OP.locator("[data-community-page=preview]").first().screenshot({path:join(evidence,"04-applet-detail.png"),animations:"disabled"});await PP.setViewportSize({width:390,height:844});await snap(PP,"05-participant-page-mobile");const width=await PP.evaluate(()=>({w:innerWidth,scroll:document.documentElement.scrollWidth}));assert.equal(width.w,width.scroll);mark("live actual Jazz 10:00 -> 10:30 across two accounts and repeated entity",{version:2,desktop:"1366x850",mobile:"390x844",width});assert.equal(ow(),0);assert.equal(vw(),0);mark("no implicit entity writes on navigation/render");
await exerciseAuthoring({A,A2,OP,PP,board,cfg,blocks,meeting,routeId});
stage="draft/conflict/reconnect";await further({A,B,A2,OP,PP,board,ow,vw,patch,blocks,rec});
if(process.env.DIM0_QA_SKIP_QUEUE!=="1") await queue({A,B,A2,OP,PP});
if(process.env.DIM0_QA_STALE==="1") await staleDraft({A,B,A2,OP,PP});
await exerciseSchedule({A,B,A2,OP,PP});
await exerciseChronicle({A,B,A2,OP,PP});
}

async function startEditor(page,record){
 const host=page.locator("[data-canvas-host]");const world={p:record.payload.properties.nodePosition.position,s:record.payload.properties.nodeSize.size};
 const point=await host.evaluate((h,{p,s})=>{const r=h.getBoundingClientRect(),m=new DOMMatrix(getComputedStyle(h.children[1]).transform);return {x:r.left+m.e+(p.x+s.width/2)*m.a,y:r.top+m.f+(p.y+s.height/2)*m.d}},world);
 await page.mouse.dblclick(point.x,point.y);const ta=host.locator("textarea");await expect(ta).toBeVisible({timeout:5000});return ta;
}
async function further({A,B,A2,OP,PP,board,ow,vw,patch,rec}){
 const all=await OP.locator("body").ariaSnapshot();await writeFile(join(evidence,"qa-canvas-roles.txt"),all,{mode:0o600});
 const ta=await startEditor(OP,await rec(meeting));await expect(ta).toHaveValue(scheduled("10:30"));const draft="Черновик организатора: 10:45, подтвердить маршрут.";await ta.fill(draft);
 for(const via of ["pointer","keyboard"]){
  const button=OP.getByRole("button",{name:"Change view"});
  stage="menu open/cancel "+via;const open=async()=>{if(via==="pointer")await button.click();else {await OP.keyboard.press("Alt+Shift+KeyV");await OP.keyboard.press("Enter")}await OP.getByRole("menu").waitFor();await OP.waitForTimeout(140)};
  await open();await OP.keyboard.press("Escape");await expect(ta).toBeFocused({timeout:3000});await expect(ta).toHaveValue(draft);
  stage="menu choose Page "+via;await open();if(via==="pointer")await OP.getByRole("menuitem",{name:"Page"}).click();else{await OP.keyboard.press("End");await expect(OP.getByRole("menuitem",{name:"Page"})).toBeFocused({timeout:1800});await OP.keyboard.press("Enter")}
  await fields(OP,"full","meeting",meeting,2,"10:30");assert.equal(ow(),0);assert.equal((await rec(meeting)).version,2);
  stage="Page return "+via;if(via==="pointer") await choose(OP,"Board");else{await button.focus();await OP.keyboard.press("Enter");await OP.getByRole("menu").waitFor();await OP.waitForTimeout(140);await OP.keyboard.press("Home");await expect(OP.getByRole("menuitem",{name:"Board",exact:true})).toBeFocused({timeout:1800});await OP.keyboard.press("Enter")}
  await expect(ta).toBeFocused({timeout:3500});await expect(ta).toHaveValue(draft);assert.equal((await rec(meeting)).version,2);assert.equal(ow(),0);mark("pointer/keyboard roundtrip preserves draft and confirmed base version",{via});
 }
 // Delay exactly one outgoing editor write. The peer commits normally, then the original
 // unmodified stale request reaches the real server; no conflict response is fabricated.
 let release,observed,submittedBaseVersion;const barrier=new Promise(r=>release=r),entered=new Promise(r=>observed=r);
 stage="real 409";const match=(u)=>/\/canvas\/(?:update|patch)$/.test(u.pathname);
 await OP.route(match,async rt=>{const b=rt.request().postDataJSON();if(b?.entity_id===meeting){submittedBaseVersion=b.expected_version;observed();await barrier}await rt.continue()},{times:1});
 const rejected=OP.waitForResponse(r=>match(new URL(r.url()))&&r.status()===409,{timeout:16000}).catch(()=>null);
 await ta.press("Control+Enter");if(await ta.isVisible())await ta.press("Escape");
 await Promise.race([entered,sleep(5000).then(()=>{throw Error("no editor write submitted")})]);
 try{await patch("10:50",2)}finally{release()}
 assert.ok(await rejected,"server did not return 409");assert.equal(submittedBaseVersion,2,"round-tripped draft lost its original CAS version");await fields(OP,"preview","meeting",meeting,3,"10:50");await fields(PP,"full","meeting",meeting,3,"10:50");
 // Verify draft remains copyable without dismissing the conflict before deletion.
 const copy=OP.getByRole("button",{name:/copy.*draft/i});const warning=OP.getByText(/editing suspended|lost the race|conflict/i).first();await expect(warning).toBeVisible({timeout:10000});
 mark("real server 409 from stale editor write; other actor version remains canonical");
 const del=await api(A2,"canvas/delete",{board_id:board,entity_id:meeting,expected_version:3});assert.equal(del.deleted,true);
 for(const [p,mode] of [[OP,"preview"],[PP,"full"]]){await expect(getBlock(p,mode,"meeting")).toHaveCount(0,{timeout:16000});await expect(getBlock(p,mode,"departure")).toHaveCount(0,{timeout:16000});await fields(p,mode,"route",routeId,1,"18 км")}
 await expect(warning).toBeVisible();mark("remote deletion while real 409 remains open removes all meeting refs; unrelated route remains");
 await snap(OP,"06-active-conflict-with-deleted-card");await snap(PP,"07-viewer-after-delete");
 if(await copy.count()){await A.context.grantPermissions(["clipboard-read","clipboard-write"],{origin});await copy.first().click();const copied=await OP.evaluate(()=>navigator.clipboard.readText());assert.ok(copied.includes(draft),"conflict copy lacks editor draft");mark("draft retained and content verified via accessible copy")}
 else{throw Error("conflict draft copy action missing")}
 // Browser connection loss and recovery does not recreate a removed record.
 await B.context.setOffline(true);const realOffline=await PP.evaluate(async()=>{try{await fetch("/patchboard-private/api/me",{cache:"no-store"});return false}catch{return true}});assert.ok(realOffline,"browser failed to go offline");
 const routeRec=await rec(routeId);await api(A2,"canvas/patch",{board_id:board,entity_id:routeId,expected_version:routeRec.version,request_id:randomUUID(),field_patch:{content_markdown:"18 км вдоль реки. Финиш перенесён к парку."}});
 await B.context.setOffline(false);await fields(PP,"full","route",routeId,routeRec.version+1,"к парку");assert.equal(await getBlock(PP,"full","meeting").count(),0);mark("viewer reconnect receives next real change; deleted note stays removed");
 await api(A,"members/remove",{board_id:board,user_id:B.me.accountId});let denied=await raw(B,"canvas?board_id="+board);assert.equal(denied.status,403);await expect(PP.locator("[data-community-page=full] li")).toHaveCount(0,{timeout:20000});mark("viewer revocation removes Page data and server read returns 403",{allowableViewerWrites:vw()});assert.equal(vw(),0);assert.deepEqual(errors,[],"uncaught browser JavaScript error");assert.equal(rev(root,"HEAD"),sha,"candidate changed during run");
}


async function queue({A,B,A2,OP,PP}){
 stage="queue fixture and permissions";
 const title="Гитарный клуб · Очередь выступлений",board=(await api(A,"boards",{title})).board_id;
 const inv=await api(A,"invite",{board_id:board,role:"viewer"});
 await api(B,"join",{board_id:board,token:new URL(inv.invite_url).searchParams.get("invite")});
 const frame=randomUUID(),vera=randomUUID(),ira=randomUUID(),lev=randomUUID(),excluded=randomUUID(),noOrder=randomUUID(),app=randomUUID();
 const note=(id,n,t,md,x,y)=>api(A,"canvas/write-note",{board_id:board,id,note_type:n,title:t,markdown:md,x,y});
 const line=(n,s)=>"Порядок: "+n+"\n"+s;
 await note(frame,"slide","Сцена","",2000,1000);
 await note(vera,"rectangle","Вера",line(3,"Кино · Пачка сигарет"),2050,1040);
 await note(ira,"rectangle","Ира",line(2,"Земфира · Хочешь?"),2440,1170);
 await note(lev,"rectangle","Лев",line(4,"Чайф · Никто не услышит"),2090,1320);
 await note(excluded,"rectangle","Не на сцене",line(1,"Не должно быть в очереди"),3300,1000);
 await note(noOrder,"rectangle","Без порядка","Не должно быть в очереди",2450,1310);
 await note(randomUUID(),"text","DIM0 Community Page",JSON.stringify({template:"performance-queue",frameId:frame}),-900,0);
 await note(app,"applet","Предпросмотр участника","<Widget data={"+JSON.stringify({communityPage:true})+"}><div /></Widget>",0,0);
 await PP.setViewportSize({width:1366,height:850});
 const url=origin+"/boards/"+board;
 await Promise.all([OP.goto(url+"?center="+app),PP.goto(url)]);
 await expect(OP.getByRole("button",{name:"Change view"})).toBeVisible({timeout:20000});
 await expect(PP.getByRole("button",{name:"Change view"})).toBeVisible({timeout:20000});
 await choose(PP,"Page");
 const list=(p,m)=>p.locator('[data-community-page="'+m+'"] li[data-entity-id]');
 const order=async(ids)=>{for(const [p,m] of [[PP,"full"],[OP,"preview"]])await expect.poll(()=>list(p,m).evaluateAll(els=>els.map(e=>e.getAttribute("data-entity-id"))),{timeout:17000}).toEqual(ids)};
 const patchQueue=(id,ver,markdown)=>api(A2,"canvas/patch",{board_id:board,entity_id:id,expected_version:ver,request_id:randomUUID(),field_patch:{content_markdown:markdown}});
 stage="queue order and selected fields";await order([ira,vera,lev]);
 for(const [p,m] of [[PP,"full"],[OP,"preview"]]){
   await expect(list(p,m).first()).toContainText("Ира");
   await expect(list(p,m).first()).toContainText("Хочешь?");
   await expect(list(p,m).first()).not.toContainText("Порядок:");
 }
 await snap(PP,"10-queue-page-before");
 await OP.locator("[data-community-page=preview]").first().screenshot({path:join(evidence,"11-queue-applet-before.png"),animations:"disabled"});
 stage="queue coordinate change does not reorder";
 const rec=(await api(A,"canvas?board_id="+board)).entities.find(e=>e.id===vera);
 const payload=structuredClone(rec.payload);payload.properties.nodePosition.position={x:2460,y:1320};
 const moved=await api(A2,"canvas/update",{board_id:board,entity_id:vera,expected_version:rec.version,payload});
 assert.equal(moved.version,rec.version+1);
 for(const [p,m] of [[PP,"full"],[OP,"preview"]])
   await expect(list(p,m).filter({hasText:"Вера"})).toHaveAttribute("data-entity-version",String(moved.version),{timeout:16000});
 await order([ira,vera,lev]);mark("queue: geometric membership; saved position does not change order");
 stage="queue explicit saved order updates Page and Applet";
 await patchQueue(vera,moved.version,line(1,"Кино · Пачка сигарет"));
 await order([vera,ira,lev]);
 await snap(PP,"12-queue-page-after");
 await OP.locator("[data-community-page=preview]").first().screenshot({path:join(evidence,"13-queue-applet-after.png"),animations:"disabled"});
 mark("queue: explicit order change reaches both participant and Applet without refresh; outside and unordered notes excluded");
 stage="catalog from same frame via native settings";
 await A2.page.goto(url);
 await openBoardSettings(A2.page);
 await A2.page.getByRole("button",{name:"Configure page",exact:true}).click();
 await A2.page.getByRole("combobox",{name:"Template",exact:true}).selectOption("catalog");
 await A2.page.getByRole("combobox",{name:"Frame",exact:true}).selectOption({label:"Сцена"});
 await A2.page.getByRole("textbox",{name:"Title prefix (optional)",exact:true}).fill("И");
 await A2.page.getByRole("button",{name:"Save view",exact:true}).click();
 await order([ira]);
 for(const [p,m] of [[PP,"full"],[OP,"preview"]])await expect(p.locator('[data-community-page="'+m+'"]')).toHaveAttribute("data-community-template","catalog");
 await snap(PP,"wave2-catalog");
 mark("catalog selects an existing frame by name and filters existing records in both surfaces");

 assert.deepEqual(errors,[],"uncaught browser JavaScript error in queue");
 assert.equal(rev(root,"HEAD"),sha,"candidate changed during run");
}


async function staleDraft({A,B,A2,OP,PP}){
 stage="stale draft after returning to Board";
 const board=(await api(A,"boards",{title:"Проверка черновика"})).board_id;
 const inv=await api(A,"invite",{board_id:board,role:"viewer"});
 await api(B,"join",{board_id:board,token:new URL(inv.invite_url).searchParams.get("invite")});
 const id=randomUUID(),app=randomUUID();
 const note=(id,n,t,md,x,y)=>api(A,"canvas/write-note",{board_id:board,id,note_type:n,title:t,markdown:md,x,y});
 await note(id,"rectangle","Встреча",scheduled("10:00"),0,0);
 await note(randomUUID(),"text","DIM0 Community Page",JSON.stringify({blocks:[{blockId:"meeting",entityId:id,fields:["title","text"]}]}),0,440);
 await note(app,"applet","Предпросмотр участника","<Widget data={"+JSON.stringify({communityPage:true})+"}><div /></Widget>",360,0);
 const url=origin+"/boards/"+board;
 await Promise.all([OP.goto(url+"?center="+id),PP.goto(url)]);
 await expect(OP.getByRole("button",{name:"Change view"})).toBeVisible({timeout:20000});
 await expect(PP.getByRole("button",{name:"Change view"})).toBeVisible({timeout:20000});
 await choose(PP,"Page");
 const getRecord=async()=>(await api(A,"canvas?board_id="+board)).entities.find(e=>e.id===id);
 await fields(PP,"full","meeting",id,1,"10:00");
 const editor=await startEditor(OP,await getRecord()),writes=writeCount(OP);
 const draft="Мой локальный черновик: 10:45";await editor.fill(draft);
 await choose(OP,"Page");await fields(OP,"full","meeting",id,1,"10:00");
 await api(A2,"canvas/patch",{board_id:board,entity_id:id,expected_version:1,request_id:randomUUID(),field_patch:{content_markdown:scheduled("10:30")}});
 await fields(OP,"full","meeting",id,2,"10:30");
 await fields(PP,"full","meeting",id,2,"10:30");
 await choose(OP,"Board");
 await expect(editor).toHaveValue(draft,{timeout:10000});
 await editor.press("Control+Enter");
 await expect(editor).toHaveValue(draft);
 const discardLocal=OP.getByRole("button",{name:"Discard local draft",exact:true});
 await expect(discardLocal).toBeVisible();
 await expect(OP.getByRole("status").filter({hasText:/draft/i})).toBeVisible();
 await expect.poll(async()=>{const r=await getRecord();return [r.version,r.payload.content.markdown,writes()]},{timeout:2000}).toEqual([2,scheduled("10:30"),0]);
 await fields(OP,"preview","meeting",id,2,"10:30");
 mark("stale draft restored after peer write: canonical record preserved and no write sent; old draft retained locally");
 assert.deepEqual(errors,[],"uncaught browser JavaScript error in stale draft test");
}

try{await run()}catch(error){process.exitCode=1;for(const a of actors){try{await snap(a.page,"failure-"+a.label);await writeFile(join(evidence,"failure-"+a.label+"-roles.txt"),await a.page.locator("body").ariaSnapshot(),{mode:0o600})}catch{}}const safe=String(error?.message||error).split("\n").slice(0,7).join(" ").replace(/https?:\/\/[^\s]+/g,"[url]").replace(/[A-Za-z0-9_-]{43,}/g,"[redacted]");console.error("FAIL at",stage,safe);checks.push({failed:stage,error:safe})}finally{await browser?.close().catch(()=>{});for(const p of jobs.reverse()){if(p.exitCode===null&&p.signalCode===null){p.kill("SIGTERM");await Promise.race([done(p),sleep(2200)]);if(p.exitCode===null&&p.signalCode===null)p.kill("SIGKILL")}}await writeFile(join(evidence,"summary.json"),JSON.stringify({sha,checks,errors},null,2),{mode:0o600})}

async function exerciseAuthoring({A,A2,OP,PP,board,cfg,blocks,meeting,routeId}) {
 const p=A2.page, button="Configure page", row=(page,mode)=>page.locator('[data-community-page="'+mode+'"] li[data-entity-id]');
 // This scenario begins and ends with the original fixture so the prior conflict gates still run.
 stage="shared authoring on Board";
 await openBoardSettings(p);
 let reloads=0; const reload=()=>reloads++;PP.on("domcontentloaded",reload);
 const sequence=(page,mode,expected)=>expect.poll(()=>row(page,mode).evaluateAll(items=>items.map(it=>it.dataset.entityId)),{timeout:16000}).toEqual(expected);
 await expect(PP.getByRole("button",{name:button,exact:true})).toHaveCount(0);
 await p.getByRole("button",{name:button,exact:true}).click();
 const second=p.getByRole("group",{name:"Block 2",exact:true});
 await second.getByRole("combobox",{name:"Note",exact:true}).selectOption({label:"Встреча"});
 await second.getByLabel("Text",{exact:true}).uncheck();
 await p.getByRole("button",{name:"Move block 2 up",exact:true}).click();
 await snap(p,"wave2-builder");
 await sequence(PP,"full",[meeting,routeId,meeting]);
 await p.getByRole("button",{name:"Save view",exact:true}).click();
 for(const [page,mode] of [[PP,"full"],[OP,"preview"]]){
   await sequence(page,mode,[meeting,meeting,meeting]);
   await expect(row(page,mode).first()).toContainText("Встреча");
   await expect(row(page,mode).first()).not.toContainText("10:30");
 }
 assert.equal(reloads,0);
 mark("label selection, field toggle and saved order update Page and Applet without reloading");
 await snap(PP,"wave2-shared");
 const current=async()=>(await api(A,"canvas?board_id="+board)).entities.find(x=>x.id===cfg);
 const item=await current();assert.ok(item.version>1);
 const writes=writeCount(PP);
 await expect(PP.locator("summary").filter({hasText:"Personal view"})).toHaveCount(0);
 await expect(PP.getByRole("button",{name:"Page settings",exact:true})).toHaveCount(0);
 await checkReadOnlySurface(expect, PP.locator('[data-community-page="full"]'));
 await checkReadOnlySurface(expect, OP.locator('[data-community-page="preview"]'));
 await expect(row(PP,"full").nth(1)).toContainText("10:30");
 await expect(row(OP,"preview").nth(1)).toContainText("10:30");
 assert.equal(reloads,0);assert.equal((await current()).version,item.version);assert.equal(writes(),0);
 mark("read-only Page and bound Applet show the same default model; no manual personal form");
 PP.off("domcontentloaded",reload);
 stage="shared view configuration concurrent edit";
 await p.getByRole("button",{name:button,exact:true}).click();
 await p.getByRole("button",{name:"Move block 1 down",exact:true}).click();
 const restored=await api(A,"canvas/patch",{board_id:board,entity_id:cfg,expected_version:item.version,request_id:randomUUID(),field_patch:{content_markdown:JSON.stringify({blocks})}});
 await p.getByRole("button",{name:"Save view",exact:true}).click();
 await expect(p.getByRole("alert")).toContainText(/(?:configuration changed|changed the configuration)/i);
 await expect(p.getByRole("form",{name:"Page settings",exact:true})).toBeVisible();
 assert.equal((await current()).version,restored.version);
 await p.getByRole("button",{name:"Close and keep draft",exact:true}).click();
 mark("concurrent shared configuration save preserves canonical version and keeps form open");
 await sequence(PP,"full",[meeting,routeId,meeting]);
 await sequence(OP,"preview",[meeting,routeId,meeting]);
 await closeBoardSettings(p);
}

async function exerciseSchedule({A,B,A2,OP,PP}){
 const seed=async(title,noteName,configured)=>{
   const board=(await api(A,"boards",{title})).board_id;
   const inv=await api(A,"invite",{board_id:board,role:"viewer"});
   await api(B,"join",{board_id:board,token:new URL(inv.invite_url).searchParams.get("invite")});
   const frame=randomUUID(),noteId=randomUUID(),invalid=randomUUID(),configId=randomUUID(),app=randomUUID();
   const note=(id,n,t,md,x,y)=>api(A,"canvas/write-note",{board_id:board,id,note_type:n,title:t,markdown:md,x,y});
   const frameName="План "+title;
   await note(frame,"slide",frameName,"",0,0);
   await note(noteId,"rectangle",noteName,scheduleText("10:00"),150,100);
   await note(invalid,"rectangle","Без даты","Некорректная запись",540,100);
   await note(configId,"text","DIM0 Community Page",JSON.stringify(configured
      ? {template:"schedule",frameId:frame,timeZone:"Asia/Yekaterinburg"}
      : {blocks:[{blockId:"original",entityId:noteId,fields:["title"]}]}),0,650);
   await note(app,"applet","Предпросмотр","<Widget data={{ communityPage: true }}><div /></Widget>",1020,0);
   return {board,frame,frameName,noteId,invalid,configId,app,url:origin+"/boards/"+board};
 };
 function scheduleText(start){return "Начало: 2027-01-15T"+start+":00+05:00\nКонец: 2027-01-15T13:00:00+05:00\nСинтетическое описание маршрута."}
 const p=A2.page;
 const navigate=async(target)=>{
   await Promise.all([OP.goto(target.url+"?center="+target.app),PP.goto(target.url),p.goto(target.url)]);
   for(const page of [OP,PP,p])await expect(page.getByRole("button",{name:"Change view",exact:true})).toBeVisible({timeout:20000});
   await choose(PP,"Page");await openBoardSettings(p);
 };
 const rows=(page,mode)=>page.locator('[data-community-page="'+mode+'"] li[data-entity-id]');
 const time=async(page,mode,target,start)=>{
   const list=rows(page,mode);await expect(list).toHaveCount(1,{timeout:16000});
   await expect(list.first()).toHaveAttribute("data-entity-id",target.noteId);
   await expect(list.first().locator("time").first()).toHaveAttribute("datetime",new Date("2027-01-15T"+start+":00+05:00").toISOString());
   await expect(list.first().locator("time").first()).toContainText(start);
 };
 const config=async x=>(await api(A,"canvas?board_id="+x.board)).entities.find(y=>y.id===x.configId);
 stage="schedule fixture and timestamps";
 const source=await seed("Синтетический велоклуб","Поездка у реки",true);
 await navigate(source);
 for(const [page,m] of [[PP,"full"],[OP,"preview"]])await time(page,m,source,"10:00");
 let reloads=0; const reload=()=>reloads++; PP.on("domcontentloaded",reload);OP.on("domcontentloaded",reload);
 stage="schedule reacts to ordinary saved entity update";
 await api(A2,"canvas/patch",{board_id:source.board,entity_id:source.noteId,expected_version:1,request_id:randomUUID(),field_patch:{content_markdown:scheduleText("11:30")}});
 for(const [page,m] of [[PP,"full"],[OP,"preview"]])await time(page,m,source,"11:30");
 assert.equal(reloads,0);PP.off("domcontentloaded",reload);OP.off("domcontentloaded",reload);
 mark("schedule uses saved timezone and immutable ID, excludes undated notes and updates both surfaces");
 await snap(PP,"wave3-schedule");
 await OP.locator("[data-community-page=preview]").first().screenshot({path:join(evidence,"wave3-schedule-applet.png"),animations:"disabled"});
 stage="portable schedule export contains no original board data";
 const edit=page=>page.getByRole("button",{name:"Configure page",exact:true});
 await expect(edit(PP)).toHaveCount(0);await edit(p).click();
 await expect(p.getByRole("textbox",{name:"JSON to export",exact:true})).toHaveCount(0);
 await p.getByRole("button",{name:"Show JSON",exact:true}).click();
 const exported=await p.getByRole("textbox",{name:"JSON to export",exact:true}).inputValue();
 assert.ok(JSON.parse(exported));
 for(const forbidden of [source.board,source.frame,source.noteId,source.configId,source.frameName,"Поездка у реки","Синтетическое описание маршрута."])assert.ok(!exported.includes(forbidden),"export preserved source fixture data");
 const target=await seed("Синтетический клуб на новом месте","Поездка к мосту",false);
 await navigate(target);const before=(await config(target)).version;
 await edit(p).click();
 await p.getByRole("button",{name:"Import template",exact:true}).click();
 await p.getByText("Paste JSON manually",{exact:true}).click();
 await p.getByRole("textbox",{name:"Template JSON to import",exact:true}).fill(exported);
 await p.getByRole("button",{name:"Check template",exact:true}).click();
 await p.getByRole("region",{name:"Transfer template"}).getByRole("combobox",{name:"Frame",exact:true}).selectOption({label:target.frameName});
 await snap(p,"wave3-template-mapping");
 await p.getByRole("button",{name:"Apply to form",exact:true}).click();
 assert.equal((await config(target)).version,before);
 await expect(rows(PP,"full").first().locator("time")).toHaveCount(0);
 await p.getByRole("button",{name:"Save view",exact:true}).click();
 await expect.poll(async()=>(await config(target)).version).toBe(before+1);
 for(const [page,m] of [[PP,"full"],[OP,"preview"]])await time(page,m,target,"10:00");
 mark("portable schedule export omits source data, rebinding uses frame name and only shared Save persists");
 await snap(PP,"wave3-imported-schedule");
 assert.deepEqual(errors,[],"uncaught browser JavaScript error");assert.equal(rev(root,"HEAD"),sha,"candidate changed during run");
}

async function exerciseChronicle({A,B,A2,OP,PP}){
 stage="chronicle private board and scope";
 const board=(await api(A,"boards",{title:"Хроника сообщества · тестовый велоклуб"})).board_id;
 const endpoint=base+"canvas/community-chronicle?board_id="+encodeURIComponent(board);
 const projection=async a=>{
   const r=await a.context.request.get(endpoint,{headers:{"X-Expected-Account-Id":a.me.accountId}});
   return {status:r.status(),data:await r.json()};
 };
 // An ordinary signed-in viewer without an invitation has no access to this board.
 assert.ok([403,404].includes((await projection(B)).status));
 const inv=await api(A,"invite",{board_id:board,role:"viewer"});
 await api(B,"join",{board_id:board,token:new URL(inv.invite_url).searchParams.get("invite")});
 const frame=randomUUID(),event=randomUUID(),outside=randomUUID(),app=randomUUID(),cfg=randomUUID();
 const note=(id,n,t,md,x,y)=>api(A,"canvas/write-note",{board_id:board,id,note_type:n,title:t,markdown:md,x,y});
 const content=(phase,lines)=>["Фаза: "+phase,"Начало: 2027-01-15T10:00:00+05:00",...lines,"Синтетическое объявление о поездке."].join("\n");
 await note(frame,"slide","Только события хроники","",0,0);
 await note(event,"rectangle","Зимняя поездка",content("planned",[]),150,100);
 await note(outside,"rectangle","ВНЕ_РАМКИ",content("planned",[]),1700,200);
 await note(cfg,"text","DIM0 Community Page",JSON.stringify({template:"chronicle",frameId:frame,timeZone:"Asia/Yekaterinburg"}),0,650);
 const jsx="<Widget data={{ communityPage: true }}><div /></Widget>";
 await note(app,"applet","Предпросмотр участника",jsx,1050,0);
 for(const actor of [A,B]){
   const {status,data}=await projection(actor);
   assert.equal(status,200);
   assert.equal(data.timeZone,"Asia/Yekaterinburg");
   assert.deepEqual(data.rows.map(row=>row.id),[event]);
   for(const row of data.rows){
     assert.deepEqual(Object.keys(row).sort(),["fields","id","version"]);
     assert.ok(row.fields.every(v=>["title","text"].includes(v.name)));
   }
   assert.ok(!JSON.stringify(data).includes("ВНЕ_РАМКИ"));
 }
 const changedAccount=await A.context.request.get(endpoint,{headers:{"X-Expected-Account-Id":B.me.accountId}});
 assert.equal(changedAccount.status(),403);
 mark("protected chronicle DTO exposes only approved scoped fields and denies an uninvited account");
 const url=origin+"/boards/"+board;
 await Promise.all([OP.goto(url+"?center="+app),PP.goto(url)]);
 for(const p of [OP,PP])await expect(p.getByRole("button",{name:"Change view",exact:true})).toBeVisible({timeout:20000});
 await choose(PP,"Page");
 const scope=(p,m)=>p.locator('[data-community-page="'+m+'"]');
 const seen=new Set();
 const phase=async(kind,version)=>{
   const labels=[];
   for(const [p,m] of [[PP,"full"],[OP,"preview"]]){
     const list=scope(p,m).locator('li[data-entity-id]');
     await expect(list).toHaveCount(1,{timeout:16000});
     await expect(list.first()).toHaveAttribute("data-entity-id",event);
     await expect(list.first()).toHaveAttribute("data-entity-version",String(version));
     const badge=list.first().locator('[data-chronicle-phase="'+kind+'"]');
     await expect(badge).toBeVisible();
     await expect(scope(p,m)).not.toContainText("ВНЕ_РАМКИ");
     labels.push((await badge.textContent()).trim());
   }
   assert.ok(labels[0].length>0);assert.equal(labels[0],labels[1]);assert.ok(!seen.has(labels[0]));seen.add(labels[0]);
 };
 const update=(phase,expected_version,lines)=>api(A2,"canvas/patch",{board_id:board,entity_id:event,expected_version,request_id:randomUUID(),field_patch:{content_markdown:content(phase,lines)}});
 stage="chronicle live phases";
 let reloads=0;const reload=()=>reloads++;OP.on("domcontentloaded",reload);PP.on("domcontentloaded",reload);
 await phase("planned",1);await snap(PP,"wave4-chronicle-planned");
 const start="Старт: 2027-01-15T10:05:00+05:00";
 const edit=page=>page.getByRole("button",{name:"Edit event",exact:true});
 const form=page=>page.getByRole("form",{name:"Event editor",exact:true});
 const save=page=>form(page).getByRole("button",{name:"Save event",exact:true});
 const eventPicker=page=>form(page).getByRole("combobox",{name:"Event",exact:true});
 const getEvent=async()=>(await api(A,"canvas?board_id="+board)).entities.find(r=>r.id===event);
 await expect(edit(PP)).toHaveCount(0);
 const owner=A2.page;await owner.goto(url);
 await expect(owner.getByRole("button",{name:"Change view",exact:true})).toBeVisible({timeout:20000});
 await openBoardSettings(owner);await edit(owner).click();await expect(eventPicker(owner)).toHaveValue(event);
 const observedWrites=writeCount(owner),before=await getEvent();
 await expect(form(owner).getByLabel("Scheduled start",{exact:true})).toHaveValue(/^2027-01-15T10:00(?::00)?$/);
 await form(owner).getByRole("combobox",{name:"Phase",exact:true}).selectOption("live");
 const actual=form(owner).getByLabel("Actual start",{exact:true});
 await actual.fill("2027-01-15T10:05");
 assert.deepEqual(await getEvent(),before);assert.equal(observedWrites(),0);
 await expect(scope(PP,"full").locator('[data-chronicle-phase="planned"]')).toBeVisible();
 await snap(owner,"wave5-event-form");
 await save(owner).click();await phase("live",2);
 for(const [page,m] of [[PP,"full"],[OP,"preview"]])await expect(scope(page,m)).toContainText("10:05");
 const storedStart=(await getEvent()).payload.content.markdown.split("\n").find(line=>line.startsWith("Старт: "));
 assert.ok(storedStart);
 assert.equal(new Date(storedStart.slice("Старт: ".length)).toISOString(),"2027-01-15T05:05:00.000Z");
 await snap(PP,"wave5-event-live");
 await scope(OP,"preview").screenshot({path:join(evidence,"wave5-event-applet.png"),animations:"disabled"});
 mark("event form is organizer-only and saved the same record; unsaved form caused zero writes");
 await scope(OP,"preview").screenshot({path:join(evidence,"wave4-chronicle-applet.png"),animations:"disabled"});
 stage="event stale edit and chronicle reconnect";
 if(!await form(owner).isVisible())await edit(owner).click();
 await expect(eventPicker(owner)).toHaveValue(event);
 await actual.fill("2027-01-15T10:17");
 await B.context.setOffline(true);
 try{
   const disconnected=await PP.evaluate(async()=>{
     try{await fetch("/patchboard-private/api/me",{cache:"no-store"});return false}catch{return true}
   });
   assert.ok(disconnected,"viewer tab reached local backend while offline");
   await update("archived",2,[start,"Финиш: 2027-01-15T12:15:00+05:00"]);
   await expect(scope(OP,"preview").locator('[data-chronicle-phase="archived"]')).toBeVisible({timeout:16000});
   await expect(scope(PP,"full").locator('[data-chronicle-phase="archived"]')).toHaveCount(0);
   await expect(scope(PP,"full").locator('[data-entity-id="'+event+'"][data-entity-version="3"]')).toHaveCount(0);
   const canonical=await getEvent();assert.equal(canonical.version,3);
   const writesBeforeStaleCheck=observedWrites();
   await expect(save(owner)).toBeDisabled({timeout:16000});
   await expect(form(owner).getByRole("status")).toContainText("Your input is still in the form");
   await expect(actual).toHaveValue(/^2027-01-15T10:17(?::00)?$/);
   assert.equal(observedWrites(),writesBeforeStaleCheck,"stale event form must not dispatch another write");
   assert.deepEqual(await getEvent(),canonical);
 }finally{await B.context.setOffline(false)}
 await phase("archived",3);
 // A rendered current row is not a successful reconnect if an obsolete
 // transport failure is still visible elsewhere in the mounted Page.
 const offlineErrors=PP.getByText(/Failed to fetch/i).filter({visible:true});
 assert.equal(await offlineErrors.count(),0,"viewer still shows an obsolete Failed to fetch after rendering canonical v3");
 mark("mounted viewer renders confirmed archive with no stale fetch error after reconnect");
 mark("stale event form keeps draft and cannot overwrite the peer save; reconnect catches up without reload");
 await snap(PP,"wave4-chronicle-archived");
 assert.equal(reloads,0);OP.off("domcontentloaded",reload);PP.off("domcontentloaded",reload);
 mark("chronicle changed planned to live to archived in both views without reload or new IDs",{labels:[...seen]});
 stage="chronicle confirmed deletion";
 const another=randomUUID();
 await note(another,"text","Временный номер",content("planned",[]),350,245);
 for(const [p,m] of [[PP,"full"],[OP,"preview"]])await expect(scope(p,m).locator('[data-entity-id="'+another+'"]')).toHaveCount(1,{timeout:16000});
 assert.equal((await api(A2,"canvas/delete",{board_id:board,entity_id:another,expected_version:1})).deleted,true);
 for(const [p,m] of [[PP,"full"],[OP,"preview"]]){
   await expect(scope(p,m).locator('[data-entity-id="'+another+'"]')).toHaveCount(0,{timeout:16000});
   await expect(scope(p,m).locator('[data-entity-id="'+event+'"]')).toHaveCount(1);
 }
 mark("confirmed deletion clears chronicle Page and Applet while leaving another archived record intact");
 stage="chronicle viewer revocation";
 await api(A,"members/remove",{board_id:board,user_id:B.me.accountId});
 assert.ok([403,404].includes((await projection(B)).status));
 await expect(scope(PP,"full").locator('li[data-entity-id]')).toHaveCount(0,{timeout:20000});
 await expect(PP.getByText("Зимняя поездка",{exact:true})).toHaveCount(0);
 mark("chronicle DTO and visible rows are cleared after ordinary viewer revocation");
 assert.deepEqual(errors,[],"uncaught browser JavaScript error");assert.equal(rev(root,"HEAD"),sha,"candidate changed during run");
}
