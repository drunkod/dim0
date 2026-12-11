/** Manual real installed-Helium #268 acceptance; fresh synthetic copy only.
 * Inputs: exact authorized external fixture, capture, previous six original files.
 * No cookies, passkey secrets or data from the active demo are copied. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFile,writeFile,mkdir,mkdtemp,readdir,stat,rm} from "node:fs/promises";
import {createWriteStream} from "node:fs";
import {createHash,randomUUID} from "node:crypto";
import {join,resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {once} from "node:events";
const here=dirname(fileURLToPath(import.meta.url)),serverDir=resolve(here,".."),repo=resolve(serverDir,"../../../.."),web=join(repo,"webui");
const required=name=>{const value=process.env[name];assert.ok(value,name+" is required");return value;};
const capture=required("PORTABLE_E2E_CAPTURE"),external=required("PORTABLE_E2E_FIXTURE"),originals=required("PORTABLE_E2E_ORIGINALS");
const python=required("PORTABLE_E2E_PYTHON"),helium=required("PORTABLE_E2E_HELIUM"),pwPackage=required("PORTABLE_E2E_PLAYWRIGHT_PACKAGE");
const {chromium,expect}=createRequire(pwPackage)("@playwright/test");
const parent=required("PORTABLE_E2E_PARENT"),root=await mkdtemp(join(parent,"dim0-268-canonical-e2e-"));
console.log("EVIDENCE_ROOT",root);
const store=join(root,"store"),fixture=join(root,"fixture"),evidence=join(root,"evidence"),reuseDist=process.env.PORTABLE_E2E_REUSE_DIST,out=reuseDist??join(root,"web-dist");
for(const dir of [fixture,evidence,join(root,"home"),join(root,"tmp")])await mkdir(dir,{mode:0o700});
const plan=JSON.parse(await readFile(join(capture,"entity-plan.json"),"utf8"));
const extras=JSON.parse(await readFile(join(capture,"extras-plan.json"),"utf8"));
const board=plan.board,sheet=JSON.parse(await readFile(join(capture,"status-sheet.json"),"utf8")).id;
const names=["impact.json","impact-report.html","impact-details.json"];
const hash=b=>createHash("sha256").update(b).digest("hex");
const manifestSha=hash(await readFile(join(external,"prepared-manifest.json")));
assert.equal(manifestSha,"48f6965db21f1dfe74e69ed3822fe5a590864ecab3970062ecb8409013303aad");
const files=await Promise.all(["Demo","Prepared"].map(async mode=>[mode,Object.fromEntries(await Promise.all(names.map(async name=>[name,await readFile(join(originals,"viewer-"+mode+"-verified-"+name))])))]));
const baseline=Object.fromEntries(files);
const freePort=async()=>{const server=createServer();server.listen(0,"127.0.0.1");await once(server,"listening");const p=server.address().port;await new Promise(r=>server.close(r));return p;};
const frontendPort=reuseDist?Number(required("PORTABLE_E2E_FRONTEND_PORT")):await freePort(),backendPort=await freePort(),origin="http://localhost:"+frontendPort,boardUrl=origin+"/boards/"+board;
const env={PATH:process.env.PATH,HOME:join(root,"home"),TMPDIR:join(root,"tmp"),CI:"1",
 PATCHBOARD_PRIVATE_ROOT:store,PATCHBOARD_PRIVATE_DEV:"1",PATCHBOARD_PRIVATE_ORIGIN:origin,PATCHBOARD_PRIVATE_PORT:String(backendPort),PATCHBOARD_PRIVATE_DIM0_ONLY:"1",
 VITE_DIM0_JAZZ_CANVAS:"1",VITE_API_URL:origin,DIM0_JAZZ_PUBLIC_HOST:"localhost",APP_PORT:String(frontendPort),VITE_BILLING_ENABLED:"0",
 DIM0_268_PORTABLE_ENABLE:"1",DIM0_268_PORTABLE_BOARD_ID:board,DIM0_268_PORTABLE_SHEET_ID:sheet,DIM0_268_PORTABLE_ROOT:fixture,DIM0_268_PORTABLE_PYTHON:python,
 DIM0_268_PORTABLE_STORE:store,DIM0_268_PORTABLE_MANIFEST_SHA256:manifestSha,VITE_DIM0_268_PORTABLE_BOARD_ID:board,VITE_DIM0_268_PORTABLE_ORIGIN:origin};
const children=new Set(),results=[],checks=[];let browser,backend,backendGeneration=0;
const save=()=>writeFile(join(evidence,"acceptance.json"),JSON.stringify({root,board,checks,results},null,2));
const mark=async name=>{checks.push(name);console.log("PASS",name);await save();};
function start(command,args,cwd,name,input){
 const log=createWriteStream(join(root,name+".log"),{flags:"a",mode:0o600});
 const proc=spawn(command,args,{cwd,env,stdio:[input===undefined?"ignore":"pipe","pipe","pipe"]});children.add(proc);
 proc.stdout.pipe(log,{end:false});proc.stderr.pipe(log,{end:false});
 proc.on("close",()=>{children.delete(proc);log.end();});
 if(input!==undefined)proc.stdin.end(JSON.stringify(input));
 return proc;
}
const done=async(proc,label)=>{const [code,signal]=proc.exitCode!==null?[proc.exitCode,null]:await once(proc,"exit");assert.equal(code,0,label+" "+signal);};
async function ready(url,proc){
 for(let attempt=0;attempt<80;attempt++){
  if(proc.exitCode!==null)throw Error("startup exit "+proc.exitCode+" "+url);
  try{const response=await fetch(url,{signal:AbortSignal.timeout(1500)});if(response.ok)return;}catch{}
  await new Promise(r=>setTimeout(r,500));
 }throw Error("startup timeout "+url);
}
async function stop(proc,label){if(!proc||proc.exitCode!==null)return;proc.kill("SIGTERM");const result=await Promise.race([once(proc,"exit"),new Promise((_,no)=>setTimeout(()=>no(Error(label+" stop timeout")),20000))]);assert.equal(result[0],0,label+" stop");}
async function startBackend(){backendGeneration++;backend=start(process.execPath,["--import","tsx","src/private-demo.ts"],serverDir,"backend-"+backendGeneration);await ready("http://127.0.0.1:"+backendPort+"/health",backend);}
const headers={"content-type":"application/json","origin":origin};
const api=(actor,path,body,extra={})=>body===undefined?actor.context.request.get(origin+"/patchboard-private/api/"+path):actor.context.request.post(origin+"/patchboard-private/api/"+path,{data:body,headers:{...headers,...extra}});
const scope=a=>"board_id="+board+"&expected_account_id="+a.accountId;
const getEntity=async(a,id)=>{const response=await api(a,"canvas/entity?board_id="+board+"&entity_id="+id);assert.equal(response.status(),200);return response.json();};
const getSheet=async a=>{const e=await getEntity(a,sheet);assert.equal(e.payload.style.type,"sheet");return e;};
const runCount=async()=>{let n=0;for(let i=1;i<=backendGeneration;i++){const text=await readFile(join(root,"backend-"+i+".log"),"utf8");n+=(text.match(/^PORTABLE_MAC_EXECUTOR_DISPATCH /gm)??[]).length;}return n;};
const tempCount=async()=>{try{return (await readdir(join(fixture,"runs"))).length;}catch(e){if(e.code==="ENOENT")return 0;throw e;}};
async function signup(label){
 const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:"block",acceptDownloads:true});
 await context.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===origin||["data:","blob:","about:"].includes(u.protocol)?route.continue():route.abort();});
 const page=await context.newPage();await page.goto(origin+"/signup",{waitUntil:"domcontentloaded",timeout:45000});
 const cdp=await context.newCDPSession(page);await cdp.send("WebAuthn.enable");await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
 await page.bringToFront();await page.getByRole("button",{name:"Create account with passkey",exact:true}).click();
 await expect(page).toHaveURL(origin+"/boards",{timeout:30000});
 const me=await context.request.get(origin+"/patchboard-private/api/me");assert.equal(me.status(),200);const identity=await me.json();assert.ok(identity.signedIn&&identity.accountId);
 console.log("SIGNED_IN",label);return {context,page,accountId:identity.accountId,label};
}
async function openBoard(a){
 await a.page.goto(boardUrl,{waitUntil:"domcontentloaded",timeout:45000});
 const share=a.page.getByRole("button",{name:"Share this board"});
 if(a.label==="owner")await expect(share).toBeVisible({timeout:45000});
 else{await expect(a.page.locator('[data-coachmark="ai-island"]').or(a.page.getByRole("log")).first()).toBeVisible({timeout:45000});await expect(share).toHaveCount(0);}
 await getSheet(a);console.log("BOARD_READY",a.label);
}
async function turn(a,mode,decision){
 const page=a.page,opt={timeout:45000},log=page.getByRole("log");
 const island=page.locator('[data-coachmark="ai-island"]').getByRole("button",{name:"Open full chat",exact:true});
 await expect(island.or(log).first()).toBeVisible(opt);if(await island.isVisible())await island.click();
 await expect(page.getByLabel("Ask this board")).toBeEnabled(opt);
 const sent=[];const listener=r=>{if(new URL(r.url()).pathname.startsWith("/patchboard-private/api/assistant-code/")&&r.method()==="POST")sent.push(new URL(r.url()).pathname);};page.on("request",listener);
 const before=await runCount();
 try{
  await page.getByLabel("Ask this board").fill(mode);await page.getByRole("button",{name:"Send",exact:true}).click();
  const dialog=page.getByRole("alertdialog",{name:"Allow the assistant to run this code?"});
  await expect(dialog).toBeVisible(opt);await expect(dialog).toContainText('portable_pipeline("'+(mode==="Demo"?"demo":"run")+'")');
  await expect(dialog.getByRole("button",{name:"Allow for this request",exact:true})).toHaveCount(0);
  assert.deepEqual(sent,[]);assert.equal(await runCount(),before);await page.screenshot({path:join(evidence,a.label+"-"+mode+"-consent.png")});
  if(decision==="deny"){
   await dialog.getByRole("button",{name:"Don't allow",exact:true}).click();await expect(log).toContainText("Portable Pipeline — not completed",opt);
   assert.deepEqual(sent,[]);assert.equal(await runCount(),before);return;
  }
  const pending=page.waitForResponse(r=>new URL(r.url()).pathname==="/patchboard-private/api/assistant-code/run"&&r.request().method()==="POST",{timeout:60000});
  await dialog.getByRole("button",{name:"Allow once",exact:true}).click();
  const response=await pending;assert.equal(response.status(),200);const payload=await response.json();assert.equal(payload.status,"success",JSON.stringify(payload));const result=JSON.parse(payload.stdout);
  assert.equal(result.mode,mode);assert.equal(result.replayed,false);assert.equal(result.reports.length,3);assert.equal(await runCount(),before+1);
  assert.deepEqual(sent,["/patchboard-private/api/assistant-code/authorize","/patchboard-private/api/assistant-code/run"]);
  assert.equal(await tempCount(),0);
  await expect(log).toContainText("Portable Pipeline "+mode+" — SUCCESS",opt);
  for(const report of result.reports){
   const expected=baseline[mode][report.name];assert.ok(expected);assert.equal(report.bytes,expected.length);assert.equal(report.sha256,hash(expected));
   const link=log.locator("a[href="+JSON.stringify(report.url)+"]").first();await expect(link).toBeVisible(opt);
   const download=new Promise((yes,no)=>{const attached=[];const timer=setTimeout(()=>{cleanup();no(Error("download timeout"));},20000);const cleanup=()=>{clearTimeout(timer);page.off("download",got);a.context.off("page",attach);for(const n of attached)n.off("download",got);};const got=d=>{cleanup();yes(d);};const attach=p=>{attached.push(p);p.on("download",got);};page.on("download",got);a.context.on("page",attach);});
   await link.click();const d=await download;assert.equal(d.suggestedFilename(),report.name);const dest=join(evidence,a.label+"-"+mode+"-"+report.name);await d.saveAs(dest);assert.deepEqual(await readFile(dest),expected);
  }
  results.push({...result,actor:a.accountId,role:a.label});await save();
  const body={language:"python",code:'portable_pipeline("'+(mode==="Demo"?"demo":"run")+'")'};
  const replay=await api(a,"assistant-code/run?"+scope(a),body,{"x-run-id":result.request_id});
  assert.equal(replay.status(),200);const repeated=JSON.parse((await replay.json()).stdout);assert.equal(repeated.replayed,true);assert.equal(repeated.run_id,result.run_id);assert.equal(repeated.execution_id,result.execution_id);assert.deepEqual(repeated.reports,result.reports);
  assert.equal(await runCount(),before+1);assert.equal(await tempCount(),0);
  await page.screenshot({path:join(evidence,a.label+"-"+mode+"-result.png")});return result;
 }finally{page.off("request",listener);}
}
async function verifyStructure(actor){
 const cards=plan.entities.filter(e=>e.key.startsWith("service-"));assert.equal(cards.length,38);
 for(const e of cards){const item=await getEntity(actor,e.payload.id);assert.equal(item.payload.content.markdown,e.payload.content.markdown);assert.equal(item.payload.parentId,e.payload.parentId);}
 for(const l of [...extras.rootLinks,...extras.diagram.links])assert.equal((await getEntity(actor,l.id)).kind,"link");
 await getSheet(actor);
}
try{
 // Preserve nanosecond mtime provenance; copy only approved fixture inputs/source,
 // never the original database, browser profiles, result directories or credentials.
 const copier=start(python,["-I","-B","-c","import pathlib,shutil,sys; s=pathlib.Path(sys.argv[1]); d=pathlib.Path(sys.argv[2]); [shutil.copytree(s/n,d/n,copy_function=shutil.copy2) for n in ('source','synthetic-prepared')]; [shutil.copy2(s/n,d/n) for n in ('prepared-manifest.json','python-closure.txt')] ",external,fixture],serverDir,"copy-fixture");await done(copier,"fixture copy");
 await done(start(join(serverDir,"node_modules/.bin/auth"),["migrate","--config","./src/private-auth/auth.ts","--yes"],serverDir,"auth-migrate"),"auth migrate");
 await startBackend();
 // Build exactly the candidate frontend with its isolated board/origin configuration.
 if(reuseDist){assert.ok((await stat(join(out,"index.html"))).isFile());console.log("REUSE_EXACT_BUILT_FRONTEND",out,origin);}else await done(start(join(web,"node_modules/.bin/vite"),["build","--outDir",out],web,"web-build"),"web build");
 const frontend=start(join(web,"node_modules/.bin/vite"),["preview","--outDir",out,"--host","127.0.0.1","--port",String(frontendPort),"--strictPort"],web,"frontend");await ready(origin+"/",frontend);
 browser=await chromium.launch({executablePath:helium,headless:true,args:["--no-first-run","--no-default-browser-check","--disable-background-networking","--no-proxy-server","--host-resolver-rules=MAP localhost 127.0.0.1"]});
 const owner=await signup("owner"),viewer=await signup("viewer"),outsider=await signup("outsider");
 assert.equal(new Set([owner.accountId,viewer.accountId,outsider.accountId]).size,3);
 await stop(backend,"seed backend");
 const config={root,store,capture,board,sheet,owner:owner.accountId,viewer:viewer.accountId,outsider:outsider.accountId,manifestSha};
 await done(start(process.execPath,["--import","tsx","test/helpers/portable-canonical-fixture.mjs","seed"],serverDir,"seed",config),"seed");
 await startBackend();
 const invite=await api(owner,"invite",{board_id:board,role:"viewer",reusable:false});assert.equal(invite.status(),201);
 const inviteURL=new URL((await invite.json()).invite_url);const joinResult=await api(viewer,"join",{board_id:board,token:inviteURL.searchParams.get("invite")});assert.equal(joinResult.status(),200);
 await openBoard(owner);await openBoard(viewer);
 await verifyStructure(viewer);const before=await getSheet(owner);await mark("fresh isolated board copy; 38 cards, 7 links, native Sheet; invited Viewer");
 await turn(viewer,"Demo","deny");await mark("denial: zero authorization and execution");
 const demo=await turn(owner,"Demo","once");assert.equal(demo.sheet_status,"updated");const afterDemo=await getSheet(owner);assert.equal(afterDemo.version,before.version+1);await mark("Owner Demo: one native execution and canonical commit; three original downloads; replay without dispatch");
 const prepared=await turn(viewer,"Prepared","once");assert.equal(prepared.sheet_status,"viewer-read-only");const afterViewer=await getSheet(viewer);assert.equal(afterViewer.version,afterDemo.version);assert.equal(afterViewer.payload.content.markdown,afterDemo.payload.content.markdown);
 await mark("Viewer Prepared: one native execution, three original downloads, replay, no Sheet write");
 const denied={language:"python",code:'portable_pipeline("demo")'},denyId=randomUUID();
 for(const kind of ["authorize","run"])assert.equal((await api(outsider,"assistant-code/"+kind+"?"+scope(outsider),denied,{"x-run-id":denyId})).status(),403);
 assert.equal((await outsider.context.request.get(demo.reports[0].url)).status(),403);
 assert.equal(await runCount(),2);assert.equal(await tempCount(),0);await mark("outsider denied dispatch and downloads; exactly two executor dispatches");
 // Graceful stop and real new server process; no original reports available in fixture/runs.
 await owner.page.goto("about:blank");await viewer.page.goto("about:blank");await outsider.page.goto("about:blank");
 await stop(backend,"pre-inspection backend");
 await done(start(process.execPath,["--import","tsx","test/helpers/portable-canonical-fixture.mjs","inspect"],serverDir,"canonical-inspect",{...config,results}),"canonical inspect");
 await startBackend();
 await openBoard(viewer);
 for(const result of results)for(const report of result.reports){
  const download=await viewer.context.request.get(report.url);assert.equal(download.status(),200);assert.equal(download.headers()["content-type"],"application/octet-stream");assert.equal(download.headers()["content-disposition"],'attachment; filename="'+report.name+'"');assert.deepEqual(await download.body(),baseline[result.mode][report.name]);
 }
 const replay=await api(viewer,"assistant-code/run?"+scope(viewer),{language:"python",code:'portable_pipeline("run")'},{"x-run-id":prepared.request_id});assert.equal(replay.status(),200);assert.equal(JSON.parse((await replay.json()).stdout).replayed,true);assert.equal(await runCount(),2);assert.equal(await tempCount(),0);
 await verifyStructure(viewer);assert.equal((await getSheet(viewer)).version,afterDemo.version);
 await mark("restart: independent Viewer reads six exact original bytes; committed replay without execution; 38 cards, 7 links and native Sheet preserved");
 console.log("PORTABLE_CANONICAL_BROWSER_PASS",JSON.stringify({runs:2,files:6,checks:checks.length,backendProcesses:backendGeneration}));
}catch(e){console.error("PORTABLE_CANONICAL_BROWSER_FAIL",String(e));await save();if(browser){let i=0;for(const ctx of browser.contexts())for(const page of ctx.pages()){await page.screenshot({path:join(evidence,"failure-"+(++i)+".png")}).catch(()=>{});}}process.exitCode=1;}
finally{if(browser)await browser.close().catch(()=>{});for(const proc of [...children])await stop(proc,"fixture child").catch(()=>{proc.kill("SIGKILL");});}
