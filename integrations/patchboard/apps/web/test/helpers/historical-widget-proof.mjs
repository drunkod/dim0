import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function historicalWidgetProof({page,viewer,board,origin,reader,success,call,client}){
  const seed=await call("write_note",{id:randomUUID(),title:"Historical widget seed",markdown:"",note_type:"rectangle",x:20,y:30});
  const id=randomUUID(),title="Historical HTML widget",html="<section><h2>Historical widget fixture</h2><p>Warm parchment</p></section>";
  const payload={...seed.payload,id,version:1,style:{...seed.payload.style,type:"widget"},label:{markdown:title},content:{markdown:html},
    properties:{...seed.payload.properties,nodeSize:{type:"size",size:{width:500,height:320}}}};
  const created=await call("create_canvas_entity",{kind:"node",payload});
  assert.equal(created.id,id);assert.equal(created.version,1);assert.equal(created.board_id,board);
  const read=()=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}).then(success);
  const initial=await call("get_canvas_entity",{entity_id:id});
  assert.equal(initial.payload.content.markdown,html);assert.equal(initial.payload.style.type,"widget");assert.equal(initial.version,1);
  assert.deepEqual(await read(),initial);
  const denied=await client.callTool({name:"write_note",arguments:{board_id:board,id:randomUUID(),title,markdown:html,note_type:"widget",x:0,y:0}});
  assert.equal(denied.isError,true);
  const url=origin+"/boards/"+board+"/widgets/"+id,opt={timeout:30000};
  try{
    await navigateStyled(page,url);
    const rendered=page.getByRole("tab",{name:"Rendered",exact:true});
    const code=page.getByRole("tab",{name:"Code",exact:true});
    await expect(rendered).toBeVisible(opt);
    const frame=page.locator('iframe[title="Widget"]:visible').last();
    await expect(frame).toHaveAttribute("sandbox","allow-scripts",opt);
    await expect(frame.contentFrame().getByRole("heading",{name:"Historical widget fixture"})).toBeVisible(opt);
    await code.click();
    const editor=page.getByPlaceholder(/Hello widget/);
    await expect(editor).toHaveValue(html,opt);
    const edited=html.replace("Warm parchment","Edited historical widget");
    await editor.fill(edited);
    await expect.poll(async()=> (await read()).payload.content.markdown,opt).toBe(edited);
    const saved=await read();assert.ok(saved.version>1);
    await navigateStyled(page,url);
    await expect(page.locator('iframe[title="Widget"]:visible').last().contentFrame().getByText("Edited historical widget",{exact:true})).toBeVisible(opt);
    await navigateStyled(viewer.page,url);
    await expect(viewer.page.locator('iframe[title="Widget"]:visible').last().contentFrame().getByText("Edited historical widget",{exact:true})).toBeVisible(opt);
    assert.deepEqual(await read(),saved);
    console.log("HISTORICAL_WIDGET_RENDER_EDIT_PASS",JSON.stringify({id,version:saved.version,legacyRawFixture:true,typedCreateDenied:true,iframeSandbox:"allow-scripts",nativeEdit:true,independentViewerReload:true}));
  }finally{await navigateStyled(page,origin+"/boards/"+board);await navigateStyled(viewer.page,origin+"/boards/"+board);await page.bringToFront();
    await page.getByRole("button",{name:"Model settings",exact:true}).click();
    await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await page.getByLabel("Provider API key").fill("synthetic-test-key");
    await page.getByRole("button",{name:"Done",exact:true}).click();}
}
