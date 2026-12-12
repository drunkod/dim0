/** Browser QA for a new PRIVATE synthetic DIM0 board: installed Helium. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
const root=process.env.VLAD_ROOT, origin=process.env.PATCHBOARD_PRIVATE_ORIGIN, board=process.env.DIM0_268_PORTABLE_BOARD_ID;
assert.match(root,/\/dim0-vlad-native\.[A-Za-z0-9]+$/);
const {chromium,expect}=createRequire(join(process.env.VLAD_REPO,'webui','package.json'))('@playwright/test');
const browser=await chromium.launch({executablePath:'/Applications/Helium.app/Contents/MacOS/Helium',headless:true,
 args:['--no-first-run','--no-default-browser-check','--disable-background-networking','--no-proxy-server','--host-resolver-rules=MAP localhost 127.0.0.1']});
const storageState=join(root,'isolated-auth.json');
const command=process.argv[2]||'verify';
const context=await browser.newContext({viewport:{width:1440,height:950},serviceWorkers:'block',acceptDownloads:true,...(command==='signup'?{}:{storageState})});
await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
const page=await context.newPage();
const url='/patchboard-private/api/';
const api=(route,data)=>data===undefined?context.request.get(origin+url+route):context.request.post(origin+url+route,{headers:{origin,'content-type':'application/json'},data});
const proof={checks:[],runs:[],views:[]};
try{
 if(command==='signup'){
   await page.goto(origin+'/signup',{waitUntil:'domcontentloaded'});
   const cdp=await context.newCDPSession(page);await cdp.send('WebAuthn.enable');
   await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
   await page.bringToFront();
   await page.getByRole('button',{name:'Create account with passkey',exact:true}).click({timeout:30000});
   await expect(page).toHaveURL(origin+'/boards',{timeout:30000});
   const me=await api('me');assert.equal(me.status(),200);
   const id=(await me.json()).accountId;assert.ok(id);
   await writeFile(join(root,'owner'),id,{mode:0o600});await context.storageState({path:storageState});
   console.log('SYNTHETIC_ISOLATED_OWNER_READY');
 }else{
   const evidence=JSON.parse(await readFile(join(root,'native-evidence.json'),'utf8'));
   const dir=join(root,'screenshots');await mkdir(dir,{recursive:true,mode:0o700});
   const me=await api('me');assert.equal(me.status(),200);
   if(command==='invite'){
    const invite=await api('invite',{board_id:board,role:'editor',reusable:false});assert.equal(invite.status(),201);
    await writeFile(join(root,'editor-invite'),(await invite.json()).invite_url,{mode:0o600});
    console.log('SINGLE_USE_EDITOR_INVITE_CREATED');
   }else if(command==='runs'){
    const opt={timeout:45000};
    await page.goto(origin+'/boards/'+board,{waitUntil:'domcontentloaded'});
    await expect(page.getByRole('button',{name:'Share this board'})).toBeVisible(opt);
    for(const mode of ['Demo','Prepared']){
     const log=page.getByRole('log');
     const button=page.locator('[data-coachmark="ai-island"]').getByRole('button',{name:'Open full chat',exact:true});
     await expect(button.or(log).first()).toBeVisible(opt);if(await button.isVisible())await button.click();
     await page.getByLabel('Ask this board').fill(mode);
     await page.getByRole('button',{name:'Send',exact:true}).click();
     const dialog=page.getByRole('alertdialog',{name:'Allow the assistant to run this code?'});
     await expect(dialog).toContainText('portable_pipeline("'+(mode==='Demo'?'demo':'run')+'")',opt);
     const want=page.waitForResponse(r=>new URL(r.url()).pathname===url+'assistant-code/run'&&r.request().method()==='POST',{timeout:60000});
     await dialog.getByRole('button',{name:'Allow once',exact:true}).click();
     const response=await want;assert.equal(response.status(),200);
     const outer=await response.json();assert.equal(outer.status,'success',JSON.stringify(outer));
     const run=JSON.parse(outer.stdout);assert.equal(run.mode,mode);assert.equal(run.sheet_status,'updated');
     assert.equal(run.reports.length,Number(process.env.VLAD_REPORT_COUNT||5));
     for(const report of run.reports){
      const res=await context.request.get(report.url);
      assert.equal(res.status(),200);const bytes=await res.body();
      assert.equal(bytes.length,report.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),report.sha256);
     }
     await expect(log).toContainText('Portable Pipeline '+mode+' — SUCCESS',opt);
     await expect(log).toContainText(run.run_id,opt);
     for(const report of run.reports)await expect(log.locator('a[href="'+report.url+'"]').first()).toBeVisible(opt);
     proof.runs.push(run);console.log('NATIVE_RUN_PASS',mode,run.run_id,run.reports.length);
    }
    const sheet=await api('canvas/entity?board_id='+board+'&entity_id='+evidence.sheet);
    assert.equal(sheet.status(),200);
    const s=await sheet.json();for(const r of proof.runs)assert.ok(s.payload.content.markdown.includes(r.run_id));
    await page.screenshot({path:join(dir,'native-runs.png')});
    await writeFile(join(root,'native-runs.json'),JSON.stringify(proof.runs,null,2),{mode:0o600});
   }else if(command==='prepared-tail'){
    const stateRoute='applet-state?board_id='+board+'&note_id='+evidence.console;
    const initial=await (await api(stateRoute)).json();
    const runs=JSON.parse(await readFile(join(root,'native-runs.json'),'utf8'));
    assert.equal(initial.value.run,runs.find(r=>r.mode==='Prepared').run_id);
    assert.equal(initial.value.step,5);
    assert.equal(initial.value.rejected,false);
    await page.goto(origin+'/boards/'+board+'?root_id='+evidence.mainFolder+'&center='+evidence.console,{waitUntil:'domcontentloaded'});
    const wrapper=page.locator('[data-node-id="'+evidence.console+'"]');
    const button=wrapper.getByRole('button',{name:'6 · Смоделировать передачу',exact:true});
    await expect(button).toBeEnabled({timeout:25000});await button.press('Enter');
    await expect(wrapper).toContainText('Макет завершён: внешней отправки не было.',{timeout:25000});
    await expect.poll(async()=>(await (await api(stateRoute)).json()).value?.step,{timeout:20000}).toBe(6);
    await page.reload({waitUntil:'domcontentloaded'});
    await expect(wrapper).toContainText('Макет завершён: внешней отправки не было.',{timeout:25000});
    await page.screenshot({path:join(dir,'prepared-mock-delivered.png')});
    console.log('PREPARED_APPROVAL_COMPLETE_NEW_DECISION');
   }else if(command==='workflow'){
    const pending=JSON.parse(await readFile(join(root,'native-runs.json'),'utf8'));
    const a=pending.find(r=>r.mode==='Demo').run_id;
    const b=pending.find(r=>r.mode==='Prepared').run_id;
    const cUrl=origin+'/boards/'+board+'?root_id='+evidence.mainFolder+'&center='+evidence.console;
    const applet=page.locator('[data-node-id="'+evidence.console+'"]');
    const status=applet.getByRole('status').filter({hasText:/Текущий прогон|Привязка не установлена/});
    const action=t=>applet.getByRole('button',{name:t,exact:true});
    const pickA=action('Demo · '+a), pickB=action('Prepared · '+b);
    const keep=action('Продолжить с привязанным прогоном');
    const swap=action('Заменить прогон и начать заново');
    const submit=action('3 · Согласовать'), refuse=action('Вернуть на доработку'), final=action('6 · Смоделировать передачу');
    const opt={timeout:25000};
    const endpoint='applet-state?board_id='+board+'&note_id='+evidence.console;
    const state=async()=>{const res=await api(endpoint);assert.equal(res.status(),200);return (await res.json()).value;};
    const persisted=(value)=>expect.poll(state,{timeout:20000}).toMatchObject(value);
    const open=async()=>{await page.goto(cUrl,{waitUntil:'domcontentloaded'});await expect(pickA).toBeVisible(opt);};
    const click=async button=>{await expect(button).toBeEnabled(opt);await button.click(opt);};
    const step=['1 · Смоделировать выгрузку','2 · Передать на проверку','3 · Согласовать','4 · Собрать тестовый пакет','5 · Смоделировать проверку печати','6 · Смоделировать передачу'];
    await open();
    const before=await state();
    if(before?.run===b && before.step===6){
     assert.ok(before.blacklist.includes(a));
     await expect(status).toContainText('Макет завершён: внешней отправки не было.',opt);
     console.log('PREPARED_STILL_COMPLETE_RELOAD_NO_NEW_DECISION');
    }else{
     assert.ok(!before?.run,'Workflow requires a fresh synthetic console or a previously completed pass.');
     await click(pickA);
     await expect(pickA).toHaveAttribute('aria-pressed','true',opt);
     await expect(status).toContainText('Привязка не установлена',opt);
     await click(action('Привязать квитанцию'));
     await expect(status).toContainText('Текущий прогон: Demo · '+a.slice(0,8)+' · 5/5 файлов.',opt);
     await click(action(step[0]));
     await click(action(step[1]));
     await click(pickB);
     await expect(pickB).toHaveAttribute('aria-pressed','true',opt);
     await expect(status).toContainText('Выбран для просмотра: Prepared · '+b.slice(0,8),opt);
     await expect(status).toContainText('Шаг 3 из шести',opt);
     await expect(submit).toBeDisabled(opt);
     await expect(refuse).toBeDisabled(opt);
     await expect(applet.getByRole('alert').filter({hasText:'Выбраны разные прогоны'})).toBeVisible(opt);
     await persisted({run:a,pick:b,step:2,rejected:false,blacklist:[]});
     await open();
     await expect(submit).toBeDisabled(opt);
     await expect(refuse).toBeDisabled(opt);
     await click(keep);
     await expect(status).toContainText('Шаг 3 из шести',opt);
     await expect(submit).toBeEnabled(opt);
     await click(refuse);
     await persisted({run:a,pick:a,step:2,rejected:true,blacklist:[a]});
     await open();
     await expect(applet).toContainText('Отклонено. Выпуск заблокирован',opt);
     await expect(final).toBeDisabled(opt);
     await page.screenshot({path:join(dir,'rejected-restored.png')});
     console.log('COMMON_TARGET_MISMATCH_BLOCKS_BOTH_ACTIONS_AND_CANCEL_PRESERVES_STEP');
     console.log('DEMO_REJECT_BLOCKS_AND_SURVIVES_RELOAD');
     await click(pickB);
     await click(swap);
     await expect(status).toContainText('Текущий прогон: Prepared · '+b.slice(0,8)+' · 5/5 файлов.',opt);
     await expect(status).toContainText('Шаг 1 из шести',opt);
     await expect(submit).toBeDisabled(opt);
     await click(pickA);
     await expect(swap).toBeDisabled(opt);
     await expect(applet).toContainText('Выбранный прогон уже отклонён',opt);
     await click(keep);
     for(const label of step)await click(action(label));
     await expect(status).toContainText('Макет завершён: внешней отправки не было.',opt);
     await persisted({run:b,pick:b,step:6,rejected:false,blacklist:[a],history:[{id:a,mode:'demo',step:2,rejected:true}]});
     await open();
     await expect(status).toContainText('Макет завершён: внешней отправки не было.',opt);
     await expect(applet).toContainText('Отклонены в общем пульте: '+a,opt);
     await page.screenshot({path:join(dir,'prepared-mock-delivered.png')});
     console.log('PREPARED_APPROVAL_COMPLETE_NEW_DECISION_REFUSAL_HISTORY_RETAINED');
    }
   }else{
    const receiptId=JSON.parse(await readFile(join(root,'native-runs.json'),'utf8')).find(x=>x.mode==='Demo').run_id;
    for(const view of evidence.index.filter(x=>!process.env.VLAD_VIEWS||process.env.VLAD_VIEWS.split(',').includes(x.variant))){
     const result=await api('canvas/entity?board_id='+board+'&entity_id='+view.folder);assert.equal(result.status(),200);
     assert.equal((await result.json()).payload.style.type,'folder');
     const tab=await context.newPage();
     try{await tab.goto(origin+view.view,{waitUntil:'domcontentloaded'});}catch(e){if(!String(e).includes('ERR_ABORTED') || !tab.url().includes('/boards/'+board))throw e;}
     const page=tab;
     await expect(page.getByRole('button',{name:'Share this board'})).toBeVisible({timeout:35000});
     const target=await api('canvas/entity?board_id='+board+'&entity_id='+view.focus);assert.equal(target.status(),200);
     const node=await target.json();assert.equal(node.payload.parentId,view.folder);
     const visibleNode=page.locator('[data-node-id="'+view.focus+'"], [data-shape-id="'+view.focus+'"],[data-id="'+view.focus+'"]');
     let acted='';
     if(node.payload.style.type==='applet'){
      await expect(visibleNode.first()).toBeVisible({timeout:15000});
      const box=await visibleNode.first().boundingBox();if(box)await page.mouse.click(box.x+Math.min(100,box.width/3),box.y+Math.min(22,box.height/10));
      const input=visibleNode.first().locator(view.variant==='22'?'#va22-receipt':'#v'+view.variant+'-receipt');
      if(await input.count()&&await input.isEnabled()&&['08','09','22'].includes(view.variant)){await input.fill(receiptId);await expect(input).toHaveValue(receiptId);if(view.variant==='22')await visibleNode.first().locator('#va22-files').check();}
      const buttons=visibleNode.first().getByRole('button');
      const names=await buttons.allTextContents();
      const sub=buttons.filter({hasText:/П|С|М|Н|Р|В|А|Т|Д|О|З|Б|У|Ф|И|К|Э|Е|Г/});
      for(let j=0;j<await sub.count();j++){const b=sub.nth(j);if(await b.isVisible()&&await b.isEnabled()){const name=(await b.innerText()).trim();try{await b.click({timeout:2500});acted=name;break;}catch{}}}
      if(!acted)console.log('APPLET_ACTION_NOT_CONFIRMED',view.variant,JSON.stringify(names).slice(0,500));
     }
     await page.screenshot({path:join(dir,view.variant+'.png')});
     proof.views.push({variant:view.variant,folder:node.payload.parentId,kind:node.payload.style.type,ui:await visibleNode.count()>0,acted,href:view.view});
     console.log('NATIVE_VIEW_OPEN',view.variant,node.payload.style.type,acted||'no action observed');
     await tab.close();
    }
    assert.equal(proof.views.length,process.env.VLAD_VIEWS?process.env.VLAD_VIEWS.split(',').length:evidence.index.length);
    await writeFile(join(root,process.env.VLAD_VIEWS?'views-focused-qa.json':'views-qa.json'),JSON.stringify(proof,null,2),{mode:0o600});
   }
 }
}finally{await browser.close();}
