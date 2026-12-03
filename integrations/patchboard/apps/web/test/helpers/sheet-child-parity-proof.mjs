import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";
import {navigateStyled} from "./styled-navigation.mjs";

export async function sheetChildParityProof({page,viewer,board,origin,reader,success,call,nativeTools}){
  const parent=randomUUID(),first={id:randomUUID(),sheet_parent_id:parent,title:"Native child proof",markdown:"Native child body",request_id:randomUUID()};
  const second={...first,id:randomUUID(),title:"External child proof",markdown:"External child body",request_id:randomUUID()};
  const before=await call("write_note",{id:parent,title:"Typed Sheet parent",markdown:"Parent stays intact",note_type:"sheet",x:0,y:0});
  const read=id=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}).then(success);
  let turn=0,receipt,external,firstRecord,secondRecord;
  const modelUrl="https://api.openai.com/v1/chat/completions",opt={timeout:30000};
  try{
    assert.ok(!(await reader.listTools()).tools.some(t=>t.name==="create_sheet_child"));
    await page.bringToFront();
    await page.unroute(modelUrl);
    await page.route(modelUrl,async route=>{
      const model=route.request().postDataJSON();if(await fulfillContextSummary(route,model))return;
      assert.deepEqual(model.tools.map(t=>t.function.name).sort(),nativeTools);
      const tool=(name,args)=>({tool_calls:[{index:0,id:"sheet-child-"+turn,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
      let delta;
      if(turn===0)delta=tool("create_sheet_child",first);
      else if(turn===1){
        receipt=JSON.parse(model.messages.at(-1).content);
        assert.equal(receipt.replayed,false);
        assert.deepEqual(receipt.entities,[{id:first.id,version:1,updatedBy:before.updatedBy,sheetParentId:parent}]);
        firstRecord=await read(first.id);
        assert.equal(firstRecord.payload.sheetParentId,parent);assert.equal(firstRecord.payload.content.markdown,first.markdown);
        assert.ok(!Object.hasOwn(firstRecord.payload,"parentId"));
        assert.deepEqual(await call("create_sheet_child",first),{...receipt,replayed:true});
        external=await call("create_sheet_child",second);
        secondRecord=await read(second.id);
        assert.equal(secondRecord.payload.sheetParentId,parent);assert.equal(secondRecord.version,1);
        assert.deepEqual(external.entities,[{id:second.id,version:1,updatedBy:before.updatedBy,sheetParentId:parent}]);
        assert.deepEqual(await read(parent),before);
        delta=tool("get_canvas_entity",{entity_id:second.id});
      }else if(turn===2){
        assert.deepEqual(JSON.parse(model.messages.at(-1).content),secondRecord);
        delta={content:"Typed Sheet child parity complete."};
      }else throw Error("Unexpected Sheet child turn");
      turn++;await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
    });
    await page.getByLabel("Ask this board").fill("Create a child of the specified Sheet and inspect the external child");
    await page.getByRole("button",{name:"Send",exact:true}).click();
    await expect(page.getByRole("log")).toContainText("Typed Sheet child parity complete.",opt);
    assert.equal(turn,3);
    const body="Parent stays intact\n\n:::page "+first.id+"\n"+first.title+"\n:::\n\n:::page "+second.id+"\n"+second.title+"\n:::";
    const linked=await call("patch_canvas_entity",{entity_id:parent,expected_version:before.version,request_id:randomUUID(),field_patch:{content_markdown:body}});
    assert.equal(linked.version,2);
    const parentUrl=origin+"/boards/"+board+"/sheets/"+parent;
    const editor=()=>viewer.page.locator(".tiptap-editor:not(.sheet-inline-tiptap) .tiptap");
    await navigateStyled(viewer.page,parentUrl);
    await expect(editor().locator(".subpage-card")).toHaveCount(2,opt);
    for(const item of [first,second]){
      await navigateStyled(viewer.page,parentUrl);
      await editor().locator(".subpage-card").filter({hasText:item.title}).click();
      await expect(viewer.page).toHaveURL(origin+"/boards/"+board+"/sheets/"+item.id,opt);
      await expect(editor()).toContainText(item.markdown,opt);
      await expect(editor()).toHaveAttribute("contenteditable","false",opt);
      await viewer.page.reload({waitUntil:"load"});await expect(editor()).toContainText(item.markdown,opt);
    }
    assert.deepEqual(await read(first.id),firstRecord);assert.deepEqual(await read(second.id),secondRecord);
    console.log("NATIVE_SHEET_CHILD_PARITY_PASS",JSON.stringify({parent,first:first.id,second:second.id,receiptId:receipt.receiptId,externalReceiptId:external.receiptId,replay:true,version:1,explicitReferences:true,independentViewerReload:true}));
  }finally{await page.bringToFront();await navigateStyled(viewer.page,origin+"/boards/"+board);await page.bringToFront();}
}
