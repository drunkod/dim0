import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

const options={timeout:30000};

function camera(page){
  return page.locator("[data-canvas-host]").evaluate(host=>{
    const rect=host.getBoundingClientRect();
    const matrix=new DOMMatrix(getComputedStyle(host.children[1]).transform);
    let top=rect.top,bottom=rect.bottom;
    for(const edge of document.querySelectorAll("[data-fit-edge]")){
      if(!edge.getClientRects().length)continue;
      const box=edge.getBoundingClientRect();
      if(edge.dataset.fitEdge==="top")top=Math.max(top,box.bottom);
      else bottom=Math.min(bottom,box.top);
    }
    return {x:-matrix.e/matrix.a,y:-matrix.f/matrix.d,z:matrix.a,left:rect.left,top:rect.top,
      width:rect.width,height:rect.height,safeTop:top,safeBottom:bottom};
  });
}

async function traceCamera(page){
  await page.evaluate(()=>{
    const host=document.querySelector("[data-canvas-host]");
    const overlay=host.children[1];
    window.__presentationCameraTrace=[];
    const record=value=>{
      const style=document.createElement("div").style;style.cssText=value||"";
      const transform=style.transform||"none",trace=window.__presentationCameraTrace;
      if(trace.at(-1)?.transform!==transform)trace.push({ms:performance.now(),transform});
    };
    record(overlay.getAttribute("style"));
    window.__presentationCameraObserver?.disconnect();
    window.__presentationCameraObserver=new MutationObserver(records=>{
      for(const entry of records)record(entry.oldValue);
      record(overlay.getAttribute("style"));
    });
    window.__presentationCameraObserver.observe(overlay,{attributes:true,attributeFilter:["style"],attributeOldValue:true});
  });
}

const cameraTrace=page=>page.evaluate(()=>window.__presentationCameraTrace);
const closeCamera=(a,b)=>Math.abs(a.x-b.x)<0.02&&Math.abs(a.y-b.y)<0.02&&Math.abs(a.z-b.z)<0.0001;

function nodeBounds(entity){
  const p=entity.properties.nodePosition.position,s=entity.properties.nodeSize.size;
  return {x:p.x,y:p.y,width:s.width,height:s.height};
}

function fits(g,b){
  const x=g.left+(b.x-g.x)*g.z,y=g.top+(b.y-g.y)*g.z;
  return x>=g.left-2&&y>=g.safeTop-2&&x+b.width*g.z<=g.left+g.width+2&&y+b.height*g.z<=g.safeBottom+2;
}

function note(board,id,title,x,y,width=420,height=280){
  return {id,type:"note",version:1,graphUid:board,label:{markdown:title},content:{markdown:title+" body"},
    properties:{nodePosition:{type:"position",position:{x,y}},nodeSize:{type:"size",size:{width,height}},nodeZIndex:{type:"number",number:0}},
    style:{type:"rectangle",angle:0,groupIds:[],fillStyle:"solid",strokeColor:"#94a3b8",strokeWidth:2,strokeStyle:"solid",
      backgroundColor:"#ffffff",roughness:0,roundness:1,opacity:100,fontFamily:"sans-serif",fontSize:"M",textAlign:"left",textColor:"#172033",textStyle:"normal"}};
}

async function setLocale(page,locale){
  return page.evaluate(async value=>{
    const endpoint="/patchboard-private/api/account/preferences";
    const previous=await fetch(endpoint).then(response=>response.json());
    const response=await fetch(endpoint,{method:"PATCH",headers:{"content-type":"application/json"},
      body:JSON.stringify({locale:value,expected_version:previous.version,request_id:crypto.randomUUID()})});
    return {status:response.status,body:await response.json()};
  },locale);
}

