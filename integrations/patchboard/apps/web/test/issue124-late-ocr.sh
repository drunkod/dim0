#!/usr/bin/env bash
# DIM0 #124 | two deliberately held synced replacements + one same-board UI control.
# Disposable Linux checkout: Node 24, webui npm ci, integrations/patchboard pnpm install --frozen-lockfile.
# Uses an isolated shell, not the full PWA. No change to product paths.
# CHROMIUM=/absolute/path/to/chromium bash integrations/patchboard/apps/web/test/issue124-late-ocr.sh
# Real passkey sessions (virtual authenticators). Real local Jazz/SQLite.
# Real parser route; only its outbound OCR fetch is controlled. No vendor credentials.
set -euo pipefail
umask 077
: "${CHROMIUM:?Set an absolute path to the dedicated Chromium binary}"
[[ "$CHROMIUM" == /* && -x "$CHROMIUM" ]]
cd "$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
test -d webui/node_modules/esbuild
test -f integrations/patchboard/apps/server/node_modules/auth/dist/index.mjs
git rev-parse HEAD HEAD^{tree}
scratch=$(mktemp -d /tmp/dim0-124-run.XXXXXXXX)
echo "Temporary private fixture: $scratch"
env -i HOME="$scratch" TMPDIR="$scratch" PATH="$PATH" LANG=C.UTF-8 CHROMIUM="$CHROMIUM" bash -s <<'RUN'
set -eu
export CI=1 VITE_DIM0_JAZZ_CANVAS=1 VITE_DIM0_QA_NATIVE_SAVED_VIEW=0 VITE_DIM0_QA_NATIVE_CATALOG_READONLY=0 VITE_DIM0_PERSISTENT_TEXT_CATALOG=1 VITE_DIM0_PERSISTENT_FILTERED_SHARING=0 VITE_DIM0_PERSISTENT_NATIVE_ROW_EDITING=0 DIM0_JAZZ_PUBLIC_HOST=localhost
export PATCHBOARD_PRIVATE_PORT=21241 PATCHBOARD_PRIVATE_ROOT=$HOME/db PATCHBOARD_PRIVATE_ORIGIN=http://localhost:21242 PATCHBOARD_PRIVATE_DEV=1 PATCHBOARD_PRIVATE_DIM0_ONLY=1 PATCHBOARD_QA_TYPED_RECORD=0 PATCHBOARD_PERSISTENT_TEXT_CATALOG=0 PATCHBOARD_PERSISTENT_FILTERED_SHARING=0 PATCHBOARD_PERSISTENT_MCP_TABLE_CREATE=0 PATCHBOARD_PERSISTENT_NATIVE_ROW_EDITING=0 PATCHBOARD_ACC051_INFLIGHT_QA=0 BETTER_AUTH_TELEMETRY=0 DO_NOT_TRACK=1
export NODE_OPTIONS='--max-old-space-size=240 --max-semi-space-size=4' GOMAXPROCS=1 RAYON_NUM_THREADS=1 TOKIO_WORKER_THREADS=1 MALLOC_ARENA_MAX=2
# Focused entry point: real React upload, live canvas/IndexedDB, router and Jazz client.
# The surrounding app shell and dormant local/legacy-only ports are not under test.
mkdir "$HOME/surface"
cat > "$HOME/surface/index.html" <<'HTML'
<!doctype html><meta charset="utf-8"><style>
[data-slot=dialog-content],[data-slot=alert-dialog-content]{display:block;background:white;position:fixed;inset:10%;z-index:90}
button{margin:8px}article{padding:10px}
</style><main></main><script type="module" src="/proof.js"></script>
HTML
cat > "$HOME/harness.tsx" <<'REACT'
import React,{useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {createRootRoute,createRoute,createRouter,RouterProvider,Outlet,Link} from '@tanstack/react-router'
import {CanvasProvider,useNodes} from '@canvas-harness/react'
import {createCanvasStore} from '@canvas-harness/core'
import {Toaster} from 'sonner'
import {DocumentUploadDialog} from '@/features/board/harness/chrome/document-upload-dialog'
import {useBoardAppStore} from '@/features/board/harness/store/board-app-store'
import {useJazzCanvasSync} from '@/features/board/jazz/use-jazz-canvas-sync'
import {listJazzDirectory} from '@/features/board/jazz/jazz-board-directory'
import {createJazzAccount,signOutOfJazz,signInToJazz} from '@/features/board/jazz/jazz-auth-client'
function go(path){return router.navigate({to:path})}
function Nodes(){
  const nodes=useNodes()
  return <section>{nodes.map(n=><article key={n.id} data-document-id={n.id}>{n.data?.label?.markdown}</article>)}</section>
}
function Board({id}){
  const [canvas]=useState(()=>createCanvasStore())
  const state=useBoardAppStore.getState
  const open=useBoardAppStore(s=>s.chromeDialog==='document-upload')
  useEffect(()=>{
    state().setBoardScope({boardId:id,rootId:null})
    // As in BoardScreen, switching boards sets the new scope without resetting the previous one first.
  },[id])
  useJazzCanvasSync(canvas,id,true,null,{
    isCurrentScope:()=>state().boardId===id,onRole:r=>state().setBoardRole(r),onReady:()=>{},
    onError:()=>console.log('SYNC_WARNING'),onAccessRemoved:status=>console.log('SCOPE_CLOSED',status)
  })
  return <CanvasProvider store={canvas}><Nodes/>
    <button onClick={()=>state().setChromeDialog('document-upload')}>Document</button>
    <DocumentUploadDialog open={open} onOpenChange={v=>state().setChromeDialog(v?'document-upload':null)}/>
  </CanvasProvider>
}
function Boards(){
  const [boards,setBoards]=useState([])
  useEffect(()=>{void listJazzDirectory().then(setBoards)},[])
  return <><button onClick={async()=>{await signOutOfJazz();await go('/signin')}}>Sign out</button>
    {boards.map(b=><Link key={b.board_id} to="/boards/$id" params={{id:b.board_id}}>{b.title}</Link>)}</>
}
const root=createRootRoute({component:()=><><Outlet/><Toaster/></>})
const page=(path,component)=>createRoute({getParentRoute:()=>root,path,component})
const board=page('/boards/$id',()=>{const {id}=board.useParams();return <><Boards key={id+'-menu'}/><Board key={id} id={id}/></>})
const router=createRouter({routeTree:root.addChildren([
  page('/signup',()=> <button onClick={async()=>{await createJazzAccount();await go('/boards')}}>Create account with passkey</button>),
  page('/signin',()=> <button onClick={async()=>{await signInToJazz();await go('/boards')}}>Sign in with passkey</button>),
  page('/boards',Boards),board
])})
createRoot(document.querySelector('main')).render(<RouterProvider router={router}/>)
REACT
( cd webui; node --input-type=module - <<'BUILD'
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const base=process.cwd(),dir=process.env.HOME;
const ports={
  '@/components/icons':'export const CloseIcon=()=>null,CancelStatusIcon=CloseIcon,CheckCircleStatusIcon=CloseIcon,LoaderRefreshIcon=CloseIcon',
  '@/i18n':'export const clearAccountLocale=()=>{},useCopy=()=>({t:(v,args)=>v.replace("{{title}}",args?.title||"")})',
  '@/store':'export const useAppStore=select=>select({userId:"root",userPlan:"free"})',
  '@/features/agent/byok/byok-store':'export const useByokStore=select=>select({parseKey:""})',
  '@/features/agent/engine/services/device-local-policy':'export const currentDeviceTransport=()=>({online:navigator.onLine,desktop:false}),devicePdfAvailable=()=>false',
  '@/features/agent/local/use-device-local-pdf':'export const useDeviceLocalPdfRelay=()=>false',
  '@/features/local-stores':'import {IndexedDbEngine} from "@/features/board/persist/local/indexeddb-engine";let ready;export const getLocalStores=()=>ready??=IndexedDbEngine.open().then(engine=>({engine}))',
};
for(const [path,names] of Object.entries({
  '@/features/board/lib/board-limit':['isNodeTypeAtLimit','nodeLimitFor'],
  '@/features/board/api/get-board':['getBoard'],
  '@/features/board/api/parse-document':['parseDocument'],
  '@/features/agent/engine/doc-parse':['resolveParseClient'],
  '@/features/agent/local/device-local-pdf':['prepareDevicePdfImport'],
  '@/features/agent/local/ingest-canvas-document':['ingestCanvasDocument']
}))ports[path]=names.map(n=>'export function '+n+'(){throw Error("unexpected local or legacy path")}').join('\n');
const result=await build({stdin:{contents:readFileSync(dir+'/harness.tsx','utf8'),loader:'tsx',resolveDir:base},
  alias:{'@':resolve('src')},bundle:true,format:'esm',jsx:'automatic',minify:true,metafile:true,
  define:{'import.meta.env':'{}','import.meta.env.VITE_DIM0_JAZZ_CANVAS':'"1"','process.env.NODE_ENV':'"production"'},
  outfile:dir+'/surface/proof.js',plugins:[{name:'surrounding-fixture',setup(b){
    b.onResolve({filter:/^@\//},a=>Object.hasOwn(ports,a.path)?{path:a.path,namespace:'outside'}:null);
    b.onLoad({filter:/.*/,namespace:'outside'},a=>({contents:ports[a.path],resolveDir:base}));
  }}]});
