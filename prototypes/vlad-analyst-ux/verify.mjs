import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const url = new URL(process.env.GALLERY_URL || 'http://127.0.0.1:61057/?live=1');
if (!['127.0.0.1','localhost'].includes(url.hostname)) throw Error('Loopback only');
const browser=process.env.HELIUM || '/Applications/Helium.app/Contents/MacOS/Helium';
const profile=await fs.mkdtemp(join(tmpdir(),'vlad-ux-helium-'));
let child=spawn(browser,['--headless=new','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'--no-first-run','--disable-background-networking','about:blank'],{stdio:'ignore'});
let sock;
let signal='init';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn, duration=8000) {
  const end=Date.now()+duration;
  let error;
  while(Date.now()<end) {try {const a=await fn();if(a)return a} catch(e){error=e} await delay(80);}
  throw Error('Timed out: '+String(error||fn).slice(0,200));
}
try {
  const port=await waitFor(async()=>Number((await fs.readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]));
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  const tab=pages.find(x=>x.type==='page');
  sock=new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((ok,no)=>{sock.onopen=ok;sock.onerror=no});
  let id=0; const pending=new Map();
  sock.onmessage=e=>{const x=JSON.parse(e.data); const p=pending.get(x.id); if(!p)return;pending.delete(x.id);x.error?p.no(Error(x.error.message)):p.ok(x.result)};
  const call=(method,params={})=>new Promise((ok,no)=>{const xid=++id; pending.set(xid,{ok,no});sock.send(JSON.stringify({id:xid,method,params}));setTimeout(()=>{if(pending.delete(xid))no(Error(method+' timeout at '+signal));},16000).unref()});
  const ev=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.result?.description||'Browser error');return r.result.value};
  const get=(k,substr='')=>ev(`document.querySelector(${JSON.stringify(k)})?.textContent?.includes(${JSON.stringify(substr)}) || false`);
  async function setViewport(w,h) {await call('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});}
  const out=process.env.EVIDENCE_DIR;
  if(out)await fs.mkdir(out,{recursive:true});
  await call('Page.enable');
  let tested=[];
  for(let i=1;i<=12;i++){
    const v=String(i).padStart(2,'0');url.searchParams.set('view',v);
    signal='view '+v;
    await setViewport(1440,1000);
    if(i===1)await call('Page.navigate',{url:url.href});
    else assert(await ev(`(()=>{const b=document.querySelector('[data-view-id="${v}"]');if(!b)return false;b.click();return true;})()`));
    await waitFor(()=>ev(`document.querySelector('#app')?.dataset.view==='${v}' && !!document.querySelector('[data-action="run"]')`));
    const desktop=await ev(`(()=>{const a=document.querySelector('#app');return {layout:a.dataset.layout,title:document.querySelector('h1')?.textContent,flow:getComputedStyle(document.querySelector('.workspace')).gridTemplateAreas,width:document.documentElement.scrollWidth};})()`);
    assert(desktop.title&&desktop.layout&&desktop.flow!=='none'&&desktop.width<=1440,JSON.stringify(desktop));
    if(out){const x=await call('Page.captureScreenshot',{format:'png'});await fs.writeFile(join(out,`${v}.png`),Buffer.from(x.data,'base64'));}
    await setViewport(390,844);
    assert(await ev('document.documentElement.scrollWidth<=391'),'Mobile overflow '+v);
    tested.push({view:v,...desktop});
  }
  assert.equal(new Set(tested.map(x=>x.layout)).size,12);
  assert.equal(new Set(tested.map(x=>x.flow)).size,12);
  const api=async(mode,run=false)=>{
    if(!url.searchParams.has('live'))return null;
    const target=new URL(run?'/api/run':'/api/receipt?mode='+mode,url);
    const res=await fetch(target,run?{method:'POST',headers:{Origin:url.origin,'Content-Type':'application/json'},body:JSON.stringify({mode})}:{});
    assert.equal(res.status,200);const receipt=await res.json();
    assert(receipt?.id&&receipt.mode===mode&&receipt.files.length===5&&receipt.files.every(x=>x.bytes>0&&x.sha256?.length===64));return receipt;
  };
  if(url.searchParams.has('live')){
    const receipts=await Promise.all(['demo','prepared'].map(m=>api(m,process.env.EXECUTE_PYTHON==='1')));
    assert.equal(new Set(receipts.map(x=>x.id)).size,2);
  }
  const click=async selector=>{
    assert(await ev(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});if(!b||b.disabled)return false;b.click();return true;})()`),'Not actionable: '+selector);
  };
  const enabled=selector=>ev(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});return !!b&&!b.disabled})()`);
  const data=(key,value)=>ev(`document.querySelector('#app')?.dataset[${JSON.stringify(key)}]===${JSON.stringify(value)}`);
  if(!url.searchParams.has('live'))await click('[data-action="run"]');
  await waitFor(()=>enabled('[data-action="attach"]'));
  assert(await data('attached','false'));
  await click('[data-action="attach"]');await waitFor(()=>data('attached','true'));
  assert.equal(await ev('document.querySelectorAll("[data-file]").length'),5);
  for(let n=1;n<=2;n++){await click('[data-action="advance"]');await waitFor(()=>data('progress',String(n)));}
  await click('[data-action="reject"]');await waitFor(()=>data('rejected','true'));
  assert.equal(await enabled('[data-action="advance"]'),false,'Reject must block release');
  await click('[data-view-id="01"]');await waitFor(()=>data('view','01'));
  await call('Page.reload');await waitFor(()=>data('rejected','true'));
  await waitFor(()=>enabled('button[data-mode="prepared"]'));
  await click('button[data-mode="prepared"]');
  await waitFor(()=>data('mode','prepared'));
  if(!url.searchParams.has('live')){await waitFor(()=>enabled('[data-action="run"]'));await click('[data-action="run"]');}
  await waitFor(()=>enabled('[data-action="attach"]'));
  await click('[data-action="attach"]');await waitFor(()=>data('attached','true'));
  for(let n=1;n<=6;n++){await click('[data-action="advance"]');await waitFor(()=>data('progress',String(n)));}
  await click('[data-view-id="04"]');await waitFor(()=>data('view','04'));
  assert.equal(await ev('document.querySelectorAll("[data-node]").length'),12);
  assert.equal(await ev('document.querySelectorAll("[data-edge]").length'),12);
  console.log(url.searchParams.has('live')?'TWELVE_VIEW_MAC_HELIUM_PASS':'TWELVE_VIEW_FIXTURE_PASS',JSON.stringify(tested.map(x=>[x.view,x.layout,x.title])));
} finally {
  sock?.close();child.kill();
  await Promise.race([new Promise(r=>child.once('exit',r)),delay(2500)]);
  await fs.rm(profile,{recursive:true,force:true}).catch(()=>{});
}
