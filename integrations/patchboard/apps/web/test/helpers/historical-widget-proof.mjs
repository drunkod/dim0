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
  const denied=await client.callTool({name:"write_note",arguments:{board_id:board,id:randomUUID(),title,markdown:"not HTML",note_type:"widget",x:0,y:0}});
  assert.equal(denied.isError,true);assert.match(denied.content[0].text,/WIDGET_SOURCE_INVALID/);
  const frozen=await client.callTool({name:"write_note",arguments:{board_id:board,id:randomUUID(),title,markdown:html,note_type:"mini-app",x:0,y:0}});
  assert.equal(frozen.isError,true);
  const url=origin+"/boards/"+board+"/widgets/"+id,opt={timeout:30000};
  try{
    await navigateStyled(page,url);
    const panel=page.locator('[data-widget-panel="'+id+'"]');
    const rendered=panel.getByRole("tab",{name:"Rendered",exact:true});
    const code=panel.getByRole("tab",{name:"Code",exact:true});
    await expect(rendered).toBeVisible(opt);
    assert.equal(new URL(page.url()).pathname,new URL(url).pathname);
    const frame=panel.locator('iframe[title="Widget"]:visible');
    await expect(frame).toHaveAttribute("sandbox","allow-scripts",opt);
    await expect(frame.contentFrame().getByRole("heading",{name:"Historical widget fixture"})).toBeVisible(opt);
    await code.click();
    const editor=panel.getByPlaceholder(/Hello widget/);
    await expect(editor).toHaveValue(html,opt);
    const edited=html.replace("Warm parchment","Edited historical widget");
    await editor.fill(edited);
    await expect.poll(async()=> (await read()).payload.content.markdown,opt).toBe(edited);
    const saved=await read();assert.ok(saved.version>1);
    await navigateStyled(page,url);
    await expect(panel.locator('iframe[title="Widget"]:visible').contentFrame().getByText("Edited historical widget",{exact:true})).toBeVisible(opt);
    assert.equal(new URL(page.url()).pathname,new URL(url).pathname);
    await navigateStyled(viewer.page,url);
    const viewerPanel=viewer.page.locator('[data-widget-panel="'+id+'"]');
    await expect(viewerPanel.locator('iframe[title="Widget"]:visible').contentFrame().getByText("Edited historical widget",{exact:true})).toBeVisible(opt);
    await viewerPanel.getByRole("tab",{name:"Code",exact:true}).click();
    await expect(viewerPanel.getByPlaceholder(/Hello widget/)).not.toBeEditable(opt);
    assert.deepEqual(await read(),saved);
    const missing=origin+"/boards/"+board+"/widgets/"+randomUUID();
    await navigateStyled(page,missing);
    await expect(page.getByText("This widget no longer exists.",{exact:true})).toBeVisible(opt);
    assert.equal(new URL(page.url()).pathname,new URL(missing).pathname);
    console.log("HISTORICAL_WIDGET_RENDER_EDIT_PASS",JSON.stringify({id,version:saved.version,legacyRawFixture:true,invalidTypedCreateDenied:true,frozenMiniAppDenied:true,iframeSandbox:"allow-scripts",nativeEdit:true,independentViewerReload:true,viewerReadOnly:true,missingState:true}));
  }finally{await navigateStyled(page,origin+"/boards/"+board);await navigateStyled(viewer.page,origin+"/boards/"+board);await page.bringToFront();
    if(!process.argv.includes("--wave50-widget")&&!process.argv.includes("--wave50-closeout")){await page.getByRole("button",{name:"Model settings",exact:true}).click();
    await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await page.getByLabel("Provider API key").fill("synthetic-test-key");
    await page.getByRole("button",{name:"Done",exact:true}).click();}}
}
