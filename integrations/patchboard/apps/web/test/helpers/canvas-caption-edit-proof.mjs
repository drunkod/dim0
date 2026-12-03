import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {geometry} from "./canvas-generation-proof.mjs";

export async function canvasCaptionEditProof({owner,board,origin,authorize,connect,success,save,evidence}){
  const page=owner.page,url=origin+"/boards/"+board,opt={timeout:30000},results=[];
  const client=await connect(await authorize(owner,board,"board:read board:write","Caption editing fixture"));
  const call=(name,args)=>client.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const get=id=>call("get_canvas_entity",{entity_id:id});
  const host=page.locator("[data-canvas-host]");
  let stage="fixtures";
  const types=["mini-app","sheet","widget","document","folder","applet","code-sandbox"];
  const bodies={"mini-app":"function Widget(){return <div>Caption fixture</div>}",sheet:"Sheet text",widget:"<div>Widget fixture</div>",document:"",folder:"",applet:"<Widget />","code-sandbox":"const answer = 42;"};
  try{
    const rows=[];
    for(const [index,type] of types.entries()){
      const id=randomUUID(),x=index*420,y=0,title=type+" A";
      if(type==="folder")await call("create_folder",{id,title,x,y});
      else{
        const payload={id,graphUid:board,type:type==="document"?"document":"note",version:1,label:{markdown:title},content:{markdown:bodies[type]},properties:{nodePosition:{type:"position",position:{x,y}},nodeSize:{type:"size",size:{width:300,height:240}},nodeZIndex:{type:"number",number:0}},style:{type:type==="document"?"rectangle":type,angle:0,groupIds:[],fillStyle:"solid",strokeColor:"#94a3b8",strokeWidth:2,strokeStyle:"solid",backgroundColor:"#ffffff",roughness:0,roundness:1,opacity:100,fontFamily:"sans-serif",fontSize:"M",textAlign:"left",textColor:"#172033",textStyle:"normal"}};
        await call("create_canvas_entity",{kind:"node",payload});
      }
      const before=await get(id);const p=before.payload.properties.nodePosition.position,s=before.payload.properties.nodeSize.size;
      const neighborId=randomUUID();await call("write_note",{id:neighborId,title:"Following "+type,markdown:"Following card",note_type:"rectangle",x:p.x,y:p.y+s.height+26});
      rows.push({id,type,title,neighbor:await get(neighborId)});
    }
    for(const [width,height,mode,language] of [[1192,756,"light","en"],[430,840,"dark","ru"]]){
      await page.setViewportSize({width,height});await page.emulateMedia({colorScheme:mode});
      await navigateStyled(page,url);await page.evaluate(mode=>localStorage.setItem("topix-ui-theme",JSON.stringify({themeId:"noir",mode})),mode);
      for(const row of rows){
        stage=JSON.stringify({type:row.type,width,mode,language});
        const initial=await get(row.id);const start=initial.payload.label.markdown;
        await navigateStyled(page,url+"?center="+row.id);await expect(page.locator("html")).toHaveAttribute("data-mode",mode,opt);
        await expect(host.getByRole("button",{name:start,exact:true})).toBeVisible(opt);
        await page.keyboard.press("Escape");
        const long=language==="en"?row.type+" Long caption with spaces and LONG_IDENTIFIER_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789":row.type+" Длинный заголовок с кириллицей и очень длинным идентификатором АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩ";
        const short=language==="en"?row.type+" Saved":row.type+" Название";
        async function rename(from,to,commit){
          await host.getByRole("button",{name:from,exact:true}).click();
          const input=host.locator("input").filter({visible:true});await expect(input).toHaveCount(1,opt);await expect(input).toHaveValue(from,opt);
          await input.fill(to);await input.press(commit?"Enter":"Escape");await expect(input).toHaveCount(0,opt);
          await expect(host.getByRole("button",{name:commit?to:from,exact:true})).toBeVisible(opt);
          if(commit)await expect.poll(async()=>(await get(row.id)).payload.label.markdown,opt).toBe(to);
        }
        await rename(start,short,true);await rename(short,long,true);
        const saved=await get(row.id);assert.equal(saved.version,initial.version+2);
        await rename(long,"Canceled caption draft",false);
        assert.deepEqual(await get(row.id),saved);
        await navigateStyled(page,url+"?center="+row.id);await page.keyboard.press("Escape");
        const title=host.getByRole("button",{name:long,exact:true});await expect(title).toBeVisible(opt);await expect(title).toHaveAttribute("title",long,opt);
        const bounds=await title.evaluate(el=>{
          const host=el.closest("[data-canvas-host]");let card=el.parentElement;while(card&&card.parentElement!==host.children[1])card=card.parentElement;
          const c=card.getBoundingClientRect(),t=el.getBoundingClientRect();let visible={left:t.left,top:t.top,right:t.right,bottom:t.bottom};
          for(let p=el.parentElement;p&&p!==card.parentElement;p=p.parentElement){const css=getComputedStyle(p),r=p.getBoundingClientRect();if(["hidden","clip"].includes(css.overflowX)){visible.left=Math.max(visible.left,r.left);visible.right=Math.min(visible.right,r.right)}if(["hidden","clip"].includes(css.overflowY)){visible.top=Math.max(visible.top,r.top);visible.bottom=Math.min(visible.bottom,r.bottom)}}
          return {visible,card:{left:c.left,top:c.top,right:c.right,bottom:c.bottom}};
        });
        const {visible:v,card:c}=bounds;assert.ok(v.right>v.left&&v.bottom>v.top&&v.left>=c.left-1&&v.top>=c.top-1&&v.right<=c.right+1&&v.bottom<=c.bottom+1,stage+" "+JSON.stringify(bounds));
        const camera=await geometry(page);const next=row.neighbor.payload.properties.nodePosition.position;
        assert.ok(v.bottom<camera.top+(next.y-camera.y)*camera.z,stage+" caption overlaps following row");
        assert.deepEqual(saved.payload.properties.nodePosition,initial.payload.properties.nodePosition);assert.deepEqual(saved.payload.properties.nodeSize,initial.payload.properties.nodeSize);
        assert.deepEqual(await get(row.neighbor.id),row.neighbor);assert.deepEqual(await get(row.id),saved);
        await page.screenshot({path:join(evidence,"diagnostics",`caption-${row.type}-${width}-${mode}.png`),animations:"disabled"});
        results.push({type:row.type,width,mode,language,short,long,version:saved.version,bounds,savedAndCanceled:true});await save("canvas-caption-edit-result",{passed:false,results});
      }
    }
    await save("canvas-caption-edit-result",{passed:true,results});console.log("CANVAS_CAPTION_EDIT_PASS",results.length);
  }catch(error){await save("canvas-caption-edit-failure",{stage,error:String(error),results});await page.screenshot({path:join(evidence,"diagnostics","caption-edit-failure.png"),animations:"disabled"}).catch(()=>{});throw error}
  finally{await client.close()}
}
