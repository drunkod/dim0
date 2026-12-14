#!/usr/bin/env bash
# DIM0 issue 113 | isolated browser acceptance | 2026-12-14
# Run only in a disposable Linux checkout. Use Node 24, curl, installed Chromium
# and the repository's pinned dependency versions. The runner starts both
# services on loopback with isolated Jazz, auth and browser profile storage.
#
# From the repository root, install deps and build the PWA for this checkout:
#   (cd integrations/patchboard && pnpm install --frozen-lockfile)
#   cd webui && npm ci
#   CI=1 VITE_DIM0_JAZZ_CANVAS=1 VITE_DIM0_PERSISTENT_TEXT_CATALOG=1 \
#     VITE_DIM0_QA_NATIVE_SAVED_VIEW=0 VITE_DIM0_QA_NATIVE_CATALOG_READONLY=0 \
#     VITE_DIM0_PERSISTENT_FILTERED_SHARING=0 VITE_DIM0_PERSISTENT_NATIVE_ROW_EDITING=0 \
#     DIM0_JAZZ_PUBLIC_HOST=dim0-persistent.localhost \
#     NODE_OPTIONS=--max-old-space-size=4400 GOMAXPROCS=2 GOMEMLIMIT=512MiB \
#     RAYON_NUM_THREADS=2 UV_THREADPOOL_SIZE=2 node node_modules/vite/bin/vite.js build
#   cd ..
#   CHROMIUM=/absolute/path/to/installed/chromium bash integrations/patchboard/apps/web/test/issue113-offline-nested-sheet-browser.sh
#
# To run only the post-save crash window, append "crash" to the command.
# This sends SIGKILL only to the fixture's own Chromium child after the
# reader shows Pending sync and a separate IndexedDB read sees that draft.
# "crash-ack" targets the separate mixed outbox window: text committed on the
# server, response held, position still pending. Confirms both receipts after
# reopening Jazz/SQLite. Only the dedicated author Chromium child is killed.
# Results: expect two PASS lines by default, one in either crash mode. The script
# prints the private trial directory. Keep only the redacted transport.json and
# synthetic screenshots for review; do not share db/ or browser profiles.
# The parent move is a supported root-Sheet-to-folder move. The delete case
# removes the immediate parent subtree. Nested sheets cannot be reparented
# directly through the current Jazz API. Reviewer evidence is for #113 only.
set -euo pipefail
umask 077
if [[ $# == 0 ]]; then
  set -- delete move
elif [[ $# != 1 || ( $1 != crash && $1 != crash-ack ) ]]; then
  echo "Usage: $0 [crash|crash-ack]" >&2; exit 2
fi
: "${CHROMIUM:?Point CHROMIUM to a dedicated installed Chromium executable}"
cd "$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
if [[ "$CHROMIUM" != /* || ! -x "$CHROMIUM" ]]; then
  echo "CHROMIUM must point to an absolute, executable browser path." >&2; exit 2
fi
if [[ ! -f webui/dist/sw.js || ! -f integrations/patchboard/apps/server/node_modules/auth/dist/index.mjs ]]; then
  echo "Install the pinned dependencies and build the current checkout's PWA first." >&2; exit 2
fi
git diff --quiet HEAD -- webui integrations/patchboard || {
  echo "Run the fixture in a clean checkout and build the PWA from that checkout." >&2; exit 2
}
echo "Fixture revision: $(git rev-parse HEAD)"
scratch=$(mktemp -d /tmp/dim0-issue113-XXXXXXXX)
echo "Private trial: $scratch"
env -i HOME="$scratch" PATH="$PATH" LANG=C.UTF-8 CHROMIUM="$CHROMIUM" bash -s -- "$@" <<'RUN_FIXTURE'
set -eu
export CI=1 VITE_DIM0_JAZZ_CANVAS=1 VITE_DIM0_QA_NATIVE_SAVED_VIEW=0 VITE_DIM0_QA_NATIVE_CATALOG_READONLY=0 VITE_DIM0_PERSISTENT_TEXT_CATALOG=1 VITE_DIM0_PERSISTENT_FILTERED_SHARING=0 VITE_DIM0_PERSISTENT_NATIVE_ROW_EDITING=0 DIM0_JAZZ_PUBLIC_HOST=localhost
export PATCHBOARD_PRIVATE_PORT=20913 PATCHBOARD_PRIVATE_ROOT=$HOME/db PATCHBOARD_PRIVATE_ORIGIN=http://localhost:20914 PATCHBOARD_PRIVATE_DEV=1 PATCHBOARD_PRIVATE_DIM0_ONLY=1 PATCHBOARD_QA_TYPED_RECORD=0 PATCHBOARD_PERSISTENT_TEXT_CATALOG=0 PATCHBOARD_PERSISTENT_FILTERED_SHARING=0 PATCHBOARD_PERSISTENT_MCP_TABLE_CREATE=0 PATCHBOARD_PERSISTENT_NATIVE_ROW_EDITING=0 PATCHBOARD_ACC051_INFLIGHT_QA=0 BETTER_AUTH_TELEMETRY=0 DO_NOT_TRACK=1
if [[ $1 == crash-ack ]]; then
  export NODE_OPTIONS='--max-old-space-size=320 --max-semi-space-size=6' GOMAXPROCS=2 RAYON_NUM_THREADS=2
fi
# Refuse to reuse any service already running on either port.
node --input-type=module -e 'import {createServer} from "node:net"; for(const port of [20913,20914]){const server=createServer();server.listen(port,"127.0.0.1",()=>server.close())}'
( cd integrations/patchboard/apps/server; node node_modules/auth/dist/index.mjs migrate --config ./src/private-auth/auth.ts --yes > "$HOME/migration.log" 2>&1 )
( cd integrations/patchboard/apps/server; exec node --import tsx src/private-demo.ts ) > "$HOME/server.log" 2>&1 &
back=$!
( cd webui; exec node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 20914 --strictPort ) > "$HOME/ui.log" 2>&1 &
front=$!
trap 'kill "$back" "$front" 2>/dev/null || true; wait "$back" "$front" || true' EXIT
ready() {
  curl --noproxy '*' --max-time 1 -sf -o /dev/null http://127.0.0.1:20913/health &&
    curl --noproxy '*' --max-time 1 -sf -o /dev/null http://127.0.0.1:20914/signup
}
for n in {1..100}; do
  if ready; then break; fi
  kill -0 "$back"; kill -0 "$front"
  sleep .2
done
ready
kill -0 "$back"; kill -0 "$front"
grep -q PRIVATE_AUTH_READY "$HOME/server.log"
# Load the same pinned Playwright as the Wave92 helper for this mode.
if [[ $1 == crash-ack ]]; then
  for asset in sw.js $(sed -n 's|.*type="module".*src="/\(assets/index-[^"]*\.js\)".*|\1|p' webui/dist/index.html); do
    curl --noproxy '*' --max-time 10 -fsS "http://127.0.0.1:20914/$asset" | cmp - "webui/dist/$asset"
    sha256sum "webui/dist/$asset"
  done
  cd integrations/patchboard/apps/web
else
  cd webui
fi
node --input-type=module - "$@" <<'TEST_113'
// DIM0 #113: Chromium persistent profiles + actual PWA, Jazz/SQLite and WebAuthn.
import { chromium, expect, request } from '@playwright/test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { join } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
const root = process.env.HOME, origin = process.env.PATCHBOARD_PRIVATE_ORIGIN;
assert.equal(origin, 'http://localhost:20914');
const opt = {timeout: 15000};
const contexts = new Set();
const transport = [], errors = [];
let lastPage, phase = 'start';
const log = (msg) => {phase = msg; console.log(msg)};
const api = (page, path, body) => page.evaluate(async ({path,body})=>{
  const r = await fetch('/patchboard-private/api/'+path,{credentials:'same-origin',cache:'no-store',
    ...(body===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})});
  return {status:r.status,body:await r.json()};
},{path,body});
async function checked(page,path,body,status=200){
  const r=await api(page,path,body);
  assert.equal(r.status,status,path+' '+r.status+' '+(r.body?.error??''));
  return r.body;
}
async function start(name,offline=false){
  const ctx=await chromium.launchPersistentContext(join(root,name),{
    headless:true,executablePath:process.env.CHROMIUM,serviceWorkers:'allow',locale:'en-US',
    viewport:{width:1440,height:900},args:[...(name.endsWith('crash-ack')?['--renderer-process-limit=1','--js-flags=--optimize-for-size']:[]),'--disable-background-networking','--disable-dev-shm-usage','--no-default-browser-check','--disable-gpu','--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND']
  });
  contexts.add(ctx);
  if(offline)await ctx.setOffline(true);
  await ctx.route('**/*',route=>{
    const url=new URL(route.request().url());
    return url.origin===origin||['data:','blob:'].includes(url.protocol)?route.continue():route.abort();
  });
  const page=(name.endsWith('crash-ack')&&ctx.pages()[0])||await ctx.newPage(); lastPage=page;
  page.setDefaultTimeout(15000);
  const cdp=await ctx.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{
    protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true,
  }});
  await cdp.send('Network.enable');
  const network=async(disconnected)=>{
    await ctx.setOffline(disconnected);
    await cdp.send('Network.emulateNetworkConditions',{offline:disconnected,latency:0,downloadThroughput:disconnected?0:-1,uploadThroughput:disconnected?0:-1});
    await expect.poll(()=>page.evaluate(()=>navigator.onLine),opt).toBe(!disconnected);
  };
  if(offline)await network(true);
  page.on('pageerror',err=>{errors.push(err.message);console.error('page error',err.message.slice(0,200))});
  ctx.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),new URL(r.url()).pathname)});
  ctx.on('request',req=>{
    const url=new URL(req.url());
    if(url.origin===origin&&url.pathname.startsWith('/patchboard-private/api/'))transport.push({name,phase,method:req.method(),route:url.pathname.split('/api/')[1]});
  });
  return {ctx,page,network,name};
}
async function close(x){await x.ctx.close(); contexts.delete(x.ctx)}
/** Kill only our direct Chromium child, never a renderer or a shared browser. */
async function crashAuthor({ctx,name},beforeKill){
  assert.ok(name==='author-crash'||name==='author-crash-ack');
  const browser=ctx.browser();
  const cdp=await browser.newBrowserCDPSession();
  const {processInfo}=await cdp.send('SystemInfo.getProcessInfo');
  const [{id:pid}]=processInfo.filter(proc=>proc.type==='browser');
  assert.ok(Number.isSafeInteger(pid)&&pid>1);
  const proc='/proc/'+pid;
  const args=(await readFile(proc+'/cmdline','utf8')).split('\0');
  assert.ok(args.includes('--user-data-dir='+join(root,name)));
  const status=await readFile(proc+'/status','utf8');
  assert.equal(Number(status.match(/^PPid:\s+(\d+)/m)?.[1]),process.pid);
  beforeKill?.();
  assert.equal(process.kill(pid,'SIGKILL'),true);
  await expect.poll(()=>browser.isConnected(),opt).toBe(false);
  await expect.poll(async()=>readFile(proc+'/status','utf8').then(()=>false,err=>{
    if(err.code!=='ENOENT')throw err;
    return true;
  }),opt).toBe(true);
  contexts.delete(ctx);
  log('crash author SIGKILL confirmed: disconnected and process gone');
}
async function signup(name){
  log(name+' create personal WebAuthn fixture');
  const x=await start(name);
  console.log('Chromium',x.ctx.browser()?.version());
  const page=x.page;
  await page.goto(origin+'/signup',{waitUntil:'load'});
  await expect.poll(()=>page.evaluate(()=>[...document.styleSheets].some(s=>s.href?.includes('/assets/index-')&&s.cssRules.length)),opt).toBe(true);
  await page.getByRole('button',{name:'Create account with passkey',exact:true}).click();
  await expect(page).toHaveURL(origin+'/boards',opt);
  x.me=await checked(page,'me');
  assert.equal(x.me.signedIn,true);
  return x;
}
/** Keep the independent Viewer online in an isolated HTTP session, not the author's process. */
async function viewerSession(){
  const viewer=await signup('viewer-crash-ack');
  const http=await request.newContext({baseURL:origin,extraHTTPHeaders:{origin},
    storageState:{cookies:await viewer.ctx.cookies(origin),origins:[]}});
  await close(viewer);
  const read=async(path,body)=>{
    const r=await http.fetch('/patchboard-private/api/'+path,{maxRedirects:0,
      ...(body===undefined?{}:{method:'POST',data:body})});
    return {status:r.status(),body:await r.json()};
  };
  assert.deepEqual(await read('me'),{status:200,body:viewer.me});
  return {me:viewer.me,read,dispose:()=>http.dispose()};
}
async function run(mode){
  const viewer=mode==='crash-ack'?await viewerSession():null;
  let owner=await signup('author-'+mode);
  const me=owner.me;
  const peer=viewer??await signup('editor-'+mode);
  assert.notEqual(me.id,peer.me.id); assert.notEqual(me.accountId,peer.me.accountId);
  log(mode+' create board in native UI');
  const boardTitle='Incident 113 '+mode;
  let p=owner.page;lastPage=p;
  const created=p.waitForResponse(r=>r.url().endsWith('/api/boards')&&r.request().method()==='POST');
  await p.getByLabel('Create a board',{exact:true}).fill(boardTitle);
  await p.getByRole('button',{name:'Create board',exact:true}).click();
  const response=await created;assert.equal(response.status(),201);
  const board=(await response.json()).board_id;
  if(mode==='crash-ack')await expect(p).toHaveURL(origin+'/boards/'+board,opt);
  else await p.goto(origin+'/boards/'+board);
  await expect(p.getByRole('button',{name:'Share this board'})).toBeVisible(opt);
  if(mode==='crash-ack'){
    const {offlineMixedSequenceProof}=await import('./test/helpers/wave92-mixed-sequence-proof.mjs');
    const invite=await checked(p,'invite',{board_id:board,role:'viewer'},201);
    const token=new URL(invite.invite_url).searchParams.get('invite');assert.ok(token);
    const joined=await viewer.read('join',{board_id:board,token});assert.equal(joined.status,200);
    let mark;
    log('crash-ack save title/body then position in offline reader');
    const proof=await offlineMixedSequenceProof({
      owner:{page:p,identity:me},board,boardTitle,origin,evidence:root,order:'text-first',
      api:(target,...args)=>target===viewer?viewer.read(...args):api(target,...args),
      crash:{observer:viewer,kill:check=>{
        log('crash-ack Viewer sees revision 2; ACK held, both rows pending');
        return crashAuthor(owner,check);
      }},
      restartOwner:async beforeEdits=>{
        if(beforeEdits){await close(owner);mark=transport.length}
        else assert.ok(!contexts.has(owner.ctx),'Author was not killed');
        owner=await start(owner.name);
        return owner.page;
      }
    });
    await close(owner);
    await viewer.dispose();
    const writes=transport.slice(mark).filter(r=>r.method!=='GET'&&r.route!=='canvas/presence');
    assert.deepEqual(writes.map(r=>[r.name,r.method,r.route]),
      ['patch','patch','format'].map(kind=>[owner.name,'POST','canvas/'+kind]));
    assert.deepEqual(errors,[]);
    const {noteId,rows,receipts,headBytes,final}=proof;
    const hash=bytes=>createHash('sha256').update(bytes).digest('hex').slice(0,12);
    console.log('crash-ack request hashes',rows.map(r=>hash(r.requestId)),'head bytes',hash(headBytes));
    await writeFile(join(root,'expected.json'),JSON.stringify({
      boardId:board,actorId:me.accountId,noteId,requests:rows.map(r=>r.requestId),receipts,final
    }));
    return;
  }
  log(mode+' create tree and join remote editor');
  const parent=randomUUID(),mid=randomUUID(),leaf=randomUUID(),folder=randomUUID();
  const rootTitle='Downloaded Sheet',midTitle='Subpage',leafTitle='Nested leaf';
  const original='Initial body',draft='Бережно сохранить черновик #113 '+mode;
  const write=(path,data,status=200)=>checked(p,'canvas/'+path,{board_id:board,...data},status);
  await write('write-note',{id:parent,title:rootTitle,markdown:'Original parent\n\n:::page '+mid+'\n'+midTitle+'\n:::',note_type:'sheet',x:40,y:40},201);
  await write('create-sheet-child',{id:mid,sheet_parent_id:parent,title:midTitle,markdown:'Original subpage\n\n:::page '+leaf+'\n'+leafTitle+'\n:::',request_id:randomUUID()});
  await write('create-sheet-child',{id:leaf,sheet_parent_id:mid,title:leafTitle,markdown:original,request_id:randomUUID()});
  if(mode==='move')await write('create-folder',{id:folder,title:'Target',x:850,y:90},201);
  const invite=await checked(p,'invite',{board_id:board,role:'editor'},201);
  const token=new URL(invite.invite_url).searchParams.get('invite'); assert.ok(token);
  await checked(peer.page,'join',{board_id:board,token});
  const inventory=async(page)=>(await checked(page,'canvas?board_id='+board)).entities.sort((a,b)=>a.id.localeCompare(b.id));
  const baseline=await inventory(p);
  assert.deepEqual(await inventory(peer.page),baseline);
  assert.equal(baseline.find(r=>r.id===leaf).payload.sheetParentId,mid);
  assert.equal(baseline.find(r=>r.id===mid).payload.sheetParentId,parent);
  log(mode+' download, require active service worker');
  await p.getByRole('button',{name:'Download for offline use',exact:true}).click();
  await expect(p.getByText('Available offline',{exact:true})).toBeVisible(opt);
  await expect.poll(()=>p.evaluate(()=>!!navigator.serviceWorker.controller),opt).toBe(true);
  await p.goto(origin+'/offline');
  await owner.network(true);
  if(mode==='crash'){
    // Persist the synthetic sign-in and download first. Never close gracefully
    // between saving the draft below and killing that separate browser.
    await close(owner);
    owner=await start(owner.name,true); p=owner.page;
  }
  const mark=transport.length;
  const journal=()=>p.evaluate(async({board,account})=>{
    const db=await new Promise((ok,no)=>{const r=indexedDB.open('dim0');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
    try{return await new Promise((ok,no)=>{
      const r=db.transaction('jazz_note_outbox','readonly').objectStore('jazz_note_outbox').index('by-account-board').getAll(IDBKeyRange.only(JSON.stringify([account,board])));
      r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);
    })}finally{db.close()}
  },{board,account:me.accountId});
  const open=async()=>{
    const res=await p.goto(origin+'/offline',{waitUntil:'domcontentloaded'});
    assert.equal(res.fromServiceWorker(),true);
    assert.equal(await p.evaluate(()=>navigator.onLine),false);
    assert.equal(await p.evaluate(async()=>{try{await fetch('/patchboard-private/api/me',{cache:'no-store'});return false}catch{return true}}),true);
    await p.getByRole('link',{name:boardTitle,exact:true}).click();
    for(const title of [rootTitle,midTitle]){
      await p.getByRole('link',{name:'Open Sheet pages '+title,exact:true}).click();
      await expect(p.getByRole('heading',{name:title,exact:true})).toBeVisible(opt);
    }
    const a=p.locator('article[data-entity-id="'+leaf+'"]');
    const b=a.getByRole('button',{name:'Open note '+leafTitle,exact:true});
    if(await b.getAttribute('aria-expanded')!=='true')await b.click();
    return a;
  };
  log(mode+' offline save via actual reader');
  const article=await open();
  await expect(article.getByText(original,{exact:true})).toBeVisible(opt);
  await article.getByRole('button',{name:'Edit offline Markdown',exact:true}).click();
  await article.getByRole('textbox',{name:'Offline Markdown draft',exact:true}).fill(draft);
  await article.getByRole('button',{name:'Save offline draft',exact:true}).click();
  await expect.poll(async()=>(await journal()).length,opt).toBe(1);
  const [row]=await journal();
  assert.equal(row.state,'pending');assert.equal(row.entityId,leaf);assert.equal(row.subjectId,me.id);
  assert.equal(row.expectedVersion,1);assert.equal(row.sheetAncestryGuard,true);
  assert.deepEqual(row.patch,{content_markdown:draft});assert.ok(row.requestId);
  assert.deepEqual(row.sheetAncestry,[{id:mid,version:1},{id:parent,version:1}]);
  await expect(article.getByText('Pending sync',{exact:true})).toBeVisible(opt);
  if(mode==='crash'){
    const hash=value=>createHash('sha256').update(value).digest('hex').slice(0,12);
    const writes=()=>transport.slice(mark).filter(r=>r.name===owner.name&&r.method!=='GET');
    const expected={board_id:board,entity_id:leaf,expected_version:row.expectedVersion,
      request_id:row.requestId,field_patch:row.patch,sheet_ancestry:row.sheetAncestry};
    const requestHash=hash(row.requestId),payloadHash=hash(JSON.stringify(expected));
    log('crash Pending sync + committed IndexedDB row '+requestHash+' payload '+payloadHash);
    await crashAuthor(owner);
    log('crash cold restart offline, restore exact pending record');
    owner=await start(owner.name,true); p=owner.page;
    const restored=await open();
    assert.deepEqual(await journal(),[row]);
    await expect(restored.getByText(draft,{exact:true})).toBeVisible(opt);
    await expect(restored.getByText('Pending sync',{exact:true})).toBeVisible(opt);
    assert.deepEqual(await inventory(peer.page),baseline);
    assert.deepEqual(writes(),[]);

    log('crash reconnect, verify one fresh receipt and independent readback');
    const [reply]=await Promise.all([
      p.waitForResponse(r=>r.url()===origin+'/patchboard-private/api/canvas/patch'&&r.request().method()==='POST'),
      owner.network(false)
    ]);
    assert.equal(reply.status(),200);
    assert.deepEqual(reply.request().postDataJSON(),expected);
    assert.equal(await reply.request().headerValue('x-expected-account-id'),me.accountId);
    const receipt=await reply.json();
    assert.equal(receipt.replayed,false);
    assert.ok(receipt.receiptId&&receipt.eventId);
    assert.equal(receipt.id,leaf);
    assert.equal(receipt.previousVersion,1);
    assert.equal(receipt.version,2);
    assert.equal(receipt.updatedBy,me.accountId);
    assert.equal(receipt.payload.content.markdown,draft);
    await expect.poll(journal,opt).toEqual([]);
    const after=await inventory(peer.page);
    assert.deepEqual(after.filter(r=>r.id!==leaf),baseline.filter(r=>r.id!==leaf));
    const saved=after.find(r=>r.id===leaf);
    assert.equal(saved.version,2);
    assert.equal(saved.updatedBy,me.accountId);
    assert.deepEqual(saved.payload,receipt.payload);
    await close(owner);

    log('crash second cold open, verify empty outbox and no redispatch');
    owner=await start(owner.name,true); p=owner.page;
    await open();
    assert.deepEqual(await journal(),[]);
    await owner.network(false);
    const identity=await checked(p,'me');
    assert.equal(identity.id,me.id);
    assert.equal(identity.accountId,me.accountId);
    await expect(p.getByRole('heading',{name:midTitle,exact:true})).toBeVisible(opt);
    assert.deepEqual(await inventory(p),after);
    assert.deepEqual(await journal(),[]);
    await close(owner);
    assert.deepEqual(await inventory(peer.page),after);
    assert.deepEqual(writes().map(r=>[r.method,r.route]),[['POST','canvas/patch']]);
    assert.deepEqual(errors,[]);
    await close(peer);
    console.log('PASS',JSON.stringify({mode,requestHash,payloadHash,exit:'SIGKILL',preReconnectWrites:0,
      authorWrites:1,replayed:receipt.replayed,revision:[receipt.previousVersion,saved.version],drafts:0}));
    return;
  }
  await close(owner);
  log(mode+' author fully closed; real second session mutates parent');
  assert.deepEqual(await inventory(peer.page),baseline);
  const entities=ids=>ids.map(entity_id=>({entity_id,expected_version:1}));
  const mutation=mode==='delete'?['delete-sheet-subtree',{root_id:mid,entities:entities([mid,leaf])}]:['move',{parent_id:folder,entities:entities([parent])}];
  const result=await checked(peer.page,'canvas/'+mutation[0],{board_id:board,...mutation[1],request_id:randomUUID()});
  assert.equal(result.replayed,false);assert.ok(result.receiptId);
  const after=await inventory(peer.page);
  if(mode==='delete'){
    assert.deepEqual(after,baseline.filter(r=>r.id===parent));
  }else{
    assert.equal(after.find(r=>r.id===parent).payload.parentId,folder);
    assert.equal(after.find(r=>r.id===parent).version,2);
    assert.deepEqual(after.filter(r=>r.id!==parent),baseline.filter(r=>r.id!==parent));
  }
  log(mode+' cold restart offline, restore exact pending record');
  owner=await start(owner.name,true); p=owner.page;
  const reopened=await open();
  assert.deepEqual(await journal(),[row]);
  await expect(reopened.getByText(draft,{exact:true})).toBeVisible(opt);
  await expect(reopened.getByText('Pending sync',{exact:true})).toBeVisible(opt);
  log(mode+' reconnect, verify conflict and no replay');
  const reconnect=transport.length;
  await owner.network(false);
  await expect.poll(async()=>(await journal()).map(x=>x.state),opt).toEqual(['conflict']);
  const conflicted={...row,state:'conflict'};
  assert.deepEqual(await journal(),[conflicted]);
  const syncGets=transport.slice(reconnect).filter(r=>r.name===owner.name&&r.method==='GET'&&r.route==='canvas');
  assert.ok(syncGets.length>0);
  const conflictCard=()=>p.locator('article[data-conflict-entity-id="'+leaf+'"]');
  await expect(conflictCard().getByText(draft,{exact:true})).toBeVisible(opt);
  await conflictCard().getByRole('button',{name:'Review conflict',exact:true}).click();
  if(mode==='delete'){
    await expect(p.getByText('Conflict review unavailable or changed. Your draft is retained. Review again.',{exact:true})).toBeVisible(opt);
    await expect(p.getByRole('button',{name:'Apply draft',exact:true})).toHaveCount(0,opt);
  }else{
    await expect(p.getByText('Sheet changed. Apply is unavailable.',{exact:true})).toBeVisible(opt);
    await expect(p.getByRole('button',{name:'Apply draft',exact:true})).toBeDisabled(opt);
  }
  await p.screenshot({path:join(root,mode+'-conflict.png'),fullPage:true,animations:'disabled'});
  await close(owner);
  log(mode+' second cold open retains conflict');
  owner=await start(owner.name,true);p=owner.page;
  const final=await open();
  await expect(conflictCard().getByText(draft,{exact:true})).toBeVisible(opt);
  assert.deepEqual(await journal(),[conflicted]);
  await owner.network(false);
  await expect(conflictCard().getByRole('button',{name:'Review conflict',exact:true})).toBeEnabled(opt);
  assert.deepEqual(await inventory(p),after);assert.deepEqual(await inventory(peer.page),after);
  assert.deepEqual(await journal(),[conflicted]);
  const stale=transport.slice(mark).filter(r=>r.name===owner.name&&r.method!=='GET');
  assert.deepEqual(stale,[]);assert.deepEqual(errors,[]);
  console.log('PASS',JSON.stringify({mode,profiles:2,coldReopens:2,requestHash:createHash('sha256').update(row.requestId).digest('hex').slice(0,12),drafts:1,state:'conflict',authorWrites:stale.length,syncReadbacks:syncGets.length,unchangedAfterRemote:true}));
  await close(owner);await close(peer);
}
try{
  for(const mode of process.argv.slice(2))await run(mode);
} catch(error) {
  console.error('stage',phase);
  if(lastPage&&!lastPage.isClosed())console.error('UI',(await lastPage.locator('body').innerText({timeout:2000}).catch(()=>'' )).slice(0,400));
  console.error(error.message.slice(0,850),(error.stack??'').split('\n').filter(l=>l.includes('issue113.mjs')).slice(-3));
  process.exitCode=1;
} finally {
  await writeFile(join(root,'transport.json'),JSON.stringify(transport,null,2));
  await Promise.all([...contexts].map(c=>c.close().catch(()=>{})));
}
TEST_113
if [[ $1 == crash-ack ]]; then
  # Prove receipt cardinality from disk, not just HTTP responses.
  kill "$back" "$front"
  trap - EXIT
  wait "$back"
  wait "$front" || true
  grep -q PRIVATE_AUTH_STOPPED "$HOME/server.log"
  cd ../server
  node --import tsx --input-type=module - <<'CHECK_RECEIPTS'
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createJazz,sqlite} from 'jazz-tools/backend';
import {app} from '@patchboard/jazz-schema';
import permissions from '@patchboard/jazz-schema/private.permissions.json' with {type:'json'};
const {boardId,actorId,noteId,requests,receipts,final}=JSON.parse(await readFile(join(process.env.HOME,'expected.json'),'utf8'));
process.env.JAZZ_APP_DIR=resolve('../../packages/jazz-schema');
const store=sqlite({path:join(process.env.PATCHBOARD_PRIVATE_ROOT,'jazz')});
const jazz=await createJazz({app,permissions,store,authenticate:()=>null}).ready();
try{
  const single=async table=>{
    const rows=await jazz.db.all(table.where({boardId}));
    assert.equal(rows.length,1);return rows[0];
  };
  const head=await single(app.canvasPatchReceipts),event=await single(app.canvasPatchEvents);
  const move=await single(app.canvasBatchReceipts),entity=await single(app.canvasEntities);
  for(const [i,row] of [head,move].entries()){
    assert.equal(row.id,receipts[i].receiptId);assert.equal(row.actorId,actorId);assert.equal(row.requestId,requests[i]);
  }
  assert.equal(head.entityId,noteId);assert.equal(head.previousVersion,1);assert.equal(head.committedVersion,2);
  assert.deepEqual(head.committedPayload,receipts[0].payload);
  assert.equal(event.id,receipts[0].eventId);assert.equal(event.receiptId,head.id);
  assert.equal(move.operation,'format');assert.deepEqual(move.committedEntities,receipts[1].entities);
  assert.equal(entity.id,noteId);assert.equal(entity.version,3);assert.equal(entity.updatedBy,actorId);
  assert.deepEqual(entity.payload,final.payload);
  console.log('PASS',JSON.stringify({mode:'crash-ack',exit:'SIGKILL',versions:[1,2,3],posts:3,
    replayed:[false,true,false],durableReceipts:2,drafts:0}));
}finally{await jazz.close()}
CHECK_RECEIPTS
fi
RUN_FIXTURE
