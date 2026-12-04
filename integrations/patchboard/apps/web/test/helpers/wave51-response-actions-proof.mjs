import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {join} from "node:path";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

export async function wave51ResponseActionsProof({owner,viewer,board,origin,api,authorize,connect,success,save,evidence}){
  const p=owner.page,opt={timeout:30000},answer="Wave 49 comparison answer. **Two fields** remain visible.",model="https://api.openai.com/v1/chat/completions";
  const invite=await api(p,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
  assert.equal((await api(viewer.page,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
  const reader=await connect(await authorize(viewer,board,"board:read","Wave51 independent response action reader"));
  const call=(name,args)=>reader.callTool({name,arguments:{board_id:board,...args}}).then(success);
  let providerCalls=0,phase=null,round=0;
  const actions=[];
  await p.route(model,async route=>{
    const req=route.request().postDataJSON();if(await fulfillContextSummary(route,req))return;
    providerCalls++;
    let delta={content:answer};
    if(req.tools?.some(t=>t.function.name==="plan_answer_diagram")){
      assert.ok(phase==="Mapify"||phase==="Schemify");assert.deepEqual(req.tools.map(t=>t.function.name),["plan_answer_diagram"]);
      if(round++===0)delta={tool_calls:[{index:0,id:"plan-"+phase,type:"function",function:{name:"plan_answer_diagram",arguments:JSON.stringify({nodes:[{id:"a",title:phase+" Root",markdown:"first"},{id:"b",title:phase+" Branch",markdown:"second"}],links:[{source:"a",target:"b",label:"relates"}]})}}]};
      else delta={content:"Created diagram"};
    }
    await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
  });
  const rows=async()=> (await call("list_canvas_entities",{limit:500})).entities;
  try{
    await p.setViewportSize({width:1192,height:756});await navigateStyled(p,origin+"/boards/"+board);
    await p.getByRole("button",{name:"Model settings",exact:true}).click();
    await p.getByLabel("Model ID",{exact:true}).fill("fixture-model");await p.getByLabel("Provider API key").fill("synthetic-test-key");
    await p.getByRole("button",{name:"Done",exact:true}).click();
    await p.getByLabel("Ask this board").fill("Return the scripted Wave 49 comparison answer.");
    await p.getByRole("button",{name:"Send",exact:true}).click();
    const card=p.locator("[data-assistant-answer]");await expect(card).toContainText("Wave 49 comparison answer.",opt);
    await card.getByRole("button",{name:"Copy current answer to the clipboard",exact:true}).click();
    await expect.poll(()=>p.evaluate(()=>navigator.clipboard.readText()),opt).toBe(answer);
    let before=await rows();
    for(const [kind,nodes,links] of [["Notify",1,0],["Mapify",2,1],["Schemify",2,1]]){
      phase=kind;round=0;const start=providerCalls;
      const button=card.getByRole("button",{name:kind,exact:true});await expect(button).toBeEnabled(opt);await button.click();
      await expect.poll(async()=> (await rows()).length,opt).toBe(before.length+nodes+links);
      const now=await rows(),fresh=now.filter(n=>!before.some(b=>b.id===n.id));
      assert.equal(fresh.filter(n=>n.kind==="node").length,nodes);assert.equal(fresh.filter(n=>n.kind==="link").length,links);
      for(const item of fresh){const row=await call("get_canvas_entity",{entity_id:item.id});assert.equal(row.id,item.id);assert.equal(row.version,item.version);}
      if(kind==="Notify"){assert.equal(providerCalls,start);assert.equal(fresh[0].payload.content.markdown,answer)}
      else assert.ok(providerCalls>start);
      assert.ok(fresh.every(row=>!row.payload.parentId));assert.ok(before.every(row=>now.some(n=>n.id===row.id&&n.version===row.version)));
      actions.push({kind,nodeDelta:nodes,edgeDelta:links,providerCalls:providerCalls-start,independentRead:true,confirmation:"direct response action",createdIds:fresh.map(n=>n.id)});
      await expect(button).toBeEnabled(opt);
      await p.screenshot({path:join(evidence,"diagnostics","jazz-action-"+kind+".png"),animations:"disabled"});
      before=now;
    }
    await save("wave51-response-actions-result",{scriptedProvider:true,clipboardExact:true,actions,independentMcp:true});
    console.log("WAVE51_RESPONSE_ACTIONS_PASS");
  }finally{await p.unroute(model).catch(()=>{});await reader.close();}
}