const output=Object.values(result.metafile.outputs)[0];
for(const file of ['document-upload-dialog.tsx','use-parse-document.ts','ingest-jazz-document.ts','jazz-document-parser.ts',
  'jazz-auth-client.ts','jazz-canvas-api.ts','use-jazz-canvas-sync.ts','board-app-store.ts','indexeddb-engine.ts']){
  assert.ok(Object.entries(output.inputs).some(([p,v])=>p.startsWith('src/')&&p.endsWith('/'+file)&&v.bytesInOutput>0),file);
}
console.log('Nine application entry modules verified; isolated bundle',output.bytes,'bytes');
BUILD
)
sha256sum "$HOME/surface/proof.js"
node --input-type=module -e 'import {createServer} from "node:net"; for(const port of [21241,21242]){const server=createServer();server.listen(port,"127.0.0.1",()=>server.close())}'
cat > "$HOME/slow-ocr.mjs" <<'PROVIDER'
import assert from 'node:assert/strict';
import {writeFileSync,existsSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
const {controlledOcrFetch}=await import(pathToFileURL(process.cwd()+'/test/helpers/wave111-ocr-fixture.mjs'));
const root=process.env.HOME;
assert.equal(process.env.PATCHBOARD_PRIVATE_ORIGIN,'http://localhost:21242');
assert.equal(process.env.PATCHBOARD_PRIVATE_ROOT,root+'/db');
assert.equal(process.env.PATCHBOARD_PRIVATE_DIM0_ONLY,'1');
assert.ok(!process.env.SASH_AI_MISTRAL_OCR_KEY);
setInterval(()=>global.gc?.(),1600).unref();
const real=globalThis.fetch;
let seq=0;
globalThis.fetch=async (input,init)=>{
  const url=new URL(input instanceof Request?input.url:input);
  if(['127.0.0.1','localhost'].includes(url.hostname))return real(input,{...init,redirect:'error'});
  if(url.href!=='https://api.mistral.ai/v1/ocr')throw Error('Non-loopback fetch denied');
  const response=controlledOcrFetch(input,init); // Validates synthetic key, transport and exact PDF bytes.
  const n=++seq;
  assert.ok(n<=3&&response.ok);
  writeFileSync(root+'/held-'+n,'ok',{flag:'wx'});
  while(!existsSync(root+'/release-'+n))await delay(20,null,{signal:init.signal});
  return response;
};
PROVIDER
( cd integrations/patchboard/apps/server; node node_modules/auth/dist/index.mjs migrate --config ./src/private-auth/auth.ts --yes > "$HOME/migration.log" 2>&1 )
( cd integrations/patchboard/apps/server; exec node --optimize-for-size --expose-gc --import tsx --import "$HOME/slow-ocr.mjs" src/private-demo.ts ) > "$HOME/server.log" 2>&1 &
back=$!
# Small static host with the same loopback API prefix routing as Vite.
cat > "$HOME/preview.mjs" <<'HOST'
import {createServer,request} from 'node:http';
import {createReadStream,statSync} from 'node:fs';
import {resolve,extname} from 'node:path';
const base=resolve(process.env.HOME,'surface')+'/';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.woff2':'font/woff2','.woff':'font/woff','.png':'image/png','.svg':'image/svg+xml','.wasm':'application/wasm'};
createServer((req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(/^\/patchboard-(auth|private)\//.test(path)){
    const up=request({hostname:'127.0.0.1',port:21241,path:req.url,method:req.method,headers:{...req.headers,host:'127.0.0.1:21241'}},
      r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res)});
    res.on('close',()=>up.destroy());up.on('error',()=>res.destroy());req.pipe(up);return;
  }
  const file=resolve(base,'.'+(path==='/'||/^\/(signup|signin|boards)(\/|$)/.test(path)?'/index.html':path));
  if(!file.startsWith(base)||req.method!=='GET'||!statSync(file,{throwIfNoEntry:false})?.isFile()){res.writeHead(404).end();return}
  res.writeHead(200,{'content-type':types[extname(file)]??'application/octet-stream'});
  createReadStream(file).pipe(res);
}).listen(21242,'127.0.0.1');
HOST
( cd webui; exec node "$HOME/preview.mjs" ) > "$HOME/ui.log" 2>&1 &
front=$!
trap 'kill "$back" "$front" 2>/dev/null || true; wait "$back" "$front" || true' EXIT
ready() {
  curl --noproxy '*' --max-time 1 -sf -o /dev/null http://127.0.0.1:21241/health &&
    curl --noproxy '*' --max-time 1 -sf -o /dev/null http://127.0.0.1:21242/signup
}
for n in {1..120}; do
  if ready; then break; fi
  kill -0 "$back"; kill -0 "$front"
  sleep .2
