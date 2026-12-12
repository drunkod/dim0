/** Provision one isolated private board from newly authored native manifests.
 * Run with a stopped backend, never against a shared or existing store. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { readFile,writeFile,readdir,realpath } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const root = await realpath(process.env.VLAD_ROOT);
assert.match(root,/\/dim0-vlad-native\.[A-Za-z0-9]+$/);
const server = resolve(process.env.VLAD_SERVER);
const append=process.argv.includes('--append');
const board = process.env.DIM0_268_PORTABLE_BOARD_ID;
const sheet = process.env.DIM0_268_PORTABLE_SHEET_ID;
const store=join(root,'store');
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
assert.match(owner,/^[a-f0-9-]{36}$/i);
const files=(await readdir(join(root,'manifests'))).filter(x=>/^vlad-native-\d\d.json$/.test(x)).sort();
assert.ok(files.length>0&&files.length<=24);
const variants=await Promise.all(files.map(async f=>JSON.parse(await readFile(join(root,'manifests',f),'utf8'))));
process.env.JAZZ_APP_DIR=resolve(server,'../../packages/jazz-schema');
const dbServer=await createJazz({app,permissions,store:sqlite({path:join(store,'jazz')}),authenticate:()=>null}).ready();
const db=dbServer.db;
const node=(id,kind,title,text,x,y,parent,w,h)=>{
 const p=buildTypedCanvasPayload(board,{id,title,markdown:text,x,y,note_type:kind==='note'?'rectangle':kind,parent_id:parent});
 if(kind==='applet')assertAppletSource(text);
 if(w||h)p.properties.nodeSize={type:'size',size:{width:Math.max(p.minWidth||1,w||0),height:Math.max(p.minHeight||1,h||0)}};
 if(kind==='note'||kind==='folder') p.style={...p.style,fontFamily:'sans-serif',roundness:1,roughness:0};
 return p;
};
const graphLink=(from,to,parent,label)=>buildCanvasLinkPayload(board,{id:randomUUID(),source_id:from,target_id:to,parent_id:parent,label,path_style:'straight',target_arrowhead:'arrow-filled'});
const prior=append?JSON.parse(await readFile(join(root,'native-evidence.json'),'utf8')):null;
if(prior){assert.equal(prior.board,board);assert.equal(prior.sheet,sheet);assert.equal(prior.private,true);}
const priorRows=prior?await db.all(app.canvasEntities.where({boardId:board})):[];
const find=(title)=>{const row=priorRows.find(r=>r.kind==='node'&&r.payload.parentId===prior?.mainFolder&&r.payload.label.markdown===title);assert.ok(row,title);return row.payload.id};
const mainFolder=prior?.mainFolder||randomUUID(), shared={ '@console':prior?.console||randomUUID(),'@receipt':sheet,'@run':prior?find('Штатный запуск Python'):randomUUID(),'@sources':prior?find('Источники и пределы проверки'):randomUUID() };
const path=(key,parent=mainFolder)=>'/boards/'+board+(parent?'?root_id='+parent+'&center=':'?center=')+key;
const hrefs=Object.fromEntries(Object.entries(shared).map(([k,id])=>[k,path(id)]));
const linkify=s=>String(s||'').replace(/\]\((@(?:console|receipt|run|sources))\)/g,(_,k)=>']('+hrefs[k]+')');
const label={ '@console':'Общий пульт сценария','@receipt':'Подтверждённые прогоны — Sheet','@run':'Запуск Python','@sources':'Происхождение данных' };
const guides=Object.keys(shared).map(k=>'['+label[k]+']('+hrefs[k]+')').join('\n\n');
const plan=[];
const add=(kind,payload)=>{plan.push({kind,payload});return payload.id};
if(!prior){
add('node',node(mainFolder,'folder','00 · Общий стенд','',-450,-450,null,250,195));
const hub=randomUUID();
add('node',node(hub,'sheet','Начать здесь','# Стенд аналитика 1С · 12 представлений\n\nРеальный анализ XML/BSL отделён от имитации работы с 1С. Сценарий: приём на работу → подписант → печатная форма.\n\n'+guides, -450,-995,null,670,480));
const consoleSource=await readFile(join(root,'console.jsx'),'utf8');
add('node',node(shared['@console'],'applet','Общий пульт аналитика',consoleSource,15,-505,mainFolder,850,590));
add('node',node(sheet,'sheet','Квитанции прогона Python','# Portable Pipeline 0.1 — ещё не запускался\n\nВыполните Demo или Prepared через штатный интерпретатор доски.',930,-505,mainFolder,625,550));
add('node',node(shared['@run'],'note','Штатный запуск Python',
 '# Анализ XML и BSL\n\nОткройте чат доски. Напишите **Demo** или **Prepared**. Сверьте предложенную команду, затем нажмите **Allow once**.\n\nPrepared — специально подготовленные синтетические файлы. Реальная база, исполнение BSL и внешняя отправка не используются.\n\n'+guides, -390,-505,mainFolder,365,520));
add('node',node(shared['@sources'],'sheet','Источники и пределы проверки',
 '# Источники\n\n1. Авторский сценарий Влада: приём на работу → подписант → печатная форма.\n2. [Dim0 #268](https://github.com/drunkod/dim0/issues/268): обычное разрешение запуска и синтетическая QA-доска.\n3. [Dim0 #270](https://github.com/drunkod/dim0/pull/270): идентификаторы запуска, контрольные суммы, закрытая выдача результатов.\n4. Реестр: нативная Sheet, закрытые канонические результаты.\n\nКод 1С не исполняется; макеты тестирования, выгрузки и передачи ничего не меняют в 1С.\n\n'+guides,-390,105,mainFolder,685,500));
add('link',graphLink(shared['@run'],shared['@console'],mainFolder,'Demo / Prepared'));
add('link',graphLink(shared['@console'],sheet,mainFolder,'Сверка прогона'));
add('link',graphLink(shared['@sources'],shared['@console'],mainFolder,'Происхождение'));
}
const index=[];
for(const m of variants){
 if(prior?.index.some(e=>e.variant===m.id))continue;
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
  const content=type==='applet'?n.source:linkify(n.text||n.markdown||'');
  add('node',node(id,type,n.title,content,n.x??0,n.y??0,parent,n.w,n.h));
  if(!example&&type==='applet'&&parent===fid)example=id;
 }
 for(const l of m.links||[]){
  const from=ids.get(l.from),to=ids.get(l.to);
  if(!from||!to){assert.ok(shared[l.from]||shared[l.to],'Unknown link in '+m.id);sublinks.push(l);continue;}
  const parentOf=k=>{const n=m.nodes.find(n=>n.key===k);return n===rootNode?null:n.parent?ids.get(n.parent):fid};
  const a=parentOf(l.from),b=parentOf(l.to);
  if(a!==b){sublinks.push(l);continue;}
  add('link',graphLink(from,to,a,l.label||''));
 }
 const sourceNames=Object.fromEntries(m.nodes.map(n=>[n.key,n.title]));
 const navMarkdown='# '+m.id+' · '+title+'\n\n'+(m.description||'')+'\n\n'+guides+'\n\n'+sublinks.map(l=>'- '+(sourceNames[l.from]||label[l.from]||l.from)+' → '+(hrefs[l.to]?'['+(label[l.to]||l.to)+']('+hrefs[l.to]+')':sourceNames[l.to]||l.to)+(l.label?' · '+l.label:'')).join('\n');
 const xMin=Math.min(0,...m.nodes.filter(n=>n!==rootNode).map(n=>n.x??0));
 const yMin=Math.min(0,...m.nodes.filter(n=>n!==rootNode).map(n=>n.y??0));
 add('node',node(nav,'sheet','Показать общий стенд',navMarkdown,xMin-520,yMin,fid,460,470));
 if(example) add('link',graphLink(nav,example,fid,'Пульт этого представления'));
 index.push({variant:m.id,title,folder:fid,focus:example||nav,view:path(example||nav,fid)});
}
try{
 const boards=await db.all(app.boards.where({id:board}));
 if(prior){
  assert.equal(boards.length,1);
  assert.equal(boards[0].ownerId,owner);
  assert.equal(boards[0].visibility,'private');
  assert.ok(index.every(v=>Number(v.variant)>12));
 }else assert.equal(boards.length,0,'Board exists: do not overwrite or change another board.');
 const catalogue=priorRows.find(x=>x.kind==='node' && x.payload.style.type==='sheet' && x.payload.label.markdown==='Начать здесь');
 const expandedCount=(prior?.index.length||0)+index.length;
 const outcome=await db.serializableTransaction(tx=>{
   if(prior){
    tx.update(app.boards,board,{title:'DIM0 · Стенд Влада — '+expandedCount+' представлений'});
    if(catalogue)tx.update(app.canvasEntities,catalogue.id,{version:catalogue.version+1,updatedBy:owner,payload:{...catalogue.payload,content:{markdown:catalogue.payload.content.markdown.replace(/Стенд аналитика 1С · \d+ представлений/,'Стенд аналитика 1С · '+expandedCount+' представлений')}}});
   }else tx.insert(app.boards,{title:'DIM0 · Стенд Влада — '+expandedCount+' представлений',ownerId:owner,visibility:'private'},{id:board});
   for(const {kind,payload} of plan)
     tx.insert(app.canvasEntities,{boardId:board,kind,payload,version:1,updatedBy:owner},{id:jazzCanvasStorageId(payload.id)});
 });
 await outcome.wait({timeoutMs:20000});
 const check=await db.all(app.canvasEntities.where({boardId:board}));
 assert.equal(check.length,priorRows.length+plan.length);
 for(const {kind,payload} of plan){
   const row=check.find(x=>x.id===jazzCanvasStorageId(payload.id));
   assert.ok(row);
   assert.equal(row.kind,kind);
   assert.equal(row.payload.parentId,payload.parentId);
   if(kind==='link'){assert.equal(row.payload.source,payload.source);assert.equal(row.payload.target,payload.target);}
   else assert.equal(row.payload.style.type,payload.style.type);
 }
 if(prior)for(const row of priorRows.filter(x=>x!==catalogue)){const read=check.find(x=>x.id===row.id);assert.ok(read);assert.equal(read.version,row.version);}
 const evidence={board,private:true,mainFolder,sheet,console:shared['@console'],nativeEntities:check.length,nodes:check.filter(x=>x.kind==='node').length,links:check.filter(x=>x.kind==='link').length,index:[...(prior?.index||[]),...index]};
 await writeFile(join(root,'native-evidence.json'),JSON.stringify(evidence,null,2),{mode:0o600});
 console.log('NATIVE_BOARD_MATERIALIZED',JSON.stringify(evidence));
}finally{await dbServer.close();}
