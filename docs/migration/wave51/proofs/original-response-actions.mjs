// Run only against the isolated original 1bf00bae local-only application.
import {createRequire} from "node:module";
import {randomUUID} from "node:crypto";
import {resolve,join} from "node:path";
import {mkdir,writeFile} from "node:fs/promises";
import assert from "node:assert/strict";
const [webui,origin,out]=process.argv.slice(2);
assert.ok(webui&&origin&&out);
const {chromium,expect}=createRequire(resolve(webui,"package.json"))("@playwright/test");
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1192,height:756},colorScheme:"light",serviceWorkers:"block",permissions:["clipboard-read","clipboard-write"]});
const page=await context.newPage();
const answer="Wave 49 comparison answer. **Two fields** remain visible.";
const prompt="Return the scripted Wave 49 comparison answer.";
const token="Wave 49 comparison answer.";
const result={source:"1bf00bae37bf06234271b6e16e014f2395b3d335",localOnly:true,scriptedProvider:true,viewport:[]};
await mkdir(out,{recursive:true});
try{
  await context.route("**/*",route=>{
    const url=new URL(route.request().url());
    return url.origin===origin||["data:","blob:"].includes(url.protocol)?route.continue():route.abort();
  });
  let calls=0,phase=null,round=0;
  const actions=[];
  await page.route("**/chat/completions",async route=>{
    const req=route.request().postDataJSON();
    if(req.stream!==true)return route.fulfill({contentType:"application/json",body:JSON.stringify({id:"qa",object:"chat.completion",created:0,model:"fixture",choices:[{index:0,finish_reason:"stop",message:{role:"assistant",content:"Board"}}]})});
    calls++;
    const chunk=(delta,finish_reason=null)=>({id:"qa",object:"chat.completion.chunk",created:0,model:"fixture",choices:[{index:0,delta,finish_reason}]});
    let delta={role:"assistant",content:answer},finish="stop";
    if(phase&&req.tools?.length===2&&req.tools.some(t=>t.function.name==="link_notes")){
      assert.deepEqual(req.tools.map(t=>t.function.name).sort(),["link_notes","write_note"]);
      if(round++===0){
        const a=randomUUID(),b=randomUUID();
        delta={tool_calls:[
          {index:0,id:"a",type:"function",function:{name:"write_note",arguments:JSON.stringify({note_id:a,label:phase+" Root",content:"first",note_type:"rectangle"})}},
          {index:1,id:"b",type:"function",function:{name:"write_note",arguments:JSON.stringify({note_id:b,label:phase+" Branch",content:"second",note_type:"rectangle"})}},
          {index:2,id:"c",type:"function",function:{name:"link_notes",arguments:JSON.stringify({sourceId:a,targetId:b,label:"relates"})}}
        ]};finish="tool_calls";
      }else delta={content:"Created diagram"};
    }
    await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk(delta))+"\n\ndata: "+JSON.stringify(chunk({},finish))+"\n\ndata: [DONE]\n\n"});
  });
  const opt={timeout:45000};
  await page.goto(origin+"/local");
  await expect(page.getByRole("heading",{name:"On this device"})).toBeVisible(opt);
  await page.getByRole("list",{name:"On this device"}).getByText("New Board").click();
  await expect(page).toHaveURL(/\/local\/.+/,opt);
  const island=page.locator('[data-coachmark="ai-island"]');
  await expect(island).toBeVisible(opt);
  await expect(island.locator("textarea")).toBeDisabled(opt);
  await page.screenshot({path:join(out,"original-desktop-no-model.png"),animations:"disabled"});
  await page.setViewportSize({width:430,height:756});
  await expect(island).toBeHidden(opt);
  await page.screenshot({path:join(out,"original-430-no-model.png"),animations:"disabled"});
  result.viewport.push({width:430,height:756,composerVisible:false,sourceClass:"hidden md:flex"});
  await page.setViewportSize({width:1192,height:756});
  await page.getByRole("button",{name:"Agent settings"}).click();
  await page.getByRole("button",{name:"Model providers"}).click();
  await page.getByPlaceholder(/sk-/).fill("sk-fixture-no-real-key");
  await page.getByRole("button",{name:"Save",exact:true}).click();
  await page.keyboard.press("Escape");
  const input=page.getByPlaceholder(/Ask about this board/);
  await expect(input).toBeEnabled(opt);
  await input.fill(prompt);await input.press("Enter");
  await expect(page.getByText(token,{exact:false}).first()).toBeVisible(opt);
  await expect(page.getByRole("button",{name:"Dismiss",exact:true})).toBeVisible(opt);
  const controls=await page.getByRole("button").evaluateAll(els=>els.filter(e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0).map(e=>({label:e.getAttribute("aria-label")||e.getAttribute("title")||e.textContent?.trim(),disabled:e.disabled})).filter(e=>e.label));
  await page.screenshot({path:join(out,"original-desktop-answer.png"),animations:"disabled"});
  await page.setViewportSize({width:430,height:756});
  await expect(island).toBeHidden(opt);await expect(page.getByRole("button",{name:"Dismiss",exact:true})).toBeHidden(opt);
  await page.screenshot({path:join(out,"original-430-answer-hidden.png"),animations:"disabled"});
  result.viewport.push({width:430,height:756,answerVisible:false,sourceClass:"hidden md:block"});
  await page.setViewportSize({width:1192,height:756});
  await expect(page.getByRole("button",{name:"Dismiss",exact:true})).toBeVisible(opt);
  const copy=page.getByRole("button",{name:"Copy current answer to the clipboard"});
  if(await copy.count()===1&&await copy.isVisible()){await copy.click();result.clipboardExact=await page.evaluate(()=>navigator.clipboard.readText())===answer;}
  assert.equal(result.clipboardExact,true);
  const localBoard=new URL(page.url()).pathname.split("/")[2];
  const durable=()=>page.evaluate(async id=>{
    const db=await new Promise((resolve,reject)=>{const req=indexedDB.open("dim0");req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
    const get=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
    try{
      const tx=db.transaction(["snapshots","oplog"],"readonly");
      const [snap,tail]=await Promise.all([get(tx.objectStore("snapshots").get(id)),get(tx.objectStore("oplog").getAll(IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER])))]);
      const nodes=new Map((snap?.content?.nodes??[]).map(n=>[n.id,n]));
      const edges=new Map((snap?.content?.edges??[]).map(e=>[e.id,e]));
      for(const row of tail.filter(row=>row.seq>(snap?.seq??0)).sort((a,b)=>a.seq-b.seq)){
        for(const op of row.batch.ops??[]){
          if(op.type==="node.add")nodes.set(op.node.id,op.node);
          if(op.type==="node.remove")nodes.delete(op.id??op.node?.id);
          if(op.type==="node.update"&&nodes.has(op.id))nodes.set(op.id,{...nodes.get(op.id),...op.patch});
          if(op.type==="edge.add")edges.set(op.edge.id,op.edge);
          if(op.type==="edge.remove")edges.delete(op.id??op.edge?.id);
        }
      }
      return {nodes:[...nodes.values()],edges:[...edges.values()]};
    }finally{db.close();}
  },localBoard);
  let before=await durable();
  for(const [kind,label,nodeDelta,edgeDelta] of [["Notify","Convert current answer to a sticky note",1,0],["Mapify","Convert current answer to a mind map",2,1],["Schemify","Convert current answer to a schema",2,1]]){
    phase=kind;round=0;const start=calls;
    await page.getByRole("button",{name:label,exact:true}).click();
    await expect.poll(async()=>{const r=await durable();return [r.nodes.length,r.edges.length]},opt).toEqual([before.nodes.length+nodeDelta,before.edges.length+edgeDelta]);
    const now=await durable(),fresh=now.nodes.filter(n=>!before.nodes.some(b=>b.id===n.id));
    if(kind==="Notify"){assert.equal(calls,start);assert.ok(JSON.stringify(fresh).includes(answer))}
    else assert.ok(calls>start);
    actions.push({kind,nodeDelta,edgeDelta,providerCalls:calls-start,confirmation:"original local action directly launches",createdIds:fresh.map(n=>n.id)});
    await page.screenshot({path:join(out,"original-action-"+kind+".png"),animations:"disabled"});
    before=now;phase=null;
  }
  result.actions=actions;
  await page.getByRole("button",{name:"Dismiss",exact:true}).click();
  await expect(page.getByRole("button",{name:"Dismiss",exact:true})).toHaveCount(0,opt);
  await island.getByRole("button",{name:"Open full chat",exact:true}).click();
  const dialog=page.getByRole("dialog",{name:"Board Assistant"});
  await expect(dialog).toContainText(token,opt);
  await page.setViewportSize({width:430,height:756});
  await expect(dialog).toBeVisible(opt);
  await page.screenshot({path:join(out,"original-430-drawer.png"),animations:"disabled"});
  result.drawer430=await dialog.boundingBox();result.controlsDesktop=controls;result.dismissed=true;result.modelCalls=calls;result.passed=true;
  await writeFile(join(out,"original-actions-result.json"),JSON.stringify(result,null,2));console.log("ORIGINAL_RESPONSE_ACTIONS_PASS",JSON.stringify(result));
}finally{await context.close();await browser.close();}
