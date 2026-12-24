/** Real Jazz/Better Auth. Candidate checkout + its production build (dev optional for preparation).
 * Run DIM0_QA_PROJECT=<absolute candidate> DIM0_QA_BACKEND=<source-identical checkout with deps> node community-registry-mac.mjs
 * Two synthetic passkey accounts, three isolated contexts, ephemeral loopback ports/stores. No personal profiles. */
import assert from "node:assert/strict";
import { openBoardSettings } from "./community-board-settings.mjs";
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
 browser=await chromium.launch({headless:true,executablePath:process.env.DIM0_QA_CHROMIUM,args:["--disable-background-networking","--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND"]});
 const A=await actor("organizer");
 const title="Велоклуб · Воскресная поездка",board=(await api(A,"boards",{title})).board_id,note=randomUUID();
 const write=(id,note_type,title,markdown,x)=>api(A,"canvas/write-note",{board_id:board,id,note_type,title,markdown,x,y:0});
 await write(note,"rectangle","Встреча в парке","Сбор в 10:30",0);
 await write(randomUUID(),"text","DIM0 Community Page",JSON.stringify({blocks:[{blockId:"meet",entityId:note,fields:["title","text"]}]}),400);
 stage="owner chooses Page invitation in the real Share menu";
 const owner=A.page;await owner.goto(origin+"/boards/"+board);
 await owner.getByRole("button",{name:"Share this board",exact:true}).click();
 const dialog=owner.getByRole("dialog");
 await dialog.getByRole("radio",{name:"View",exact:true}).click();
 await dialog.getByRole("button",{name:"Create community page invite",exact:true}).click();
 const href=await expect.poll(async()=>await dialog.locator("input[readonly]").evaluateAll(nodes=>nodes.map(e=>e.value).find(s=>s.includes("community=page"))||""),{timeout:10000}).not.toEqual("").then(()=>dialog.locator("input[readonly]").evaluateAll(nodes=>nodes.map(e=>e.value).find(s=>s.includes("community=page"))));
 assert.ok(href);const selected=new URL(href);assert.equal(selected.origin,origin);assert.equal(selected.searchParams.get("community"),"page");
 const context=await browser.newContext({viewport:{width:1366,height:850},deviceScaleFactor:1,serviceWorkers:"block"});
 await context.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===origin||["data:","blob:"].includes(u.protocol)?route.continue():route.abort()});
 const page=await context.newPage();actors.push({page,label:"guest"});
 page.on("pageerror",e=>errors.push("guest:"+e.name));let joins=0,previews=0;
 page.on("request",r=>{if(r.method()==="POST"){const p=new URL(r.url()).pathname;if(p.endsWith("/api/join"))joins++;if(p.endsWith("/invites/preview"))previews++}});
 const cdp=await context.newCDPSession(page);await cdp.send("WebAuthn.enable");await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
 const intent=()=>page.getByText("Community page invitation",{exact:true});
 stage="guest sees a safe contextual entry before reaching auth";
 await page.goto(href);
 await expect(intent()).toBeVisible();await expect(page.getByText(title,{exact:true})).toHaveCount(0);assert.equal(previews,0);assert.equal(joins,0);
 await snap(page,"wave8-community-invite-guest");
 mark("real Share generated a private Viewer invitation; signed-out context does not read the room");
 await page.getByRole("link",{name:"Create account",exact:true}).click();
 await expect(page).toHaveURL(origin+"/signup");await expect(intent()).toBeVisible();
 await page.getByRole("button",{name:"Create account with passkey",exact:true}).click();
 stage="native passkey signup returns to one explicit accept";
 await expect(page.getByRole("button",{name:"Accept invitation",exact:true})).toBeVisible({timeout:30000});
 await expect(intent()).toBeVisible();assert.equal(joins,0);
 await snap(page,"wave8-community-explicit-accept");
 await page.getByRole("button",{name:"Accept invitation",exact:true}).click();
 await expect(page.locator('[data-community-page="full"] li[data-entity-id="'+note+'"]')).toContainText("Сбор в 10:30",{timeout:20000});
 assert.equal(joins,1);const actual=new URL(page.url());assert.equal(actual.pathname,"/boards/"+board);assert.equal(actual.searchParams.get("community"),"page");
 await expect(page.getByRole("button",{name:"Configure page"})).toHaveCount(0);
 await snap(page,"wave8-page-after-accept");
 mark("direct signup, one accept, real viewer lands on Page with the same note");
 await choose(page,"Board");await expect(page.locator('[data-community-page="full"]')).toHaveCount(0);
 mark("manual Change view stays available after incoming Page hint");
 const ordinary=(await api(A,"boards",{title:"Обычная доска"})).board_id;
 const normal=(await api(A,"invite",{board_id:ordinary,role:"viewer"})).invite_url;
 const ordinaryUrl=new URL(normal);
 const normalized=new URL("/share/join/"+ordinary,origin);
 normalized.hash=ordinaryUrl.hash||"invite="+encodeURIComponent(ordinaryUrl.searchParams.get("invite")||"");
 assert.equal(normalized.searchParams.has("community"),false);
 stage="ordinary invitation still opens original board";
 await page.goto(normalized.href);await page.getByRole("button",{name:"Accept invitation",exact:true}).click();
 await expect(page).toHaveURL(origin+"/boards/"+ordinary);
 await expect(page.locator('[data-community-page="full"]')).toHaveCount(0);
 await expect(page.getByRole("button",{name:"Change view",exact:true})).toBeVisible();await expect(page.locator("[data-canvas-host]")).toBeVisible();assert.equal(joins,2);
 mark("ordinary invitation keeps Board and existing role flow");
 await checkRussianInvitation(A,context,page);
 await checkSettings(A);
 assert.deepEqual(errors,[]);assert.equal(rev(root,"HEAD"),sha);
}
async function checkSettings(A) {
 stage="seed an isolated one-event schedule";
 const p=A.page, caption="Тестовый заезд", board=(await api(A,"boards",{title:"Расписание · Проверка"})).board_id;
 const frame=randomUUID(), event=randomUUID(), cfg=randomUUID();
 const note=(id,n,t,md,x,y)=>api(A,"canvas/write-note",{board_id:board,id,note_type:n,title:t,markdown:md,x,y});
 await note(frame,"slide","Заезды","",0,0);
 await note(event,"rectangle",caption,"Начало: 2027-01-15T10:00:00+05:00\nКонец: 2027-01-15T13:00:00+05:00\nСтарт у парка.",150,100);
 await note(cfg,"text","DIM0 Community Page",JSON.stringify({template:"schedule",frameId:frame,timeZone:"Asia/Yekaterinburg"}),0,650);
 const read=async()=>{const r=(await api(A,"canvas?board_id="+board)).entities.find(x=>x.id===event);assert.ok(r);return r};
 const en={edit:"Edit event",form:"Event editor",event:"Event",save:"Save event",setup:"Configure page",settings:"Page settings",commit:"Save view",copy:"Copy template",import:"Import template",json:"Show JSON",file:"Choose template file",bindings:"Matches on this board",cancel:"Cancel",closeDraft:"Close and keep draft",description:"Description"};
 const ru={edit:"Изменить событие",form:"Редактор событий",event:"Событие",save:"Сохранить событие",setup:"Настроить страницу",settings:"Настройка страницы",commit:"Сохранить представление",copy:"Скопировать шаблон",import:"Импортировать шаблон",json:"Показать JSON",cancel:"Отмена",closeDraft:"Закрыть и сохранить черновик",description:"Описание"};
 for (const [locale,l] of [["en",en],["ru",ru]]) {
   stage="native "+locale+" settings and event preselection";
   if(locale==="ru"){
     const pref=await api(A,"account/preferences");
     const patch=await A.context.request.patch(base+"account/preferences",{data:{locale:"ru",expected_version:pref.version,request_id:randomUUID()},headers:{origin,referer:origin+"/"}});
     assert.equal(patch.status(),200);
     assert.equal((await api(A,"account/preferences")).locale,"ru");
   }
   await p.goto(origin+"/boards/"+board+"?community=page");
   await expect(p.locator('[data-community-page="full"] li[data-entity-id="'+event+'"]')).toContainText(caption,{timeout:16000});
   await expect(p.locator("html")).toHaveAttribute("lang",locale);
   const writes=writeCount(p), version=(await read()).version;
   for(const name of [l.setup,l.settings,l.edit])await expect(p.getByRole("button",{name,exact:true})).toHaveCount(0);
   await openBoardSettings(p,locale);await p.getByRole("button",{name:l.setup,exact:true}).click();
   const form=p.getByRole("form",{name:l.settings,exact:true});
   const save=form.getByRole("button",{name:l.commit,exact:true});
   await expect(save).toBeInViewport({ratio:1});await expect(form.locator("textarea")).toHaveCount(0);
   await expect(form.getByRole("button",{name:l.import,exact:true})).toBeVisible();
   await expect(form.getByRole("button",{name:l.copy,exact:true})).toBeVisible();
   await expect(form.getByRole("button",{name:l.json,exact:true})).toHaveAttribute("aria-expanded","false");
   await snap(p,"wave8-"+locale+"-compact-settings");
   if(locale==="en"){
     await form.getByRole("button",{name:l.import,exact:true}).click();
     const src=Buffer.from(JSON.stringify({version:1,template:"schedule",slot:"frame",timeZone:"Asia/Yekaterinburg"}));
     await form.getByLabel(l.file,{exact:true}).setInputFiles({name:"schedule.json",mimeType:"application/json",buffer:src});
     await expect(form.getByRole("group",{name:l.bindings})).toBeVisible();
     await expect(form.getByRole("button",{name:"Apply to form",exact:true})).toBeDisabled();
     assert.equal(writes(),0);
   }
   await form.getByRole("button",{name:l.closeDraft,exact:true}).click();
   await p.getByRole("button",{name:l.edit,exact:true}).click();
   const ef=p.getByRole("form",{name:l.form,exact:true}), selector=ef.getByRole("combobox",{name:l.event,exact:true});
   await expect(selector).toHaveValue(event);await expect(ef.getByRole("button",{name:l.save,exact:true})).toBeEnabled();
   const desc=ef.getByRole("textbox",{name:l.description,exact:true});
   const before=await read();assert.equal(before.version,version);assert.equal(writes(),0);
   await expect(selector.locator("option:checked")).toHaveText(caption);
   await snap(p,"wave8-"+locale+"-one-event");
   if(locale==="en"){
     await desc.fill("Старт у парка. Встреча у фонтана.");assert.equal(writes(),0);
     await ef.getByRole("button",{name:l.save,exact:true}).click();
     await expect.poll(async()=>(await read()).version,{timeout:18000}).toBe(version+1);assert.equal(writes(),1);
   } else {await ef.getByRole("button",{name:l.cancel,exact:true}).click();assert.equal(writes(),0);assert.equal((await read()).version,version);}
   mark(locale+": native settings Save visible, template JSON closed; real event preselected, unchanged content is not translated and never auto-saved",{writes:writes()});
 }
}


