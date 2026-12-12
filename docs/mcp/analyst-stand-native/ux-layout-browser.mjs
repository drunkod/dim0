/** Read-only installed Helium acceptance of the focused native Applet surface. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const root=process.env.VLAD_ROOT, origin=process.env.PATCHBOARD_PRIVATE_ORIGIN;
assert.match(root,/\/dim0-vlad-native\.[a-z0-9]+$/i);
assert.match(origin,/^http:\/\/localhost:\d+$/);
const evidence=JSON.parse(await readFile(join(root,'native-evidence.json'),'utf8'));
assert.equal(evidence.board,process.env.DIM0_268_PORTABLE_BOARD_ID);
assert.equal(evidence.index.length,24);
const {chromium,expect}=createRequire(join(process.env.VLAD_REPO,'webui','package.json'))('@playwright/test');
const widths=(process.env.VLAD_UX_WIDTHS??'1440,430,320').split(',').map(Number);
const views=new Set((process.env.VLAD_VIEWS??evidence.index.map(v=>v.variant).join(',')).split(','));
assert.ok(widths.length&&widths.every(w=>[1440,430,320].includes(w)));
assert.ok(views.size&&[...views].every(id=>evidence.index.some(v=>v.variant===id)));
const focused=['05','06','19','22'];
const themes=(process.env.VLAD_UX_THEMES??'light,dark').split(',');
assert.ok(themes.length&&themes.every(t=>['light','dark'].includes(t)));
const fixtures=evidence.index.filter(v=>views.has(v.variant)).flatMap(v=>widths.flatMap(w=>
  (['05','07','15','17'].includes(v.variant)&&w===Math.max(...widths)?themes:themes.slice(0,1)).map(theme=>({view:v,width:w,theme}))));
const parchment=process.env.VLAD_UX_PALETTE==='parchment';
const dir=join(root,parchment?'ux-parchment-evidence':'ux-layout-evidence');
await mkdir(dir,{recursive:true,mode:0o700});
const browser=await chromium.launch({executablePath:'/Applications/Helium.app/Contents/MacOS/Helium',headless:true,args:['--no-first-run','--disable-background-networking','--no-proxy-server','--host-resolver-rules=MAP localhost 127.0.0.1']});

const controls='button:not(:disabled),a[href],input:not(:disabled):not([type=hidden]),select:not(:disabled),textarea:not(:disabled),summary,[contenteditable=true],[tabindex]';
const results=[];
/** Active control's full box, accessible caption, unobscured pointer center and actual clipped area. */
function inspect(el) {
  const B=el.getBoundingClientRect();
  const top=document.elementFromPoint((B.left+B.right)/2,(B.top+B.bottom)/2);
  let clip={x:0,y:0,right:innerWidth,bottom:innerHeight};
  for(let p=el.parentElement;p;p=p.parentElement){
    const c=getComputedStyle(p),r=p.getBoundingClientRect();
    const x=r.left+p.clientLeft,y=r.top+p.clientTop;
    if(/hidden|auto|scroll|clip/.test(c.overflowX))clip={...clip,x:Math.max(clip.x,x),right:Math.min(clip.right,x+p.clientWidth)};
    if(/hidden|auto|scroll|clip/.test(c.overflowY))clip={...clip,y:Math.max(clip.y,y),bottom:Math.min(clip.bottom,y+p.clientHeight)};
    // A native modal is in the top layer; its canvas ancestors do NOT clip it.
    if(p.matches('dialog:modal'))break;
  }
  const name=el.getAttribute('aria-label')||
    (el.getAttribute('aria-labelledby')??'').split(' ').map(id=>document.getElementById(id)?.textContent??'').join(' ').trim()||
    [...(el.labels??[])].map(l=>l.textContent?.trim()).filter(Boolean).join(' ')||el.textContent?.trim()||el.title||el.placeholder||'';
  const self=getComputedStyle(el);
  const ownText=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
  let captionFits=true;
  while(ownText.nextNode()){
    const n=ownText.currentNode;
    if(!n.textContent?.trim()||!n.parentElement?.checkVisibility())continue;
    const r=document.createRange();r.selectNodeContents(n);
    for(const t of r.getClientRects()){
      if(t.width>1&&t.height>1&&(t.left<clip.x-1||t.right>clip.right+1||t.top<clip.y-1||t.bottom>clip.bottom+1))captionFits=false;
    }
  }
  return {tag:el.tagName,id:el.id,label:name.replace(/\s+/g,' ').slice(0,120),active:document.activeElement===el,visibleFocus:el.matches(':focus-visible'),hit:!!top&&el.contains(top),width:B.width,height:B.height,
    horizontal:B.left>=clip.x-1&&B.right<=clip.right+1,visible:B.top>=clip.y-1&&B.bottom<=clip.bottom+1,
    textFits:['INPUT','SELECT','TEXTAREA'].includes(el.tagName)||(captionFits&&(el.clientWidth===0||el.scrollWidth<=el.clientWidth+2)),
    outline:self.outlineStyle+' '+self.outlineWidth};
}
/** Ratio of actual rendered foreground against the composited computed background. */
function contrast(el){
  const pixel=document.createElement('canvas');
  pixel.width=pixel.height=1;
  const ctx=pixel.getContext('2d',{willReadFrequently:true,colorSpace:'srgb'});
  if(!ctx)return {unsupported:'sRGB canvas not available'};
  function rgb(color){
    ctx.clearRect(0,0,1,1);
    ctx.fillStyle='#ff00ff';
    ctx.fillStyle=color;
    ctx.fillRect(0,0,1,1);
    const [r,g,b,a]=ctx.getImageData(0,0,1,1).data;
    return [r,g,b,a/255];
  }
  const over=(a,b)=>a.slice(0,3).map((q,i)=>q*(a[3]??1)+b[i]*(1-(a[3]??1)));
  const l=arr=>arr.slice(0,3).map(x=>x/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
  const background=[];
  for(let p=el;p;p=p.parentElement){
    const s=getComputedStyle(p).backgroundColor;
    background.unshift(rgb(s));
  }
  const bg=background.reduce((b,a)=>over(a,b),[255,255,255]);
  const fgString=getComputedStyle(el).color;
  const fg=over(rgb(fgString),bg), a=l(fg),b=l(bg);
  return {fg,bg,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
}

async function check({view,width,theme}){
  const rec={id:view.variant,width,theme,result:'FAIL',issues:[],controls:[],keyboard:[],contrast:[]};
  const ctx=await browser.newContext({viewport:{width,height:900},colorScheme:theme,serviceWorkers:'block',storageState:join(root,'isolated-auth.json')});
  if(parchment)await ctx.addInitScript(({o,mode})=>{
    if(location.origin===o)localStorage.setItem('topix-ui-theme',JSON.stringify({themeId:'parchment',mode}));
  },{o:origin,mode:theme});
  const page=await ctx.newPage();
  let writes=0;
  try{
    await ctx.route('**/*',req=>{
      const r=req.request();
      if(new URL(r.url()).origin!==origin||r.method()!=='GET'){
        if(r.method()!=='GET')writes++;
        return req.abort();
      }
      return req.continue();
    });
    const url=new URL(view.view,origin);
    assert.equal(url.origin,origin);assert.equal(url.searchParams.get('center'),view.focus);
    try{await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:20000});}
    catch(e){if(!String(e).includes('ERR_ABORTED')||!page.url().includes('/boards/'+evidence.board))throw e;}
    const dialog=page.locator('dialog.analyst-focus[open]');
    const widget=page.locator('[data-node-id="'+view.focus+'"] dialog.analyst-focus .applet-root');
    await expect(widget).toBeVisible({timeout:18000});
    assert.equal(await dialog.count(),1);
    assert.equal(await dialog.locator('.applet-root').count(),1);
    rec.geometry=await widget.evaluate(el=>{
      const r=el.getBoundingClientRect();
      let scroll=el.parentElement;
      while(scroll&&scroll.closest('dialog')&&!/auto|scroll/.test(getComputedStyle(scroll).overflowY))scroll=scroll.parentElement;
      if(!scroll?.closest('dialog'))return {missingScroller:true};
      const {x,y,width,height}=r;
      return {x,y,width,height,innerWidth,pageWidth:document.documentElement.scrollWidth,
        widgetWidth:el.clientWidth,widgetScroll:el.scrollWidth,clientHeight:scroll.clientHeight,
        scrollHeight:scroll.scrollHeight,scrollWidth:scroll.scrollWidth,clientWidth:scroll.clientWidth,
        mode:document.documentElement.getAttribute('data-mode'),headerHeight:Math.max(0,...Array.from(el.querySelectorAll('[data-slot=card-header]')).map(h=>h.getBoundingClientRect().height)),theme:document.documentElement.getAttribute('data-theme')||document.documentElement.className};
    });
    const g=rec.geometry;
    if(parchment)assert.ok(g.theme==='parchment'&&g.mode===theme,'Parchment theme was not applied');
    if(g.missingScroller||g.width<=0||g.x< -1||g.x+g.width>width+1||g.scrollWidth>g.clientWidth+2||g.widgetScroll>g.widgetWidth+2)
      rec.issues.push('horizontal overflow or missing scroll owner');
    if(g.headerHeight>580)rec.issues.push('oversized empty card header');
    const active=widget.locator(controls).filter({visible:true});
    const n=await active.count();
    assert.ok(n>0&&n<150,'missing or unreasonable control count');
    for(let i=0;i<n;i++){
      const target=active.nth(i);
      if(!await target.evaluate(el=>!el.matches(':disabled')&&el.getAttribute('aria-disabled')!=='true'&&el.tabIndex>=0))continue;
      await target.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
      const b=await target.evaluate(inspect);
      rec.controls.push(b);
      if(!b.hit||!b.horizontal||!b.visible||!b.textFits||!b.label)
        rec.issues.push('center/clip/label: '+(b.id||b.label||b.tag));
    }
    const checks={
      '07':/^(МАКЕТ · 1С|РЕАЛЬНО · Python|РЕАЛЬНЫЕ ОТЧЁТЫ|МАКЕТ · СОГЛАСОВАНИЕ|МАКЕТ · ТЕСТОВАЯ 1С|МАКЕТ · ВЫДАЧА)$/,
      '17':/^(ДОКАЗАТЕЛЬСТВО → ВЫДАЧА|МАКЕТ(?: · .*)?|РЕАЛЬНО(?: · .*)?)$/,
      '05':/(устарела|Выпуск заблокирован|в архиве)/,
      '15':/(устарела|Выпуск заблокирован|в архиве)/,
    }[rec.id];
    if(checks){
      const samples=widget.getByText(checks).or(widget.locator('[class*="text-primary"]:not([class*="foreground"]),[class*="amber"],[class*="bg-red"]')).filter({visible:true});
      for(let i=0;i<Math.min(await samples.count(),6);i++){
        const s=samples.nth(i);
        const info={label:(await s.innerText()).slice(0,120),...(await s.evaluate(contrast))};
        rec.contrast.push(info);
        if(info.ratio&&info.ratio<4.5)rec.issues.push('contrast under 4.5: '+info.label);
        if(info.unsupported)rec.issues.push('unmeasured computed contrast: '+info.label);
      }
    }
    if(checks&&!rec.contrast.length)rec.issues.push('missing expected contrast sample');
    if(focused.includes(rec.id)){
      const count=await dialog.locator(controls).filter({visible:true}).count();
      const tracked=await active.evaluateAll(els=>els.map((el,i)=>!el.matches(':disabled')&&el.getAttribute('aria-disabled')!=='true'&&el.tabIndex>=0?i:-1).filter(i=>i>=0));
      for(const key of ['Tab','Shift+Tab']){
        const seen=new Set();
        for(let i=0;i<count+3;i++){
          await page.keyboard.press(key);
          const j=await active.evaluateAll(els=>els.indexOf(document.activeElement));
          if(!tracked.includes(j)||seen.has(j))continue;
          seen.add(j);
          const b=await active.nth(j).evaluate(inspect);
          rec.keyboard.push({key,...b});
          if(!b.active||!b.visibleFocus||!b.hit||!b.horizontal||!b.visible)rec.issues.push(key+' clipped/out of focus: '+(b.label||b.id));
        }
        if(seen.size!==tracked.length)rec.issues.push(key+' reached '+seen.size+' / '+tracked.length);
      }
      if(g.scrollHeight>g.clientHeight+30){
        const target=await widget.evaluate(el=>{
          let p=el.parentElement;while(p&&p.closest('dialog')&&!/auto|scroll/.test(getComputedStyle(p).overflowY))p=p.parentElement;
          p.scrollTop=0;const r=p.getBoundingClientRect();return {x:r.x+r.width*.5,y:r.y+r.height*.5};
        });
        await page.mouse.move(target.x,target.y);
        await page.mouse.wheel(0,480);
        try{
          await expect.poll(()=>widget.evaluate(el=>{
            for(let p=el.parentElement;p&&p.closest('dialog');p=p.parentElement)
              if(/auto|scroll/.test(getComputedStyle(p).overflowY))return p.scrollTop;
            return 0;
          }),{timeout:1500}).toBeGreaterThan(0);
        }catch{rec.issues.push('wheel never moved the actual scroll owner');}
      }
    }
    if(rec.id==='07'||focused.includes(rec.id)){
      await widget.evaluate(el=>{
        for(let p=el.parentElement;p&&p.closest('dialog');p=p.parentElement)
          if(/auto|scroll/.test(getComputedStyle(p).overflowY)){p.scrollTop=0;break;}
      });
      await page.screenshot({path:join(dir,[rec.id,width,theme].join('-')+'.png'),timeout:6000});
    }
    rec.blockedWrites=writes;
    rec.result=rec.issues.length?'FAIL':'PASS';
  }catch(e){rec.issues.push(String(e.message).split('\n').slice(0,6).join(' ').slice(0,450));}
  finally{await ctx.close();}
  console.log('UX_LAYOUT_'+rec.result,rec.id,rec.width,rec.theme,rec.controls.length,rec.issues.join(' | '));
  results.push(rec);
}
try{
  let next=0;
  await Promise.all(Array.from({length:Math.min(2,fixtures.length)},async()=>{while(next<fixtures.length)await check(fixtures[next++]);}));
  results.sort((a,b)=>a.id.localeCompare(b.id)||b.width-a.width||a.theme.localeCompare(b.theme));
  const summary={board:evidence.board,checked:results.length,passed:results.filter(r=>r.result==='PASS').length,failed:results.filter(r=>r.result==='FAIL').length,limits:'GET only: initial read-back state, no workflow mutations; contrast warnings measured only if visible. Color scheme emulation is not a board preference change.'};
  await writeFile(join(dir,'summary.json'),JSON.stringify({summary,results},null,2),{mode:0o600});
  console.log('UX_LAYOUT_SUMMARY',JSON.stringify(summary));
  assert.equal(summary.failed,0,'Native focused UX gate failed; inspect summary.json');
}finally{await browser.close();}
