import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

export async function shapeFormatParityProof({page,board,reader,success,call,nativeTools,client}){
  const id=randomUUID(),before=await call("write_note",{id,title:"Shape parity",markdown:"Unchanged shape body",note_type:"rectangle",x:20,y:30});
  const read=()=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}).then(success);
  const command={entity_id:id,expected_version:1,request_id:randomUUID(),patch:{shape_type:"ellipse"}};
  let turn=0,receipt,external;
  const modelUrl="https://api.openai.com/v1/chat/completions";
  await page.unroute(modelUrl);
  await page.route(modelUrl,async route=>{
    const model=route.request().postDataJSON();if(await fulfillContextSummary(route,model))return;
    assert.deepEqual(model.tools.map(t=>t.function.name).sort(),nativeTools);
    const tool=(name,args)=>({tool_calls:[{index:0,id:"shape-"+turn,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
    let delta;
    if(turn===0)delta=tool("format_canvas_entity",command);
    else if(turn===1){
      receipt=JSON.parse(model.messages.at(-1).content);
      assert.equal(receipt.entities[0].version,2);
      assert.deepEqual((await read()).payload,{...before.payload,version:2,style:{...before.payload.style,type:"ellipse"}});
      assert.deepEqual(await call("format_canvas_entity",command),{...receipt,replayed:true});
      await call("format_canvas_entity",{entity_id:id,expected_version:2,request_id:randomUUID(),patch:{shape_type:"diamond"}});
      external=await read();assert.equal(external.version,3);
      assert.deepEqual(external.payload,{...before.payload,version:3,style:{...before.payload.style,type:"diamond"}});
      delta=tool("get_canvas_entity",{entity_id:id});
    }else if(turn===2){
      assert.deepEqual(JSON.parse(model.messages.at(-1).content),external);
      delta={content:"Ordinary shape conversion parity complete."};
    }else throw Error("Unexpected shape format turn");
    turn++;await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
  });
  await page.bringToFront();
  await page.getByLabel("Ask this board").fill("Convert the rectangle to an ellipse, then inspect the external conversion");
  await page.getByRole("button",{name:"Send",exact:true}).click();
  await expect(page.getByRole("log")).toContainText("Ordinary shape conversion parity complete.",{timeout:30000});
  assert.equal(turn,3);
  const stale=await client.callTool({name:"format_canvas_entity",arguments:{board_id:board,...command,request_id:randomUUID()}});
  assert.equal(stale.isError,true);assert.match(stale.content[0].text,/VERSION_CONFLICT/);
  assert.deepEqual(await read(),external);
  console.log("NATIVE_SHAPE_CONVERSION_PARITY_PASS",JSON.stringify({id,receiptId:receipt.receiptId,native:"ellipse",mcp:"diamond",version:3,independentReader:true,exactReplay:true,staleDenied:true,geometryAndContentPreserved:true}));
}
