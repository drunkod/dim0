#!/usr/bin/env bash
# DIM0 #113 | persistent Chromium profiles, WebAuthn, real PWA + Jazz over loopback.
# In a disposable Linux checkout, install pinned dependencies (Node 24) and build
# webui/dist once, before running this harness (do not reuse a different revision):
#   (cd integrations/patchboard && pnpm install --frozen-lockfile)
#   (cd webui && npm ci && CI=1 VITE_DIM0_JAZZ_CANVAS=1 VITE_DIM0_PERSISTENT_TEXT_CATALOG=1 \
#     VITE_DIM0_QA_NATIVE_SAVED_VIEW=0 VITE_DIM0_QA_NATIVE_CATALOG_READONLY=0 \
#     VITE_DIM0_PERSISTENT_FILTERED_SHARING=0 VITE_DIM0_PERSISTENT_NATIVE_ROW_EDITING=0 \
#     DIM0_JAZZ_PUBLIC_HOST=localhost GOMAXPROCS=1 GOMEMLIMIT=130MiB GOGC=30 RAYON_NUM_THREADS=1 \
#     UV_THREADPOOL_SIZE=1 MALLOC_ARENA_MAX=1 NODE_OPTIONS=--max-old-space-size=2860 \
#     node --optimize-for-size --max-semi-space-size=4 node_modules/vite/bin/vite.js build)
#   CHROMIUM=/absolute/path/to/chromium bash integrations/patchboard/apps/web/test/issue113-offline-reparent-browser.sh
# Default: all candidate cases. Pass a case name to isolate it. To demonstrate the
# prior limitation run this file with "baseline" from a separate dc96714b checkout.
# Keep the fixture's temporary auth data private. Never publish the profiles or db.
set -euo pipefail
umask 077
if [[ $# == 0 ]]; then
  set -- move lost-ack stale downgrade
elif [[ $# != 1 || ! "$1" =~ ^(baseline|move|lost-ack|stale|downgrade)$ ]]; then
  echo "Usage: $0 [baseline|move|lost-ack|stale|downgrade]" >&2; exit 2
fi
: "${CHROMIUM:?Point CHROMIUM at an installed Chromium executable}"
if [[ "$CHROMIUM" != /* || ! -x "$CHROMIUM" ]]; then
  echo "CHROMIUM must be an absolute executable browser path" >&2; exit 2
fi
if [[ ! -f webui/dist/sw.js || ! -f integrations/patchboard/apps/server/node_modules/auth/dist/index.mjs ]]; then
  echo "Run from the checkout root with pinned dependencies and a fresh PWA build" >&2; exit 2
fi
echo "PWA service worker: $(sha256sum webui/dist/sw.js)"
scratch=$(mktemp -d /tmp/dim0-113-reparent-trial-XXXXXXXX)
trap 'rm -rf -- "$scratch"' EXIT
env -i HOME="$scratch" PATH="$PATH" LANG=C.UTF-8 CHROMIUM="$CHROMIUM" bash -s -- "$@" <<'RUN_FIXTURE'
set -eu
export CI=1 VITE_DIM0_JAZZ_CANVAS=1 VITE_DIM0_QA_NATIVE_SAVED_VIEW=0 VITE_DIM0_QA_NATIVE_CATALOG_READONLY=0 VITE_DIM0_PERSISTENT_TEXT_CATALOG=1 VITE_DIM0_PERSISTENT_FILTERED_SHARING=0 VITE_DIM0_PERSISTENT_NATIVE_ROW_EDITING=0 DIM0_JAZZ_PUBLIC_HOST=localhost
export PATCHBOARD_PRIVATE_PORT=20913 PATCHBOARD_PRIVATE_ROOT=$HOME/db PATCHBOARD_PRIVATE_ORIGIN=http://localhost:20914 PATCHBOARD_PRIVATE_DEV=1 PATCHBOARD_PRIVATE_DIM0_ONLY=1 PATCHBOARD_QA_TYPED_RECORD=0 PATCHBOARD_PERSISTENT_TEXT_CATALOG=0 PATCHBOARD_PERSISTENT_FILTERED_SHARING=0 PATCHBOARD_PERSISTENT_MCP_TABLE_CREATE=0 PATCHBOARD_PERSISTENT_NATIVE_ROW_EDITING=0 PATCHBOARD_ACC051_INFLIGHT_QA=0 BETTER_AUTH_TELEMETRY=0 DO_NOT_TRACK=1
export NODE_OPTIONS='--max-old-space-size=384 --max-semi-space-size=6' GOMAXPROCS=1 RAYON_NUM_THREADS=1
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
curl --noproxy '*' --max-time 10 -fsS http://127.0.0.1:20914/sw.js | cmp - webui/dist/sw.js
cd webui
node --input-type=module - "$@" <<'TEST_113'
// DIM0 #113: Chromium persistent profiles + actual PWA, Jazz/SQLite and WebAuthn.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { join } from 'node:path';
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
    viewport:{width:1440,height:900},args:['--js-flags=--optimize-for-size','--disable-background-networking','--disable-dev-shm-usage','--no-default-browser-check','--disable-gpu','--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND']
  });
  contexts.add(ctx);
  if(offline)await ctx.setOffline(true);
  await ctx.route('**/*',route=>{
    const url=new URL(route.request().url());
    return url.origin===origin||['data:','blob:'].includes(url.protocol)?route.continue():route.abort();
  });
  const page=ctx.pages()[0]||await ctx.newPage(); lastPage=page;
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
  if(offline){await network(true); console.log("Offline before any navigation",await page.evaluate(()=>!navigator.onLine));}
  ctx.on('weberror',e=>errors.push(e.error().message));
  ctx.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),new URL(r.url()).pathname)});
  ctx.on('request',req=>{
    const url=new URL(req.url());
    if(url.origin===origin&&url.pathname.startsWith('/patchboard-private/api/'))transport.push({name,phase,method:req.method(),route:url.pathname.split('/api/')[1]});
  });
  return {ctx,page,network,name};
}
async function close(x){await x.ctx.close(); contexts.delete(x.ctx)}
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

