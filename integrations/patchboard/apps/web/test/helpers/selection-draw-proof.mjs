import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function selectionDrawProof({owner,viewer,board,origin,api,authorize,connect,success,save,evidence,diagnostics}){
  const page=owner.page, opt={timeout:30000};
  const writer=await connect(await authorize(owner,board,"board:read board:write","Draw from selection"));
  const call=(name,args)=>writer.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const folder=randomUUID(),first=randomUUID(),second=randomUUID();
  const provider="https://api.openai.com/v1/chat/completions",pattern="**/patchboard-private/api/canvas/create-answer-diagram";
  const style={backgroundColor:"#a5d8ff",strokeColor:"#1e40af",textColor:"#010203",strokeWidth:3,strokeStyle:"dashed",fillStyle:"solid",fontSize:"L",textAlign:"center",roundness:3};
  const plan={nodes:[
    {id:"a",title:"Drawn producer",markdown:"Drawn producer",x:35,y:45,width:220,height:140,node_type:"rectangle",style},
    {id:"b",title:"Drawn consumer",markdown:"Drawn consumer",x:345,y:125,width:230,height:180,node_type:"ellipse",style:{...style,backgroundColor:"#bbf7d0",fontSize:"M"}}],
    links:[{source:"a",target:"b",label:"flows",style:{strokeColor:"#166534",strokeWidth:2,strokeStyle:"dotted",pathStyle:"straight",sourceArrowhead:"none",targetArrowhead:"arrow-filled"}}]};
  let reader,modelCalls=0,commands=[],receipts=[],errors=[];
  const guarded=fn=>async route=>{try{await fn(route)}catch(error){errors.push(String(error));await route.abort().catch(()=>{});}};
  const model=guarded(async route=>{
    const body=route.request().postDataJSON();
    assert.deepEqual(body.tools.map(t=>t.function.name),["plan_answer_diagram"]);
    const selected=body.messages.at(-1).content;
    assert.ok(selected.includes(first)&&selected.includes(second));
    assert.ok(selected.includes("Source producer")&&selected.includes("Source consumer"));
    modelCalls++;
    const delta={tool_calls:[{index:0,id:"draw-fixture",type:"function",function:{name:"plan_answer_diagram",arguments:JSON.stringify(plan)}}]};
    await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
  });
  const capture=guarded(async route=>{
    commands.push(route.request().postDataJSON());
    const response=await route.fetch();
    assert.equal(response.status(),200);
    receipts.push(await response.json());
    await route.fulfill({response});
  });
  try{
    await call("create_folder",{id:folder,title:"Selection drawing QA",x:0,y:0,parent_id:null});
    await call("write_note",{id:first,title:"Source A",markdown:"Source producer",note_type:"rectangle",x:100,y:100,parent_id:folder});
    await call("write_note",{id:second,title:"Source B",markdown:"Source consumer",note_type:"rectangle",x:650,y:100,parent_id:folder});
    const sources=await Promise.all([first,second].map(entity_id=>call("get_canvas_entity",{entity_id})));
    const invite=await api(page,"invite",{board_id:board,role:"viewer"});
    assert.equal(invite.status,201);
    assert.equal((await api(viewer.page,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
    reader=await connect(await authorize(viewer,board,"board:read","Independent drawing reader"));
    const read=entity_id=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id}}).then(success);
    const url=origin+"/boards/"+board+"?root_id="+folder;
    await page.setViewportSize({width:1440,height:900});
    await navigateStyled(page,url+"&center="+first+","+second);
    await page.getByRole("button",{name:"Model settings",exact:true}).click();
    await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await page.getByLabel("Provider API key").fill("synthetic-test-key");
    await page.getByRole("button",{name:"Done",exact:true}).click();
    await page.route(provider,model);
    await page.route(pattern,capture);
    await diagnostics.step(page,"Draw from two selected canonical notes",null,async()=>{
      await expect(page.getByRole("dialog")).toHaveCount(0,opt);
      await expect(page.getByLabel("Ask this board")).toBeEnabled(opt);
      const host=page.locator("[data-canvas-host]");
      await expect(host).toBeVisible(opt);
      const p=sources[0].payload.properties;
      const shape={...p.nodePosition.position,...p.nodeSize.size};
      const center=()=>host.evaluate((el,s)=>{const r=el.getBoundingClientRect(),m=new DOMMatrix(getComputedStyle(el.children[1]).transform);return {x:r.left+m.e+(s.x+s.width/2)*m.a,y:r.top+m.f+(s.y+s.height/2)*m.d}},shape);
      await expect.poll(async()=>{const p=await center();return p.x>80&&p.x<1360&&p.y>100&&p.y<800},opt).toBe(true);
      const pos=await center();
      const ai=page.getByRole("menuitem",{name:"AI",exact:true});
      // A settings dialog may still be releasing pointer capture. Retry only
      // the read-only menu opening, never the Draw action or model request.
      await expect.poll(async()=>{
        if(await ai.isVisible())return true;
        await page.keyboard.press("Escape");
        await page.mouse.click(pos.x,pos.y,{button:"right"});
        return ai.isVisible();
      },opt).toBe(true);
      await expect(ai).toBeVisible(opt);
      await ai.hover();
      await page.getByRole("menuitem",{name:/^Draw \(beta\)/i}).click();
      await expect.poll(()=>receipts.length+errors.length,opt).toBeGreaterThan(0);
      assert.deepEqual(errors,[]);
      assert.equal(modelCalls,1);assert.equal(commands.length,1);assert.equal(receipts.length,1);
      const command=commands[0],receipt=receipts[0];
      assert.equal(command.kind,"Drawify");assert.equal(command.parent_id,folder);assert.equal(command.board_id,board);
      assert.equal(receipt.replayed,false);assert.equal(receipt.entities.length,3);
      assert.deepEqual(command.nodes.map(({id,...n})=>n),plan.nodes.map(({id,...n})=>n));
      const ids=[...command.nodes,...command.links].map(e=>e.id);
      const saved=await Promise.all(ids.map(read));
      const nodes=saved.slice(0,2),link=saved[2];
      const dy=nodes[0].payload.properties.nodePosition.position.y-plan.nodes[0].y;
      assert.ok(dy>0);
      for(const [i,n] of nodes.entries()){
        const {payload:p}=n,original=plan.nodes[i];
        assert.equal(n.version,1);assert.equal(p.parentId,folder);
        assert.equal(p.content.markdown,original.markdown);
        assert.deepEqual(p.properties.nodePosition.position,{x:original.x,y:original.y+dy});
        assert.deepEqual(p.properties.nodeSize.size,{width:original.width,height:original.height});
        assert.equal(p.properties.nodeZIndex.number,i);
        assert.equal(p.style.type,original.node_type);
        for(const [key,value] of Object.entries(original.style))assert.equal(p.style[key],value);
      }
      assert.equal(link.payload.source,ids[0]);assert.equal(link.payload.target,ids[1]);assert.equal(link.payload.parentId,folder);
      for(const [key,value] of Object.entries(plan.links[0].style))assert.equal(link.payload.style[key],value);
      const replay=await call("create_answer_diagram",command);
      assert.deepEqual(replay,{...receipt,replayed:true});
      assert.ok(!(await reader.listTools()).tools.some(t=>t.name==="create_answer_diagram"));
      await navigateStyled(page,url+"&center="+ids.slice(0,2).join(","));
      await expect(host).toBeVisible(opt);
      assert.deepEqual(await Promise.all(ids.map(read)),saved);
      assert.deepEqual(await Promise.all(ids.map(entity_id=>call("get_canvas_entity",{entity_id}))),saved);
      assert.deepEqual(await Promise.all([first,second].map(read)),sources);
      await page.screenshot({path:join(evidence,"diagnostics","selection-draw.png"),animations:"disabled"});
      await save("selection-draw-result",{selected:2,generatedNodes:2,generatedLinks:1,modelFixture:true,folder,relativeGeometry:true,stylesPreserved:true,exactReplay:true,independentViewer:true,sourceUnchanged:true,reload:true});
      console.log("SELECTION_DRAW_PASS");
    });
  }finally{await page.unroute(provider,model);await page.unroute(pattern,capture);await reader?.close();await writer.close();}
}
