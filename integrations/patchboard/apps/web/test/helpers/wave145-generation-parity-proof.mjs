import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

const provider="https://api.openai.com/v1/chat/completions";
export async function generationParityProof({page,viewer,board,reader,success,call,nativeTools,client,api}){
  const a=randomUUID(),b=randomUUID(),generation_id=randomUUID(),other=randomUUID();
  const begin={generation_id,phase:"begin",entity_ids:[a,b]};
  const complete={generation_id,phase:"complete"};
  const snapshot=async()=>{
    const result=await api(viewer.page,"canvas?board_id="+board);
    assert.equal(result.status,200);return result.body;
  };
  const initial=(await snapshot()).generation;
  assert.equal(initial.active,false);
  const started={active:true,revision:initial.revision+1},finished={active:false,revision:initial.revision+2};
  const failure=(tool,message)=>({ok:false,error:"tool_rejected",tool,message});
  const get=id=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}).then(success);
  const rejected=async(name,args,code)=>{
    const result=await client.callTool({name,arguments:{board_id:board,...args}});
    assert.equal(result.isError,true);assert.match(result.content[0].text,new RegExp(code));
  };
  const order={entity_id:a,expected_version:1,request_id:randomUUID(),patch:{list_order:3}};
  const first={id:a,title:"Generation Sheet",markdown:"Preserve list content",note_type:"sheet",x:2400,y:500,parent_id:null};
  const second={id:b,title:"Generation Note",markdown:"Preserve note",note_type:"rectangle",x:2900,y:500,parent_id:null};
  let turn=0,created,orderReceipt;
  const tool=(name,args,index=0)=>({index,id:"generation-"+turn+"-"+index,type:"function",function:{name,arguments:JSON.stringify(args)}});
  const send=async(question,answer,handler)=>{
    await page.unroute(provider);
    await page.route(provider,async route=>{
      const body=route.request().postDataJSON();if(await fulfillContextSummary(route,body))return;
      assert.deepEqual(body.tools.map(t=>t.function.name).sort(),nativeTools);
      const delta=await handler(body);
      await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
    });
    await page.getByLabel("Ask this board").fill(question);
    await page.getByRole("button",{name:"Send",exact:true}).click();
    await expect(page.getByRole("log")).toContainText(answer,{timeout:30000});
    await expect(page.getByLabel("Ask this board")).toBeEnabled({timeout:30000});
  };
  try{
    await page.bringToFront();
    await send("Create two notes using the general generation lifecycle and set the Sheet list order.","General generation and list order parity complete.",async body=>{
      const last=()=>JSON.parse(body.messages.at(-1).content);
      let delta;
      if(turn===0)delta={tool_calls:[tool("canvas_generation",begin)]};
      else if(turn===1){
        assert.deepEqual(last(),started);assert.deepEqual((await snapshot()).generation,started);
        await rejected("canvas_generation",{...begin,generation_id:other},"VERSION_CONFLICT");
        await rejected("canvas_generation",complete,"VERSION_CONFLICT");
        assert.deepEqual((await snapshot()).generation,started);
        delta={tool_calls:[tool("canvas_generation",{...begin,entity_ids:[b,a]})]};
      }else if(turn===2){
        assert.deepEqual(last(),started);
        delta={tool_calls:[tool("canvas_generation",complete)]};
      }else if(turn===3){
        assert.deepEqual(last(),failure("canvas_generation","INVALID_ENTITY"));
        assert.deepEqual((await snapshot()).generation,started);
        assert.equal(await get(a),null);
        delta={tool_calls:[tool("write_note",first,0),tool("write_note",second,1)]};
      }else if(turn===4){
        const records=body.messages.slice(-2).map(m=>JSON.parse(m.content));
        created=records.find(r=>r.id===a);
        assert.deepEqual(created,await get(a));assert.deepEqual(records.find(r=>r.id===b),await get(b));
        assert.deepEqual((await snapshot()).generation,started);
        delta={tool_calls:[tool("canvas_generation",complete)]};
      }else if(turn===5){
        assert.deepEqual(last(),finished);assert.deepEqual((await snapshot()).generation,finished);
        delta={tool_calls:[tool("canvas_generation",complete)]};
      }else if(turn===6){
        assert.deepEqual(last(),finished);
        delta={tool_calls:[tool("format_canvas_entity",order)]};
      }else if(turn===7){
        orderReceipt=last();assert.equal(orderReceipt.entities[0].version,2);
        const row=await get(a);
        assert.deepEqual(row.payload,{...created.payload,version:2,properties:{...created.payload.properties,listOrder:{type:"number",number:3}}});
        assert.deepEqual(await call("format_canvas_entity",order),{...orderReceipt,replayed:true});
        await rejected("format_canvas_entity",{...order,request_id:randomUUID()},"VERSION_CONFLICT");
        await rejected("format_canvas_entity",{...order,patch:{list_order:4}},"REQUEST_ID_CONFLICT");
        delta={content:"General generation and list order parity complete."};
      }else throw Error("Unexpected native generation turn");
      turn++;return delta;
    });
    assert.equal(turn,8);
    const cancelledId=randomUUID(),abandonedId=randomUUID(),fresh=randomUUID();
    const cancelBegin={generation_id:cancelledId,phase:"begin",entity_ids:[fresh]};
    const cancel={generation_id:cancelledId,phase:"cancel"};
    let round=0;
    await send("Begin and cancel one generation, then abandon another.","Generation cancellation parity complete.",async body=>{
      const last=()=>JSON.parse(body.messages.at(-1).content);
      let delta;
      if(round===0)delta={tool_calls:[tool("canvas_generation",cancelBegin)]};
      else if(round===1){
        assert.deepEqual(last(),{active:true,revision:finished.revision+1});
        delta={tool_calls:[tool("canvas_generation",cancel)]};
      }else if(round===2){
        assert.deepEqual(last(),{active:false,revision:finished.revision+2});
        delta={tool_calls:[tool("canvas_generation",cancel)]};
      }else if(round===3){
        assert.deepEqual(last(),{active:false,revision:finished.revision+2});
        delta={tool_calls:[tool("canvas_generation",{...cancelBegin,generation_id:abandonedId})]};
      }else if(round===4){
        assert.deepEqual(last(),{active:true,revision:finished.revision+3});
        delta={content:"Generation cancellation parity complete."};
      }else throw Error("Unexpected cancel turn");
      round++;return delta;
    });
    assert.equal(round,5);
    await expect.poll(async()=> (await snapshot()).generation,{timeout:10000}).toEqual({active:false,revision:finished.revision+4});
    assert.equal(await get(fresh),null);
    const mcpBegin={generation_id:randomUUID(),phase:"begin",entity_ids:[fresh]};
    const mcpStarted=await call("canvas_generation",mcpBegin);
    assert.deepEqual(mcpStarted,{active:true,revision:finished.revision+5});
    assert.deepEqual(await call("canvas_generation",mcpBegin),mcpStarted);
    const viewerIdentity=await api(viewer.page,"me");
    const denied=await viewer.page.evaluate(async({board,account,input})=>{
      const response=await fetch("/patchboard-private/api/canvas/generation",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json","X-Expected-Account-Id":account},body:JSON.stringify({board_id:board,...input})});
      return response.status;
    },{board,account:viewerIdentity.body.accountId,input:{generation_id:mcpBegin.generation_id,phase:"cancel"}});
    assert.equal(denied,403);
    assert.ok(!(await reader.listTools()).tools.some(t=>t.name==="canvas_generation"));
    const ownerIdentity=await api(page,"me");
    const blocked=await page.evaluate(async({board,account,input})=>{
      const response=await fetch("/patchboard-private/api/canvas/generation",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json","X-Expected-Account-Id":account},body:JSON.stringify({board_id:board,...input})});
      return response.status;
    },{board,account:ownerIdentity.body.accountId,input:{generation_id:mcpBegin.generation_id,phase:"cancel"}});
    assert.equal(blocked,409);
    const mcpCancel={generation_id:mcpBegin.generation_id,phase:"cancel"};
    const terminal=await call("canvas_generation",mcpCancel);
    assert.deepEqual(terminal,{active:false,revision:finished.revision+6});
    assert.deepEqual(await call("canvas_generation",mcpCancel),terminal);
    assert.deepEqual((await snapshot()).generation,terminal);
    assert.equal((await get(a)).version,2);assert.equal((await get(b)).version,1);
    console.log("WAVE145_NATIVE_GENERATION_PARITY_PASS",JSON.stringify({nativeBegin:true,beginReplay:true,earlyCompleteDenied:true,typedCreates:true,terminalReplay:true,explicitCancel:true,automaticTurnCleanup:true,mcpLifecycle:true,crossPrincipalDenied:true,viewerDenied:true,canonicalReadback:true,listOrderReplay:true,scriptedProvider:true,revision:terminal.revision}));
  }finally{await page.unroute(provider).catch(()=>{});}
}
