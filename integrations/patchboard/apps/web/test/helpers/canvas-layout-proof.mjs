import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {expect} from "@playwright/test";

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
export async function runCanvasLayoutProof({board,origin,owner,other,api,authorize,connect,success,evidence,diagnostics}){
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
  await page.setViewportSize({width:1192,height:756});
  await page.goto(url);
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
    await page.reload();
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
    await page.reload();
    await checkFit("reload-overview");
  });
  await step("deep link takes precedence",async()=>{
    const target=entities.find(e=>e.key==="artifact").payload;
    await page.goto(url+"?center="+target.id);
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
  await step("presentation restores overview and manual modes",async()=>{
    // A real frame makes the slide camera different from the board overview.
    const frame={...entities[0].payload,id:randomUUID(),label:{markdown:"Layout slide"},
      content:{markdown:""},style:{...entities[0].payload.style,type:"slide"},
      properties:{...entities[0].payload.properties,
        nodePosition:{type:"position",position:{x:120,y:140}},
        nodeSize:{type:"size",size:{width:420,height:240}}}};
    await call("create_canvas_entity",{board_id:board,kind:"node",payload:frame});
    await pause(1800);await fit().click();await pause(500);
    async function present(){
      await page.getByRole("button",{name:"Slides",exact:true}).click();
      await page.getByRole("button",{name:"Present",exact:true}).click();
      await expect(page.getByRole("button",{name:"Stop presenting"})).toBeVisible();
      await expect.poll(async()=>(await geometry(page)).z).toBeGreaterThan(1);
      await page.getByRole("button",{name:"Stop presenting"}).click();
      await expect(page.getByRole("button",{name:"Stop presenting"})).toHaveCount(0);
    }
    const before=await geometry(page);
    await present();
    await expect.poll(async()=>cameraEqual(await geometry(page),before)).toBe(true);
    await page.setViewportSize({width:430,height:756});
    await expect.poll(async()=>!cameraEqual(await geometry(page),before)).toBe(true);
    await pause(450);
    const narrow=await geometry(page);
    await page.reload();await expect(fit()).toBeVisible();
    await expect.poll(async()=>cameraEqual(await geometry(page),narrow)).toBe(true);
    await page.setViewportSize({width:1192,height:756});
    await fit().click();
    await page.getByRole("button",{name:"Reset zoom to 100%"}).click();
    await pause(400);
    // Deliberately pan using the canvas itself, not just reset zoom.
    await page.keyboard.press("h");
    await page.mouse.move(1100,400);await page.mouse.down();
    await page.mouse.move(1010,450,{steps:5});await page.mouse.up();
    await pause(450);
    const manual=await geometry(page);
    await present();
    await expect.poll(async()=>cameraEqual(await geometry(page),manual)).toBe(true);
    await page.setViewportSize({width:430,height:756});await pause(800);
    assert.ok(cameraEqual(await geometry(page),manual));
    await page.reload();await expect(fit()).toBeVisible();
    await expect.poll(async()=>cameraEqual(await geometry(page),manual)).toBe(true);
    await page.setViewportSize({width:1192,height:756});await pause(400);
    trace.push({label:"presentation-modes",overview:before,narrow,manual});
    console.log("CANVAS_PRESENTATION_PASS");
  });

  await step("C01/C02 reverse arrival, reserved geometry and editing during generation",async()=>{
    await page.goto(origin+"/boards");
    const created=page.waitForResponse(r=>r.url().endsWith("/api/boards")&&r.request().method()==="POST");
    await page.getByLabel("Create a board",{exact:true}).fill("Caption overlap rehearsal");
    await page.getByRole("button",{name:"Create board",exact:true}).click();
    const response=await created;assert.equal(response.status(),201);
    const captionBoard=(await response.json()).board_id;
    const captionUrl=origin+"/boards/"+captionBoard;
    const grant2=await authorize(owner,captionBoard,"board:read board:write","Caption layout fixture");
    const client2=await connect(grant2);
    const call2=(name,args)=>client2.callTool({name,arguments:{board_id:captionBoard,...args}}).then(success);
    const captions=JSON.parse(await readFile(new URL("./canvas-caption-fixture.json",import.meta.url),"utf8")).entities;
    for(const entity of captions){
      const p=entity.payload;
      // Preserve the original spacing while positioning the fixture in the
      // initial 100% viewport so iframes really mount before their neighbors.
      entity.payload={...p,id:randomUUID(),graphUid:captionBoard,properties:{...p.properties,
        nodePosition:{type:"position",position:{x:p.properties.nodePosition.position.x+180,y:p.properties.nodePosition.position.y-1300}}}};
    }
    const [left,right]=["service-C01","service-C02"].map(key=>captions.find(e=>e.key===key));
    const [leftTag,rightTag]=["tag-C11","tag-C12"].map(key=>captions.find(e=>e.key===key));
    async function create(entity){
      const result=await call2("create_canvas_entity",{kind:entity.kind,payload:entity.payload});
      assert.equal(result.id,entity.payload.id);
    }
    async function record(entity){
      return (await snapshot(page,api,captionBoard)).find(r=>r.id===entity.payload.id);
    }
    const titleFor=e=>page.getByRole("button",{name:e.payload.label.markdown,exact:true});
    async function checkCaption(entity){
      const title=titleFor(entity);
      await expect(title).toBeVisible({timeout:30000});
      await expect(title).toHaveAttribute("title",entity.payload.label.markdown);
      const bounds=await title.evaluate(el=>{
        const host=el.closest("[data-canvas-host]");
        let card=el.parentElement;
        while(card&&card.parentElement!==host.children[1])card=card.parentElement;
        const t=el.getBoundingClientRect(),c=card.getBoundingClientRect();
        return {titleTop:t.top,titleBottom:t.bottom,cardTop:c.top,cardBottom:c.bottom,titleLeft:t.left,titleRight:t.right,cardLeft:c.left,cardRight:c.right};
      });
      assert.ok(bounds.titleTop>=bounds.cardTop-1&&bounds.titleBottom<=bounds.cardBottom+1&&bounds.titleLeft>=bounds.cardLeft-1&&bounds.titleRight<=bounds.cardRight+1,JSON.stringify(bounds));
    }
    async function iframeFor(entity){
      const card=titleFor(entity).locator("xpath=../../..");
      const iframe=card.locator('iframe[data-testid="mini-app-iframe"]');
      await expect(iframe).toBeVisible({timeout:30000});
      return iframe;
    }
    async function waitForTallContent(entity){
      const frame=await iframeFor(entity);
      const body=frame.contentFrame().getByText("Delayed height fixture",{exact:true});
      await expect(body).toBeVisible({timeout:30000});
      await expect.poll(()=>body.evaluate(el=>Math.round(el.getBoundingClientRect().height)),{timeout:30000}).toBeGreaterThanOrEqual(700);
      assert.ok(await body.evaluate(()=>document.documentElement.scrollHeight>innerHeight),"overflow must scroll inside the iframe");
    }
    await page.goto(captionUrl);
    await expect(fit()).toBeVisible();
    // C01 FIRST, board already open. Its iframe really reports tall content
    // before C11 even exists. No generation bracket is needed to reserve size.
    await create(left);
    await checkCaption(left);
    await waitForTallContent(left);
    const leftBefore=await record(left);
    assert.equal(leftBefore.payload.properties.nodeSize.size.height,284);
    assert.equal(leftBefore.version,1,"passive iframe must not write geometry");
    assert.equal((await snapshot(page,api,captionBoard)).length,1);
    await page.screenshot({path:join(shots,"caption-before-neighbor.png")});
    // Deliberate user-authorized resize via the native authenticated canvas
    // endpoint: reserve the new authored size, not the original 284px.
    const manuallySized={...leftBefore.payload,properties:{...leftBefore.payload.properties,
      nodeSize:{type:"size",size:{...leftBefore.payload.properties.nodeSize.size,height:298}}}};
    const resizeReply=await api(page,"canvas/update",{board_id:captionBoard,entity_id:leftBefore.id,expected_version:leftBefore.version,payload:manuallySized});
    assert.equal(resizeReply.status,200);
    await pause(1800);
    const manualRecord=await record(left);
    assert.equal(manualRecord.payload.properties.nodeSize.size.height,298);
    // The remaining entities are a separate declared generation. Edit the
    // existing C01 title after its first write, while C11/C02 are still absent.
    const gen=randomUUID();
    await call2("canvas_generation",{generation_id:gen,phase:"begin",entity_ids:[rightTag,leftTag,right].map(e=>e.payload.id)});
    await startCameraTrace(page);
    await create(rightTag);
    await pause(600);
    await titleFor(left).click();
    const editor=page.locator("[data-canvas-host] input").filter({visible:true});
    await expect(editor).toHaveCount(1,{timeout:10000});
    const editCamera=await geometry(page);
    const atEdit=(await cameraTrace(page)).length;
    await create(leftTag); // reverse arrival: neighbor after tall C01
    await pause(450);
    await create(right); // forward arrival: neighbor existed before C02
    await pause(450);
    await call2("canvas_generation",{generation_id:gen,phase:"complete"});
    await pause(2000);
    assert.ok(cameraEqual(await geometry(page),editCamera));
    assert.equal((await cameraTrace(page)).length,atEdit,"automatic camera moved after editing began");
    await expect(editor).toBeVisible();
    await editor.press("Escape");
    trace.push({label:"editing-during-generation",camera:await cameraTrace(page)});
    await fit().click();
    await checkCaption(left);await checkCaption(right);
    await waitForTallContent(right);
    await pause(350);
    const rows=await snapshot(page,api,captionBoard);
    for(const [entity,tag] of [[left,leftTag],[right,rightTag]]){
      const current=rows.find(r=>r.id===entity.payload.id),neighbor=rows.find(r=>r.id===tag.payload.id);
      const pos=current.payload.properties.nodePosition.position;
      const gap=neighbor.payload.properties.nodePosition.position.y-pos.y-current.payload.properties.nodeSize.size.height;
      assert.deepEqual(current.payload.properties.nodePosition,entity.payload.properties.nodePosition);
      assert.ok(gap>=12-0.01,JSON.stringify({key:entity.key,gap}));
      assert.equal(current.version,entity===left?manualRecord.version:1);
      assert.deepEqual(neighbor.payload,tag.payload);
      trace.push({label:"reserved-caption",key:entity.key,gap,height:current.payload.properties.nodeSize.size.height,version:current.version});
    }
    assert.equal((await record(left)).payload.properties.nodeSize.size.height,298);
    assert.equal((await record(right)).payload.properties.nodeSize.size.height,284);
    await page.screenshot({path:join(shots,"captions-after-both-arrival-orders.png")});
    console.log("CANVAS_CAPTION_REVERSE_PASS");
    await diagnostics.step(other.page,"independent Viewer: deliver held partial response after terminal snapshot",null,async()=>{
      assert.ok(other && other.identity.id!==owner.identity.id);
      const viewer=other.page;
      const invite=await api(page,"invite",{board_id:captionBoard,role:"viewer"});
      assert.equal(invite.status,201);
      const joined=await api(viewer,"join",{board_id:captionBoard,
        token:new URL(invite.body.invite_url).searchParams.get("invite")});
      assert.equal(joined.status,200);
      await viewer.setViewportSize({width:1192,height:756});
      await viewer.goto(captionUrl);
      await expect(viewer.getByText("Read-only",{exact:true})).toBeVisible({timeout:30000});
      await expect(viewer.getByRole("button",{name:left.payload.label.markdown,exact:true})).toBeVisible({timeout:30000});
      await pause(500);
      const before=await geometry(viewer);
      const makeCard=(name,x)=>({kind:"node",payload:{...left.payload,id:randomUUID(),
        label:{markdown:name},content:{markdown:""},
        properties:{...left.payload.properties,nodePosition:{type:"position",position:{x,y:158}}}}});
      const a=makeCard("Viewer race A",910),b=makeCard("Viewer race B",1480);
      const id=randomUUID();
      const generationArgs={generation_id:id,entity_ids:[a.payload.id,b.payload.id]};
      const endpoint=url=>url.pathname==="/patchboard-private/api/canvas"&&url.searchParams.get("board_id")===captionBoard;
      let held,terminal,lateDelivered=false,terminalDelivered=false;
      let releasePartial,releaseFresh;
      const partialGate=new Promise(resolve=>{releasePartial=resolve;});
      const freshGate=new Promise(resolve=>{releaseFresh=resolve;});
      const handler=async route=>{
        const reply=await route.fetch();
        if(reply.status()!==200){await route.fulfill({response:reply});return;}
        const body=await reply.json();
        const has=entity=>body.entities.some(row=>row.id===entity.payload.id);
        if(!held&&body.generation.active&&has(a)&&!has(b)){
          held={revision:body.generation.revision,active:body.generation.active,entities:body.entities.length};
          await partialGate;
          await route.fulfill({response:reply});
          lateDelivered=true;
          return;
        }
        // Freeze subsequent reads after delivery of the terminal response.
        // No poll can repair the scene before we inspect the late response.
        if(terminalDelivered){await freshGate;await route.fulfill({response:reply});return;}
        if(!body.generation.active&&has(a)&&has(b)){
          terminal={revision:body.generation.revision,active:body.generation.active,entities:body.entities.length};
          terminalDelivered=true;
        }
        await route.fulfill({response:reply});
      };
      await viewer.route(endpoint,handler);
      try{
        await startCameraTrace(viewer);
        await call2("canvas_generation",{...generationArgs,phase:"begin"});
        await create(a);
        await expect.poll(()=>!!held,{timeout:30000,message:"capture genuine partial REST response"}).toBe(true);
        assert.equal(held.active,true);
        await create(b);
        await call2("canvas_generation",{generation_id:id,phase:"complete"});
        await expect.poll(()=>terminalDelivered,{timeout:30000,message:"terminal response while partial is held"}).toBe(true);
        assert.ok(terminal.revision>held.revision);
        const title=viewer.getByRole("button",{name:b.payload.label.markdown,exact:true});
        await expect(title).toBeVisible({timeout:30000});
        await expect.poll(async()=>{
          const g=await geometry(viewer);
          return g.z<before.z&&inside(g,a.payload)&&inside(g,b.payload);
        },{timeout:30000}).toBe(true);
        const committed=await geometry(viewer);
        releasePartial();
        await expect.poll(()=>lateDelivered,{timeout:10000}).toBe(true);
        await pause(650);
        await expect(title).toBeVisible();
        assert.ok(cameraEqual(await geometry(viewer),committed),"late partial response moved Viewer camera");
        // Resize while all fresh reads remain gated. If the delayed partial
        // response reactivated the barrier, the overview would not refit.
        await viewer.setViewportSize({width:900,height:756});
        await expect.poll(async()=>{
          const g=await geometry(viewer);
          return g.z<committed.z&&inside(g,a.payload)&&inside(g,b.payload);
        },{timeout:10000,message:"inactive generation permits automatic resize fit"}).toBe(true);
        await expect(title).toBeVisible();
        const after=await geometry(viewer);
        trace.push({label:"viewer-out-of-order-response",held,terminal,lateDelivered,
          before,committed,after,camera:await cameraTrace(viewer),role:"viewer"});
        await viewer.screenshot({path:join(shots,"viewer-after-late-response.png")});
        console.log("CANVAS_VIEWER_ORDER_PASS",JSON.stringify({held,terminal,lateDelivered,committed,after}));
      }finally{
        releasePartial();releaseFresh();
        // Drain released route handlers before the enclosing harness closes
        // the page/context. unroute() alone does not await active handlers.
        await viewer.unrouteAll({behavior:"wait"});
      }
    });
  });
  await writeFile(join(shots,"canvas-layout-trace.json"),JSON.stringify({initial,trace,originalFixture:!!process.env.DIM0_CANVAS_LAYOUT_FIXTURE},null,2));
}
