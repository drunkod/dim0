/** Helium regressions for persisted analyst drafts. Requires a fresh synthetic candidate and two canonical runs. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const root=process.env.VLAD_ROOT, origin=process.env.PATCHBOARD_PRIVATE_ORIGIN;
assert.match(root||'',/\/dim0-vlad-native\.[a-z0-9]+$/i);
assert.equal(resolve(root),root);
assert.match(origin||'',/^http:\/\/localhost:\d+$/);
assert.ok(!['http://localhost:61191','http://localhost:61075','http://localhost:61065'].includes(origin),'Do not exercise reference or working boards');
const get=async name=>JSON.parse(await readFile(join(root,name),'utf8'));
const [evidence,runs]=await Promise.all([get('native-evidence.json'),get('native-runs.json')]);
const board=evidence.board;
assert.match(board,/^[0-9a-f-]{36}$/i);
assert.equal(board,process.env.DIM0_268_PORTABLE_BOARD_ID);
const kit=await get('native-story-evidence.json');
assert.equal(kit.board,board);assert.equal(kit.version,'native-ux-v2');
assert.equal(evidence.private,true);
assert.equal(runs.length,2);
const A=runs.find(r=>r.mode==='Demo')?.run_id, B=runs.find(r=>r.mode==='Prepared')?.run_id;
assert.match(A,/^[0-9a-f-]{36}$/i);assert.match(B,/^[0-9a-f-]{36}$/i);assert.notEqual(A,B);
const five=['impact.json','impact-report.html','impact-details.json','bsl-analysis.json','bsl-analysis.html'].sort();
for(const run of runs){
 assert.equal(run.reports.length,5);
 assert.deepEqual(run.reports.map(r=>r.file_name??r.fileName??r.name??r.artifact_name).sort(),five);
}
const opts={timeout:20000};
const fact='В учебном отчёте найдено обращение к полю';
const criterion='Проверить дату назначения подписанта в тестовой базе';
const reason='В отчёте указан другой объект';
const hypothesis='Правило на дату документа пока не доказано';
const reason21a='Шаг 1: открывается другой документ';
const reason21b='Шаг 3: не та подпись';

const cases={
 '06':async q=>{
  await q.click('Зафиксировать запрос');
  await q.click('Подготовить макет выгрузки');
  await q.select('#v06-run',A);
  await q.click('Указать привязанный прогон для макета');
  await q.click('Согласовать в макете');
  await q.click('Собрать пакет в макете');
  await q.click('Проверить печать в макете');
  await q.click('Передать результат в макете',true);
  const a={attachedRun:A,decision:'approved',packaged:true,tested:true,delivered:true};
  await q.saved(a);await q.reload();
  await q.click(/^03 · Согласование/);
  await q.fill('#v06-receipt',A+' ');
  await q.saved({...a,typedRun:A+' '});
  await q.fill('#v06-receipt',A.slice(0,-1));
  await q.saved({...a,typedRun:A.slice(0,-1)});await q.reload();
  await q.value('#v06-receipt',A.slice(0,-1));
  await q.text('Квитанция не найдена');
  await q.click('Продолжить с текущим прогоном');
  await q.saved({...a,typedRun:A});
  await q.select('#v06-run',B);
  await q.click('Указать привязанный прогон для макета');
  await q.saved({...a,replaceRun:B});
  await q.click('Заменить прогон и начать заново');
  await q.saved({attachedRun:B,decision:'pending',packaged:false,tested:false,delivered:false});
 },
 '08':async q=>{
  await q.select('#v08-verified',A);
  await q.click('Привязать квитанцию к проверке');
  await q.click('Подготовить макет выгрузки');
  await q.select('#v08-report','BSL · 1');
  await q.fill('#v08-finding',fact);await q.fill('#v08-criterion',criterion);
  await q.click('Отправить макет заявки');
  await q.fill('#v08-reason',reason);await q.click('Вернуть на доработку',true);
  const a={receipt:A,decision:'rejected',finding:fact,criterion,evidence:'BSL · 1',reason};
  await q.saved(a);
  await q.fill('#v08-receipt',A+' ');await q.saved({...a,draftReceipt:A+' '});
  await q.fill('#v08-receipt',A.slice(0,-1));await q.saved({...a,draftReceipt:A.slice(0,-1)});
  await q.reload();await q.value('#v08-receipt',A.slice(0,-1));
  await q.blocked('Отправить макет заявки');
  await q.click('Вернуться к текущей квитанции');
  await q.value('#v08-finding',fact);await q.value('#v08-criterion',criterion);
  await q.saved({...a,draftReceipt:A});
  await q.select('#v08-mode','prepared');await q.select('#v08-verified',B);
  await q.saved(a);
  await q.click('Заменить прогон и начать с нового вывода');
  await q.saved({receipt:B,boundMode:'prepared',decision:'pending',finding:'',criterion:'',reason:'',refusals:[{id:A,reason}]});
 },
 '12':async q=>{
  await q.click('Подготовить макет выгрузки');
  await q.fill('#n12-receipt',A);await q.check('#n12-five');
  await q.click('Привязать квитанцию в тетради');
  await q.fill('#n12-finding',fact);
  await q.click('Подготовить вывод к согласованию');await q.click('Согласовать');
  await q.click('Собрать учебный пакет');await q.click('Имитировать проверку печати');await q.click('Зафиксировать учебную передачу',true);
  const a={receipt:A,boundMode:'demo',finding:fact,decision:'approved',packed:true,printed:true,delivered:true};
  await q.saved(a);
  await q.fill('#n12-receipt',A+' ');await q.saved({...a,draftReceipt:A+' '});
  await q.fill('#n12-receipt',A.slice(0,-1));await q.saved({...a,draftReceipt:A.slice(0,-1)});
  await q.reload();await q.value('#n12-receipt',A.slice(0,-1));
  await q.click('Отмена замены');await q.value('#n12-finding',fact);
  await q.text('Учебная передача записана');
  await q.saved({...a,draftReceipt:A});
  await q.fill('#n12-receipt',B);await q.select('#n12-mode','prepared');
  await q.blocked('Подтвердить замену прогона');
  await q.check('#n12-five');await q.click('Подтвердить замену прогона');
  await q.saved({receipt:B,boundMode:'prepared',decision:'draft',finding:'',packed:false,printed:false,delivered:false});
 },
 '16':async q=>{
  await q.select('#v16-select',A);await q.click('Привязать квитанцию');
  const sourceRef='impact.json:2';
  await q.fill(q.named(/Ссылка на исходник:/),sourceRef);
  await q.fill(q.named(/Какая зависимость видна/),fact);
  await q.click('02 · Гипотеза');
  await q.fill(q.named(/Что может происходить/),hypothesis);
  await q.check(q.root.getByRole('checkbox'));
  await q.click('Принять статическую сводку');
  await q.click('Отметить передачу в макете',true);
  const a={receipt:A,sourceRef,finding:fact,hypothesis,seenFiles:true,decision:'approved',sent:true};
  await q.saved(a);
  await q.fill('#v16-receipt',A+' ');await q.saved({...a,receiptDraft:A+' '});
  await q.fill('#v16-receipt',A.slice(0,-1));await q.saved({...a,receiptDraft:A.slice(0,-1)});
  await q.reload();await q.value('#v16-receipt',A.slice(0,-1));await q.blocked('Отметить передачу в макете');
  await q.click('Вернуться к привязанному прогону');
  await q.saved(a);await q.value(q.named(/Что может происходить/),hypothesis);
  await q.select('#v16-select',B);await q.click('Заменить прогон и начать новую сверку');
  await q.saved({receipt:B,mode:'prepared',sourceRef:'',finding:'',hypothesis:'',seenFiles:false,decision:'draft',sent:false});
 },
 '18':async q=>{
  await q.select('#v18-select',A);await q.click('Привязать квитанцию');
  await q.fill('#v18-object','Документ Приём');await q.fill('#v18-artifact','impact.json:2');await q.fill('#v18-proof','Ошибочный вывод');
  await q.click('Передать на учебную проверку');await q.fill('#v18-reason',reason);await q.click('Вернуть на доработку');
  await q.saved({revision:1,phase:'rejected',receipt:A,reviewReason:reason});
  await q.click('Открыть следующую ревизию');
  await q.select('#v18-select',A);await q.click('Привязать квитанцию');
  await q.fill('#v18-object','Документ Приём');await q.fill('#v18-artifact','impact.json:2');
  await q.fill('#v18-proof','Ошибочный\u00a0вывод');
  await q.saved({revision:2,phase:'draft',proof:'Ошибочный\u00a0вывод'});await q.reload();
  await q.blocked('Передать на учебную проверку');
  await q.fill('#v18-proof','Уточнённая связь по строке 2');
  await q.click('Передать на учебную проверку');
  await q.saved({revision:2,phase:'review',proof:'Уточнённая связь по строке 2'});
 },
 '19':async q=>{
  await q.select('#v19-pick',A);await q.click('Сверить ID для упражнения 19');
  await q.select('#v19-origin-file','impact.json');await q.fill('#v19-origin','Модуль · строка 1');
  await q.click('Выбрать другой прогон');await q.select('#v19-mode','prepared');await q.select('#v19-pick',B);
  await q.saved({receipt:A,origin:'Модуль · строка 1',swapping:true});await q.reload();
  await q.click('Отменить замену');await q.value('#v19-origin','Модуль · строка 1');
  await q.click('Выбрать другой прогон');await q.select('#v19-mode','prepared');await q.select('#v19-pick',B);
  await q.click('Заменить прогон и начать заново');await q.saved({receipt:B,origin:'',verdict:'pending'});
  await q.click('Выбрать другой прогон');await q.select('#v19-mode','demo');await q.select('#v19-pick',A);
  await q.click('Заменить прогон и начать заново');await q.saved({receipt:A,origin:'',verdict:'pending'});
  await q.select('#v19-decision','rejected');await q.fill('#v19-rationale',reason);await q.click('Зафиксировать учебное решение');
  await q.saved({receipt:A,verdict:'rejected',savedRationale:reason});await q.reload();
  await q.blocked('Собрать макет пакета');
 },
 '21':async q=>{
  await q.fill('#v21-run',A);await q.check(q.root.getByRole('checkbox'));
  await q.click('Начать учебную репетицию');await q.click('Имитировать расхождение');
  await q.fill('#v21-mismatch',reason21a);
  await q.click('2. Заполнить подписанта');await q.click('1. Открыть документ');await q.value('#v21-mismatch',reason21a);
  await q.click('Имитировать совпадение');await q.click('3. Сверить печатную форму');await q.click('Имитировать расхождение');
  await q.saved({linked:A,a:'совпало (макет)',c:'расхождение (макет)'});await q.reload();
  await q.blocked('Зафиксировать возврат по расхождению');
  await q.fill('#v21-mismatch',reason21b);await q.click('Зафиксировать возврат по расхождению');
  await q.saved({linked:A,stage:4,reason:reason21b});await q.text('Шаги с расхождением: 3');
 },
 '22':async q=>{
  await q.select('#va22-pick',A);await q.check('#va22-files');await q.click('Привязать квитанцию');
  await q.select('#va22-signer','demo-chief');await q.click('Печать · открыть макет');
  await q.click('Принять учебный сценарий');await q.click('Отметить учебную передачу',true);
  const a={receipt:A,clicked:true,observed:'preview',decision:'approved',delivered:true};
  await q.saved(a);
  await q.fill('#va22-receipt',A+' ');await q.saved({...a,draft:A+' '});
  await q.fill('#va22-receipt',A.slice(0,-1));await q.saved({...a,draft:A.slice(0,-1)});
  await q.reload();await q.value('#va22-receipt',A.slice(0,-1));await q.text('Квитанция не найдена');
  await q.click('Продолжить с текущей квитанцией');
  await q.saved({...a,draft:A});await q.text('Учебная передача отмечена');
  await q.select('#va22-source','prepared');await q.select('#va22-pick',B);
  await q.check('#va22-files');await q.click('Заменить квитанцию и начать заново');
  await q.saved({receipt:B,mode:'prepared',decision:'pending',delivered:false,clicked:false});
  await q.select('#va22-case','missing');await q.click('Печать · открыть макет');await q.click('Вернуть на доработку');
  await q.saved({receipt:B,decision:'rejected',delivered:false});await q.reload();
  await q.blocked('Отметить учебную передачу');
 },
};
const requested=process.env.VLAD_DRAFT_CASES?.split(',')??['06','08','12','16','22','18','19','21'];
assert.ok(requested.length&&new Set(requested).size===requested.length&&requested.every(id=>cases[id]));
const width=Number(process.env.VLAD_DRAFT_WIDTH||430);
assert.ok([320,430,1440].includes(width));
const {chromium,expect}=createRequire(join(process.env.VLAD_REPO,'webui','package.json'))('@playwright/test');
const browser=await chromium.launch({executablePath:'/Applications/Helium.app/Contents/MacOS/Helium',headless:true,args:['--no-first-run','--disable-background-networking','--no-proxy-server','--host-resolver-rules=MAP localhost 127.0.0.1']});
const results=[];
try{
 for(const id of requested){
  const c=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',storageState:join(root,'isolated-auth.json')});
  await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  let phase='verify native destination', reloads=0;
  try{
   const v=evidence.index.find(v=>v.variant===id);
   assert.ok(v&&v.focus&&v.folder);
   const target=new URL(v.view,origin);
   assert.equal(target.origin,origin);assert.equal(target.pathname,'/boards/'+board);
   assert.equal(target.searchParams.get('root_id'),v.folder);assert.equal(target.searchParams.get('center'),v.focus);
   const api=origin+'/patchboard-private/api/';
   const url=api+'applet-state?'+new URLSearchParams({board_id:board,note_id:v.focus});
   const entity=await c.request.get(api+'canvas/entity?'+new URLSearchParams({board_id:board,entity_id:v.focus}),{maxRedirects:0});
   assert.equal(entity.status(),200);
   const row=await entity.json();assert.equal(row.payload.parentId,v.folder);assert.equal(row.payload.style.type,'applet');
   async function state(){
    const res=await c.request.get(url,{maxRedirects:0});assert.equal(res.status(),200,'read applet state');
    return await res.json();
   }
   const prior=await state();
   if(prior.value!==null&&Object.keys(prior.value).length){
    assert.equal(process.env.VLAD_STORY_RESET_QA,'1','Case is not fresh; explicit isolated reset flag required');
    const clear=await c.request.post(api+'applet-state',{headers:{origin},maxRedirects:0,data:{board_id:board,note_id:v.focus,expected_version:prior.version,value:{}}});
    assert.equal(clear.status(),200,'reset only this synthetic Applet');
   }
   const page=await c.newPage();
   const scope='[data-node-id="'+v.focus+'"] .applet-root';
   // Modal is preferred when both retained canvas and interactive surface render the note.
   const rootSelector=width<640?'[data-node-id="'+v.focus+'"] dialog.analyst-focus .applet-root':scope+':visible';
   const widget=page.locator(rootSelector).last();
   async function open(){
    await page.goto(target.href,{waitUntil:'domcontentloaded',timeout:30000});
    assert.equal(new URL(page.url()).origin,origin);
    assert.equal(new URL(page.url()).pathname,target.pathname);
    if(width<640) await expect(page.locator('dialog.analyst-focus')).toBeVisible(opts);
    await expect(widget).toBeVisible(opts);
   }
   phase='open candidate';await open();
   const loc=name=>typeof name==='string'?widget.locator(name):name;
   const button=name=>widget.getByRole('button',{name,exact:typeof name==='string'});
   const bName=name=>String(name);
   const q={
    root:widget, named:name=>widget.getByLabel(name),
    click:async(name,keyboard=false)=>{
     phase='activate '+bName(name);const b=button(name);await expect(b).toBeEnabled(opts);
     if(!keyboard){await b.click(opts);return;}
     // Tab navigation is checked separately. For this keyboard activation, require visible, unobscured focus.
     await b.scrollIntoViewIfNeeded(opts);await b.focus(opts);await expect(b).toBeFocused(opts);
     assert.ok(await b.evaluate(el=>{const r=el.getBoundingClientRect();const hit=el.ownerDocument.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!hit&&el.contains(hit);}), 'focused action center is obscured');
     await b.press('Enter',opts);
    },
    fill:async(name,txt)=>{phase='fill '+(typeof name==='string'?name:'labelled field');await loc(name).fill(txt,opts);await expect(loc(name)).toHaveValue(txt,opts);},
    select:async(name,value)=>{phase='select '+name;await loc(name).selectOption(value,opts);await expect(loc(name)).toHaveValue(value,opts);},
    check:async name=>{phase='check required manual evidence';await loc(name).check(opts);await expect(loc(name)).toBeChecked(opts);},
    value:async(name,value)=>{phase='read field after reload';await expect(loc(name)).toHaveValue(value,opts);},
    blocked:async name=>{phase='confirm blocked '+bName(name);await expect(button(name)).toBeDisabled(opts);},
    text:async msg=>{phase='read expected status';await expect(widget).toContainText(msg,opts);},
    saved:async expected=>{phase='server state readback: '+Object.keys(expected).join(',');await expect.poll(async()=>(await state()).value,opts).toMatchObject(expected);},
    reload:async()=>{
     phase='reload and recover native Applet';++reloads;
     await page.reload({waitUntil:'domcontentloaded',timeout:30000});
     if(width<640) await expect(page.locator('dialog.analyst-focus')).toBeVisible(opts);
     await expect(widget).toBeVisible(opts);
    },
   };
   await cases[id](q);
   results.push({id,width,status:'PASS',reloads});
   console.log('DRAFT_HELIUM_PASS',id,width,'reloads='+reloads);
  }catch(e){
   // The phase identifies failing selectors or state keys without dumping a signed-in DOM or response.
   results.push({id,width,status:'FAIL',phase,error:e.name,reloads});
   console.log('DRAFT_HELIUM_FAIL',id,width,phase,e.name);
  }finally{await c.close();}
 }
}finally{await browser.close();}
const dir=join(root,'story-evidence');
await mkdir(dir,{recursive:true,mode:0o700});
await writeFile(join(dir,'ux-draft-'+width+'-'+requested.join('-')+'.json'),JSON.stringify(results,null,2)+'\n',{mode:0o600});
assert.ok(results.every(x=>x.status==='PASS'),'Native draft regression failed: '+results.filter(x=>x.status!=='PASS').map(x=>x.id).join(', '));