/** #425: confirmed account locale, not Accept-Language, selects copy.
 * Signed-out guest/passkey entry is deliberately covered by the EN fixture
 * above. This fixture proves the signed-in RU invitation and viewer path with
 * real Jazz/Better Auth; only preference and board construction are seeded. */
async function checkRussianInvitation(A, viewerContext, page) {
 stage="RU invite: seed confirmed account preferences and a separate board";
 const setLocale=async(context,locale)=>{
   const actor={context};
   const pref=await api(actor,"account/preferences");
   if(pref.locale!==locale){
     const result=await context.request.patch(base+"account/preferences",{data:{locale,expected_version:pref.version,request_id:randomUUID()},headers:{origin,referer:origin+"/"}});
     assert.equal(result.status(),200);
   }
   assert.equal((await api(actor,"account/preferences")).locale,locale);
 };
 await setLocale(A.context,"ru");
 await setLocale(viewerContext,"ru");
 const owner=A.page, title="Проверка русской страницы", recordTitle="Page", body="Сбор у Северных ворот в 10:30";
 const board=(await api(A,"boards",{title})).board_id, noteId=randomUUID();
 const write=(id,note_type,title,markdown,x)=>api(A,"canvas/write-note",{board_id:board,id,note_type,title,markdown,x,y:0});
 await write(noteId,"rectangle",recordTitle,body,0);
 await write(randomUUID(),"text","DIM0 Community Page",JSON.stringify({blocks:[{blockId:"meet",entityId:noteId,fields:["title","text"]}]}),400);
 const read=async()=>{const row=(await api(A,"canvas?board_id="+board)).entities.find(x=>x.id===noteId);assert.ok(row);return row};
 const original=await read();
 try {
   stage="RU invite: owner uses localized Share dialog";
   await owner.goto(origin+"/boards/"+board);
   await expect(owner.locator("html")).toHaveAttribute("lang","ru");
   await owner.getByRole("button",{name:"Поделиться",exact:true}).click();
   const dialog=owner.getByRole("dialog");
   await dialog.getByRole("radio",{name:"Просмотр",exact:true}).click();
   await dialog.getByRole("button",{name:"Создать приглашение на страницу сообщества",exact:true}).click();
   const pageLink=()=>dialog.locator("input[readonly]").evaluateAll(nodes=>nodes.map(e=>e.value).find(s=>s.includes("community=page"))||"");
   await expect.poll(pageLink,{timeout:10000}).not.toEqual("");
   const href=await pageLink(), selected=new URL(href);
   assert.equal(selected.origin,origin);assert.equal(selected.searchParams.get("community"),"page");
   await owner.screenshot({path:join(evidence,"425-ru-share.png"),animations:"disabled",timeout:20000,mask:[dialog.locator("input[readonly]")]});

   stage="RU invite: signed-in viewer must explicitly accept";
   let joins=0;
   const trackJoin=r=>{if(r.method()==="POST"&&new URL(r.url()).pathname.endsWith("/api/join"))joins++};
   page.on("request",trackJoin);
   const writes=writeCount(page);
   try {
     await page.goto(href);
     await expect(page.locator("html")).toHaveAttribute("lang","ru");
     await expect(page.getByText("Приглашение на страницу сообщества",{exact:true})).toBeVisible();
     const accept=page.getByRole("button",{name:"Принять приглашение",exact:true});
     await expect(accept).toBeVisible();
     await expect(page.getByText(body,{exact:true})).toHaveCount(0);
     assert.equal(joins,0);
     await snap(page,"425-ru-invitation-review");
     await accept.click();
     const region=page.getByRole("region",{name:"Страница",exact:true});
     const row=region.locator('li[data-entity-id="'+noteId+'"]');
     await expect(row).toHaveAttribute("data-entity-version",String(original.version),{timeout:20000});
     await expect(row.getByRole("heading",{name:recordTitle,exact:true})).toBeVisible();
     await expect(row.getByText(body,{exact:true})).toBeVisible();
     await expect(region.getByRole("heading",{name:"Программа сообщества",exact:true})).toBeVisible();
     const actual=new URL(page.url());
     assert.equal(actual.pathname,"/boards/"+board);assert.equal(actual.searchParams.get("community"),"page");
     assert.equal(joins,1);
     for(const label of ["Настроить страницу","Настройка страницы","Изменить событие","Configure page","Page settings","Edit event"]){
       await expect(page.getByRole("button",{name:label,exact:true})).toHaveCount(0);
     }
     await expect(region.locator('form,input,select,textarea,[contenteditable="true"]')).toHaveCount(0);
     await snap(page,"425-ru-viewer-page");

     stage="RU invite: viewer switches Board and Page without authoring or rewriting data";
     const chooseRu=async(name)=>{
       await page.getByRole("button",{name:"Сменить вид",exact:true}).click();
       await page.getByRole("menuitem",{name,exact:true}).click();
     };
     await chooseRu("Доска");
     await expect(page.locator("[data-canvas-host]")).toBeVisible();
     await expect(page.getByRole("button",{name:"Настройка страницы",exact:true})).toHaveCount(0);
     await chooseRu("Страница");
     await expect(row.getByRole("heading",{name:recordTitle,exact:true})).toBeVisible();
     await expect(row.getByText(body,{exact:true})).toBeVisible();
     assert.equal(joins,1);assert.equal(writes(),0);
     assert.deepEqual(await read(),original);
     mark("425 RU: real Share and explicit viewer acceptance; localized invitation/Page/menu, original record and version, no manual authoring or writes",{joins,writes:writes()});
   } finally {page.off("request",trackJoin)}
 } finally {
   // Preserve the pre-existing EN→RU editor fixture below; account data belongs
   // only to these isolated synthetic actors.
   await setLocale(A.context,"en");
 }
}