/** Prove real presentation camera restore, viewport persistence, and compact localized controls. */
export async function presentationCameraProof({owner,board,origin,api,authorize,connect,success,save,evidence,diagnostics}){
  const page=owner.page,url=origin+"/boards/"+board,dir=join(evidence,"diagnostics"),stages=[];
  let stage="fixture setup",presentEvidence=null;
  const step=(name,fn)=>diagnostics.step(page,name,null,async()=>{stage=name;return fn();});
  const grant=await authorize(owner,board,"board:read board:write","Presentation camera proof");
  const client=await connect(grant),call=(name,args)=>client.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const fixtures=[note(board,randomUUID(),"Camera proof north note",-1600,-900),
    note(board,randomUUID(),"Camera proof south note",1900,1500)];
  const slide=note(board,randomUUID(),"Camera proof slide",-480,-270,960,540);
  slide.style.type="slide";
  slide.properties.slideName={type:"text",text:"Camera proof slide"};
  // A frame deliberately hides its own border/label during presentation. A
  // real Markdown note inside it is a visible-content witness, not a camera shim.
  const witness=note(board,randomUUID(),"Camera proof slide content",-210,-120,420,240);
  witness.style.type="sheet";
  const scene=[...fixtures,slide,witness];
  const witnessTitle=page.getByRole("button",{name:"Camera proof slide content",exact:true});
  const expectedCamera=g=>{
    const b=nodeBounds(slide),z=Math.min(g.width/(b.width*1.1),g.height/(b.height*1.1));
    return {x:b.x+b.width/2-g.width/(2*z),y:b.y+b.height/2-g.height/(2*z),z};
  };
  const measurePresentation=async()=>{
    const g=await camera(page),b=nodeBounds(slide),expected=expectedCamera(g);
    const dx=Math.abs((b.x+b.width/2-g.x)*g.z-g.width/2),dy=Math.abs((b.y+b.height/2-g.y)*g.z-g.height/2);
    const projected={x:g.left+(b.x-g.x)*g.z,y:g.top+(b.y-g.y)*g.z,width:b.width*g.z,height:b.height*g.z};
    const frameVisible=projected.x>=g.left-2&&projected.y>=g.top-2&&projected.x+projected.width<=g.left+g.width+2&&projected.y+projected.height<=g.top+g.height+2;
    const content=await witnessTitle.boundingBox().catch(()=>null);
    const contentVisible=!!content&&content.width>0&&content.height>0&&content.x>=g.left-2&&content.y>=g.top-2&&content.x+content.width<=g.left+g.width+2&&content.y+content.height<=g.top+g.height+2;
    const toolbar=page.getByRole("toolbar",{name:"Presentation controls"});
    const activeSlideId=await toolbar.getAttribute("data-active-slide-id").catch(()=>null);
    const state={camera:g,expected,slideBounds:b,projected,dx,dy,frameVisible,content,contentVisible,activeSlideId,expectedActiveSlideId:slide.id,activeSlideEvidence:activeSlideId?"toolbar data attribute":"single frame fixture and Present selects first frame; internal active ID not exposed",trace:await cameraTrace(page),controls:await toolbar.evaluate(el=>Array.from(el.querySelectorAll("button")).map(b=>({label:b.getAttribute("aria-label"),disabled:b.disabled}))).catch(()=>[])};
    return state;
  };
  const awaitCentered=async()=>{
    await expect.poll(async()=>{
      const sample=await measurePresentation();presentEvidence.samples.push(sample);
      return Number.isFinite(sample.camera.z)&&sample.camera.z>0&&sample.dx<3&&sample.dy<3&&sample.frameVisible&&sample.contentVisible&&closeCamera(sample.camera,sample.expected)&&(!sample.activeSlideId||sample.activeSlideId===slide.id);
    },{...options,message:"actual slide must settle centered, fit the host and render its content"}).toBe(true);
    const first=await measurePresentation();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const final=await measurePresentation();presentEvidence.samples.push(final);
    assert.ok(closeCamera(first.camera,final.camera),"centered slide camera is stable across two animation frames");
    assert.ok(final.dx<3,"slide is centered horizontally");
    assert.ok(final.dy<3,"slide is centered vertically");
    assert.ok(final.frameVisible&&final.contentVisible,"slide and its content fit the presentation viewport");
    assert.ok(closeCamera(final.camera,final.expected),"fit agrees with measured presentation host");
    await expect(witnessTitle).toBeVisible(options);
    return final;
  };
  try{
    for(const entity of scene){
      const created=await call("create_canvas_entity",{kind:"node",payload:entity});
      assert.equal(created.id,entity.id);
    }
    const listed=await api(page,"canvas?board_id="+board);
    assert.equal(listed.status,200);
    const created=listed.body.entities.filter(item=>scene.some(f=>f.id===item.payload.id));
    assert.equal(created.length,4,"MCP-created notes, slide and visible content witness are in the active board scope");
    assert.equal(created.filter(item=>item.payload.style.type==="slide").length,1,"one slide in fixture");
    await page.setViewportSize({width:1192,height:756});
    await navigateStyled(page,url);
    await expect(page.locator("[data-canvas-host]")).toBeVisible(options);
    await expect.poll(async()=>{
      const g=await camera(page);return g.z<1&&fixtures.every(item=>fits(g,nodeBounds(item)));
    },options).toBe(true);
    const overview=await camera(page);
    stages.push({stage:"initial overview auto-fit",camera:overview,notes:fixtures.map(nodeBounds)});
    await page.screenshot({path:join(dir,"presentation-camera-overview.png"),animations:"disabled"});

    await step("Slides panel and Present control enter presentation",async()=>{
      await page.getByRole("button",{name:"Slides",exact:true}).click();
      const panel=page.locator('[data-slot="sheet-content"]').filter({hasText:"Add Slide"});
      await expect(panel.getByRole("button",{name:"Present",exact:true})).toBeEnabled(options);
      await expect(panel.getByRole("button",{name:"Camera proof slide",exact:true})).toHaveCount(1,options);
      presentEvidence={entry:"overview",expectedSlideId:slide.id,slideBounds:nodeBounds(slide),witnessBounds:nodeBounds(witness),before:await camera(page),panelFrames:await panel.getByRole("button",{name:"Drag to reorder"}).count(),samples:[]};
      assert.equal(presentEvidence.panelFrames,1);
      await traceCamera(page);
      await panel.getByRole("button",{name:"Present",exact:true}).click();
      await expect(page.getByRole("toolbar",{name:"Presentation controls"})).toBeVisible(options);
      const presenting=await awaitCentered();
      assert.ok(!closeCamera(presenting.camera,overview),"presenting must move away from overview");
      stages.push({stage:"present",camera:presenting.camera,trace:presenting.trace,geometry:presenting});
      await save("diagnostics/presentation-overview-fit",presentEvidence);
      await page.screenshot({path:join(dir,"presentation-camera-present.png"),animations:"disabled"});
      await page.keyboard.press("Escape");
      await expect(page.getByRole("toolbar",{name:"Presentation controls"})).toHaveCount(0,options);
      await expect.poll(async()=>closeCamera(await camera(page),overview),options).toBe(true);
      stages.push({stage:"escape restores overview camera",camera:await camera(page),trace:await cameraTrace(page)});
    });

    await step("resize refits overview bounds",async()=>{
      await page.setViewportSize({width:430,height:840});
      await expect.poll(async()=>{
        const g=await camera(page);return g.z<1&&fixtures.every(item=>fits(g,nodeBounds(item)));
      },options).toBe(true);
      const narrow=await camera(page);
      assert.ok(!closeCamera(narrow,overview),"overview must actually refit");
      await navigateStyled(page,url);
      await expect.poll(async()=>{const g=await camera(page);return closeCamera(g,narrow)&&fixtures.every(item=>fits(g,nodeBounds(item)))},options).toBe(true);
      stages.push({stage:"narrow overview refit and reload",camera:narrow});
      await page.screenshot({path:join(dir,"presentation-camera-overview-430.png"),animations:"disabled"});
    });

    await step("manual pan and presentation restoration",async()=>{
      await page.setViewportSize({width:1192,height:756});
      await expect.poll(async()=>closeCamera(await camera(page),overview),options).toBe(true);
      await page.getByRole("button",{name:"Pan",exact:true}).click();
      await expect(page.getByRole("button",{name:"Pan",exact:true})).toHaveAttribute("aria-pressed","true");
      const before=await camera(page),host=page.locator("[data-canvas-host]"),box=await host.boundingBox();
      assert.ok(box);
      await page.mouse.move(box.x+box.width*.72,box.y+box.height*.55);
      await page.mouse.down();
      await page.mouse.move(box.x+box.width*.61,box.y+box.height*.63,{steps:6});
      await page.mouse.up();
      await expect.poll(async()=>camera(page),options).not.toEqual(before);
      const manual=await camera(page);
      await page.getByRole("button",{name:"Slides",exact:true}).click();
      const panel=page.locator('[data-slot="sheet-content"]').filter({hasText:"Add Slide"});
      presentEvidence={entry:"manual",expectedSlideId:slide.id,slideBounds:nodeBounds(slide),witnessBounds:nodeBounds(witness),before:manual,samples:[]};
      await traceCamera(page);
      await panel.getByRole("button",{name:"Present",exact:true}).click();
      await expect(page.getByRole("toolbar",{name:"Presentation controls"})).toBeVisible(options);
      await awaitCentered();
      await save("diagnostics/presentation-manual-fit",presentEvidence);
      await page.keyboard.press("Escape");
      await expect.poll(async()=>closeCamera(await camera(page),manual),options).toBe(true);
      const restored=await camera(page);
      stages.push({stage:"manual pan restored after presentation",before,manual,restored,trace:await cameraTrace(page)});
      await page.screenshot({path:join(dir,"presentation-camera-manual-restored.png"),animations:"disabled"});
      await page.setViewportSize({width:430,height:840});
      await expect.poll(async()=>closeCamera(await camera(page),manual),options).toBe(true);
      const resized=await camera(page);
      // Manual camera deliberately does not refit; clipping is allowed.
      await expect.poll(async()=>{const stored=await page.evaluate(id=>JSON.parse(localStorage.getItem("topix:graph-viewports")||"{}")[id+":"],board);return !!stored&&closeCamera({x:stored.x,y:stored.y,z:stored.zoom},manual)},options).toBe(true);
      await navigateStyled(page,url);
      await expect(page.locator("[data-canvas-host]")).toBeVisible(options);
      await expect.poll(async()=>closeCamera(await camera(page),manual),options).toBe(true);
      stages.push({stage:"manual camera preserved across resize and reload",manual,resized,reloaded:await camera(page)});
      await page.screenshot({path:join(dir,"presentation-camera-manual-reload.png"),animations:"disabled"});
    });

    await step("English and Russian controls fit and remain clickable at 430px",async()=>{
      for(const locale of ["en","ru"]){
        const result=await setLocale(page,locale);
        assert.equal(result.status,200,JSON.stringify(result));
        await navigateStyled(page,url);
        await expect(page.locator("[data-canvas-host]")).toBeVisible(options);
        await expect(page.locator("html")).toHaveAttribute("lang",locale,options);
        const labels=locale==="ru"?{slides:"Слайды",pan:"Перемещение",fit:"Показать всю доску",reset:"Сбросить масштаб до 100%"}:{slides:"Slides",pan:"Pan",fit:"Fit board",reset:"Reset zoom to 100%"};
        const slides=page.getByRole("button",{name:labels.slides,exact:true});
        const pan=page.getByRole("button",{name:labels.pan,exact:true});
        const fit=page.getByRole("button",{name:labels.fit,exact:true}),reset=page.getByRole("button",{name:labels.reset,exact:true});
        for(const control of [slides,pan,fit,reset]){
          await expect(control).toBeVisible(options);
          const metrics=await control.evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el||el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};});
          assert.ok(metrics.width>0&&metrics.height>0&&metrics.scrollWidth<=metrics.clientWidth+1&&metrics.hit,`${locale} control geometry: ${JSON.stringify(metrics)}`);
        }
        await reset.click();
        await expect.poll(async()=>(await camera(page)).z,options).toBe(1);
        await fit.click();
        await expect.poll(async()=>{const g=await camera(page);return g.z<1&&fixtures.every(item=>fits(g,nodeBounds(item)))},options).toBe(true);
        await slides.click();
        await expect(page.locator('[data-slot="sheet-content"]').filter({hasText:locale==="ru"?"Добавить слайд":"Add Slide"})).toBeVisible(options);
        stages.push({stage:`${locale} controls at 430px`,slides:await slides.boundingBox(),pan:await pan.boundingBox()});
        await page.screenshot({path:join(dir,`presentation-camera-${locale}-430.png`),animations:"disabled"});
        const close=page.getByRole("button",{name:locale==="ru"?"Закрыть панель слайдов":"Close slides panel",exact:true});
        await close.click();
        await expect(close).toHaveCount(0,options);
      }
    });
    const final=await api(page,"canvas?board_id="+board);assert.equal(final.status,200);
    assert.deepEqual(final.body.entities.sort((a,b)=>a.id.localeCompare(b.id)),listed.body.entities.sort((a,b)=>a.id.localeCompare(b.id)),"camera changes do not mutate collaborative records");
    await save("presentation-camera-result",{board,stages});
    console.log("PRESENTATION_CAMERA_PASS",JSON.stringify({board,stages:stages.length}));
    return stages;
  }catch(error){
    const last=await measurePresentation().catch(cause=>({error:String(cause),trace:null}));
    await save("diagnostics/presentation-fit-failure",{board,stage,error:String(error),presentEvidence,last}).catch(()=>{});
    await save("presentation-camera-failure",{board,stage,error:String(error),stages,presentEvidence,last}).catch(()=>{});
    console.log("PRESENTATION_FIT_FAILURE",JSON.stringify({stage,last,samples:presentEvidence?.samples?.length??0}));
    await page.screenshot({path:join(dir,"presentation-camera-failure.png"),animations:"disabled"}).catch(()=>{});
    throw new Error(`Presentation camera proof failed at stage: ${stage}: ${error?.message||error}`,{cause:error});
  }finally{
    await client.close();
  }
}
