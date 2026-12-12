/** Installed-Helium acceptance against a new private synthetic board.
 * Uses real native controls, not browser eval to mutate applet state. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const root=process.env.VLAD_ROOT, origin=process.env.PATCHBOARD_PRIVATE_ORIGIN;
assert.match(root,/\/dim0-vlad-native\.[a-z0-9]+$/i);
assert.match(origin,/^http:\/\/localhost:\d+$/);
const evidence=JSON.parse(await readFile(join(root,'native-evidence.json'),'utf8'));
assert.equal(evidence.board,process.env.DIM0_268_PORTABLE_BOARD_ID);
const runs=JSON.parse(await readFile(join(root,'native-runs.json'),'utf8'));
const find=m=>runs.find(r=>r.mode===m);
assert.ok(find('Demo')?.reports.length===5&&find('Prepared')?.reports.length===5);
const receipt=find('Demo').run_id, second=find('Prepared').run_id;
const {chromium,expect}=createRequire(join(process.env.VLAD_REPO,'webui','package.json'))('@playwright/test');
const cases={
 '01':async q=>{await q.click('Анализ');await q.has('Python, без исполнения 1С');},
 '02':async q=>{await q.click('Материалы');await q.has('Подтверждённые отчёты принадлежат конкретному запуску');},
 '03':async q=>{await q.click('Подготовить XML/BSL · макет');await q.has('Описать изменение · макет');},
 '04':async q=>{await q.click('Только список');await q.click('Prepared');await expect(q.widget.getByRole('heading',{name:'Prepared',exact:true})).toBeVisible();},
 '05':async q=>{await q.click('Документы');await q.widget.getByRole('combobox').selectOption(receipt);await q.click('Привязать');await expect(q.widget.getByRole('heading',{name:'impact.json',exact:true})).toBeVisible();},
 '06':async q=>{await q.click('Зафиксировать запрос');await q.has('Подготовить макет выгрузки');},
 '07':async q=>{await q.click('Подготовить макет выгрузки');await expect(q.widget.locator('#v07-receipt')).toBeVisible();},
 '08':async q=>{await q.fill('#v08-receipt',receipt);await q.click('Привязать квитанцию к проверке');await expect(q.widget.locator('#v08-finding')).toBeEnabled();},
 '09':async q=>{await q.fill('#v09-receipt',receipt);await q.click('Зафиксировать сверенный ID');await expect(q.widget.locator('#v09-note')).toBeEnabled();},
 '10':async q=>{await q.click('Подготовленные XML/BSL');await q.fill('#v10-receipt',second);await expect(q.widget.locator('#v10-receipt')).toHaveValue(second);},
 '11':async q=>{await q.click('Подготовить макет выгрузки');await expect(q.widget.locator('#v11-receipt')).toBeVisible();},
 '12':async q=>{await q.click('Подготовить макет выгрузки');await expect(q.widget.locator('#n12-receipt')).toBeEnabled();},
 '13':async q=>{await q.click('Выбрать DT');await q.has('Маршрут: DT');await q.click('Источник не подтверждён');await q.has('Вернуться к сверке');},
 '14':async q=>{await q.fill('input[placeholder*="ДемоСотрудники"]','Документ.УчебныйПриём');await q.fill('textarea[placeholder*="XML объекта"]','XML формы и модуль BSL');await q.fill('textarea[placeholder*="другие объекты"]','XML формы и модуль BSL');await expect(q.button('Зафиксировать охват')).toBeDisabled();await q.has('нельзя включить и исключить');await q.fill('textarea[placeholder*="другие объекты"]','Остальные документы');await q.click('Зафиксировать охват');await q.has('Включено по плану: XML формы и модуль BSL');},
 '15':async q=>{await q.click('Изучить макет EDT');await q.click('Доказательства');await q.widget.getByRole('combobox').selectOption(second);await expect(q.button('Привязать квитанцию')).toBeDisabled();await q.click('Выбор пути');await q.click('Вернуться к XML/BSL');await q.click('Доказательства');await q.click('Привязать квитанцию');await q.has('bsl-analysis.html');},
 '16':async q=>{await q.click('03 · В 1С не проверено');await q.has('Открытый критерий');},
 '17':async q=>{await q.click('Макет печатной формы');await q.has('Доказательства · Макет печатной формы');},
 '18':async q=>{await q.fill('#v18-receipt',receipt);await q.click('Привязать квитанцию');await expect(q.widget.locator('#v18-proof')).toBeEnabled();},
 '19':async q=>{await q.click('Сверила поле и место подписи');await q.has('Макет · печатная форма');},
 '20':async q=>{await q.fill('#v20-receipt',receipt);await q.click('Я сверил пять файлов');await q.click('Указать ID в макете');await q.click('Вход не подходит');await q.click('Симулировать');await q.has('exit 2');await expect(q.button('Отметить учебный допуск')).toBeDisabled();},
 '21':async q=>{await q.fill('#v21-run',receipt);await q.widget.getByRole('checkbox').check();await q.click('Начать учебную репетицию');await q.has('Не проверено: клиент 1С не открывался');},
 '22':async q=>{await q.fill('#va22-receipt',receipt);await q.widget.locator('#va22-files').check();await q.click('Привязать квитанцию');await q.widget.locator('#va22-case').selectOption('missing');await q.click('Печать · открыть макет');await q.has('Укажите подписанта. Предпросмотр не открыт');},
 '23':async q=>{await q.click('Таблица данных');await q.has('Макет таблицы сопоставления');},
 '24':async q=>{await q.click('Vanessa');await q.has('сценария');},
};
const want=process.env.VLAD_VIEWS?.split(',')??Object.keys(cases);
assert.ok(want.every(id=>cases[id]));
const dir=join(root,'story-evidence');
await mkdir(dir,{recursive:true,mode:0o700});
const browser=await chromium.launch({executablePath:'/Applications/Helium.app/Contents/MacOS/Helium',headless:true,args:['--no-first-run','--disable-background-networking','--no-proxy-server','--host-resolver-rules=MAP localhost 127.0.0.1']});
const results=[];
const opt={timeout:8000};
try{
 const c=await browser.newContext({viewport:{width:1600,height:1050},serviceWorkers:'block',storageState:join(root,'isolated-auth.json')});
 await c.route('**/*',req=>new URL(req.request().url()).origin===origin?req.continue():req.abort());
 for(const id of want){
  const view=evidence.index.find(v=>v.variant===id);
  assert.ok(view,id);
  if(process.env.VLAD_STORY_RESET_QA==='1'){
   const authUrl=origin+'/patchboard-private/api/applet-state';
   const get=await c.request.get(authUrl+'?board_id='+evidence.board+'&note_id='+view.focus);
   assert.equal(get.status(),200);const prior=await get.json();
   if(prior.value!==null){const clear=await c.request.post(authUrl,{headers:{origin},data:{board_id:evidence.board,note_id:view.focus,expected_version:prior.version,value:{}}});assert.equal(clear.status(),200,await clear.text());}
  }
  const page=await c.newPage();
  try{
   const u=new URL(view.view,origin);
   assert.equal(u.searchParams.get('root_id'),view.folder);
   assert.equal(u.searchParams.get('center'),view.focus);
   try{await page.goto(u.href,{waitUntil:'domcontentloaded',timeout:25000});}catch(e){if(!String(e).includes('ERR_ABORTED')||!page.url().includes('/boards/'+evidence.board))throw e;}
   const api=await c.request.get(origin+'/patchboard-private/api/canvas/entity?board_id='+evidence.board+'&entity_id='+view.focus);
   assert.equal(api.status(),200);
   const target=await api.json();
   assert.equal(target.payload.parentId,view.folder);assert.equal(target.payload.style.type,'applet');
   const widget=page.locator('[data-node-id="'+view.focus+'"]');
   await expect(widget.locator('.applet-root')).toBeVisible({timeout:20000});
   const box=await widget.boundingBox();assert.ok(box);await page.mouse.click(box.x+Math.min(100,box.width/3),box.y+Math.min(22,box.height/10));
   const q={widget,button:n=>widget.getByRole('button',{name:n,exact:true}),
    click:async n=>{const b=widget.getByRole('button',{name:n,exact:true});await expect(b).toBeEnabled(opt);try{await b.click({timeout:2500});}catch(e){await b.press('Enter',opt);}},
    fill:async (loc,txt)=>{const field=widget.locator(loc);await field.fill(txt,opt);await expect(field).toHaveValue(txt,opt);},
    has:txt=>expect(widget).toContainText(txt,opt),
   };
   await cases[id](q);await page.screenshot({path:join(dir,id+'.png')});
   results.push({id,result:'PASS',focus:view.focus});console.log('STORY_UI_PASS',id);
  }catch(e){results.push({id,result:'FAIL',error:String(e.message).split('\n').slice(0,9).join(' ').slice(0,400)});console.log('STORY_UI_FAIL',id,results.at(-1).error);}
  finally{await page.close();}
 }
 await writeFile(join(dir,'results'+(process.env.VLAD_VIEWS?'-targeted':'')+'.json'),JSON.stringify(results,null,2),{mode:0o600});
 assert.ok(results.every(r=>r.result==='PASS'),results.filter(r=>r.result!=='PASS').map(r=>r.id).join(','));
}finally{await browser.close();}
