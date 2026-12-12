import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";
import {navigateStyled} from "./styled-navigation.mjs";

const provider="https://api.openai.com/v1/chat/completions";

/** Actual native composer, external MCP and independent Viewer. The provider
 * is scripted; the HTML uses only the existing opaque iframe/CSP runtime. */
export async function typedWidgetParityProof({page,viewer,board,origin,reader,success,call,nativeTools,client,api}){
  const id=randomUUID(),title="Typed HTML parity";
  const first='<section><h2>Typed HTML initial</h2><button id="inc">Increment</button><output id="count">0</output></section><script>document.getElementById("inc").onclick=()=>document.getElementById("count").textContent="1"</script>';
  const second=first.replace("initial","MCP edit");
  const third=first.replace("initial","native edit");
  const creation={id,title,markdown:first,note_type:"widget",x:40,y:40,parent_id:null};
  const mcpEdit={entity_id:id,expected_version:1,request_id:randomUUID(),field_patch:{widget_source:second}};
  const nativeEdit={entity_id:id,expected_version:2,request_id:randomUUID(),widget_source:third};
  const mcpReplay={entity_id:id,expected_version:2,request_id:nativeEdit.request_id,field_patch:{widget_source:third}};
  const read=()=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}).then(success);
  const externalGuide=await call("learn_generate_html_widget",{});
  const badId=randomUUID();
  const bad=await client.callTool({name:"write_note",arguments:{board_id:board,...creation,id:badId,markdown:"not HTML"}});
  assert.equal(bad.isError,true);assert.match(bad.content[0].text,/WIDGET_SOURCE_INVALID/);
  assert.equal(await call("get_canvas_entity",{entity_id:badId}),null);
  const frozen=await client.callTool({name:"write_note",arguments:{board_id:board,...creation,id:badId,note_type:"mini-app"}});
  assert.equal(frozen.isError,true);
  let turn=0,created,committed,receipt;
  const tool=(name,args)=>({tool_calls:[{index:0,id:"widget-parity-"+turn,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
  await page.bringToFront();
  try{
    await page.unroute(provider);
    await page.route(provider,async route=>{
      const body=route.request().postDataJSON();if(await fulfillContextSummary(route,body))return;
      assert.deepEqual(body.tools.map(t=>t.function.name).sort(),nativeTools);
      let delta;
      if(turn===0)delta=tool("learn_generate_html_widget",{});
      else if(turn===1){
        assert.deepEqual(JSON.parse(body.messages.at(-1).content),externalGuide);
        delta=tool("write_note",creation);
      }else if(turn===2){
        created=JSON.parse(body.messages.at(-1).content);
        assert.equal(created.id,id);assert.equal(created.version,1);assert.equal(created.payload.style.type,"widget");
        assert.equal(created.payload.content.markdown,first);
        assert.deepEqual(created.payload.properties.nodeSize.size,{width:800,height:500});
        assert.deepEqual(await read(),created);
        const changed=await call("patch_canvas_entity",mcpEdit);
        assert.equal(changed.version,2);
        assert.deepEqual(await call("patch_canvas_entity",mcpEdit),{...changed,replayed:true});
        committed=await read();
        assert.equal(committed.payload.content.markdown,second);
        delta=tool("get_canvas_entity",{entity_id:id});
      }else if(turn===3){
        assert.deepEqual(JSON.parse(body.messages.at(-1).content),committed);
        delta=tool("edit_note",nativeEdit);
      }else if(turn===4){
        receipt=JSON.parse(body.messages.at(-1).content);
        assert.equal(receipt.version,3);assert.equal(receipt.replayed,false);
        committed=await read();
        assert.deepEqual(committed.payload,{...created.payload,version:3,content:{...created.payload.content,markdown:third}});
        assert.deepEqual(await call("patch_canvas_entity",mcpReplay),{...receipt,replayed:true});
        const changed=await client.callTool({name:"patch_canvas_entity",arguments:{board_id:board,...mcpReplay,field_patch:{widget_source:first}}});
        assert.equal(changed.isError,true);assert.match(changed.content[0].text,/REQUEST_ID_CONFLICT/);
        const stale=await client.callTool({name:"patch_canvas_entity",arguments:{board_id:board,...mcpReplay,request_id:randomUUID()}});
        assert.equal(stale.isError,true);assert.match(stale.content[0].text,/VERSION_CONFLICT/);
        delta=tool("edit_note",{...nativeEdit,request_id:randomUUID()});
      }else if(turn===5){
        assert.deepEqual(JSON.parse(body.messages.at(-1).content),{ok:false,error:"tool_rejected",tool:"edit_note",message:"VERSION_CONFLICT"});
        assert.deepEqual(await read(),committed);
        delta={content:"Typed legacy HTML widget parity complete."};
      }else throw Error("Unexpected widget parity turn");
      turn++;
      await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
    });
    await page.getByLabel("Ask this board").fill("Create the requested legacy raw HTML widget and update its HTML.");
    await page.getByRole("button",{name:"Send",exact:true}).click();
    await expect(page.getByRole("log")).toContainText("Typed legacy HTML widget parity complete.",{timeout:30000});
    assert.equal(turn,6);
    const viewerWrite=await api(viewer.page,"canvas/patch",{board_id:board,entity_id:id,expected_version:3,request_id:randomUUID(),field_patch:{widget_source:first}});
    assert.equal(viewerWrite.status,403);
    assert.ok(!(await reader.listTools()).tools.some(t=>t.name==="patch_canvas_entity"||t.name==="write_note"));
    assert.deepEqual(await read(),committed);
    await page.unroute(provider);
    const url=origin+"/boards/"+board+"/widgets/"+id,opt={timeout:30000};
    await navigateStyled(page,url);
    const panel=page.locator('[data-widget-panel="'+id+'"]');
    const frame=panel.locator('iframe[title="Widget"]:visible');
    await expect(frame).toHaveAttribute("sandbox","allow-scripts",opt);
    await expect(frame.contentFrame().getByRole("heading",{name:"Typed HTML native edit"})).toBeVisible(opt);
    await frame.contentFrame().getByRole("button",{name:"Increment"}).click();
    await expect(frame.contentFrame().locator("#count")).toHaveText("1",opt);
    await navigateStyled(viewer.page,url);
    const viewerPanel=viewer.page.locator('[data-widget-panel="'+id+'"]');
    const viewerFrame=viewerPanel.locator('iframe[title="Widget"]:visible');
    await expect(viewerFrame).toHaveAttribute("sandbox","allow-scripts",opt);
    await expect(viewerFrame.contentFrame().getByRole("heading",{name:"Typed HTML native edit"})).toBeVisible(opt);
    await expect(viewerFrame.contentFrame().locator("#count")).toHaveText("0",opt);
    await viewerPanel.getByRole("tab",{name:"Code",exact:true}).click();
    await expect(viewerPanel.getByPlaceholder(/Hello widget/)).not.toBeEditable(opt);
    assert.deepEqual(await read(),committed);
    console.log("WAVE144_TYPED_WIDGET_PARITY_PASS",JSON.stringify({nativeGuide:true,nativeCreate:true,mcpEdit:true,nativeEdit:true,exactReadback:true,independentViewer:true,replay:true,changedRequestDenied:true,staleNativeMcpDenied:true,viewerWriteDenied:true,invalidSourceDenied:true,frozenMiniAppDenied:true,iframeSandbox:"allow-scripts",interactive:true,independentReload:true,version:3,scriptedProvider:true}));
  }finally{
    await page.unroute(provider).catch(()=>{});
    await navigateStyled(page,origin+"/boards/"+board);
    await navigateStyled(viewer.page,origin+"/boards/"+board);
    await page.bringToFront();
    await page.getByRole("button",{name:"Model settings",exact:true}).click();
    await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await page.getByLabel("Provider API key").fill("synthetic-test-key");
    await page.getByRole("button",{name:"Done",exact:true}).click();
  }
}
