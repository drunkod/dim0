/** Final targeted checks only on a fresh synthetic v2 board, after all other scripts. */
import assert from "node:assert/strict"
import {readFile,mkdir,writeFile} from "node:fs/promises"
import {join} from "node:path"
import {createRequire} from "node:module"

const root=process.env.VLAD_ROOT,o=process.env.PATCHBOARD_PRIVATE_ORIGIN,board=process.env.DIM0_268_PORTABLE_BOARD_ID
assert.equal(process.env.VLAD_STORY_RESET_QA,"1")
assert.match(root,/\/dim0-vlad-native\.[a-z0-9]+$/i)
assert.match(o,/^http:\/\/localhost:\d+$/)
const json=async file=>JSON.parse(await readFile(join(root,file),"utf8"))
const n=await json("native-evidence.json"), story=await json("native-story-evidence.json")
assert.equal(n.private,true);assert.equal(n.board,board);assert.equal(story.board,board);assert.equal(story.version,"native-ux-v2")
const {chromium,expect}=createRequire(join(process.env.VLAD_REPO,"webui","package.json"))("@playwright/test")
const b=await chromium.launch({executablePath:"/Applications/Helium.app/Contents/MacOS/Helium",headless:true,
 args:["--no-first-run","--disable-background-networking","--no-proxy-server","--host-resolver-rules=MAP localhost 127.0.0.1"]})
