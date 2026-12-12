import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {geometry,inside,snapshot} from "./canvas-generation-proof.mjs";

export async function canvasOverviewEdgesProof({owner,viewer,board,origin,api,authorize,connect,success,save,evidence}){
  const page=owner.page,url=origin+"/boards/"+board,opt={timeout:30000},stages=[];
  const writer=await connect(await authorize(owner,board,"board:read board:write","Overview edge fixture"));
  let reader;
  const call=(name,args)=>writer.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const fit=()=>page.getByRole("button",{name:/Fit board|Показать всю доску/});
  const finite=async()=>{const g=await geometry(page);assert.ok([g.x,g.y,g.z].every(Number.isFinite)&&g.z>0);return g};
  async function checkFit(label,rows){
    await fit().click();
    await expect.poll(async()=>{const g=await finite();return rows.every(row=>inside(g,row.payload))},opt).toBe(true);
    const camera=await finite();stages.push({label,camera});await page.screenshot({path:join(evidence,"diagnostics",label+".png"),animations:"disabled"});
  }
  try{
    const invitation=await api(page,"invite",{board_id:board,role:"viewer"});assert.equal(invitation.status,201);
    assert.equal((await api(viewer.page,"join",{board_id:board,token:new URL(invitation.body.invite_url).searchParams.get("invite")})).status,200);
    reader=await connect(await authorize(viewer,board,"board:read","Independent overview reader"));
    const read=id=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}).then(success);
    await page.setViewportSize({width:1192,height:756});await navigateStyled(page,url);
    await expect(fit()).toBeVisible(opt);assert.deepEqual(await snapshot(page,api,board),[]);
    const empty=await finite();stages.push({label:"empty",camera:empty});
    const create=async(title,x,y)=>{const id=randomUUID();await call("write_note",{id,title,markdown:title,note_type:"rectangle",x,y});return read(id)};
    const one=await create("Single overview note",-320,-180);
    await expect.poll(async()=>{const g=await finite();return inside(g,one.payload)},opt).toBe(true);
    await checkFit("single-note",[one]);
    const two=await create("Disconnected negative note",-1000,-600),three=await create("Disconnected positive note",850,450);
    const rows=[one,two,three];
    await navigateStyled(page,url+"?center="+two.id);
    await expect.poll(async()=>{const g=await finite();const p=two.payload.properties.nodePosition.position,s=two.payload.properties.nodeSize.size;return g.z===1&&Math.abs((p.x+s.width/2-g.x)*g.z-g.width/2)<3&&Math.abs((p.y+s.height/2-g.y)*g.z-g.height/2)<3},opt).toBe(true);
    stages.push({label:"deep-linked-negative-node",camera:await finite()});
    await page.keyboard.press("Escape");await checkFit("negative-disconnected-desktop",rows);
    await page.setViewportSize({width:430,height:756});await expect.poll(async()=>{const g=await finite();return rows.every(r=>inside(g,r.payload))},opt).toBe(true);
    stages.push({label:"negative-disconnected-430",camera:await finite()});
    await page.screenshot({path:join(evidence,"diagnostics","negative-disconnected-430.png"),animations:"disabled"});
    for(const row of rows)assert.deepEqual(await read(row.id),row,"Fit board must not mutate canonical geometry or version");
    assert.equal((await snapshot(page,api,board)).length,3);
    const folderId=randomUUID(),folderTitle="Grouped service overview";
    const folder=await call("create_folder",{id:folderId,title:folderTitle,x:1600,y:0});
    const service=async(title,x,y)=>{const id=randomUUID();await call("write_note",{id,title,markdown:title,note_type:"rectangle",parent_id:folderId,x,y});return read(id)};
    const a=await service("Group service Alpha",-1200,-560),b=await service("Group service Beta",1300,520),c=await service("Separate service",0,0);
    const link=await call("link_notes",{id:randomUUID(),source_id:a.id,target_id:b.id});
    const groupId=randomUUID();
    await call("group_canvas_entities",{entities:[a,b].map(row=>({entity_id:row.id,expected_version:row.version})),mode:"group",group_id:groupId,request_id:randomUUID()});
    const grouped=await Promise.all([a.id,b.id,c.id].map(read));
    assert.deepEqual(grouped.slice(0,2).map(row=>row.payload.style.groupIds),[[groupId],[groupId]]);
    const canonical=await Promise.all([...rows.map(row=>row.id),folder.id,...grouped.map(row=>row.id),link.id].map(read));
    await page.setViewportSize({width:1192,height:756});
    const scoped=url+"?root_id="+folderId;
    // The dependency rasterizes text into detached bitmap canvases and blits
    // them into a scene cache. Bitmap raster scale is NOT camera zoom.
    // Identify text bitmaps by their real fillText calls and measure their
    // subsequent world-space blits, normalized by the visible scene DPR.
    await page.addInitScript(()=>{
      const bitmaps=new WeakMap(),proto=CanvasRenderingContext2D.prototype;
      window.__ordinaryTextBlits=[];window.__ordinarySceneDraws={};
      const scale=ctx=>{const m=ctx.getTransform();return Math.hypot(m.c,m.d)};
      const fillText=proto.fillText,drawImage=proto.drawImage,stroke=proto.stroke;
      proto.fillText=function(text,x,y,...rest){
        if(/Group|service|Alpha|Beta|Separate/.test(String(text))){
          const metrics=this.measureText(String(text)),font=Number(this.font.match(/([0-9.]+)px/)?.[1]??0);
          const parts=bitmaps.get(this.canvas)??[];
          parts.push({text:String(text),font:this.font,fontWorldPx:font,inkHeightWorldPx:metrics.actualBoundingBoxAscent+metrics.actualBoundingBoxDescent});
          bitmaps.set(this.canvas,parts);
        }
        return fillText.call(this,text,x,y,...rest);
      };
      proto.drawImage=function(source,...args){
        const parts=bitmaps.get(source);
        if(parts&&args.length===4){
          window.__ordinaryTextBlits.push({deviceScale:scale(this),viewportWidth:innerWidth,viewportHeight:innerHeight,parts});
          if(window.__ordinaryTextBlits.length>3000)window.__ordinaryTextBlits.splice(0,1000);
        }
        return drawImage.call(this,source,...args);
      };
      proto.stroke=function(...args){
        const key=[innerWidth,innerHeight,scale(this).toFixed(5)].join(":");
        window.__ordinarySceneDraws[key]=(window.__ordinarySceneDraws[key]??0)+1;
        return stroke.apply(this,args);
      };
    });
    async function measure(camera){
      return page.evaluate(({zoom})=>{
        const host=document.querySelector("[data-canvas-host]");
        const canvases=[...host.querySelectorAll("canvas")].map(c=>{const r=c.getBoundingClientRect();return {width:r.width,height:r.height,ratio:r.width?c.width/r.width:0}}).filter(c=>c.width>100&&c.height>100&&c.ratio>0);
        const dpr=canvases[0]?.ratio;
        if(!dpr)throw Error("No visible scene canvas DPR");
        const matching=window.__ordinaryTextBlits.filter(b=>b.viewportWidth===innerWidth&&b.viewportHeight===innerHeight&&Math.abs(b.deviceScale/dpr-zoom)<0.002);
        const actualPaint=[...new Map(matching.flatMap(b=>b.parts.map(p=>({text:p.text,font:p.font,fontCssPx:p.fontWorldPx*b.deviceScale/dpr,inkHeightCssPx:p.inkHeightWorldPx*b.deviceScale/dpr}))).map(p=>[JSON.stringify(p),p])).values()];
        const sceneStrokes=Object.entries(window.__ordinarySceneDraws).filter(([k])=>{const [w,h,s]=k.split(":").map(Number);return w===innerWidth&&h===innerHeight&&Math.abs(s/dpr-zoom)<0.002}).reduce((n,[,v])=>n+v,0);
        return {viewport:{width:innerWidth,height:innerHeight},zoom,dpr,sceneStrokes,textBitmapBlits:matching.length,actualPaint};
      },{zoom:camera.z});
    }
    await navigateStyled(page,scoped);await expect(page).toHaveURL(u=>u.searchParams.get("root_id")===folderId,opt);
    await checkFit("grouped-folder-desktop",grouped);
    const desktopCamera=await finite();
    await expect.poll(async()=>{const p=await measure(desktopCamera);return p.actualPaint.some(p=>p.text.includes("Alpha"))&&p.actualPaint.some(p=>p.text.includes("Beta"))},opt).toBe(true);
    const markers=async()=>{
      const summary=page.locator("summary").filter({hasText:/Board contents|Содержимое доски/});
      await expect(summary).toBeVisible(opt);
      await summary.click();
      const labels=[];
      for(const row of grouped){
        const marker=page.locator('[data-overview-marker="'+row.id+'"]');
        const entry=page.locator('[data-overview-entry="'+row.id+'"]');
        await expect(marker).toBeInViewport(opt);
        await expect(marker).toHaveCSS("pointer-events","none",opt);
        await expect(entry).toBeVisible(opt);
        const label=(await marker.innerText()).trim();
        assert.match(label,/^[1-9][0-9]*$/);
        await expect(entry.locator("span").first()).toHaveText(label,opt);
        await expect(entry).toContainText(row.payload.label.markdown,opt);
        labels.push(label);
      }
      assert.equal(new Set(labels).size,grouped.length);
      await summary.click();
      return labels;
    };
    const desktopLabels=await markers();
    const desktopPaint=await measure(desktopCamera);
    await page.setViewportSize({width:430,height:756});
    await expect.poll(async()=>{const g=await finite();return grouped.every(row=>inside(g,row.payload))},opt).toBe(true);
    const groupedCamera=await finite();stages.push({label:"grouped-folder-430",camera:groupedCamera});
    await page.screenshot({path:join(evidence,"diagnostics","grouped-folder-430.png"),animations:"disabled"});
    // A cold reload resets all bitmap observations. Only accept paints at the
    // actual restored mobile camera zoom, not during loading or transitions.
    await page.reload({waitUntil:"load"});
    await expect.poll(async()=>{const g=await finite();return grouped.every(row=>inside(g,row.payload))},opt).toBe(true);
    await expect(page).toHaveURL(u=>u.searchParams.get("root_id")===folderId,opt);
    const restored=await finite();
    await expect.poll(async()=>(await measure(restored)).sceneStrokes,opt).toBeGreaterThan(0);
    const mobilePaint=await measure(restored);
    assert.deepEqual(await markers(),desktopLabels);
    const projected=grouped.map(row=>({id:row.id,title:row.payload.label?.markdown,cssWidth:row.payload.properties.nodeSize.size.width*restored.z,cssHeight:row.payload.properties.nodeSize.size.height*restored.z}));
    await page.screenshot({path:join(evidence,"diagnostics","grouped-folder-430-reloaded.png"),animations:"disabled"});
    await page.getByRole("button",{name:/Reset zoom to 100%|Сбросить масштаб до 100%/}).click();
    await expect(page.locator("[data-overview-marker]")).toHaveCount(0,opt);
    await checkFit("grouped-folder-fit-again",grouped);
    assert.deepEqual(await markers(),desktopLabels);
    assert.deepEqual(await Promise.all(canonical.map(row=>read(row.id))),canonical);
    console.log("COMPACT_OVERVIEW_NUMBERS_PASS");
    await save("wave51-ordinary-shape-paint",{desktop:desktopPaint,mobile:mobilePaint,projected,measurement:"Observed text bitmap blits at actual scene camera scale divided by visible canvas DPR; cold mobile reload excludes desktop samples.",canonicalUnchanged:true});
    console.log("WAVE51_ORDINARY_SHAPE_MEASUREMENT",JSON.stringify({desktop:desktopPaint,mobile:mobilePaint,projected}));
    await save("canvas-overview-grouped-folder-result",{folderId,groupId,grouped:grouped.map(row=>row.id),groupedCamera,canonicalUnchanged:true,
      desktopAnd430Fit:true,reload:true,linkedGroup:true,designerReadabilityApproval:false});
    await save("canvas-overview-edges-result",{passed:true,stages,canonicalUnchanged:true});
    console.log("CANVAS_OVERVIEW_EDGES_PASS");
  }finally{await Promise.allSettled([writer.close(),reader?.close()])}
}
