import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";
import {assertFailedCodeResult,assertFailedCodeSave} from "./wave98-code-negative.mjs";

const provider="https://api.openai.com/v1/chat/completions",opt={timeout:30000};
const title="Wave98 saved calculation",answer="Wave98 calculation saved.",body="Controlled calculation output: 4";
const responses={plain:"Wave98 interpreter unavailable.",denied:"Wave98 permission declined.",success:answer,timeout:"Wave98 calculation timed out. Nothing saved.",unavailable:"Wave98 code service unavailable. Nothing saved."};
const stream=(route,delta,finish="stop")=>{
  const chunk=(delta,finish_reason=null)=>({id:"wave98",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
  return route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk(delta))+"\n\ndata: "+JSON.stringify(chunk({},finish))+"\n\ndata: [DONE]\n\n"});
};
/** Actual native composer, real Jazz note creation and independent OAuth MCP.
 * Interpreter and model responses are scripted, never live provider calls. */
export async function nativeCodeResultProof({owner,board,origin,api,save,reader}){
  const page=owner.page,account=owner.identity.accountId,id=randomUUID(),url=origin+"/boards/"+board;
  const cap="**/patchboard-private/api/assistant-code/capabilities?*",run="**/patchboard-private/api/assistant-code/run?*";
  const args={code:"print(2+2)",language:"python"},synthetic="synthetic-wave98-model";
  const requests=[],writes=[],results=[],errors=[],negative=[],capabilityReads=[];
  let configured=false,phase="plain",round=0;
  const guard=fn=>async route=>{try{await fn(route)}catch(error){errors.push(String(error));await route.abort().catch(()=>{})}};
  const inventory=async()=>{const r=await api(page,"canvas?board_id="+board);assert.equal(r.status,200);return r.body.entities};
  const get=async()=>{const r=await api(page,"canvas/entity?board_id="+board+"&entity_id="+id);assert.equal(r.status,200);return r.body};
  const check=route=>{const p=new URL(route.request().url());assert.equal(p.origin,origin);assert.equal(p.searchParams.get("board_id"),board);assert.equal(p.searchParams.get("expected_account_id"),account)};
  const tool=(route,name,input)=>stream(route,{tool_calls:[{index:0,id:"wave98-"+phase+"-"+round,type:"function",function:{name,arguments:JSON.stringify(input)}}]},"tool_calls");
  const handlers=[
    [cap,guard(async route=>{check(route);assert.equal(route.request().method(),"GET");capabilityReads.push(configured);await route.fulfill({json:{managed:configured,byok:configured}})})],
    [run,guard(async route=>{
      check(route);const req=route.request();assert.equal(req.method(),"POST");assert.equal(await req.headerValue("x-provider-key"),null);
      assert.deepEqual(req.postDataJSON(),args);assert.ok(["success","timeout","unavailable"].includes(phase));requests.push(phase);
      if(phase==="timeout")return route.fulfill({json:{status:"timeout",stdout:"",stderr:"Code execution exceeded its time limit",duration_ms:60000}});
      if(phase==="unavailable")return route.fulfill({status:503,json:{error:"UNAVAILABLE"}});
      return route.fulfill({json:{status:"success",stdout:"4\n",stderr:"",duration_ms:1}});
    })],
    [provider,guard(async route=>{
      const req=route.request().postDataJSON();if(await fulfillContextSummary(route,req))return;
      if(!req.tools?.length)return route.fulfill({json:{choices:[{message:{role:"assistant",content:"Wave98 interpreter fixture"},finish_reason:"stop"}]}});
      const names=req.tools.map(t=>t.function.name);round++;
      assert.ok(names.includes("write_note"));
      if(phase==="plain"){assert.ok(!names.includes("code_interpreter"));assert.equal(round,1);return stream(route,{content:responses.plain})}
      assert.ok(names.includes("code_interpreter"));
      if(round===1)return tool(route,"code_interpreter",args);
      const result=JSON.parse(req.messages.at(-1).content);
      if(round===2){
        results.push({phase,result});
        if(phase==="denied"){assert.ok(result.error);assert.equal(requests.length,0);return stream(route,{content:responses.denied})}
        if(phase==="timeout"||phase==="unavailable"){assertFailedCodeResult(phase,result);return stream(route,{content:responses[phase]})}
        assert.equal(phase,"success");assert.equal(result.ok,true);assert.equal(result.stdout,"4\n");
        return tool(route,"write_note",{id,title,markdown:"Controlled calculation output: "+result.stdout.trim(),note_type:"sheet",x:0,y:0,parent_id:null});
      }
      assert.equal(phase,"success");assert.equal(round,3);assert.deepEqual(result,await get());assert.equal(result.payload.content.markdown,body);
      return stream(route,{content:answer});
    })],
  ];
  const observe=r=>{const u=new URL(r.url());if(u.origin===origin&&r.method()==="POST"&&u.pathname.startsWith("/patchboard-private/api/canvas")&&!u.pathname.endsWith("/presence"))writes.push(u.pathname)};
  const button=(name,where=page)=>where.getByRole("button",{name,exact:true});
  const input=()=>page.getByLabel("Ask this board",{exact:true});
  const configure=async()=>{
    await button("Model settings").click();await button("Model providers").click();
    await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");await page.getByLabel("Provider API key").fill(synthetic);
    await page.getByLabel("Remember provider keys on this device").check();
    await button("Code interpreter").click();
    const enable=page.getByLabel("Enable code interpreter",{exact:true});
    await expect.poll(()=>capabilityReads.includes(configured),opt).toBe(true);
    if(configured){await expect(enable).toBeEnabled(opt);await enable.check();await expect(page.getByLabel("Always allow running code",{exact:true})).not.toBeChecked();}
    else{await expect(enable).toBeDisabled(opt);await expect(page.getByText("Code interpreter provider is not configured.",{exact:true})).toBeVisible(opt);}
    await button("Done").click();
  };
  const turn=async(next,decision,expectedBefore)=>{
    phase=next;round=0;await expect(input()).toBeEnabled(opt);
    await input().fill("Wave98 "+phase+": run the fixture calculation; save its result to a note only if this execution succeeds.");
    await button("Send").click();
    if(decision){const dialog=page.getByRole("alertdialog",{name:"Allow the assistant to run this code?"});await expect(dialog).toBeVisible(opt);await expect(dialog).toContainText(args.code);assert.equal(requests.length,expectedBefore);await button(decision,dialog).click()}
    await expect(page.getByRole("log")).toContainText(responses[phase],opt);
    await expect(input()).toBeEnabled(opt);
    assert.equal(round,phase==="plain"?1:phase==="success"?3:2);
  };
  for(const [pattern,handler] of handlers)await page.route(pattern,handler);
  page.on("request",observe);
  try{
    await navigateStyled(page,url);assert.deepEqual(await inventory(),[]);await reader.absent(id);
    await configure();await turn("plain",null,0);assert.deepEqual(requests,[]);assert.deepEqual(writes,[]);
    configured=true;await navigateStyled(page,url);await configure();
    await turn("denied","Don't allow",0);assert.deepEqual(requests,[]);assert.deepEqual(writes,[]);assert.deepEqual(await inventory(),[]);await reader.absent(id);
    await turn("success","Allow once",0);assert.deepEqual(requests,["success"]);assert.equal(writes.length,1);
    const row=await get();assert.equal(row.id,id);assert.equal(row.boardId,board);assert.equal(row.version,1);assert.equal(row.updatedBy,account);
    assert.equal(row.payload.label.markdown,title);assert.equal(row.payload.content.markdown,body);assert.deepEqual(await inventory(),[row]);
    negative.push(await assertFailedCodeSave({phase:"timeout",inventory,turn,requests,writes,expectedRequests:2,existing:row}));
    negative.push(await assertFailedCodeSave({phase:"unavailable",inventory,turn,requests,writes,expectedRequests:3,existing:row}));
    assert.deepEqual(requests,["success","timeout","unavailable"]);assert.equal(writes.length,1);assert.deepEqual(errors,[]);
    await page.reload({waitUntil:"load"});
    await expect(button(title)).toBeVisible(opt);await expect(page.locator(".ProseMirror").getByText(body,{exact:true})).toBeVisible(opt);
    assert.deepEqual(await get(),row);assert.deepEqual(await inventory(),[row]);
    const independent=await reader.readAfterReload(row);
    assert.ok(capabilityReads.includes(false)&&capabilityReads.includes(true));assert.deepEqual(errors,[]);
    await save("wave98-code-result",{boardId:board,entityId:id,version:row.version,writer:row.updatedBy,title,body,unconfiguredHidden:true,denialNoServiceOrCanvasWrite:true,oneNativeWrite:true,canonicalReload:true,scriptedProvider:true,liveProvider:false,negative,requests,results,independent});
    console.log("WAVE98_CODE_RESULT_PASS");
  }catch(error){await save("wave98-code-failure",{phase,round,requests,writes,results,errors,capabilityReads,error:String(error)});throw error}
  finally{page.off("request",observe);for(const [pattern,handler] of handlers)await page.unroute(pattern,handler).catch(()=>{})}
}
