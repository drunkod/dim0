import {chromium} from 'playwright'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.QA_CHROME||'/tmp/chromium', args:['--no-sandbox','--disable-dev-shm-usage']})
try {
 const page=await browser.newPage()
 const errors=[], external=[]
 page.on('pageerror',e=>errors.push(String(e)))
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url());if(u.origin!=="http://localhost"){external.push(u.origin);return r.abort()}
  if(u.pathname==='/app.js') return r.fulfill({contentType:'text/javascript',body:await readFile('qa/app.js')})
  return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><main id=root></main><script type=module src=/app.js></script>'})
 })
 await page.goto('http://localhost/inspect')
 if(!await page.evaluate(()=>typeof window.run393==='function'))throw Error("Bundle initialization failed: "+errors)
 const rows=[]
 for(const k of ['fixed-board','fixed-inspect','fixed-export','fixed-live-export','legacy-inspect','legacy-export']){
  rows.push(await page.evaluate(k=>window.run393(k),k))
 }
 const misses=[]
 for(const [i,r] of rows.entries()){
   try{
    assert.equal(r.writes,0); assert.equal(r.deletes,0); assert.equal(r.controls,0);assert.equal(r.scripts,0)
    assert.equal(r.reads,r.kind.startsWith('legacy')?1:0)
    assert.equal(r.body,r.kind.startsWith('legacy')?'Legacy applet control':'Explicit-save preview unavailable')
    if(r.kind.endsWith('export')){assert(r.overlay)}
   }catch(e){misses.push([r.kind,e.message])}
 }
 if (rows[2].rasterSHA!==rows[3].rasterSHA) misses.push(["live-export","fixed output differs between live editor and hidden form"])
 console.log(JSON.stringify({version:browser.version(),rows,misses,errors,external}))
 if(misses.length||errors.length||external.length)process.exitCode=1
} finally {await browser.close()}