const out=join(root,"ux-extra");await mkdir(out,{recursive:true,mode:0o700})
const results=[]
try{
const c=await b.newContext({viewport:{width:430,height:900},hasTouch:true,serviceWorkers:"block",storageState:join(root,"isolated-auth.json")})
const api=o+"/patchboard-private/api/"
await c.route("**/*",route=>{
 const r=route.request(),u=new URL(r.url())
 return u.origin===o&&!u.pathname.includes("assistant-code/run")?route.continue():route.abort()
})
const p=await c.newPage(),opt={timeout:15000}
for(const id of (process.env.VLAD_VIEWS||"07,23,02").split(",")){
 const v=n.index.find(x=>x.variant===id),rec={id,result:"FAIL"}
 try{
  const path=api+"applet-state", body={board_id:board,note_id:v.focus}
  const state=async()=>{const r=await c.request.get(path+"?"+new URLSearchParams(body));assert.equal(r.status(),200);return await r.json()}
  const source=new URL(v.view,o)
  assert.equal(source.origin,o);assert.equal(source.searchParams.get("center"),v.focus)
  if(id==="07"){
    const old=await state()
    if(old.value?.stage===1){
      assert.ok(old.value.view===1&&!old.value.linked&&!old.value.analyst&&!old.value.receipt&&!old.value.refusals.length&&!old.value.archived.length)
      const res=await c.request.post(path,{headers:{origin:o},data:{...body,expected_version:old.version,value:{}}})
      assert.equal(res.status(),200)
    }else assert.ok(!old.value?.stage)
  }
  await p.setViewportSize({width:430,height:900})
  await p.goto(source.href,{waitUntil:"domcontentloaded"})
  const box=p.locator("dialog.analyst-focus:modal .applet-root")
  await expect(box).toBeVisible(opt)
  if(id==="07"){
    const action=box.getByRole("button",{name:"Подготовить макет выгрузки",exact:true})
    for(const width of [1440,430,320]){
      await p.setViewportSize({width,height:900});await p.waitForTimeout(200)
      await box.evaluate(el=>el.parentElement.scrollTop=0)
      await expect(action).toBeVisible(opt)
      const covered=await action.evaluate(el=>{const r=el.getBoundingClientRect();return !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))||r.left<0||r.right>innerWidth||r.bottom>innerHeight})
      await p.screenshot({path:join(out,"07-start-"+width+".png")})
      assert.equal(covered,false,"First action not fully in the initial viewport")
    }
    rec.first=true
    await p.evaluate(()=>document.documentElement.style.fontSize="125%")
    await p.waitForTimeout(200)
    assert.ok(await box.evaluate(el=>el.scrollWidth<=el.clientWidth+2))
    rec.text125=true
    await p.evaluate(()=>document.documentElement.style.fontSize="")
    await action.tap(opt);await expect(box.locator("#v07-verified")).toBeVisible(opt)
    await box.evaluate(el=>el.parentElement.scrollTop=0)
    const session=await c.newCDPSession(p)
    const point=(y)=>[{x:152,y,id:1}]
    await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:point(780)})
    for(const y of [730,655,591,513,411,360])await session.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:point(y)})
    await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]})
    await expect.poll(()=>box.evaluate(el=>el.parentElement.scrollTop),{timeout:3000}).toBeGreaterThan(30)
    rec.touch=true
    await expect.poll(async()=>(await state()).value?.stage,opt).toBe(1)
    const after=await state()
    assert.ok(!after.value.linked&&!after.value.analyst&&!after.value.receipt&&after.value.stage===1&&after.value.view===1)
    const reset=await c.request.post(path,{headers:{origin:o},data:{...body,expected_version:after.version,value:{}}})
    assert.equal(reset.status(),200)
    await p.reload({waitUntil:"domcontentloaded"});await expect(action).toBeVisible(opt)
  }else if(id==="23"){
    const choices=box.locator("button[aria-pressed]")
    await expect(choices).toHaveCount(3,opt);rec.modes=0
    for(const width of [900,430,320]){
      await p.setViewportSize({width,height:900})
      for(const i of [1,2,0]){
        await choices.nth(i).click(opt);await expect(choices.nth(i)).toHaveAttribute("aria-pressed","true",opt)
        await expect(box.locator('button[aria-pressed="true"]')).toHaveCount(1,opt)
        assert.ok(await box.evaluate(el=>el.scrollWidth<=el.clientWidth+2&&[...el.querySelectorAll("button")].every(e=>e.scrollWidth<=e.clientWidth+2)))
        rec.modes++
      }
    }
  }else if(id==="02"){
    const href=o+"/boards/"+board+"/sheets/"+v.nodes.notes
    await expect(p.getByRole("link",{name:"Заполнить лист аналитика"}).first()).toHaveAttribute("href",href,opt)
    await p.setViewportSize({width:1440,height:900});await p.goto(href,{waitUntil:"domcontentloaded"})
    const editor=p.locator('[contenteditable="true"] table').filter({hasText:"Запись аналитика"}).first()
    await expect(editor).toBeVisible(opt)
    const lines=["Учебный факт: статический отчёт","Гипотеза: проверить роль","Проверка: дата документа"]
    const cells=editor.locator("tr")
    for(let i=0;i<3;i++){
      const cell=cells.nth(i+1).locator("td").last()
      const current=(await cell.innerText()).trim()
      if(current.includes(lines[i]))continue
      assert.equal(current,"—")
      await cell.click(opt);await p.keyboard.press("Meta+ArrowRight");await p.keyboard.insertText(" "+lines[i])
      await expect(cell).toContainText(lines[i],opt)
    }
    await expect.poll(async()=>{const res=await c.request.get(api+"canvas/entity?board_id="+board+"&entity_id="+v.nodes.notes); const text=(await res.json()).payload.content.markdown;return lines.filter(x=>text.includes(x)).length},opt).toBe(3)
    await p.reload({waitUntil:"domcontentloaded"})
    for(const x of lines)await expect(editor).toContainText(x,opt)
    rec.sheetRows=3
  }
  rec.result="PASS"
 }catch(e){rec.issue=e.message.split("\n").slice(0,4).join(" ").slice(0,180)}
 console.log("EXTRA",JSON.stringify(rec));results.push(rec)
}
await writeFile(join(out,"result.json"),JSON.stringify(results,null,2))
assert.ok(results.every(r=>r.result==="PASS"))
}finally{await b.close()}
