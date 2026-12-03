import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";
import {navigateStyled} from "./styled-navigation.mjs";

export async function atomicEditParityProof({page,viewer,board,origin,reader,success,call,nativeTools,client}){
  const id=randomUUID(),modelUrl="https://api.openai.com/v1/chat/completions",patchUrl="**/patchboard-private/api/canvas/patch";
  const before=await call("write_note",{id,title:"Before atomic edit",markdown:"Before pair",note_type:"sheet",x:20,y:30});
  const command={entity_id:id,expected_version:1,request_id:randomUUID(),title:"After atomic edit",markdown:"Both fields committed"};
  const external={entity_id:id,expected_version:1,request_id:command.request_id,field_patch:{content_markdown:command.markdown,label_markdown:command.title}};
  const read=()=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}).then(success);
  let turn=0,lost,receipt,requests=0;
  try{
    await page.bringToFront();
    await page.route(patchUrl,async route=>{
      const request=route.request().postDataJSON();
      if(request.request_id!==command.request_id)return route.continue();
      requests++;assert.deepEqual(request,{board_id:board,entity_id:id,expected_version:1,request_id:command.request_id,
        field_patch:{label_markdown:command.title,content_markdown:command.markdown}});
      const response=await route.fetch();assert.equal(response.status(),200);
      if(requests===1){lost=await response.json();assert.equal(lost.replayed,false);await route.abort("failed");}
      else await route.fulfill({response});
    });
    await page.unroute(modelUrl);
    await page.route(modelUrl,async route=>{
      const model=route.request().postDataJSON();if(await fulfillContextSummary(route,model))return;
      assert.deepEqual(model.tools.map(t=>t.function.name).sort(),nativeTools);
      const tool=()=>({tool_calls:[{index:0,id:"atomic-"+turn,type:"function",function:{name:"edit_note",arguments:JSON.stringify(command)}}]});
      let delta;
      if(turn===0)delta=tool();
      else if(turn===1){
        assert.ok(lost,"the real HTTP mutation must commit before losing its reply");
        const committed=await read();
        assert.equal(committed.version,2);
        assert.deepEqual(committed.payload,{...before.payload,version:2,label:{...before.payload.label,markdown:command.title},content:{...before.payload.content,markdown:command.markdown}});
        const retry=await call("patch_canvas_entity",external);
        assert.deepEqual(retry,{...lost,replayed:true});
        delta=tool();
      }else if(turn===2){
        receipt=JSON.parse(model.messages.at(-1).content);
        assert.deepEqual(receipt,{...lost,replayed:true});
        delta={content:"Atomic title and body parity complete."};
      }else throw Error("Unexpected atomic edit turn");
      turn++;await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
    });
    await page.getByLabel("Ask this board").fill("Change both fields of the specified note together");
    await page.getByRole("button",{name:"Send",exact:true}).click();
    await expect(page.getByRole("log")).toContainText("Atomic title and body parity complete.",{timeout:30000});
    assert.equal(turn,3);assert.equal(requests,2);
    const stale=await client.callTool({name:"patch_canvas_entity",arguments:{board_id:board,...external,request_id:randomUUID(),field_patch:{label_markdown:"Stale",content_markdown:"Stale"}}});
    assert.equal(stale.isError,true);assert.match(stale.content[0].text,/VERSION_CONFLICT/);
    const committed=await read();
    assert.equal(committed.version,2);assert.deepEqual(committed.payload,lost.payload);
    await navigateStyled(viewer.page,origin+"/boards/"+board+"/sheets/"+id);
    const editor=viewer.page.locator(".tiptap-editor:not(.sheet-inline-tiptap) .tiptap");
    await expect(viewer.page.getByRole("navigation",{name:"Breadcrumb"})).toContainText(command.title,{timeout:30000});
    await expect(editor).toContainText(command.markdown,{timeout:30000});
    await viewer.page.reload({waitUntil:"load"});await expect(editor).toContainText(command.markdown,{timeout:30000});
    assert.deepEqual(await read(),committed);
    console.log("NATIVE_ATOMIC_NOTE_PARITY_PASS",JSON.stringify({id,receiptId:receipt.receiptId,eventId:receipt.eventId,version:2,lostResponse:true,externalReplay:true,nativeReplay:true,staleDenied:true,independentViewerReload:true}));
  }finally{await page.unroute(patchUrl);await navigateStyled(viewer.page,origin+"/boards/"+board);await page.bringToFront();}
}
