import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

// Observe the public canvas transform and rendered chrome, not an injected store.
async function geometry(page){
  return page.locator("[data-canvas-host]").evaluate(host=>{
    const rect=host.getBoundingClientRect();
    const matrix=new DOMMatrix(getComputedStyle(host.children[1]).transform);
    let top=rect.top,bottom=rect.bottom;
    for(const el of document.querySelectorAll("[data-fit-edge]")){
      if(!el.getClientRects().length)continue;
      const r=el.getBoundingClientRect();
      if(el.dataset.fitEdge==="top")top=Math.max(top,r.bottom);
      else bottom=Math.min(bottom,r.top);
    }
    return {x:-matrix.e/matrix.a,y:-matrix.f/matrix.d,z:matrix.a,
      left:rect.left,top:rect.top,width:rect.width,height:rect.height,safeTop:top,safeBottom:bottom};
  });
}
// Record every distinct DOM camera transform, including intermediate style
// values in a mutation batch. Sampling once after the writes misses jumps.
async function startCameraTrace(page){
  await page.evaluate(()=>{
    window.__layoutCameraObserver?.disconnect();
    const overlay=document.querySelector("[data-canvas-host]").children[1];
    const record=value=>{
      const css=document.createElement("div").style;css.cssText=value||"";
      const transform=css.transform||"none";
      const trace=window.__layoutCameraTrace;
      if(trace.at(-1)?.transform!==transform)trace.push({ms:performance.now(),transform});
    };
    window.__layoutCameraTrace=[];
    record(overlay.getAttribute("style"));
    window.__layoutCameraObserver=new MutationObserver(records=>{
      for(const entry of records)record(entry.oldValue);
      record(overlay.getAttribute("style"));
    });
    window.__layoutCameraObserver.observe(overlay,{attributes:true,attributeFilter:["style"],attributeOldValue:true});
  });
}
const cameraTrace=page=>page.evaluate(()=>window.__layoutCameraTrace);
const cameraEqual=(a,b)=>Math.abs(a.x-b.x)<0.001&&Math.abs(a.y-b.y)<0.001&&Math.abs(a.z-b.z)<0.00001;

function inside(g,p){
  const pos=p.properties.nodePosition.position, size=p.properties.nodeSize.size;
  const x=g.left+(pos.x-g.x)*g.z,y=g.top+(pos.y-g.y)*g.z;
  return x>=g.left-2&&y>=g.safeTop-2&&x+size.width*g.z<=g.left+g.width+2&&y+size.height*g.z<=g.safeBottom+2;
}
async function snapshot(page,api,board){
  const reply=await api(page,"canvas?board_id="+board);
  assert.equal(reply.status,200);
  return reply.body.entities;
}
export {pause,geometry,startCameraTrace,cameraTrace,cameraEqual,inside,snapshot};

