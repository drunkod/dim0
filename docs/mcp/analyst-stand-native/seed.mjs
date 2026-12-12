/** Provision one isolated private board from newly authored native manifests.
 * Run with a stopped backend, never against a shared or existing store. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash,randomUUID } from 'node:crypto';
import { lstat,readFile,writeFile,readdir,realpath } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const root = await realpath(process.env.VLAD_ROOT);
assert.match(root,/\/dim0-vlad-native\.[A-Za-z0-9]+$/);
const server = resolve(process.env.VLAD_SERVER);
assert.equal(process.argv.length,2,'Only fresh, one-pass seeding is supported.');
const origin=process.env.PATCHBOARD_PRIVATE_ORIGIN;
assert.match(origin,/^http:\/\/localhost:\d+$/);
const port=Number(new URL(origin).port);
assert.ok(port>0&&port<=65535);
const board = process.env.DIM0_268_PORTABLE_BOARD_ID;
const sheet = process.env.DIM0_268_PORTABLE_SHEET_ID;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
assert.match(board,uuid);
assert.match(sheet,uuid);
assert.notEqual(board,sheet);
const store=join(root,'store');
for(const dir of [store,join(store,'jazz')]){
 const stat=await lstat(dir).catch(e=>{if(e.code!=='ENOENT')throw e;});
 assert.ok(!stat||stat.isDirectory()&&!stat.isSymbolicLink(),'Invalid isolated store path');
}
assert.equal(process.env.PATCHBOARD_PRIVATE_ROOT,store);
const load=name=>import(pathToFileURL(join(server,'src',name)).href);
const rq=createRequire(join(server,'package.json'));
const { createJazz,sqlite }=await import(pathToFileURL(rq.resolve('jazz-tools/backend')).href);
const { app }=await import(pathToFileURL(rq.resolve('@patchboard/jazz-schema')).href);
const permissions=rq('@patchboard/jazz-schema/private.permissions.json');
const { buildTypedCanvasPayload }=await load('canvas-note-create.ts');
const { buildCanvasLinkPayload }=await load('canvas-link-create.ts');
const { jazzCanvasStorageId }=await load('canvas-entity-service.ts');
const { assertAppletSource }=await load('canvas-applet-source.ts');
const owner=(await readFile(join(root,'owner'), 'utf8')).trim();
assert.match(owner,uuid);
const files=(await readdir(join(root,'manifests'))).filter(x=>/^vlad-native-\d\d.json$/.test(x)).sort();
for(const name of ['native-evidence.json','native-story-evidence.json']){
 assert.ok(!(await lstat(join(root,name)).catch(e=>{if(e.code!=='ENOENT')throw e;})), 'Already seeded: '+name);
}
const numbers=Array.from({length:24},(_,i)=>String(i+1).padStart(2,'0'));
assert.deepEqual(files,numbers.map(n=>'vlad-native-'+n+'.json'));
const stories=(await readdir(join(root,'user-stories'))).filter(f=>/^\d\d-[\w-]+\.md$/.test(f)).sort();
assert.deepEqual(stories.map(f=>f.slice(0,2)),numbers);
const variants=await Promise.all(files.map(async f=>JSON.parse(await readFile(join(root,'manifests',f),'utf8'))));
const node=(id,kind,title,text,x,y,parent,w,h)=>{
 const p=buildTypedCanvasPayload(board,{id,title,markdown:text,x,y,note_type:kind==='note'?'rectangle':kind,parent_id:parent});
 if(kind==='applet')assertAppletSource(text);
 if(w||h)p.properties.nodeSize={type:'size',size:{width:Math.max(p.minWidth||1,w||0),height:Math.max(p.minHeight||1,h||0)}};
 if(kind==='note'||kind==='folder') p.style={...p.style,fontFamily:'sans-serif',roundness:1,roughness:0};
 return p;
};
// Keep direction on the canvas and move captions to the native Sheet, away from intervening notes.
const graphLink=(from,to,parent,label)=>buildCanvasLinkPayload(board,{id:randomUUID(),source_id:from,target_id:to,parent_id:parent,label,path_style:'straight',target_arrowhead:'arrow-filled'});
const mainFolder=randomUUID(), hub=randomUUID();
const shared={ '@console':randomUUID(),'@receipt':sheet,'@run':randomUUID(),'@sources':randomUUID() };
const path=(key,parent=mainFolder)=>'/boards/'+board+(parent?'?root_id='+parent+'&center=':'?center=')+key;
const sheetURL=id=>origin+'/boards/'+board+'/sheets/'+id;
const hrefs=Object.fromEntries(Object.entries(shared).map(([k,id])=>[k,k==='@receipt'||k==='@sources'||k==='@run'?sheetURL(id):origin+path(id)]));
const label={ '@console':'Общий пульт','@receipt':'Подтверждённые прогоны · пять файлов','@run':'Запуск Python','@sources':'Происхождение данных' };
const catalogue=sheetURL(hub);
const home='[К каталогу]('+catalogue+')';
const guides=Object.keys(shared).map(k=>'['+label[k]+']('+hrefs[k]+')').join('\n\n');
const placeholder=/@(console|receipt|run|sources)\b/g;
const linkify=s=>String(s||'').replace(/\]\((@(?:console|receipt|run|sources))\)/g,(_,k)=>']('+hrefs[k]+')')
 .replace(/\(\s*(@(?:console|receipt|run|sources))\s*\)/g,(_,k)=>'(['+label[k]+']('+hrefs[k]+'))')
 .replace(placeholder,k=>'['+label[k]+']('+hrefs[k]+')');
const plan=[];
const add=(kind,payload)=>{plan.push({kind,payload});return payload.id};
add('node',node(mainFolder,'folder','00 · Общий стенд','',-450,-450,null,250,195));
const consoleSource=await readFile(join(root,'console.jsx'),'utf8');
add('node',node(shared['@console'],'applet','Общий пульт аналитика',consoleSource,15,-505,mainFolder,850,590));
add('node',node(sheet,'sheet','Квитанции прогона Python','# Portable Pipeline 0.1 — ещё не запускался\n\nВыполните Demo или Prepared через штатный интерпретатор доски.',930,-505,mainFolder,625,550));
add('node',node(shared['@run'],'sheet','Штатный запуск Python',
 '# Анализ XML и BSL\n\nОткройте чат доски. Напишите **Demo** или **Prepared**. Сверьте предложенную команду, затем нажмите **Allow once**.\n\nDemo и Prepared используют один синтетический пример, а не разные базы. Сначала прочтите два HTML, затем сверьте три JSON того же ID. Реальная база, исполнение BSL и внешняя отправка не используются.\n\n'+guides, -390,-505,mainFolder,365,520));
add('node',node(shared['@sources'],'sheet','Источники и пределы проверки',
 '# Источники\n\n1. Авторский сценарий Влада: приём на работу → подписант → печатная форма.\n2. [Dim0 #268](https://github.com/drunkod/dim0/issues/268): обычное разрешение запуска и синтетическая QA-доска.\n3. [Dim0 #270](https://github.com/drunkod/dim0/pull/270): идентификаторы запуска, контрольные суммы, закрытая выдача результатов.\n4. Реестр: нативная Sheet, закрытые канонические результаты.\n\nКод 1С не исполняется; макеты тестирования, выгрузки и передачи ничего не меняют в 1С.\n\n'+guides,-390,105,mainFolder,685,500));
const commonLinks=home+' · [Пять отчётов]('+hrefs['@receipt']+') · [Запуск Python]('+hrefs['@run']+') · [Источники]('+hrefs['@sources']+')';
add('node',node(randomUUID(),'sheet','Навигация · общий пульт','# Навигация · общий пульт\n\n'+commonLinks+'\n\nВ чате запускают Python. Здесь выбирают прогон для работы и подтверждают учебное решение. Местные упражнения на него не влияют.',360,130,mainFolder,540,390));
add('link',graphLink(shared['@run'],shared['@console'],mainFolder,''));
add('link',graphLink(shared['@console'],sheet,mainFolder,''));
add('link',graphLink(shared['@sources'],shared['@console'],mainFolder,''));
const index=[], items=[];
const version='native-ux-v2';
const baseCommit='9b9cd3667c7351b3d5942be32e23bb4bdf2f36da';
for(const [i,m] of variants.entries()){
 assert.equal(m.id,numbers[i]);
 const ids=new Map(m.nodes.map(n=>[n.key,randomUUID()]));
 assert.equal(ids.size,m.nodes.length);
 const rootNode=m.nodes.find(n=>n.kind==='folder'&&!n.parent);
 const fid=rootNode?ids.get(rootNode.key):randomUUID();
 const num=Number(m.id)-1;
 const title=(m.title||m.name).replace(/^\d\d · /,'');
 add('node',node(fid,'folder',m.id+' · '+title,'',-450+(num%4)*285,-195+Math.floor(num/4)*205,null,250,155));
 let example=null;
 const nav=randomUUID();
 const sublinks=[];
 for(const n of m.nodes){
  if(n===rootNode)continue;
  const id=ids.get(n.key), parent=n.parent?ids.get(n.parent):fid;
  assert.ok(parent,n.key+': unknown parent '+n.parent);
  const type=n.kind||n.type;
  const sharedTargets=(m.links||[]).flatMap(l=>l.from===n.key&&shared[l.to]?[l.to]:l.to===n.key&&shared[l.from]?[l.from]:[]);
  if(m.id==='24'&&n.key==='delivery')sharedTargets.push('@console');
  let content=type==='applet'?n.source:linkify(n.text||n.markdown||'');
  if(type==='sheet'||type==='note'){
   for(const k of new Set(sharedTargets))if(!content.includes(hrefs[k]))content+='\n\n['+label[k]+']('+hrefs[k]+')';
   assert.ok(!new RegExp(placeholder.source).test(content),'Unresolved shared placeholder: '+n.key);
  }
  add('node',node(id,type,n.title,content,n.x??0,n.y??0,parent,n.w,n.h));
  if(!example&&type==='applet'&&parent===fid)example=id;
 }
 for(const l of m.links||[]){
  const from=ids.get(l.from),to=ids.get(l.to);
  if(!from||!to){
   assert.ok((from||shared[l.from])&&(to||shared[l.to]),'Unknown link in '+m.id);
   sublinks.push(l);continue;
  }
  const parentOf=k=>{const n=m.nodes.find(n=>n.key===k);return n===rootNode?null:n.parent?ids.get(n.parent):fid};
  const a=parentOf(l.from),b=parentOf(l.to);
  if(a!==b){sublinks.push(l);continue;}
  add('link',graphLink(from,to,a,''));
 }
 const sourceNames=Object.fromEntries(m.nodes.map(n=>[n.key,n.title]));
 const target=k=>{
  if(shared[k])return '['+label[k]+']('+hrefs[k]+')';
  const n=m.nodes.find(n=>n.key===k), id=ids.get(k);
  assert.ok(n&&id,k);
  const href=n.kind==='sheet'?sheetURL(id):origin+path(id,n===rootNode?null:n.parent?ids.get(n.parent):fid);
  return '['+sourceNames[k]+']('+href+')';
 };
 const viewPath=path(example,fid), view=origin+viewPath, storyId=randomUUID(), story=sheetURL(storyId);
 const local=m.nodes.find(n=>n.kind==='sheet');
 const localLink=local?' · ['+(m.id==='02'?'Заполнить лист аналитика':local.title)+']('+sheetURL(ids.get(local.key))+')':'';
 const go='[Открыть вид '+m.id+']('+view+')';
 const menu=home+' · [Читать историю '+m.id+']('+story+') · '+go+' · ['+(m.id==='02'?'Сверить ID в квитанциях':m.id==='04'?'Подтверждённые прогоны · пять файлов':'Пять отчётов')+']('+hrefs['@receipt']+') · [Общий пульт]('+hrefs['@console']+') · [Запуск Python]('+hrefs['@run']+')'+localLink;
 const navMarkdown='# Навигация · '+m.id+' · '+title+'\n\n'+menu+'\n\n'+linkify(m.description)+'\n\n'
  +'## Связи на холсте\n\n'+(m.links||[]).map(l=>'- '+target(l.from)+' → '+target(l.to)+(l.label?' · '+l.label:'')).join('\n');
 const xMin=Math.min(0,...m.nodes.filter(n=>n!==rootNode).map(n=>n.x??0));
 const yMin=Math.min(0,...m.nodes.filter(n=>n!==rootNode).map(n=>n.y??0));
 add('node',node(nav,'sheet','Показать общий стенд',navMarkdown,xMin-520,yMin,fid,460,470));
 assert.ok(example,'A top-level Applet is required for '+m.id);
 add('link',graphLink(nav,example,fid,''));

 const source=await readFile(join(root,'user-stories',stories[i]),'utf8');
 assert.ok(source.includes('Как аналитик 1С'),'Missing analyst story '+stories[i]);
 assert.ok(!/(?:libfile_|https?:\/\/chatgpt\.com\/|@gmail\.com|\/Users\/)/i.test(source),'Private metadata in story '+stories[i]);
 const body=menu+'\n\n'+source.trimEnd()+'\n\n---\n\n[Открыть нативный шаблон '+m.id+']('+view+')\n\n'
  +'Кандидат `'+version+'` на базе `'+baseCommit.slice(0,8)+'`. История и учебные действия не выполняют 1С.\n';
 const siblings=plan.filter(x=>x.kind==='node'&&x.payload.parentId===fid).map(x=>box(x.payload));
 const right=Math.max(0,...siblings.map(x=>x.x+x.w));
 add('node',node(storyId,'sheet','История '+m.id+' · '+title,body,right+95,yMin,fid,520,560));
 const link=add('link',graphLink(storyId,example,fid,''));
 index.push({variant:m.id,title,folder:fid,focus:example,view:viewPath,nodes:Object.fromEntries(ids),story:storyId,storyLink:link,navigator:nav});
 items.push({id:m.id,title,folder:fid,applet:example,note:storyId,link,
  storySHA256:hash(source),sheetSHA256:hash(body),view,story});
}
const quick=(number,text)=>'['+text+']('+items[Number(number)-1].view+')';
const catalogueMarkdown='# Стенд аналитика 1С · 24 представления\n\n'
 +quick('07','Я здесь впервые · 07')+' · '+quick('05','Найти файл · 05')+' · '+quick('19','Проверить подписанта · 19')+'\n\n'
 +'**Есть результат?** Откройте подтверждённые прогоны. Сверьте ID и режим, два HTML-отчёта и три JSON одного прогона.\n\n'
 +'**Нет результата?** «Запуск Python» открывает инструкцию для чата. Demo и Prepared используют один синтетический пример. Каждая команда требует отдельного подтверждения Allow once.\n\n'
 +'**Общий пульт** привязывает квитанцию и сохраняет учебное решение. Местные упражнения независимы от него.\n\n'
 +'Реальный анализ XML/BSL отделён от имитации работы с 1С. Сценарий: приём на работу → подписант → печатная форма.\n\n'
 +guides+'\n\n## Сценарии 01–24 · история и вид\n\n'
 +items.map(v=>'- '+v.id+' · '+v.title+': [Читать историю '+v.id+']('+v.story+') · [Открыть вид '+v.id+']('+v.view+')').join('\n')+'\n';
add('node',node(hub,'sheet','Начать здесь',catalogueMarkdown,-450,-995,null,670,480));
function hash(s){return createHash('sha256').update(s).digest('hex');}
function box(p){
 const {x,y}=p.properties.nodePosition.position;
 const {width:w,height:h}=p.properties.nodeSize.size;
 assert.ok([x,y,w,h].every(Number.isFinite)&&w>0&&h>0);
 return {x,y,w,h};
}
const overlaps=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
function groups(rows){
 const grouped=new Map();
 for(const {kind,payload:p} of rows){
  if(kind!=='node')continue;
  if(!grouped.has(p.parentId))grouped.set(p.parentId,[]);
  grouped.get(p.parentId).push(p);
 }
 return grouped;
}
function assertNoOverlap(rows){
 for(const siblings of groups(rows).values()){
  siblings.forEach((p,i)=>siblings.slice(0,i).forEach(q=>assert.ok(!overlaps(box(p),box(q)),
   'Overlapping siblings: '+p.label.markdown+' / '+q.label.markdown)));
 }
}
// Preserve authored placements unless they intersect a previously retained box.
// Keep every non-conflicting anchor before moving any item. Use nearest legal
// edge-aligned position with a visible gap for the remainder.
let moved=0, baselineIntersections=0;
for(const siblings of groups(plan).values()){
 const kept=[], displaced=[];
 siblings.forEach((p,i)=>{
  const rect=box(p);
  baselineIntersections+=siblings.slice(0,i).filter(q=>overlaps(rect,box(q))).length;
  if(kept.some(q=>overlaps(rect,q)))displaced.push(p);else kept.push(rect);
 });
 for(const p of displaced){
  const rect=box(p), gap=24;
  const xs=new Set([rect.x]), ys=new Set([rect.y]);
  for(const q of kept){
   xs.add(q.x-rect.w-gap); xs.add(q.x+q.w+gap);
   ys.add(q.y-rect.h-gap); ys.add(q.y+q.h+gap);
  }
  let best,score=Infinity;
  for(const x of xs)for(const y of ys){
   const distance=(x-rect.x)**2+(y-rect.y)**2;
   const candidate={...rect,x,y};
   if(distance<score&&!kept.some(q=>overlaps(candidate,q))){
    best=candidate; score=distance;
   }
  }
  assert.ok(best,'Could not position '+p.label.markdown);
  p.properties.nodePosition.position={x:best.x,y:best.y};
  kept.push(best);moved++;
 }
}
assertNoOverlap(plan);
assert.equal(new Set(plan.map(r=>r.payload.id)).size,plan.length,'Entity ID collision');

process.env.JAZZ_APP_DIR=resolve(server,'../../packages/jazz-schema');
const dbServer=await createJazz({app,permissions,store:sqlite({path:join(store,'jazz')}),authenticate:()=>null}).ready();
const db=dbServer.db;
try{
 assert.equal((await db.all(app.boards.where({}))).length,0,'Not a fresh store; existing boards are untouched.');
 const outcome=await db.serializableTransaction(tx=>{
   tx.insert(app.boards,{title:'DIM0 · Стенд аналитика — 24 представления (кандидат)',ownerId:owner,visibility:'private'},{id:board});
   for(const {kind,payload} of plan)
     tx.insert(app.canvasEntities,{boardId:board,kind,payload,version:1,updatedBy:owner},{id:jazzCanvasStorageId(payload.id)});
 });
 await outcome.wait({timeoutMs:20000});
 const [saved]=await db.all(app.boards.where({id:board}));
 assert.equal(saved.ownerId,owner);
 assert.equal(saved.visibility,'private');
 const check=await db.all(app.canvasEntities.where({boardId:board}));
 assert.equal(check.length,plan.length);
 const byId=new Map(check.map(row=>[row.id,row]));
 for(const {kind,payload} of plan){
   const row=byId.get(jazzCanvasStorageId(payload.id));
   assert.ok(row);
   assert.equal(row.kind,kind);
   assert.equal(row.payload.parentId,payload.parentId);
   if(kind==='link'){
    assert.equal(row.payload.source,payload.source);
    assert.equal(row.payload.target,payload.target);
    assert.equal(row.payload.label?.markdown,payload.label?.markdown);
   }else{
    assert.equal(row.payload.style.type,payload.style.type);
    assert.equal(row.payload.content.markdown,payload.content.markdown);
    assert.deepEqual(box(row.payload),box(payload));
   }
 }
 assertNoOverlap(check);
 const evidence={board,private:true,initialReceipt:plan.find(p=>p.payload.id===sheet).payload.content.markdown,mainFolder,sheet,console:shared['@console'],nativeEntities:check.length,nodes:check.filter(x=>x.kind==='node').length,links:check.filter(x=>x.kind==='link').length,index,shared,catalogue,layout:{baselineIntersections,moved,remaining:0}};
 const storyEvidence={board,version,baseCommit,storyNotes:items.length,links:items.length,catalogue,items};
 await writeFile(join(root,'native-evidence.json'),JSON.stringify(evidence,null,2),{mode:0o600,flag:'wx'});
 await writeFile(join(root,'native-story-evidence.json'),JSON.stringify(storyEvidence,null,2),{mode:0o600,flag:'wx'});
 console.log('NATIVE_BOARD_MATERIALIZED',JSON.stringify({board,catalogue,nodes:evidence.nodes,links:evidence.links,stories:items.length,layout:evidence.layout}));
}finally{await dbServer.close();}
