/** Read-only navigation, native focus return and Preview acceptance. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const root=process.env.VLAD_ROOT,o=process.env.PATCHBOARD_PRIVATE_ORIGIN,board=process.env.DIM0_268_PORTABLE_BOARD_ID;
assert.match(root,/\/dim0-vlad-native\.[a-z0-9]+$/i);assert.match(o,/^http:\/\/localhost:\d+$/);
const read=name=>readFile(join(root,name),'utf8'), json=async name=>JSON.parse(await read(name));
const e=await json('native-story-evidence.json'),n=await json('native-evidence.json');
assert.equal(e.board,board);assert.equal(e.version,'native-ux-v2');
const {chromium,expect}=createRequire(join(process.env.VLAD_REPO,'webui','package.json'))('@playwright/test');
const browser=await chromium.launch({executablePath:'/Applications/Helium.app/Contents/MacOS/Helium',headless:true,
 args:['--no-first-run','--disable-background-networking','--no-proxy-server','--host-resolver-rules=MAP localhost 127.0.0.1']});
const dir=join(root,'ux-nav');await mkdir(dir,{recursive:true,mode:0o700});
const c=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',storageState:join(root,'isolated-auth.json')});
const result=[];
const opt={timeout:16000};
try{
 await c.route('**/*',r=>new URL(r.request().url()).origin===o&&r.request().method()==='GET'?r.continue():r.abort());
 for(const id of (process.env.VLAD_VIEWS||'01,02,04,05,06,07,19,22,23,24').split(',')){
  const item=e.items.find(x=>x.id===id),v=n.index.find(x=>x.variant===id);
  const rec={id,phase:'open',status:'FAIL'};
  const p=await c.newPage();
  try{
   assert.equal(new URL(item.view).origin,o);
   await p.goto(item.view,{waitUntil:'domcontentloaded'});
   const view=p.locator('[data-node-id="'+v.focus+'"]');
   const modal=view.locator('dialog.analyst-focus:modal');
   const root=modal.locator('.applet-root');
   await expect(root).toBeVisible(opt);
   const nav=modal.locator('nav');
   const names=await nav.locator('a').evaluateAll(as=>as.map(a=>[a.textContent,a.href]));
   rec.phase='named references';rec.names=names.map(([s])=>s);
   const refs=Object.fromEntries(names);
   assert.equal(refs['К каталогу'],e.catalogue);
   assert.equal(refs['Читать историю '+id],item.story);
   if(id==='01')assert.equal(refs['Передача кейса коллеге'],o+'/boards/'+board+'/sheets/'+v.nodes['case-handoff']);
   if(id==='02')assert.equal(refs['Заполнить лист аналитика'],o+'/boards/'+board+'/sheets/'+v.nodes.notes);
   const reports=nav.getByRole('link',{name:/Пять отчётов|Подтверждённые прогоны|Сверить ID/});
   if(['05','06','19','22'].includes(id)){
    rec.phase='open and return';
    await root.evaluate(el=>el.parentElement.scrollTop=80);
    const before=await root.evaluate(el=>({offset:el.parentElement.scrollTop,body:el.innerText,fields:[...el.querySelectorAll('input,textarea,select')].map(t=>t.value)}));
    const tab=c.waitForEvent('page',opt);await reports.click(opt);
    const output=await tab;await output.waitForURL(o+'/boards/'+board+'/sheets/'+n.sheet,opt);
    await expect(output.locator('body')).toContainText('Portable Pipeline',opt);
    await output.close();
    const after=await root.evaluate(el=>({offset:el.parentElement.scrollTop,body:el.innerText,fields:[...el.querySelectorAll('input,textarea,select')].map(t=>t.value)}));
    assert.deepEqual(after,before);rec.returned=true;
   }
   rec.phase='escape to canvas';
   await modal.getByRole('button',{name:'На холст',exact:true}).focus();
   await p.keyboard.press('Escape');
   await expect(modal).toHaveCount(0,opt);
   await expect(view.getByRole('button',{name:'Развернуть',exact:true})).toBeFocused(opt);
   const inline=view.locator('.applet-root');
   rec.inline=await inline.evaluate(el=>({contain:getComputedStyle(el).contain,h:el.clientHeight,content:el.scrollHeight,parent:el.parentElement.clientHeight,scroll:el.parentElement.scrollHeight}));
   assert.ok(rec.inline.content<=rec.inline.h+2&&rec.inline.contain.includes('paint'));
   if(['05','06','07','19','22','23'].includes(id)){
    rec.phase='native preview';
    await view.getByRole('button',{name:'Open',exact:true}).click(opt);
    const preview=p.locator('.analyst-preview .applet-root');await expect(preview).toBeVisible(opt);
    await p.setViewportSize({width:320,height:900});
    await p.waitForTimeout(300);
    rec.preview=await preview.evaluate(el=>({x:el.getBoundingClientRect().x,w:el.clientWidth,scroll:el.scrollWidth,h:el.clientHeight,content:el.scrollHeight,owner:el.parentElement.clientHeight,parent:el.parentElement.scrollHeight}));
    await p.screenshot({path:join(dir,id+'-preview-320.png')});
    assert.ok(rec.preview.x>=0&&rec.preview.w+rec.preview.x<=321&&rec.preview.scroll<=rec.preview.w+2&&rec.preview.h+2>=rec.preview.content);
   }
   rec.status='PASS';
  }catch(err){rec.error=String(err.message).split('\n').slice(0,3).join(' ').slice(0,180);}
  finally{await p.close()}
  result.push(rec);console.log('NAV_'+rec.status,id,rec.phase,rec.error||'');
 }
 await writeFile(join(dir,'result.json'),JSON.stringify(result,null,2),{mode:0o600});
 assert.ok(result.every(v=>v.status==='PASS'));
}finally{await browser.close()}