async function run(mode){
  const owner=await signup('owner-'+mode);
  const conflict=mode==='stale'||mode==='downgrade';
  const peer=await signup((conflict?'editor-':'viewer-')+mode);
  assert.notEqual(owner.me.id,peer.me.id); assert.notEqual(owner.me.accountId,peer.me.accountId);
  log(mode+' create board in native UI');
  const boardTitle='Incident 113 '+mode;
  let p=owner.page;lastPage=p;
  const created=p.waitForResponse(r=>r.url().endsWith('/api/boards')&&r.request().method()==='POST');
  await p.getByLabel('Create a board',{exact:true}).fill(boardTitle);
  await p.getByRole('button',{name:'Create board',exact:true}).click();
  const response=await created;assert.equal(response.status(),201);
  const board=(await response.json()).board_id;

  await expect(p).toHaveURL(origin+'/boards/'+board,opt);
  await expect(p.getByRole('button',{name:'Share this board'})).toBeVisible(opt);
  log(mode+' create sibling folders, one Text and independent account');
  const source=randomUUID(),target=randomUUID(),note=randomUUID();
  const title='One plain Text',body='Сохранить текст и координаты '+mode;
  const write=(path,data,status=200)=>checked(p,'canvas/'+path,{board_id:board,...data},status);
  await write('create-folder',{id:source,title:'From',x:10,y:15},201);
  await write('create-folder',{id:target,title:'To',x:830,y:60},201);
  await write('write-note',{id:note,title,markdown:body,note_type:'text',x:42,y:68,parent_id:source},201);
  const role=conflict?'editor':'viewer';
  const invite=await checked(p,'invite',{board_id:board,role},201);
  const token=new URL(invite.invite_url).searchParams.get('invite'); assert.ok(token);
  await checked(peer.page,'join',{board_id:board,token});
  const inventory=async(page)=>(await checked(page,'canvas?board_id='+board)).entities.sort((a,b)=>a.id.localeCompare(b.id));
  const baseline=await inventory(p);
  assert.deepEqual(await inventory(peer.page),baseline);
  const initial=id=>baseline.find(e=>e.id===id);
  assert.equal(baseline.length,3);
  assert.equal(initial(note).payload.parentId,source);
  assert.equal(initial(note).payload.style.type,'text');
  assert.equal(initial(note).payload.content.markdown,body);
  const actor=role==='editor'?peer:owner, witness=role==='editor'?owner:peer;
  const me=actor.me;
  async function download(x){
    await x.page.goto(origin+'/boards/'+board);
    await x.page.getByRole('button',{name:'Download for offline use',exact:true}).click();
    await expect(x.page.getByText('Available offline',{exact:true})).toBeVisible(opt);
    await expect.poll(()=>x.page.evaluate(()=>!!navigator.serviceWorker.controller),opt).toBe(true);
    await x.page.goto(origin+'/offline');
    await x.network(true);
  }
  async function open(page) {
    lastPage=page;
    const res=await page.goto(origin+'/offline',{waitUntil:'domcontentloaded'});
    assert.equal(res.fromServiceWorker(),true);
    assert.equal(await page.evaluate(()=>navigator.onLine),false);
    assert.equal(await page.evaluate(async()=>{try{await fetch('/patchboard-private/api/me',{cache:'no-store'});return false}catch{return true}}),true);
    await page.getByRole('link',{name:boardTitle,exact:true}).click();
    await expect(page.getByRole('link',{name:'Open folder From',exact:true})).toBeVisible(opt);
  }
  const article=page=>page.locator('article[data-entity-id="'+note+'"]');
  const status=page=>page.getByTestId('offline-folder-move-status');
  async function folder(page,label,present) {
    await page.getByRole('link',{name:'Board root',exact:true}).click();
    await page.getByRole('link',{name:'Open folder '+label,exact:true}).click();
    await expect(page.getByRole('heading',{name:label,exact:true})).toBeVisible(opt);
    await expect(article(page)).toHaveCount(present?1:0,opt);
    if(!present)return;
    const button=article(page).getByRole('button',{name:'Open note '+title,exact:true});
    if(await button.getAttribute('aria-expanded')!=='true')await button.click();
    await expect(article(page).getByText(body,{exact:true})).toBeVisible(opt);
  }
  const verifyPlacement=async (page,moved)=>{
    await folder(page,'From',!moved);
    await folder(page,'To',moved);
  };
  log(mode+' download and open reader offline');
  await download(actor);
  const mark=transport.length;
  const writes=()=>transport.slice(mark).filter(r=>r.name===actor.name&&r.method!=='GET');
  p=actor.page;
  await open(p);
  await folder(p,'From',true);
  await expect(p.getByText(/Offline copy — local drafts only/)).toBeVisible(opt);
  const select=page=>article(page).getByLabel('Destination folder',{exact:true});
  if(mode==='baseline'){
    await expect(p.getByText(/can’t move notes between folders offline/)).toBeVisible(opt);
    await expect(select(p)).toHaveCount(0,opt);
    await expect(article(p).getByRole('button',{name:'Save folder move',exact:true})).toHaveCount(0,opt);
    await folder(p,'To',false);
    assert.deepEqual(await inventory(witness.page),baseline);
    assert.deepEqual(writes(),[]);
    assert.deepEqual(errors,[]);
    await close(actor);await close(witness);
    console.log('PASS',JSON.stringify({mode,limitationShown:true,noFolderMove:true,attempts:0,accepted:0,independentViewer:true}));
    return;
  }

  // Observe the actual persisted replica and outboxes without using app internals
  // to mutate them. Each actor has one board in a new disposable profile.
  const readStore=(name)=>p.evaluate(async name=>{
    const db=await new Promise((ok,no)=>{
      const r=indexedDB.open('dim0');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);
    });
    try {
      return await new Promise((ok,no)=>{
        const r=db.transaction(name,'readonly').objectStore(name).getAll();
        r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);
      });
    } finally {db.close()}
  },name);
  const journal=()=>readStore('jazz_reparent_journal');
  const replica=async()=>{
    const [record]=await readStore('jazz_board_replicas');
    assert.equal(record.boardId,board);assert.equal(record.subjectId,me.id);
    assert.equal(record.accountId,me.accountId);
    return record.snapshot.entities.find(e=>e.id===note);
  };
  const save=async()=>{
    await select(p).selectOption(target);
    await article(p).getByRole('button',{name:'Save folder move',exact:true}).click();
    await expect(status(p)).toHaveAttribute('data-state','pending',opt);
    await expect.poll(async()=>(await journal()).length,opt).toBe(1);
    await verifyPlacement(p,true);
    return (await journal())[0];
  };
  const initialReplica=await replica();
  assert.equal(initialReplica.payload.parentId,source);
  assert.deepEqual(await journal(),[]);
  if(mode==='move'){
    log('move cancel while still offline');
    const cancelled=await save();
    await p.getByRole('button',{name:'Cancel folder move',exact:true}).click();
    await expect(status(p)).toHaveCount(0,opt);
    assert.deepEqual(await journal(),[]);
    assert.deepEqual(await replica(),initialReplica);
    await folder(p,'To',false);
    await folder(p,'From',true);
    assert.equal(cancelled.state,'pending');
  }
  log(mode+' save through UI, verify immutable pending overlay');
  const queued=await save();
  assert.equal(queued.state,'pending');assert.ok(queued.requestId);
  assert.equal(queued.entityId,note);assert.equal(queued.subjectId,me.id);
  assert.equal(queued.boardId,board);assert.equal(queued.accountId,me.accountId);
  assert.equal(queued.sourceParentId,source);assert.equal(queued.destinationParentId,target);
  const expected={
    board_id:board,entities:[{entity_id:note,expected_version:initial(note).version}],
    parent_id:target,request_id:queued.requestId,
    offline_guard:{source_id:source,source_version:initial(source).version,target_version:initial(target).version}
  };
  assert.deepEqual(JSON.parse(queued.body),expected);
  assert.deepEqual(await replica(),initialReplica);
  assert.deepEqual(await readStore('jazz_note_outbox'),[]);
  assert.deepEqual(await inventory(witness.page),baseline);
  assert.deepEqual(writes(),[]);
  await close(actor);

  log(mode+' cold restart offline, verify byte-identical journal and restored folder');
  let session=await start(actor.name,true);
  p=session.page;
  await open(p);
  await expect(status(p)).toHaveAttribute('data-state','pending',opt);
  assert.deepEqual(await journal(),[queued]);
  assert.deepEqual(await replica(),initialReplica);
  await verifyPlacement(p,true);
  const extra=mode==='move'?await session.ctx.newPage():null;
  if(extra){
    await open(extra);
    await expect(status(extra)).toHaveAttribute('data-state','pending',opt);
    await verifyPlacement(extra,true);
  }
  assert.deepEqual(writes(),[]);
  assert.deepEqual(await inventory(witness.page),baseline);

  if(mode==='stale'){
    const update=await checked(owner.page,'canvas/patch',{
      board_id:board,entity_id:target,expected_version:initial(target).version,
      request_id:randomUUID(),field_patch:{label_markdown:'Changed remotely'}
    });
    assert.equal(update.version,initial(target).version+1);
  }
  if(mode==='downgrade'){
    const members=(await checked(owner.page,'members?board_id='+board)).members;
    const editor=members.find(member=>member.id===me.accountId);
    const changed=await checked(owner.page,'members/role',{
      board_id:board,user_id:me.accountId,role:'viewer',
      expected_version:editor.role_version,request_id:randomUUID()
    });
    assert.equal(changed.assigned_role,'viewer');assert.equal(changed.changed,true);
  }
  const before=await inventory(witness.page);
  const moveUrl=origin+'/patchboard-private/api/canvas/move';
  const attempts=[],outcomes=[];
  const observe=ctx=>{
    ctx.on('request',req=>{
      if(req.method()==='POST'&&req.url()===moveUrl)
        attempts.push({body:req.postData(),headers:req.headers()});
    });
    ctx.on('response',async resp=>{
      if(mode!=='stale'&&resp.request().method()==='POST'&&resp.url()===moveUrl)
        outcomes.push({code:resp.status(),value:await resp.json()});
    });
  };
  observe(session.ctx);
  if(mode==='lost-ack'||mode==='stale'){
    // Only the real server can produce the receipt or rejection. Read its body
    // before Chromium can release an unread 409 on network transition.
    // Forward 409 unchanged; drop only the committed lost-ack response.
    await session.ctx.route(moveUrl,async route=>{
      const response=await route.fetch({maxRetries:0,maxRedirects:0});
      const dropped=mode==='lost-ack';
      outcomes.push({code:response.status(),value:await response.json(),dropped});
      if(dropped)await route.abort('failed');
      else await route.fulfill({response});
    },{times:1});
  }
  log(mode+' reconnect');
  await session.network(false);
  if(extra)await expect.poll(()=>extra.evaluate(()=>navigator.onLine),opt).toBe(true);
  if(mode==='lost-ack'){
    await expect.poll(()=>outcomes.length,opt).toBe(1);
    assert.equal(outcomes[0].code,200);assert.equal(outcomes[0].dropped,true);
    assert.equal(outcomes[0].value.replayed,false);
    await expect(status(p)).toHaveAttribute('data-state','attempted',opt);
    await expect(p.getByRole('button',{name:'Cancel folder move',exact:true})).toHaveCount(0,opt);
    const attempted=await journal();
    assert.equal(attempted.length,1);assert.equal(attempted[0].body,queued.body);
    assert.equal(attempted[0].state,'attempted');
    assert.deepEqual(await replica(),initialReplica);
    const committed=await inventory(witness.page);
    assert.equal(committed.find(e=>e.id===note).version,initial(note).version+1);
    assert.equal(committed.find(e=>e.id===note).payload.parentId,target);
    await close(session);
    log('lost-ack restore attempted after restart; request the same receipt');
    session=await start(actor.name,true);p=session.page;
    observe(session.ctx);
    await open(p);
    await expect(status(p)).toHaveAttribute('data-state','attempted',opt);
    assert.deepEqual(await journal(),attempted);
    await verifyPlacement(p,true);
    await session.network(false);
  }
  if(conflict){
    await expect(status(p)).toHaveAttribute('data-state','conflict',opt);
    const rejected=await journal();
    assert.equal(rejected.length,1);assert.equal(rejected[0].body,queued.body);
    assert.equal(rejected[0].state,'conflict');
    await expect(p.getByRole('button',{name:'Retry folder move',exact:true})).toHaveCount(0,opt);
    await verifyPlacement(p,false);
    await session.network(true);
    await open(p);
    await expect(status(p)).toHaveAttribute('data-state','conflict',opt);
    await session.network(false);
    await expect(status(p)).toHaveAttribute('data-state','conflict',opt);
    assert.deepEqual(await journal(),rejected);
    assert.deepEqual(await inventory(witness.page),before);
    const discard=p.getByRole('button',{name:'Discard rejected move and refresh',exact:true});
    await expect(discard).toBeVisible(opt);
    await discard.click();
    if(mode==='stale'){
      // An explicit choice, never auto-rebase: adopt the fresh destination's
      // new name/version. Re-enable local edits without posting a second move.
      await expect.poll(journal,opt).toEqual([]);
      await expect(status(p)).toHaveCount(0,opt);
      await folder(p,'Changed remotely',false);
      await folder(p,'From',true);
      const refreshed=(await readStore('jazz_board_replicas'))[0].snapshot;
      const renamed=refreshed.entities.find(e=>e.id===target);
      assert.equal(renamed.version,initial(target).version+1);
      assert.equal(renamed.payload.label.markdown,'Changed remotely');
      await session.network(true);
      await open(p);
      await folder(p,'From',true);
      await select(p).selectOption(target);
      await article(p).getByRole('button',{name:'Save folder move',exact:true}).click();
      await expect(status(p)).toHaveAttribute('data-state','pending',opt);
      const [next]=await journal();
      assert.notEqual(next.requestId,queued.requestId);
      assert.equal(JSON.parse(next.body).offline_guard.target_version,renamed.version);
      await p.getByRole('button',{name:'Cancel folder move',exact:true}).click();
      await expect(status(p)).toHaveCount(0,opt);
      assert.deepEqual(await journal(),[]);
    } else {
      await expect(status(p).getByRole('alert')).toBeVisible(opt);
      await expect(status(p)).toHaveAttribute('data-state','conflict',opt);
      assert.deepEqual(await journal(),rejected);
    }
    assert.deepEqual(await inventory(witness.page),before);
  } else {
    await expect.poll(journal,opt).toEqual([]);
    await expect(status(p)).toHaveCount(0,opt);
    if(extra)await expect(status(extra)).toHaveCount(0,opt);
    const committed=await inventory(witness.page);
    assert.deepEqual(committed.filter(e=>e.id!==note),baseline.filter(e=>e.id!==note));
    const saved=committed.find(e=>e.id===note);
    assert.equal(saved.version,initial(note).version+1);
    assert.equal(saved.updatedBy,me.accountId);
    assert.deepEqual(saved.payload,{...initial(note).payload,parentId:target,version:saved.version});
    const local=await replica();
    assert.equal(local.version,saved.version);
    assert.equal(local.payload.parentId,target);
    await verifyPlacement(p,true);
    if(extra)await verifyPlacement(extra,true);
    if(mode==='move'){
      log('move independent Viewer downloads and sees the result offline, read-only');
      await download(witness);await open(witness.page);await verifyPlacement(witness.page,true);
      await expect(witness.page.getByText(/Offline copy — read only/)).toBeVisible(opt);
      await expect(select(witness.page)).toHaveCount(0,opt);
    }
  }
  const codes={move:[200],'lost-ack':[200,200],stale:[409],downgrade:[]}[mode];
  await expect.poll(()=>outcomes.length,opt).toBe(codes.length);
  await close(session);
  await close(witness);
  assert.deepEqual(writes().map(w=>[w.method,w.route]),codes.map(()=>['POST','canvas/move']));
  assert.equal(attempts.length,codes.length);
  assert.deepEqual(outcomes.map(r=>r.code),codes);
  for(const a of attempts){
    assert.equal(a.body,queued.body);
    assert.equal(a.headers['x-expected-account-id'],me.accountId);
    assert.equal(a.headers['x-expected-subject-id'],me.id);
  }
  const receipts=[];
  for(const outcome of outcomes){
    const value=outcome.value;
    if(outcome.code!==200){assert.equal(value.error,'VERSION_CONFLICT');continue}
    assert.ok(value.receiptId);assert.equal(value.request_id,queued.requestId);
    assert.deepEqual(value.entities,[{id:note,version:initial(note).version+1,updatedBy:me.accountId,parent_id:target}]);
    receipts.push(value);
  }
  assert.deepEqual(receipts.map(r=>r.replayed),conflict?[]:mode==='lost-ack'?[false,true]:[false]);
  assert.equal(new Set(receipts.map(r=>r.receiptId)).size,conflict?0:1);
  assert.deepEqual(errors,[]);
  console.log('PASS',JSON.stringify({mode,tabs:extra?2:1,independent:conflict?'Owner':'Viewer',
    requestHash:createHash('sha256').update(queued.body).digest('hex').slice(0,12),
    attempts:attempts.length,codes,accepted:receipts.filter(r=>!r.replayed).length,
    replayed:receipts.filter(r=>r.replayed).length,final:mode==='stale'?'refreshed':mode==='downgrade'?'conflict':'synced'}));
}
try{
  for(const mode of process.argv.slice(2))await run(mode);
} catch(error) {
  console.error('stage',phase);
  if(lastPage&&!lastPage.isClosed())console.error('UI',(await lastPage.locator('body').innerText({timeout:2000}).catch(()=>'' )).slice(0,400));
  console.error(error.message.slice(-850),(error.stack??'').split('\n').filter(l=>l.includes('eval')).slice(-3));
  process.exitCode=1;
} finally {
  await Promise.all([...contexts].map(c=>c.close().catch(()=>{})));
}
TEST_113
RUN_FIXTURE