export async function canvasGenerationProof({board,origin,owner,api,authorize,connect,success,evidence,diagnostics}){
  const page=owner.page, url=origin+"/boards/"+board;
  const shots=join(evidence,"diagnostics");
  const trace=[], step=(label,fn)=>diagnostics.step(page,label,null,fn);
  const fixture=JSON.parse(await readFile(process.env.DIM0_CANVAS_LAYOUT_FIXTURE||new URL("./canvas-layout-fixture.json",import.meta.url),"utf8"));
  assert.equal(fixture.entities.filter(e=>e.kind==="node").length,9);
  assert.equal(fixture.entities.filter(e=>e.kind==="link").length,5);
  const ids=new Map(fixture.entities.map(e=>[e.payload.id,randomUUID()]));
  const entities=fixture.entities.map(e=>{
    const payload={...e.payload,id:ids.get(e.payload.id),graphUid:board};
    if(e.kind==="link"){payload.source=ids.get(payload.source);payload.target=ids.get(payload.target);}
    return {...e,payload};
  });
  const grant=await authorize(owner,board,"board:read board:write","Canvas layout fixture");
  const client=await connect(grant);
  const call=(name,args)=>client.callTool({name,arguments:args}).then(success);
  const fit=()=>page.getByRole("button",{name:/Fit board|Показать всю доску/});
  // Observe actual canvas paint calls from the existing renderer. No production
  // debug state or renderer substitution: forward each original call untouched.
  await page.addInitScript(()=>{
    const paints=[];window.__overviewTitlePaints=paints;
    const original=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...rest){
      if(/^600 [0-9.]+px sans-serif$/.test(this.font)&&this.globalAlpha===1){
        const m=this.getTransform();
        paints.push({text:String(text),font:this.font,x,y,worldWidth:this.measureText(String(text)).width,transform:[m.a,m.b,m.c,m.d,m.e,m.f]});
        if(paints.length>3000)paints.splice(0,1000);
      }
      return original.call(this,text,x,y,...rest);
    };
  });
  await page.setViewportSize({width:1192,height:756});
  await navigateStyled(page,url);
  await expect(fit()).toBeVisible({timeout:30000});
  await pause(500);
  const initial=await geometry(page);
  const generationId=randomUUID();
  const generation=(phase,extra={})=>call("canvas_generation",{board_id:board,generation_id:generationId,phase,...extra});
  await startCameraTrace(page);
  await step("slow MCP delivery: nine cards and five links",async()=>{
    assert.equal((await generation("begin",{entity_ids:entities.map(e=>e.payload.id)})).active,true);
    for(const [index,entity] of entities.entries()){
      const created=await call("create_canvas_entity",{board_id:board,kind:entity.kind,payload:entity.payload});
      assert.equal(created.id,entity.payload.id);
      if(index===0){
        const early=await client.callTool({name:"canvas_generation",arguments:{board_id:board,generation_id:generationId,phase:"complete"}});
        assert.equal(early.isError,true,"cannot complete an incomplete manifest");
      }
      await pause(450);
      assert.equal((await cameraTrace(page)).length,1,"camera moved before generation completed");
    }
    assert.equal((await snapshot(page,api,board)).length,14);
    await pause(1800); // exceeds fallback poll interval while the barrier is active
    assert.equal((await cameraTrace(page)).length,1);
    trace.push({label:"generation-active",camera:await cameraTrace(page),entities:14});
    assert.equal((await generation("complete")).active,false);
  });
  async function checkFit(label){
    await expect.poll(async()=>{
      const rows=await snapshot(page,api,board),g=await geometry(page);
      return rows.length===14&&rows.filter(r=>r.kind==="node").every(r=>inside(g,r.payload))&&g.z<1;
    },{timeout:30000,message:label}).toBe(true);
    await pause(750);
    const g=await geometry(page);
    const rows=await snapshot(page,api,board);
    assert.ok(rows.filter(r=>r.kind==="node").every(r=>inside(g,r.payload)),label);
    trace.push({label,geometry:g,nodes:9,links:5});
    if(label==="desktop-overview"||label==="mobile-overview"){
      const named=entities.filter(e=>e.kind==="node"&&["mini-app","code-sandbox"].includes(e.payload.style.type));
      assert.equal(named.length,4);
      const capture=async()=>page.evaluate(z=>window.__overviewTitlePaints.filter(p=>Math.abs(Number.parseFloat(p.font.split(" ")[1])*z-12)<0.2),g.z);
      const rendered=async()=>{
        const groups=new Map();
        for(const p of await capture()){
          const key=p.transform.map(n=>Math.round(n*100)/100).join(",");
          const lines=groups.get(key)??new Map();lines.set(p.y,p);groups.set(key,lines);
        }
        return [...groups.values()].map(lines=>[...lines.values()].sort((a,b)=>a.y-b.y));
      };
      const expected=named.map(e=>e.payload.label.markdown.trim().replace(/\s+/g," "));
      await expect.poll(async()=>{const groups=await rendered();return expected.every(title=>groups.some(lines=>lines.map(p=>p.text).join(" ")===title));},{timeout:10000,message:"actual readable custom-card titles at "+label}).toBe(true);
      const groups=await rendered();
      for(const row of named){
        const title=row.payload.label.markdown.trim().replace(/\s+/g," ");
        const lines=groups.find(items=>items.map(p=>p.text).join(" ")===title);
        const size=row.payload.properties.nodeSize.size;
        assert.ok(lines.every(p=>p.x>=0&&p.x+p.worldWidth<=size.width&&p.y+12/g.z<=size.height),title+" stays inside card");
      }
      await writeFile(join(shots,label+"-titles.json"),JSON.stringify({zoom:g.z,expected,screenFont:12,actualPaint:true,contained:true},null,2));
      console.log("OVERVIEW_TITLE_PAINT_PASS",label,JSON.stringify(expected));
    }
    await page.screenshot({path:join(shots,label+".png")});
    console.log("CANVAS_LAYOUT_PASS",label,JSON.stringify(g));
    return g;
  }
  await step("empty board to populated overview",()=>checkFit("desktop-overview"));
  assert.equal((await cameraTrace(page)).length,2,"exactly one automatic camera change after completion");
  trace.push({label:"generation-completed",camera:await cameraTrace(page)});
  await page.setViewportSize({width:430,height:756});
  await step("resize narrow overview",()=>checkFit("mobile-overview"));
  await page.setViewportSize({width:1192,height:756});
  await step("resize desktop overview",()=>checkFit("desktop-resized"));
  await step("manual camera saved across reload",async()=>{
    await page.getByRole("button",{name:"Reset zoom to 100%"}).click();
    await expect.poll(async()=>(await geometry(page)).z).toBe(1);
    await pause(350);
    const manual=await geometry(page);
    await navigateStyled(page,page.url());
    await expect.poll(async()=>(await geometry(page)).z,{timeout:30000}).toBe(1);
    await pause(800);
    const restored=await geometry(page);
    assert.ok(Math.abs(manual.x-restored.x)<1&&Math.abs(manual.y-restored.y)<1);
    await page.screenshot({path:join(shots,"manual-reload.png")});
    trace.push({label:"manual-reload",geometry:restored});
  });
  await step("explicit fit and reload",async()=>{
    await fit().click();
    await checkFit("explicit-fit");
    await navigateStyled(page,page.url());
    await checkFit("reload-overview");
  });
  await step("deep link takes precedence",async()=>{
    const target=entities.find(e=>e.key==="artifact").payload;
    await navigateStyled(page,url+"?center="+target.id);
    await expect.poll(async()=>(await geometry(page)).z,{timeout:30000}).toBe(1);
    await pause(1000);
    const g=await geometry(page);
    const p=target.properties.nodePosition.position,s=target.properties.nodeSize.size;
    assert.ok(Math.abs((p.x+s.width/2-g.x)*g.z-g.width/2)<3);
    await page.screenshot({path:join(shots,"deep-link.png")});
    trace.push({label:"deep-link",geometry:g});
  });
  await fit().click();
  await checkFit("restored-overview");
  await writeFile(join(shots,"canvas-layout-trace.json"),JSON.stringify({initial,trace,originalFixture:!!process.env.DIM0_CANVAS_LAYOUT_FIXTURE},null,2));

  await step("manual pan during a second declared generation",async()=>{
    const second=randomUUID();
    const make=(offset)=>({...structuredClone(entities[0].payload),id:randomUUID(),
      label:{markdown:"Generated camera fixture "+offset},
      properties:{...structuredClone(entities[0].payload.properties),nodePosition:{type:"position",position:{x:2400+offset,y:1800+offset}}}});
    const a=make(0),b=make(400);
    await fit().click();await pause(450);
    await startCameraTrace(page);
    const beforePan=await geometry(page);
    const begin=await call("canvas_generation",{board_id:board,generation_id:second,phase:"begin",entity_ids:[a.id,b.id]});
    assert.equal(begin.active,true);
    await call("create_canvas_entity",{board_id:board,kind:"node",payload:a});
    await pause(1800);
    assert.equal((await cameraTrace(page)).length,1,"camera moved before manual pan");
    await page.keyboard.press("h");
    await page.mouse.move(1100,400);await page.mouse.down();
    await page.mouse.move(1010,450,{steps:5});await page.mouse.up();
    await pause(450);
    const manual=await geometry(page);
    assert.ok(!cameraEqual(manual,beforePan),"manual pan must actually move the camera");
    const atPan=(await cameraTrace(page)).length;
    assert.ok(atPan>1,"manual pan must emit camera transforms");
    await call("create_canvas_entity",{board_id:board,kind:"node",payload:b});
    await pause(1800);
    assert.equal((await call("canvas_generation",{board_id:board,generation_id:second,phase:"complete"})).active,false);
    await pause(2200);
    assert.ok(cameraEqual(await geometry(page),manual),"completion overrode manual pan");
    assert.equal((await cameraTrace(page)).length,atPan);
    const panTrace=await cameraTrace(page);
    await navigateStyled(page,page.url());await expect(fit()).toBeVisible({timeout:30000});
    await expect.poll(async()=>cameraEqual(await geometry(page),manual)).toBe(true);
    trace.push({label:"manual-pan-during-generation",camera:panTrace,manual});
  });
  await step("tiny placeholder retains glyph without unreadable title",async()=>{
    const sample=entities.find(e=>e.key==="workbench").payload;
    const tiny={...structuredClone(sample),id:randomUUID(),label:{markdown:"TINY PLACEHOLDER SENTINEL"},
      properties:{...structuredClone(sample.properties),nodePosition:{type:"position",position:{x:1500,y:100}},nodeSize:{type:"size",size:{width:60,height:60}}}};
    await call("create_canvas_entity",{board_id:board,kind:"node",payload:tiny});
    await expect.poll(async()=> (await snapshot(page,api,board)).some(r=>r.id===tiny.id)).toBe(true);
    await fit().click();
    await expect.poll(async()=>{const g=await geometry(page);return g.z<0.35&&inside(g,tiny)}, {timeout:30000}).toBe(true);
    await pause(500);
    const g=await geometry(page);
    assert.ok(60*g.z<72);
    assert.equal(await page.evaluate(()=>window.__overviewTitlePaints.some(p=>p.text.includes("TINY PLACEHOLDER"))),false);
    assert.equal(await page.locator('[data-node-id="'+tiny.id+'"]').count(),0);
    const canonical=(await snapshot(page,api,board)).find(r=>r.id===tiny.id);
    assert.deepEqual(canonical.payload.properties.nodeSize.size,{width:60,height:60});
    await page.screenshot({path:join(shots,"tiny-overview-placeholder.png")});
  });
  await writeFile(join(shots,"canvas-generation-result.json"),JSON.stringify({initial,trace,zeroBeforeComplete:true,oneAfterComplete:true,manualPanPreserved:true},null,2));
  await client.close();
  console.log("CANVAS_GENERATION_BROWSER_PASS");
}
