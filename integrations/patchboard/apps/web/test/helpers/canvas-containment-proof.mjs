import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {readFile,writeFile} from "node:fs/promises";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {compareInkBands} from "./text-ink-bands.mjs";

export async function canvasContainmentProof({owner,board,origin,authorize,connect,success,save,evidence}){
  const page=owner.page,opt={timeout:30000},url=origin+"/boards/"+board;
  const client=await connect(await authorize(owner,board,"board:read board:write","Text containment fixture"));
  const call=(name,args)=>client.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const card=randomUUID(),note=randomUUID();
  const base=(id,title,body,type,x,y,w,h,angle=0)=>({id,type:"note",version:1,graphUid:board,label:{markdown:title},content:{markdown:body},properties:{nodePosition:{type:"position",position:{x,y}},nodeSize:{type:"size",size:{width:w,height:h}},nodeZIndex:{type:"number",number:0}},style:{type,angle,groupIds:[],fillStyle:"solid",strokeColor:"#94a3b8",strokeWidth:2,strokeStyle:"solid",backgroundColor:"#ffffff",roughness:0,roundness:1,opacity:100,fontFamily:"sans-serif",fontSize:"M",textAlign:"left",textColor:"#172033",textStyle:"normal"}});
  const fixture=base(card,"Long card title for containment fixture","function Widget(){return <div style={{height:700}}>Tall content fixture</div>}","mini-app",0,0,290,240);
  const text=base(note,"Text fixture","Text fits inside","rectangle",0,400,180,90,12);
  const multiline=base(randomUUID(),"Multiline fixture","First line\nLONG_IDENTIFIER_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789\nLast line","rectangle",650,400,260,190);
  const results=[];
  const measureInk=async(dataUrl,transparent)=>page.evaluate(async({dataUrl,transparent})=>{
    const image=new Image();image.src=dataUrl;await image.decode();
    const canvas=document.createElement("canvas");canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
    const ctx=canvas.getContext("2d");ctx.drawImage(image,0,0);
    const {data}=ctx.getImageData(0,0,canvas.width,canvas.height);
    let minX=canvas.width,minY=canvas.height,maxX=-1,maxY=-1;const rows=[];
    for(let y=0;y<canvas.height;y++){
      let row=0;
      for(let x=0;x<canvas.width;x++){
        const i=(y*canvas.width+x)*4;
        const ink=transparent?data[i+3]>100: data[i+3]>100&&Math.abs(data[i]-23)<42&&Math.abs(data[i+1]-32)<42&&Math.abs(data[i+2]-51)<42;
        if(!ink)continue;
        minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);row++;
      }
      rows.push(row);
    }
    const bands=[];let start=-1;
    for(let y=0;y<=rows.length;y++){
      if((rows[y]??0)>1){if(start<0)start=y;}
      else if(start>=0){bands.push([start,y-1]);start=-1;}
    }
    return {width:canvas.width,height:canvas.height,minX,minY,maxX,maxY,bands};
  },{dataUrl,transparent});
  try{
    await call("create_canvas_entity",{kind:"node",payload:fixture});
    await call("create_canvas_entity",{kind:"node",payload:text});
    await call("create_canvas_entity",{kind:"node",payload:multiline});
    for(const [width,height] of [[1192,756],[430,840]]){
      await page.setViewportSize({width,height});
      await navigateStyled(page,url+"?center="+card);
      const title=page.getByRole("button",{name:fixture.label.markdown,exact:true});
      await expect(title).toBeVisible(opt);
      const frame=page.frameLocator('[data-testid="mini-app-iframe"]');
      await expect(frame.getByText("Tall content fixture",{exact:true})).toBeVisible(opt);
      const caption=await title.evaluate(el=>{
        const host=el.closest("[data-canvas-host]");
        let card=el.parentElement;
        while(card&&card.parentElement!==host.children[1])card=card.parentElement;
        const t=el.getBoundingClientRect(),c=card.getBoundingClientRect();
        return {inside:t.top>=c.top-1&&t.bottom<=c.bottom+1&&t.left>=c.left-1&&t.right<=c.right+1,titleWidth:t.width,cardWidth:c.width};
      });
      assert.ok(caption.inside,JSON.stringify(caption));
      const saved=await call("get_canvas_entity",{entity_id:card});
      assert.equal(saved.version,1);assert.deepEqual(saved.payload.properties.nodeSize,fixture.properties.nodeSize);
      await page.screenshot({path:join(evidence,"diagnostics","contained-caption-"+width+".png")});
      await navigateStyled(page,url+"?center="+note);
      const host=page.locator("[data-canvas-host]");
      await expect(host).toBeVisible(opt);
      const current=await call("get_canvas_entity",{entity_id:note});
      const shape={...current.payload.properties.nodePosition.position,...current.payload.properties.nodeSize.size};
      const center=()=>host.evaluate((host,shape)=>{
        const r=host.getBoundingClientRect(),m=new DOMMatrix(getComputedStyle(host.children[1]).transform);
        return {x:r.left+m.e+(shape.x+shape.width/2)*m.a,y:r.top+m.f+(shape.y+shape.height/2)*m.d,z:m.a,cx:r.left+r.width/2,cy:r.top+r.height/2};
      },shape);
      await expect.poll(async()=>{const p=await center();return p.z>0&&Math.abs(p.x-p.cx)<3&&Math.abs(p.y-p.cy)<3;},opt).toBe(true);
      const pos=await center();await page.mouse.dblclick(pos.x,pos.y);
      const edit=host.locator("textarea").filter({visible:true});
      await expect(edit).toHaveCount(1,opt);
      const before=(await call("get_canvas_entity",{entity_id:note})).payload.content.markdown;
      await expect(edit).toHaveValue(before,opt);
      const metrics=await edit.evaluate(el=>({width:parseFloat(el.parentElement.style.width),minHeight:parseFloat(el.parentElement.style.minHeight),rotation:el.parentElement.style.transform,padding:getComputedStyle(el).padding}));
      assert.ok(Math.abs(metrics.width/pos.z-(shape.width-2*Math.min(13,shape.width/4)))<1,JSON.stringify(metrics));
      assert.ok(Math.abs(metrics.minHeight/pos.z-(shape.height-2*Math.min(13,shape.height/4)))<1,JSON.stringify(metrics));
      assert.ok(metrics.rotation.startsWith("rotate(")&&metrics.rotation!=="rotate(0rad)");
      assert.equal(metrics.padding,"0px");
      const next="Contained "+width;
      await edit.fill(next);
      await page.screenshot({path:join(evidence,"diagnostics","contained-editor-"+width+".png")});
      await edit.press("Escape");
      await expect.poll(async()=>(await call("get_canvas_entity",{entity_id:note})).payload.content.markdown,opt).toBe(next);
      results.push({width,height,captionInside:true,authoredSizePreserved:true,rotatedPaddedEditor:true,persistedText:true});
      await save("canvas-containment-result",results);
      console.log("CANVAS_CONTAINMENT_PASS",width);
      // The exact same saved shape is exercised in all three representations.
      const savedMulti=await call("get_canvas_entity",{entity_id:multiline.id});
      await navigateStyled(page,url+"?center="+multiline.id);
      const multiShape={...savedMulti.payload.properties.nodePosition.position,...savedMulti.payload.properties.nodeSize.size};
      const multiCenter=()=>host.evaluate((el,shape)=>{
        const r=el.getBoundingClientRect(),m=new DOMMatrix(getComputedStyle(el.children[1]).transform);
        return {x:r.left+m.e+(shape.x+shape.width/2)*m.a,y:r.top+m.f+(shape.y+shape.height/2)*m.d,z:m.a,cx:r.left+r.width/2,cy:r.top+r.height/2};
      },multiShape);
      await expect.poll(async()=>{const p=await multiCenter();return p.z>0&&Math.abs(p.x-p.cx)<3&&Math.abs(p.y-p.cy)<3;},opt).toBe(true);
      const mp=await multiCenter(),pad=13,inner={w:multiShape.width-2*pad,h:multiShape.height-2*pad};
      await page.mouse.dblclick(mp.x,mp.y);
      await expect(edit).toHaveValue(multiline.content.markdown,opt);
      const editor=await edit.evaluate(el=>({width:parseFloat(el.parentElement.style.width),minHeight:parseFloat(el.parentElement.style.minHeight),
        scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,scrollHeight:el.scrollHeight,padding:getComputedStyle(el).padding,
        whiteSpace:getComputedStyle(el).whiteSpace,wordBreak:getComputedStyle(el).wordBreak}));
      assert.ok(Math.abs(editor.width/mp.z-inner.w)<1&&Math.abs(editor.minHeight/mp.z-inner.h)<1,JSON.stringify(editor));
      assert.equal(editor.padding,"0px");assert.equal(editor.whiteSpace,"pre-wrap");assert.equal(editor.wordBreak,"break-word");
      assert.ok(editor.scrollWidth<=editor.clientWidth+1&&editor.scrollHeight<=inner.h*mp.z+2,JSON.stringify(editor));
      // Geometry alone passes even when the floating style controls intercept the first line.
      const sidebar=page.getByText("Border color",{exact:true});
      await expect.poll(()=>edit.evaluate(el=>{
        const r=el.getBoundingClientRect();
        return document.elementFromPoint(r.left+8,r.top+r.height/2)===el;
      }),opt).toBe(true);
      await expect(sidebar).toBeVisible({visible:width!==430,...opt});
      await page.screenshot({path:join(evidence,"diagnostics","multiline-editor-"+width+".png")});
      await edit.press("Escape");await expect(edit).toHaveCount(0,opt);
      // Reload the saved entity to remove transient selection decoration before sampling the actual canvas.
      await navigateStyled(page,url+"?center="+multiline.id);
      await expect.poll(async()=>{const p=await multiCenter();return p.z>0&&Math.abs(p.x-p.cx)<3&&Math.abs(p.y-p.cy)<3;},opt).toBe(true);
      // Deep-linking selects the node and opens the style sidebar. At 430px
      // it overlays the left half of this rectangle; capture that observation
      // separately, then deselect so the ink comparison measures the renderer.
      await expect(sidebar).toBeVisible(opt);
      if(width===430)await page.screenshot({path:join(evidence,"diagnostics","multiline-selected-430.png")});
      await page.keyboard.press("Escape");
      await expect(page.getByText("Border color",{exact:true})).toHaveCount(0,opt);
      const visible=await multiCenter();
      const clip={x:Math.round(visible.x-inner.w*visible.z/2),y:Math.round(visible.y-inner.h*visible.z/2),
        width:Math.floor(inner.w*visible.z),height:Math.floor(inner.h*visible.z)};
      assert.ok(clip.x>=0&&clip.y>=0&&clip.x+clip.width<=width&&clip.y+clip.height<=height,JSON.stringify(clip));
      const live=await page.screenshot({clip,scale:"css",path:join(evidence,"diagnostics","multiline-canvas-"+width+".png")});
      const canvasInk=await measureInk("data:image/png;base64,"+live.toString("base64"),false);
      await page.mouse.click(visible.x,visible.y);
      await page.mouse.click(visible.x,visible.y,{button:"right"});
      const download=page.waitForEvent("download",opt);
      await page.getByRole("menuitem",{name:"Download as SVG",exact:true}).click();
      const svg=await readFile(await (await download).path(),"utf8");
      await writeFile(join(evidence,"multiline-"+width+".svg"),svg);
      const exported=await page.evaluate(svg=>{
        const document=new DOMParser().parseFromString(svg,"image/svg+xml");
        const image=document.querySelector("image"),title=image?.parentElement?.querySelector("title")?.textContent;
        return {error:!!document.querySelector("parsererror"),title,href:image?.getAttribute("href"),
          x:Number(image?.getAttribute("x")),y:Number(image?.getAttribute("y")),w:Number(image?.getAttribute("width")),h:Number(image?.getAttribute("height")),
          viewBox:document.documentElement.getAttribute("viewBox")};
      },svg);
      assert.ok(!exported.error&&exported.href?.startsWith("data:image/png;base64,")&&exported.viewBox);
      const normalize=text=>text.replace(/[^A-Za-z0-9]/g,"");
      assert.equal(normalize(exported.title??""),normalize(multiline.content.markdown));
      assert.deepEqual({x:exported.x,y:exported.y,w:exported.w,h:exported.h},
        {x:multiShape.x+pad,y:multiShape.y+pad,w:inner.w,h:inner.h});
      const exportInk=await measureInk(exported.href,true);
      await writeFile(join(evidence,"diagnostics","multiline-export-"+width+".png"),Buffer.from(exported.href.split(",")[1],"base64"));
      // The bitmap is the shared renderer's padded text raster, not SVG tspans.
      // Group threshold breaks by their CSS-pixel gap, retaining raw observations.
      const inkComparison=compareInkBands(canvasInk.bands,canvasInk.height,exportInk.bands,exportInk.height,inner.h);
      const parityMetrics={width,editor,canvasInk:{...canvasInk,groupedBands:inkComparison.canvas},
        exportInk:{...exportInk,groupedBands:inkComparison.exported},inkComparison,viewBox:exported.viewBox};
      await save("multiline-metrics-"+width,parityMetrics);
      await writeFile(join(evidence,"diagnostics","multiline-metrics-"+width+".json"),JSON.stringify(parityMetrics,null,2));
      assert.ok(canvasInk.maxX>=0&&exportInk.maxX>=0,JSON.stringify(parityMetrics));
      assert.ok(exportInk.bands.length>=4&&exportInk.minY>0&&exportInk.maxY<exportInk.height-1,JSON.stringify(parityMetrics));
      assert.ok(inkComparison.valid,JSON.stringify(parityMetrics));
      assert.ok(canvasInk.maxX<canvasInk.width-1&&exportInk.maxX<exportInk.width-1,JSON.stringify(parityMetrics));
      const afterMulti=await call("get_canvas_entity",{entity_id:multiline.id});
      assert.deepEqual(afterMulti.payload.properties.nodePosition,savedMulti.payload.properties.nodePosition);
      assert.deepEqual(afterMulti.payload.properties.nodeSize,savedMulti.payload.properties.nodeSize);
      assert.equal(afterMulti.payload.content.markdown,multiline.content.markdown);
      results.at(-1).multilineExportParity=true;
      await save("canvas-containment-result",results);
      console.log("MULTILINE_EDITOR_EXPORT_PASS",width);
    }
  }finally{await client.close();}
}
