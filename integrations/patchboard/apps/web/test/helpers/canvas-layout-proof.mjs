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
  const initial=await geometry(page);
  await step("slow MCP delivery: nine cards and five links",async()=>{
    for(const entity of entities){
      const created=await call("create_canvas_entity",{board_id:board,kind:entity.kind,payload:entity.payload});
      assert.equal(created.id,entity.payload.id);
      await pause(450);
    }
    assert.equal((await snapshot(page,api,board)).length,14);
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
  await step("C01/C02 captions and delayed iframe growth",async()=>{
    await page.goto(origin+"/boards");
    const created=page.waitForResponse(r=>r.url().endsWith("/api/boards")&&r.request().method()==="POST");
    await page.getByLabel("Create a board",{exact:true}).fill("Caption overlap rehearsal");
    await page.getByRole("button",{name:"Create board",exact:true}).click();
    const response=await created;assert.equal(response.status(),201);
    const captionBoard=(await response.json()).board_id;
    const captionUrl=origin+"/boards/"+captionBoard;
    const grant2=await authorize(owner,captionBoard,"board:read board:write","Caption layout fixture");
    const client2=await connect(grant2);
    const captions=JSON.parse(await readFile(new URL("./canvas-caption-fixture.json",import.meta.url),"utf8")).entities;
    // Create the status row first so the collision ceiling is known.
    captions.sort((a,b)=>Number(b.key.startsWith("tag"))-Number(a.key.startsWith("tag")));
    for(const entity of captions){
      const payload={...entity.payload,id:randomUUID(),graphUid:captionBoard};
      entity.payload=payload;
      const result=success(await client2.callTool({name:"create_canvas_entity",arguments:{board_id:captionBoard,kind:entity.kind,payload}}));
      assert.equal(result.id,payload.id);
    }
    await page.goto(captionUrl);
    const titles=captions.filter(e=>e.key.startsWith("service"));
    async function checkCaption(entity){
      const title=page.getByRole("button",{name:entity.payload.label.markdown,exact:true});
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
    await expect.poll(async()=>(await geometry(page)).z,{timeout:30000}).toBeGreaterThan(0.25);
    for(const entity of titles)await checkCaption(entity);
    await page.screenshot({path:join(shots,"captions-before-growth.png")});
    // 700px requested content must be capped at the next row minus 12px.
    await expect.poll(async()=>{
      const rows=await snapshot(page,api,captionBoard);
      return titles.every(e=>{
        const current=rows.find(r=>r.id===e.payload.id)?.payload;
        return current&&current.properties.nodeSize.size.height>284&&current.properties.nodeSize.size.height<=298.01;
      });
    },{timeout:30000}).toBe(true);
    for(const entity of titles)await checkCaption(entity);
    const rows=await snapshot(page,api,captionBoard);
    for(const entity of titles){
      const current=rows.find(r=>r.id===entity.payload.id).payload;
      assert.deepEqual(current.properties.nodePosition,entity.payload.properties.nodePosition);
      assert.ok(current.properties.nodeSize.size.height<=298.01);
    }
    await page.screenshot({path:join(shots,"captions-after-growth.png")});
    console.log("CANVAS_CAPTION_PASS");
  });
}