done
ready
kill -0 "$back"; kill -0 "$front"
grep -q PRIVATE_AUTH_READY "$HOME/server.log"
cd integrations/patchboard/apps/web
node --optimize-for-size --expose-gc --input-type=module - <<'BROWSER'
import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import {writeFileSync,existsSync} from 'node:fs';
import {chromium,expect} from '@playwright/test';
const navigateStyled=(page,url)=>page.goto(url,{waitUntil:'load'});
import {fixtureTitle,fixtureKey,pdfFixtures} from '../server/test/helpers/wave111-ocr-fixture.mjs';
const root=process.env.HOME,origin=process.env.PATCHBOARD_PRIVATE_ORIGIN,prefix='/patchboard-private/api/';
const opt={timeout:15000},[initial,replacement]=pdfFixtures;
setInterval(()=>global.gc?.(),1500).unref();
const ctx=await chromium.launchPersistentContext(root+"/browser",{locale:"en-US",viewport:{width:1440,height:900},serviceWorkers:"block",executablePath:process.env.CHROMIUM,headless:true,
  args:['--disable-gpu-compositing','--renderer-process-limit=1','--js-flags=--optimize-for-size','--disable-gpu','--disable-dev-shm-usage',
    '--disable-background-networking','--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND']});
const browser=ctx.browser();console.log("Chromium",browser.version());
await ctx.route('**/*',r=>{
  const u=new URL(r.request().url());
  return u.origin===origin||['data:','blob:'].includes(u.protocol)?r.continue():r.abort();
});
const diagnostic=await browser.newBrowserCDPSession();diagnostic.on('Target.targetCrashed',ev=>console.error('renderer crash',ev.status,ev.errorCode));await diagnostic.send('Target.setDiscoverTargets',{discover:true});
const p=ctx.pages()[0]||await ctx.newPage();
const path=r=>new URL(r.url()).pathname;
const button=(page,name)=>page.getByRole('button',{name,exact:true});
const errors=[],operations=[],writes=[];ctx.setDefaultTimeout(15000);
let phase='setup';
ctx.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),path(r).split('/').slice(0,5).join('/'))});
ctx.on('weberror',err=>{errors.push(phase);console.error('page error',err.error().message.slice(0,100))});
p.on('console',m=>{if(m.text().startsWith('SCOPE_CLOSED')||m.text()==='SYNC_WARNING') console.log(m.text())});
ctx.on('request',req=>{
  const u=new URL(req.url());
  if(u.origin!==origin||!u.pathname.startsWith(prefix)||req.method()==='GET')return;
  const route=u.pathname.slice(prefix.length);
  if(route==='canvas/presence'||route==='canvas/doc-search')return;
  operations.push([phase,req.method(),route]);
  if(route==='canvas/write-document'&&phase!=='setup')writes.push(req);
});
const api=async(page,route,data,status=200)=>{
  const result=await page.evaluate(async({route,data,prefix})=>{
    const response=await fetch(prefix+route,{credentials:'same-origin',cache:'no-store',redirect:'error',
      ...(data===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)})});
    return {status:response.status,body:await response.json()};
  },{route,data,prefix});
  assert.equal(result.status,status,route.split('?')[0]+' HTTP '+result.status);
  return result.body;
};
async function signup(page){
  const cdp=await ctx.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,
    hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
  await navigateStyled(page,origin+'/signup');
  await button(page,'Create account with passkey').click();
  await expect(page).toHaveURL(origin+'/boards',opt);
  const me=await api(page,'me'); assert.ok(me.signedIn&&me.accountId&&me.id);
  return me;
}
async function logout(page){
  await navigateStyled(page,origin+'/boards');
  await button(page,'Sign out').click();
  await expect(page).toHaveURL(origin+'/signin',opt);
}
async function seed(title,marker){
  const {board_id:board}=await api(p,'boards',{title},201),id=uid();
  const saved=await api(p,'canvas/write-document',{board_id:board,id,expected_version:0,request_id:uid(),
    x:0,y:0,title:fixtureTitle,markdown:marker,pages:1,page_markdown:[marker]},201);
  assert.equal(saved.id,id);
  assert.equal(saved.version,1); assert.equal(saved.documentVersion,1);
  return {board,id,title,marker};
}
const inventory=async ({board,id},page=p)=>{
  const s=await api(page,'canvas?board_id='+board);
  assert.equal(s.entities.length,1);assert.equal(s.entities[0].id,id);
  return s.entities[0];
};
async function verify(doc,marker,version,expectedPage){
  const entity=await inventory(doc);
  assert.equal(entity.version,version);assert.equal(entity.payload.label.markdown,fixtureTitle);
  for(const query of ['cobalt','emerald','garnet']){
    const {results}=await api(p,'canvas/doc-search',{board_id:doc.board,query});
    if(query!==marker){ assert.deepEqual(results,[]);continue }
    assert.equal(results.length,1);
    const [hit]=results;
    assert.equal(hit.docId,doc.id); assert.equal(hit.entityVersion,version); assert.equal(hit.documentVersion,version);
    assert.ok(hit.chunkId.startsWith(doc.id+'#'));assert.equal(hit.page,expectedPage);assert.ok(hit.text.includes(marker));
    console.log(phase,doc.title,'ID',doc.id,'entity/doc',version,'marker',marker,'page',hit.page);
  }
  return entity;
}
const currentDoc=async(doc)=>{
  await expect(p).toHaveURL(origin+'/boards/'+doc.board,opt);
  await expect(p.locator('[data-document-id]')).toHaveCount(1,opt);
  await expect(p.locator('[data-document-id]')).toHaveAttribute('data-document-id',doc.id,opt);
  await expect(p.locator('[data-document-id]')).toBeVisible(opt);
};
const threads=async(page,scope)=>(await api(page,'assistant/threads?scope_key='+scope)).threads;
const after=(route,r)=>path(r)===prefix+route&&r.request().method()==='POST';
async function select(f){
  await button(p,'Document').click();
  const dialog=p.getByRole('dialog',{name:'Upload a document'});
  await dialog.locator('input[type="file"]').setInputFiles({name:f.title,mimeType:'application/pdf',buffer:f.buffer});
  await dialog.getByLabel('Mistral API key for this upload',{exact:true}).fill(fixtureKey);
  await expect(button(dialog,'Upload & Parse')).toBeEnabled(opt);
  return dialog;
}
async function hold(doc,f,n,prepared){
  if(!prepared)await currentDoc(doc);
  const dialog=prepared??await select(f);
  await button(dialog,'Upload & Parse').click();
  const confirm=p.getByRole('alertdialog',{name:'Replace document?'});
  await expect(confirm).toContainText(f.title,opt);
  const calls=operations.filter(([, ,route])=>route==='document-parser').length;
  assert.equal(calls,n-1);
  const parser=p.waitForResponse(r=>after('document-parser',r),{timeout:60000});
  void parser.catch(()=>{});
  await button(confirm,'Replace document').click();
  await expect.poll(()=>existsSync(root+'/held-'+n),opt).toBe(true);
  await expect(p.getByText(/^Parsing & Analyzing document…/)).toBeVisible(opt);
  console.log(phase,'confirmed, provider held');
  return async()=>{
    writeFileSync(root+'/release-'+n,'ok',{flag:'wx'});
    const response=await parser;
    assert.equal(response.status(),200);
    assert.equal(new URL(response.url()).searchParams.get('board_id'),doc.board);
    assert.deepEqual((await response.json()).page_markdown,f.page_markdown);
    console.log(phase,'parser response delivered to original tab');
  };
}
try{
  const owner=await signup(p);console.log('Passkey session A confirmed');
  const A=await seed('Origin 124','cobalt'),B=await seed('Neighbor 124','garnet');
  await navigateStyled(p,origin+'/boards/'+A.board);
  await currentDoc(A);
  const aBefore=await verify(A,'cobalt',1,1),bBefore=await verify(B,'garnet',1,1);
  const threadState=async()=>Promise.all([A.board,B.board,'global'].map(scope=>threads(p,scope)));
  const before=await threadState();
  console.log('seed, reads and index checks done');
  const timeOrigin=await p.evaluate(()=>performance.timeOrigin);
  phase='board';
  const releaseOne=await hold(A,replacement,1);
  await p.getByRole('link',{name:B.title,exact:true}).click();
  await currentDoc(B);
  assert.equal(await p.evaluate(()=>performance.timeOrigin),timeOrigin);
  assert.deepEqual(await inventory(A),aBefore);
  assert.deepEqual(await inventory(B),bBefore);
  assert.equal((await api(p,'me')).accountId,owner.accountId);
  assert.equal(writes.length,0);
  await p.evaluate(({id,phrase})=>{
    window.probe={foreign:false,text:false,success:false};
    const check=node=>{
      const text=node.textContent||'';
      if(node.matches?.('[data-document-id="'+id+'"]')||node.querySelector?.('[data-document-id="'+id+'"]'))window.probe.foreign=true;
      if(text.includes(phrase)||text.includes(id))window.probe.text=true;
      if(text.includes('Document parsed.'))window.probe.success=true;
    };
    window.probeObserver=new MutationObserver(entries=>{
      for(const row of entries){if(row.type==='characterData')check(row.target);for(const n of row.addedNodes)check(n);}
    });
    window.probeObserver.observe(document.body,{subtree:true,childList:true,characterData:true});
  },{id:A.id,phrase:replacement.phrase});
  // A stale completion must not disrupt an already prepared, unsent upload in B.
  const prepared=await select(initial);
  const progress=p.locator('[data-sonner-toast]').filter({hasText:'Parsing & Analyzing document'});
  const retired=await progress.waitFor({state:'detached',timeout:2200}).then(()=>true,()=>false);
  const receipt=p.waitForResponse(r=>after('canvas/write-document',r),opt);
  void receipt.catch(()=>{});
  await releaseOne();
  const r=await receipt;assert.equal(r.status(),200);
  const data=await r.json(),input=r.request().postDataJSON();
  assert.equal(input.board_id,A.board);assert.equal(input.id,A.id);assert.equal(input.expected_version,1);
  assert.equal(await r.request().headerValue('x-expected-account-id'),owner.accountId);
  assert.equal(data.id,A.id);assert.equal(data.version,2);assert.equal(data.documentVersion,2);
  assert.equal(data.updatedBy,owner.accountId);assert.equal(data.replayed,false);
  await expect(p.getByText(/^Parsing & Analyzing document…/)).toHaveCount(0,opt);
  const aAfter=await verify(A,'emerald',2,2);
  assert.deepEqual(await verify(B,'garnet',1,1),bBefore);
  assert.deepEqual(await threadState(),before);
  await expect(prepared).toBeVisible(opt);
  await expect(button(prepared,'Upload & Parse')).toBeEnabled(opt);
  assert.equal(await prepared.locator('input[type=file]').evaluate(el=>el.files[0]?.name),initial.title);
  assert.equal(await p.locator('[data-document-id]').getAttribute('data-document-id'),B.id);
  const probe=await p.evaluate(()=>{window.probeObserver.disconnect();return window.probe});
  console.log('board DOM',probe,'previous progress retired:',retired);
  assert.ok(!probe.foreign&&!probe.text);
  assert.ok(retired&&!probe.success,'Origin PDF status crossed into the unrelated board');
  assert.equal(writes.length,1);
  console.log('BOARD_SWITCH_ORIGIN_ONLY');
  phase='account';
  const releaseTwo=await hold(B,initial,2,prepared);
  const sibling=await ctx.newPage();
  await logout(sibling);
  const next=await signup(sibling);
  assert.notEqual(next.accountId,owner.accountId);assert.notEqual(next.id,owner.id);
  await p.bringToFront();
  await expect(p.locator('[data-document-id]')).toHaveCount(0,opt);
  assert.equal((await api(p,'me')).accountId,next.accountId);
  assert.equal(await p.evaluate(()=>performance.timeOrigin),timeOrigin);
  assert.equal(writes.length,1);
  console.log('account changed by sibling tab; held request still active');
  const denied=p.getByText('Account changed during upload',{exact:true});
  const rejected=denied.waitFor({state:'visible',timeout:15000});void rejected.catch(()=>{});
  const identity=p.waitForResponse(r=>path(r)===prefix+'me'&&r.request().method()==='GET',opt);
  void identity.catch(()=>{});
  await releaseTwo();
  assert.equal((await (await identity).json()).accountId,next.accountId);
  await rejected;
  await expect(p.getByText(/^Parsing & Analyzing document…/)).toHaveCount(0,opt);
  assert.equal(writes.length,1);
  assert.deepEqual(await threads(sibling,'global'),[]);
  assert.deepEqual((await api(sibling,'boards')).boards,[]);
  for(const page of [p,sibling]){
    await expect(page.getByText(initial.phrase,{exact:false})).toHaveCount(0,opt);
    await expect(page.getByText(replacement.phrase,{exact:false})).toHaveCount(0,opt);
    await expect(page.locator('[data-document-id]')).toHaveCount(0,opt);
  }
  phase='verify';
  await logout(sibling);await sibling.close();
  await navigateStyled(p,origin+'/signin');
  await button(p,'Sign in with passkey').click();
  await expect(p).toHaveURL(origin+'/boards',opt);
  assert.equal((await api(p,'me')).accountId,owner.accountId);
  assert.deepEqual(await verify(A,'emerald',2,2),aAfter);
  assert.deepEqual(await verify(B,'garnet',1,1),bBefore);
  assert.deepEqual(await threadState(),before);
  assert.equal(writes.length,1);
  assert.deepEqual(errors,[]);
  console.log('post-setup operations',operations.filter(([step])=>step!=='setup'));
  assert.deepEqual(operations.filter(([step,,route])=>step!=='setup'&&route!=='registration-intent'),[
    ['board','POST','document-parser'],['board','POST','canvas/write-document'],['account','POST','document-parser']
  ]);
  console.log('ACCOUNT_CHANGE_FENCED; no rejected writes dispatched; owner reauthenticated; both boards and thread lists stable');
  // Positive control solely for the UI fence. The formerly rejected replacement
  // is submitted anew by the verified owner on the original board.
  phase='control';
  await p.getByRole('link',{name:B.title,exact:true}).click();
  const finish=await hold(B,initial,3);
  const saved=p.waitForResponse(r=>after('canvas/write-document',r),opt); void saved.catch(()=>{});
  await finish();
  const control=await saved;
  assert.equal(control.status(),200);
  const answer=await control.json();assert.equal(answer.id,B.id);assert.equal(answer.updatedBy,owner.accountId);
  assert.equal(answer.version,2);assert.equal(answer.documentVersion,2);
  assert.equal(control.request().postDataJSON().board_id,B.board);
  await expect(p.getByText(/^Document parsed\./)).toBeVisible(opt);
  await expect(p.getByText(/^Parsing & Analyzing document…/)).toHaveCount(0,opt);
  await expect(button(p,'Document')).toBeEnabled(opt);
  await expect(p.getByRole('dialog')).toHaveCount(0,opt);
  await expect(p.getByRole('alertdialog')).toHaveCount(0,opt);
  assert.deepEqual(await verify(A,'emerald',2,2),aAfter);
  await verify(B,'cobalt',2,2);
  assert.equal(writes.length,2);
  assert.deepEqual(operations.filter(([step])=>step==='control'),[
    ['control','POST','document-parser'],['control','POST','canvas/write-document']
  ]);
  assert.deepEqual(errors,[]);
  console.log('SAME_BOARD_CONTROL_PASS; single owner replacement, normal success, no pending overlay');
}catch(err){console.error('stopped phase',phase,'routes',operations);throw err}finally{await browser.close()}
BROWSER
RUN
