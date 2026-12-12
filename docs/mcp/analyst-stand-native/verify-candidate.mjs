/** Read actual native entities and exercise all catalogue destinations in installed Helium. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {feedViews,targets,validateFeed,hydrate} from './projection-core.ts';
const root=process.env.VLAD_ROOT,o=process.env.PATCHBOARD_PRIVATE_ORIGIN,board=process.env.DIM0_268_PORTABLE_BOARD_ID;
assert.match(root,/\/dim0-vlad-native\.[a-z0-9]+$/i);assert.match(o,/^http:\/\/localhost:\d+$/);
const read=name=>readFile(join(root,name),'utf8'), json=async name=>JSON.parse(await read(name));
const hash=body=>createHash('sha256').update(body).digest('hex');
const e=await json('native-story-evidence.json'),n=await json('native-evidence.json');
assert.equal(e.board,board);assert.equal(e.items.length,24);
assert.equal(new Set(e.items.flatMap(v=>[v.note,v.folder,v.applet,v.link])).size,96);
assert.equal(e.catalogue,n.catalogue);assert.equal(n.layout.remaining,0);
const {chromium,expect}=createRequire(join(process.env.VLAD_REPO,'webui','package.json'))('@playwright/test');
const browser=await chromium.launch({executablePath:'/Applications/Helium.app/Contents/MacOS/Helium',headless:true,
 args:['--no-first-run','--disable-background-networking','--no-proxy-server','--host-resolver-rules=MAP localhost 127.0.0.1']});
try{
 const c=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',storageState:join(root,'isolated-auth.json')});
 await c.route('**/*',r=>new URL(r.request().url()).origin===o&&r.request().method()==='GET'?r.continue():r.abort());
 const api=async id=>{
   const z=await c.request.get(o+'/patchboard-private/api/canvas/entity?board_id='+board+'&entity_id='+id);
   assert.equal(z.status(),200,id);const v=await z.json();assert.equal(v.payload.graphUid,board);return v;
 };
 const navigate=async url=>{
   assert.equal(new URL(url).origin,o);const t=await c.newPage();
   try{await t.goto(url,{waitUntil:'domcontentloaded',timeout:30000});}
   catch(err){if(!String(err).includes('ERR_ABORTED')||!t.url().includes('/boards/'+board))throw err;}
   return t;
 };
 const ix=await navigate(e.catalogue), timeout={timeout:25000};
 await expect(ix.locator('body')).toContainText('Сценарии 01–24',timeout);
 const refs=await ix.locator('a[href]').evaluateAll(xs=>xs.map(x=>x.href));
 for(const x of e.items)assert.ok(refs.includes(x.story)&&refs.includes(x.view));
 await ix.close();console.log('HELIUM_CATALOGUE_48_NATIVE_LINKS');
 const runs=await json('native-runs.json');
 const shared=(await api(n.console)).payload.content.markdown;
 const source=await read('console.jsx');
 const pos=source.indexOf('"receipts":[]')+'"receipts":'.length;
 const rows=JSON.parse(shared.slice(pos,shared.length-(source.length-pos-2)));
 validateFeed(rows);assert.equal(rows.length,2);
 const sheet=(await api(n.sheet)).payload.content.markdown;
 for(const row of rows){
   const run=runs.find(r=>r.run_id===row.id&&r.mode.toLowerCase()===row.mode);
   assert.equal(run.reports.length,5);assert.ok(sheet.includes(row.id));
   for(const a of row.artifacts){
     const f=run.reports.find(x=>x.name===a.fileName);
     assert.equal(a.bytes,f.bytes);assert.ok(sheet.includes(f.url)&&sheet.includes(f.sha256));
     assert.equal(new URL(f.url).origin,o);
     const z=await c.request.get(f.url);assert.equal(z.status(),200);const body=await z.body();
     assert.equal(body.length,a.bytes);assert.equal(hash(body),f.sha256);
   }
 }
 assert.equal(hydrate(source,source,rows),shared);
 const views=targets(n,board,n.sheet,n.console);
 for(const view of views){
   const m=await json('manifests/vlad-native-'+view.variant+'.json');
   const tpl=m.nodes.find(n=>n.kind==='applet').source;
   assert.equal(hydrate(tpl,tpl,rows),(await api(view.focus)).payload.content.markdown,view.variant);
 }
 console.log('CANONICAL_10_FILES_HASHED_13_SURFACES_AGREE');
 const checked=[],extra=[],srcNames=await readdir(join(root,'user-stories'));
 for(const item of e.items){
   const v=n.index.find(x=>x.variant===item.id);
   assert.equal(v.focus,item.applet);assert.equal(v.folder,item.folder);
   const [s,a,l,f]=await Promise.all([item.note,item.applet,item.link,item.folder].map(api));
   assert.equal(s.payload.style.type,'sheet');assert.equal(a.payload.style.type,'applet');assert.equal(f.payload.style.type,'folder');
   for(const x of [s,a,l])assert.equal(x.payload.parentId,item.folder);
   assert.equal(l.kind,'link');assert.equal(l.payload.source,item.note);assert.equal(l.payload.target,item.applet);
   const doc=await read('user-stories/'+srcNames.find(x=>x.startsWith(item.id+'-')));
   assert.equal(hash(doc),item.storySHA256);assert.equal(hash(s.payload.content.markdown),item.sheetSHA256);
   assert.ok(s.payload.content.markdown.includes('\n\n'+doc.trimEnd()+'\n\n---\n\n'));
   const first=s.payload.content.markdown.split('\n\n')[0];
   assert.ok(first.includes(e.catalogue)&&first.includes(item.view)&&first.includes(item.story));
   const story=await navigate(item.story);
   await expect(story.locator('body')).toContainText('Как аналитик 1С',timeout);
   await expect(story.getByRole('link',{name:'Открыть нативный шаблон '+item.id})).toHaveAttribute('href',item.view,timeout);
   await story.close();const t=await navigate(item.view);
   const applet=t.locator('[data-node-id="'+item.applet+'"] .applet-root');
   await expect(applet).toBeVisible(timeout);await expect(applet).toBeInViewport(timeout);
   const guide=t.locator('dialog.analyst-focus nav');
   await expect(guide.getByRole('link',{name:'К каталогу'})).toHaveAttribute('href',e.catalogue,timeout);
   await expect(guide.getByRole('link',{name:'Читать историю '+item.id})).toHaveAttribute('href',item.story,timeout);
   assert.ok((await guide.locator('a').evaluateAll(as=>as.map(a=>a.href))).includes(o+'/boards/'+board+'/sheets/'+n.sheet));
   await t.close(); checked.push(item.id);console.log('NATIVE_PAIR_VERIFIED',item.id);
   const formerlyCovered={ '06':'delivery','09':'block' }[item.id];
   if(formerlyCovered){
      const id=v.nodes[formerlyCovered], u=new URL(item.view);u.searchParams.set('center',id);
      const note=await navigate(u.href);
      await expect(note.locator('[data-canvas-host]').first()).toBeVisible(timeout);
      await note.waitForTimeout(1200);
      const area=await api(id);assert.equal(area.payload.parentId,item.folder);
      await note.screenshot({path:join(root,'covered-'+item.id+'.jpg'),quality:83});
      extra.push({id:item.id,key:formerlyCovered,visualReview:'check saved native canvas screenshot'});
      await note.close();console.log('FORMERLY_COVERED_NOTE_CAPTURED',item.id);
   }
 }
 const result={board,catalogue:e.catalogue,version:browser.version(),links:48,checked,extra,feedViews,projectionCount:13,verifiedArtifacts:10,
    runs:runs.map(r=>({mode:r.mode,id:r.run_id,reports:r.reports.map(({name,bytes,sha256})=>({name,bytes,sha256}))})),layout:n.layout};
 await writeFile(join(root,'candidate-verification.json'),JSON.stringify(result,null,2),{mode:0o600});
 console.log('ALL_PAIRS_PASS',browser.version(),checked.length);
}finally{await browser.close()}
