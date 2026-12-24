/** Real Jazz/Better Auth. Candidate checkout + its production build (dev optional for preparation).
 * Run DIM0_QA_PROJECT=<absolute candidate> DIM0_QA_BACKEND=<source-identical checkout with deps> node community-preview-rank-mac.mjs
 * Three synthetic passkey accounts, four isolated contexts, ephemeral loopback ports/stores. No personal profiles. */
import assert from "node:assert/strict";
import { openBoardSettings, checkReadOnlySurface, checkNoBoardAuthoring, checkReadOnlyFullPage } from "./community-board-settings.mjs";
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
await context.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===origin||["data:","blob:"].includes(u.protocol)?route.continue():route.abort()});const page=await context.newPage();page.setDefaultTimeout(11000);page.setDefaultNavigationTimeout(45000);page.on("pageerror",e=>errors.push(label+":"+e.name+" "+e.message.substring(0,200)));actors.push({page,label});const cdp=await context.newCDPSession(page);await cdp.send("WebAuthn.enable");const {authenticatorId}=await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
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

// Independent Mac native workflow. Harness above comes from community-first-run-mac; no Applet/config fixture writes.
async function run(){
 console.log("QA_FIXTURE",fixture,"EVIDENCE",evidence,"SHA",sha);await starts();
 assert.ok(process.env.DIM0_QA_CHROMIUM);browser=await chromium.launch({headless:true,executablePath:process.env.DIM0_QA_CHROMIUM,args:["--disable-background-networking","--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND"]});
 const A=await actor("organizer"),B=await actor("participant-a"),C=await actor("second-organizer",A),D=await actor("participant-b");
 assert.equal(A.me.accountId,C.me.accountId);assert.equal(new Set([A.me.accountId,B.me.accountId,D.me.accountId]).size,3);
 mark("production Chromium on Mac; three real accounts and four browser contexts",{browser:browser.version()});
 const privateRequests=[];for(const {page,label} of [A,B,C,D])page.on("request",r=>{const path=new URL(r.url()).pathname;if(path.startsWith("/patchboard-private/api/personal-page/")||path==="/patchboard-private/api/community/personal-view")privateRequests.push({label,method:r.method(),path})});
 const edit=A.page,part=B.page,boardPage=C.page,partB=D.page;const btn=(p,name)=>p.getByRole("button",{name,exact:true});
 const title="Soundcheck · Acoustic set",board=(await api(A,"boards",{title})).board_id;
 const inv=await api(A,"invite",{board_id:board,role:"viewer"});await api(B,"join",{board_id:board,token:new URL(inv.invite_url).searchParams.get("invite")});
 const invB=await api(A,"invite",{board_id:board,role:"viewer"});await api(D,"join",{board_id:board,token:new URL(invB.invite_url).searchParams.get("invite")});
 const read=async()=> (await api(A,"canvas?board_id="+board)).entities;
 const record=async id=>(await read()).find(r=>r.id===id);
 const assertNoApplet=async()=>assert.equal((await read()).filter(r=>r.kind==="node" && r.payload.type==="note" && r.payload.style?.type==="applet").length,0);
 const frame=randomUUID(),vera=randomUUID(),ira=randomUUID(),outside=randomUUID();
 const note=(id,type,caption,md,x,y)=>api(A,"canvas/write-note",{board_id:board,id,note_type:type,title:caption,markdown:md,x,y});
 assert.deepEqual(await read(),[]);await note(frame,"slide","Main stage","",2000,1000);
 await note(vera,"rectangle","Vera","Unplugged set",2050,1040);
 await note(ira,"rectangle","Ira","Порядок: 2\nAcoustic guitar",2440,1170);
 await note(outside,"rectangle","Backstage","Not in the set",3300,1000);
 const initialV=await record(vera);assert.ok(initialV);await assertNoApplet();assert.equal((await read()).length,4);
 const url=origin+"/boards/"+board, actors4=[edit,part,boardPage,partB];
 await Promise.all(actors4.map(async p=>{await p.goto(url);await expect(btn(p,"Change view")).toBeVisible({timeout:20000});await choose(p,"Page")}));
 stage="native UI creates configuration, board has no Applet";
 for(const p of actors4)await checkNoBoardAuthoring(expect,p);
 await openBoardSettings(edit);await btn(edit,"Configure page").click();
 const form=edit.getByRole("form",{name:"Page settings",exact:true});
 await form.getByRole("combobox",{name:"Template",exact:true}).selectOption("performance-queue");
 await form.getByRole("combobox",{name:"Frame",exact:true}).selectOption({label:"Main stage"});
 await btn(form,"Save view").click();
 const rows=(p,m)=>p.locator('[data-community-page="'+m+'"] li[data-entity-id]');
 const ids=(p,m)=>rows(p,m).evaluateAll(es=>es.map(e=>e.getAttribute("data-entity-id")));
 const order=(p,m,want)=>expect.poll(()=>ids(p,m),{timeout:17000}).toEqual(want);
 await order(part,"full",[ira]);await order(partB,"full",[ira]);
 for(const p of [part,partB,boardPage])await checkReadOnlyFullPage(expect,p);
 await choose(boardPage,"Board");await expect(btn(boardPage,"Page settings")).toBeVisible();
 for(const p of [part,partB]){await choose(p,"Board");await checkNoBoardAuthoring(expect,p);await choose(p,"Page");await checkReadOnlyFullPage(expect,p);await order(p,"full",[ira]);}
 await assertNoApplet();assert.equal((await read()).length,5);
 assert.deepEqual(await record(vera),initialV);await expect(btn(part,"Add preview to board")).toHaveCount(0);
 mark("Board > Page settings > Configure > Save creates the only configuration; participant reads the same record; no seeded Applet");
 stage="two organizers click explicit Add preview; actual Board, one Applet and no duplicate";
 const create="Add preview to board",open="Open preview on board";
 await openBoardSettings(boardPage);
 await Promise.all([edit,boardPage].map(p=>expect(btn(p,create)).toBeVisible({timeout:15000})));
 const requests=[];for(const [actor,p] of [["organizer",edit],["second",boardPage]])p.on("response",r=>{if(r.request().method()==="POST"&&new URL(r.url()).pathname.endsWith("/canvas/write-note"))requests.push({actor,status:r.status()})});
 await Promise.all([btn(edit,create).click(),btn(boardPage,create).click()]);
 const apps=async()=>(await read()).filter(r=>r.kind==="node" && r.payload.type==="note" && r.payload.style?.type==="applet");
 await expect.poll(async()=>(await apps()).length,{timeout:16000}).toBe(1);
 const [app]=await apps();assert.ok(app.id);assert.equal((await read()).length,6);
 const appWrap=p=>p.locator('[data-node-id="'+app.id+'"]');
 const appView=p=>appWrap(p).locator('[data-community-page="preview"]');
 for(const p of [edit,boardPage]){await expect(appView(p)).toBeVisible({timeout:17000});await expect(p.locator('[data-community-page="full"]')).toHaveCount(0);await order(p,"preview",[ira]);}
 assert.equal(requests.filter(r=>r.status>=200&&r.status<300).length,1);assert.deepEqual(await record(vera),initialV);
 await snap(boardPage,"wave9-native-preview-on-board");
 mark("two real concurrent Add preview controls opened the same persisted Applet DOM id on Board; one successful insert",{requests});
 stage="inspect same bound Applet in both sizes without author controls";
 await checkReadOnlySurface(expect,appView(edit));
 await appWrap(edit).hover();
 await btn(appWrap(edit),"Open").click();
 const expanded=edit.locator('[data-community-page="full"][data-applet-id="'+app.id+'"]');
 await checkReadOnlySurface(expect,expanded);
 await expect(expanded.locator("li[data-entity-id]")).toHaveAttribute("data-entity-id",ira);
 await expect(expanded.locator("li[data-entity-id]")).toHaveAttribute("data-entity-version",String((await record(ira)).version));
 await edit.getByRole("button",{name:"Download source",exact:true}).locator("..").getByRole("button",{name:"Close",exact:true}).click();
 await expect(expanded).toHaveCount(0);
 stage="Open preview again performs no write";await openBoardSettings(edit);
 await expect(btn(edit,open)).toBeVisible({timeout:15000});const writes=writeCount(edit),viewerWrites=writeCount(part),viewerBWrites=writeCount(partB);
 await btn(edit,open).click();await expect(appView(edit)).toBeVisible({timeout:16000});
 assert.equal(writes(),0);assert.deepEqual(await apps(),[app]);
 mark("Open preview on board reuses exact saved entity/version with no write");
 await openBoardSettings(edit);await expect(btn(edit,"Edit performance order")).toBeVisible();
 await expect(btn(part,"Edit performance order")).toHaveCount(0);
 const rank=edit.getByRole("spinbutton",{name:"Performance rank",exact:true}),who=edit.getByRole("combobox",{name:"Performer",exact:true}),save=btn(edit,"Save rank");
 const pair=async want=>{await order(part,"full",want);await order(partB,"full",want);await order(boardPage,"preview",want)};
 const reloads=[];for(const [p,n] of [[part,"Viewer A Page"],[partB,"Viewer B Page"],[boardPage,"Applet"]])p.on("domcontentloaded",()=>reloads.push(n));
 stage="rank draft, explicit Save and two live renderers";
 await btn(edit,"Edit performance order").click();await who.selectOption({label:"Vera"});
 await expect(who.getByRole("option",{name:"Backstage",exact:true})).toHaveCount(0);
 await rank.fill("1");await snap(edit,"wave9-performance-rank-editor");
 await pair([ira]);assert.equal(writes(),0);assert.deepEqual(await record(vera),initialV);
 await save.click();await pair([vera,ira]);const revised=await record(vera);
 assert.equal(revised.id,vera);assert.equal(revised.version,initialV.version+1);assert.equal(revised.payload.content.markdown,"Порядок: 1\nUnplugged set");
 assert.deepEqual(reloads,[]);assert.equal(writes(),1);assert.equal(viewerWrites(),0);assert.equal(viewerBWrites(),0);assert.equal((await read()).length,6);
 await snap(part,"wave9-queue-after-save");
 mark("unranked existing performer joined Page and same Applet only after Save; same ID, +1 version, unchanged prose, no reload/edit by viewer");
 stage="stale draft after independent real save";await btn(edit,"Edit performance order").click();await who.selectOption({label:"Vera"});await rank.fill("7");
 await expect(save).toBeEnabled();const staleWritesBefore=writes();
 const staleEditorReload=()=>reloads.push("Organizer Board");edit.on("domcontentloaded",staleEditorReload);
 const other="Порядок: 4\nSecond organizer confirmed";
 const rr=await api(C,"canvas/patch",{board_id:board,entity_id:vera,expected_version:revised.version,request_id:randomUUID(),field_patch:{content_markdown:other}});
 assert.equal(rr.version,revised.version+1);await pair([ira,vera]);await expect(save).toBeDisabled();
 await expect(edit.getByRole("alert")).toContainText("Your rank was not saved.");await expect(rank).toHaveValue("7");
 const canonical=await record(vera);assert.equal(canonical.version,rr.version);assert.equal(canonical.payload.content.markdown,other);
 for(const [p,m] of [[part,"full"],[partB,"full"],[boardPage,"preview"]]){
    for(const [id,title,number] of [[ira,"Ira",2],[vera,"Vera",4]]){
      const row=p.locator('[data-community-page="'+m+'"] li[data-entity-id="'+id+'"]');
      await expect(row.getByRole("heading",{level:2,name:title,exact:true})).toBeVisible();
      const rankText=row.getByText("Number "+number,{exact:true});
      await expect(rankText).toHaveCount(1);
      const visibleRank=rankText.locator("..").locator(':scope > [aria-hidden="true"]');
      await expect(visibleRank).toBeVisible();
      await expect(visibleRank).toHaveText(String(number));
    }
 }assert.deepEqual(reloads,[]);assert.deepEqual(await apps(),[app]);
 assert.equal(writes(),staleWritesBefore,"stale organizer draft performs no write");
 assert.equal(viewerWrites(),0);assert.equal(viewerBWrites(),0);
 edit.off("domcontentloaded",staleEditorReload);
 mark("two real sessions: conflicting participant-visible update retained; organizer input stays 7, no destructive retry");
 stage="remove Viewer A, re-invite same identity without touching Viewer B";
 await api(A,"members/remove",{board_id:board,user_id:B.me.accountId});
 assert.equal((await raw(B,"canvas?board_id="+board)).status,403);
 await expect(rows(part,"full")).toHaveCount(0,{timeout:20000});
 await order(partB,"full",[ira,vera]);await order(boardPage,"preview",[ira,vera]);
 const again=await api(A,"invite",{board_id:board,role:"viewer"});
 await api(B,"join",{board_id:board,token:new URL(again.invite_url).searchParams.get("invite")});
 await part.goto(url);await expect(btn(part,"Change view")).toBeVisible({timeout:20000});
 await choose(part,"Page");await checkReadOnlyFullPage(expect,part);
 await order(part,"full",[ira,vera]);const sameAccount=await api(B,"me");assert.equal(sameAccount.accountId,B.me.accountId);
 await order(partB,"full",[ira,vera]);assert.deepEqual(await apps(),[app]);
 mark("real Viewer A revoke/rejoin leaves Viewer B and shared Applet unchanged; private membership epoch tested separately");

 stage="Russian Change view menu by keyboard, account-confirmed locale";
 const pref=await api(A,"account/preferences");const loc=await A.context.request.patch(base+"account/preferences",{data:{locale:"ru",expected_version:pref.version,request_id:randomUUID()},headers:{origin,referer:origin+"/"}});
 assert.equal(loc.status(),200);assert.equal((await api(A,"account/preferences")).locale,"ru");
 await edit.goto(url+"?community=page");await expect(edit.locator("html")).toHaveAttribute("lang","ru");
 await expect(edit.locator('[data-community-page="full"]')).toBeVisible({timeout:17000});
 await checkReadOnlyFullPage(expect,edit,"ru");
 const change=btn(edit,"Сменить вид");await change.focus();await edit.keyboard.press("Enter");
 const options=["Доска","Файлы","Список","Страница"];
 for(const s of options)await expect(edit.getByRole("menuitem",{name:s,exact:true})).toBeVisible();
 await snap(edit,"wave9-change-view-ru-keyboard");
 await edit.keyboard.press("Escape");await expect(edit.getByRole("menu")).toHaveCount(0);await expect(change).toBeFocused();
 await change.press("Enter");const dest=edit.getByRole("menuitem",{name:"Список",exact:true});await dest.focus();await edit.keyboard.press("Enter");await expect(edit.getByRole("menu")).toHaveCount(0);await expect(edit.locator('[data-community-page="full"]')).toHaveCount(0);
 const guest=await browser.newContext({locale:"en-US"});try{const p=await guest.newPage();await p.goto(origin+"/signin");await expect(btn(p,"Sign in with passkey")).toBeVisible();await expect(p.locator("html")).toHaveAttribute("lang","en");}finally{await guest.close()}
 mark("confirmed RU account: four Russian view choices, keyboard Enter/Escape and List; new English guest can sign in");
 await sleep(2500);assert.deepEqual(privateRequests,[],"dormant private Page host must not poll from Board, Page, or Applet");mark("zero private Page HTTP requests across four ordinary actors including an idle polling interval");
 assert.deepEqual(errors,[],"uncaught browser JavaScript error");assert.equal(rev(root,"HEAD"),sha,"candidate changed during run");mark("no uncaught JS errors; exact candidate unchanged");
}
