import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function canvasContainmentProof({owner,board,origin,authorize,connect,success,save,evidence}){
  const page=owner.page,opt={timeout:30000},url=origin+"/boards/"+board;
  const client=await connect(await authorize(owner,board,"board:read board:write","Text containment fixture"));
  const call=(name,args)=>client.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const card=randomUUID(),note=randomUUID();
  const base=(id,title,body,type,x,y,w,h,angle=0)=>({id,type:"note",version:1,graphUid:board,label:{markdown:title},content:{markdown:body},properties:{nodePosition:{type:"position",position:{x,y}},nodeSize:{type:"size",size:{width:w,height:h}},nodeZIndex:{type:"number",number:0}},style:{type,angle,groupIds:[],fillStyle:"solid",strokeColor:"#94a3b8",strokeWidth:2,strokeStyle:"solid",backgroundColor:"#ffffff",roughness:0,roundness:1,opacity:100,fontFamily:"sans-serif",fontSize:"M",textAlign:"left",textColor:"#172033",textStyle:"normal"}});
  const fixture=base(card,"Long card title for containment fixture","function Widget(){return <div style={{height:700}}>Tall content fixture</div>}","mini-app",0,0,290,240);
  const text=base(note,"Text fixture","Text fits inside","rectangle",0,400,180,90,12);
  const results=[];
  try{
    await call("create_canvas_entity",{kind:"node",payload:fixture});
    await call("create_canvas_entity",{kind:"node",payload:text});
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
    }
  }finally{await client.close();}
}
