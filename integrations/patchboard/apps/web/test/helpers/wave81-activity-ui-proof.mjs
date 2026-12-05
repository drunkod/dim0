import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {seedActivityGeometry,activityGeometryProof} from "./wave81-activity-geometry.mjs";

const opt={timeout:30000},root="/patchboard-private/api/",unknown="Activity unknown — reconnecting";
const pattern="**"+root+"agent-activity?board_id=*";
const capability="**"+root+"assistant-model/capabilities",completion="**"+root+"assistant-model/complete";
export async function activityUiProof({owner,board,origin,api,save,evidence}){
  const page=owner.page,url=origin+"/boards/"+board,scope={subjectId:owner.identity.id,accountId:owner.identity.accountId};
  let expectedQuestion="Wave81 seed history";
  const modelCalls=[],statusCalls=[],errors=[],results=[];
  const requestObserver=r=>{if(new URL(r.url()).pathname===root+"agent-activity")statusCalls.push(r.method())};
  page.on("request",requestObserver);
  const check=async r=>{
    assert.equal(new URL(r.url()).origin,origin);
    assert.equal(await r.headerValue("x-expected-account-id"),scope.accountId);
    assert.equal(await r.headerValue("x-expected-subject-id"),scope.subjectId);
    assert.equal(await r.headerValue("x-provider-key"),null);
  };
  const guarded=fn=>async route=>{try{await fn(route)}catch(error){errors.push(String(error));await route.abort().catch(()=>{})}};
  const capsHandler=guarded(async route=>{
    await check(route.request());assert.equal(route.request().method(),"GET");
    await route.fulfill({json:{...scope,auto:true,models:["fixture-lite"]}});
  });
  const completeHandler=guarded(async route=>{
    const r=route.request();await check(r);assert.equal(r.method(),"POST");
    const body=r.postDataJSON();assert.equal(body.model,"auto");
    assert.ok(body.messages.at(-1).content.includes(expectedQuestion),"unexpected inference");
    const runId=await r.headerValue("x-run-id");
    assert.match(runId,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.ok(!modelCalls.some(call=>call.runId===runId),"unexpected duplicate inference");
    const answer="Wave81 controlled answer "+(modelCalls.length+1);
    modelCalls.push({question:expectedQuestion,answer,runId});
    await route.fulfill({json:{...scope,choices:[{message:{role:"assistant",content:answer}}]}});
  });
  let epoch=randomUUID(),seq=0,current={status:"unknown",active_count:0},forcedSeq=null;
  const activityHandler=guarded(async route=>{
    const r=route.request();await check(r);assert.equal(r.method(),"GET");
    assert.equal(new URL(r.url()).searchParams.get("board_id"),board);
    await route.fulfill({json:{board_id:board,epoch,seq:forcedSeq??++seq,...current},headers:{"cache-control":"no-store"}});
  });
  const button=(name,where=page)=>where.getByRole("button",{name,exact:true});
  const mode=()=>page.getByTestId("jazz-observation-mode"),status=()=>page.getByTestId("jazz-external-activity");
  const ask=()=>page.getByLabel("Ask this board",{exact:true}),send=()=>button("Send");
  const island=()=>page.locator('[data-coachmark="ai-island"]'),log=()=>page.getByRole("log");
  const readThread=async id=>{const r=await api(page,"assistant/threads/read?thread_id="+id);assert.equal(r.status,200);return r.body};
  const getThread=async()=>{const r=await api(page,"assistant/threads?scope_key="+board);assert.equal(r.status,200);assert.equal(r.body.threads.length,1);return r.body.threads[0].threadId};
  const ready=async()=>{await expect(ask()).toBeEnabled(opt);await expect(ask()).toBeEditable(opt)};
  const readonly=async draft=>{
    await expect(ask()).toHaveValue(draft,opt);await expect(ask()).not.toBeEditable(opt);
    assert.equal(await ask().evaluate(el=>el.readOnly),true);await expect(send()).toBeDisabled(opt);
    assert.equal(await button("Return to assistant",mode()).getAttribute("aria-pressed"),"true");
  };
  const toggle=async name=>{
    const b=button(name,mode());await expect(b).toBeEnabled(opt);await b.focus();await b.press("Enter");
    await expect(button(name==="Observe external MCP"?"Return to assistant":"Observe external MCP",mode())).toBeFocused(opt);
  };
  const none=async()=>{const count=statusCalls.length;await page.waitForTimeout(1700);assert.equal(statusCalls.length,count,"poll after leaving observation")};
  const refresh=async(next,text,draft,before,id,transcript)=>{
    current=next;await expect(status()).toHaveText(text,opt);
    await expect(button("Return to assistant",mode())).toBeFocused(opt);
    await readonly(draft);
    assert.equal(modelCalls.length,before);assert.deepEqual(await readThread(id),transcript);assert.deepEqual(errors,[]);
  };
  await page.route(capability,capsHandler);await page.route(completion,completeHandler);
  try{
    await seedActivityGeometry({page,board,api});
    await page.setViewportSize({width:1440,height:900});await navigateStyled(page,url);
    await expect(button("Observe external MCP",mode())).toBeEnabled(opt);
    await none();assert.equal(statusCalls.length,0);
    // Real flagged server route before any controlled activity interception.
    const realResponse=page.waitForResponse(r=>new URL(r.url()).pathname===root+"agent-activity");
    await toggle("Observe external MCP");
    const real=await realResponse;assert.equal(real.status(),200);
    assert.equal(real.headers()["cache-control"],"no-store");
    const empty=await real.json();
    assert.equal(empty.board_id,board);assert.equal(empty.status,"unknown");assert.equal(empty.active_count,0);
    assert.deepEqual(Object.keys(empty).sort(),["active_count","board_id","epoch","seq","status"]);
    await expect(status()).toHaveText(unknown,opt);
    await toggle("Return to assistant");await none();
    await page.route(pattern,activityHandler);
    await button("Model settings").click();const route=page.getByLabel("Model routing",{exact:true});
    await expect(route.locator('option[value="auto"]')).toHaveCount(1,opt);await route.selectOption("auto");await button("Done").click();
    await ready();await ask().fill(expectedQuestion);await send().click();
    await expect.poll(()=>modelCalls.length,opt).toBe(1);
    await expect(log()).toContainText(modelCalls[0].answer,opt);await ready();
    const id=await getThread();
    for(const [width,height] of [[1440,900],[430,756]]){
      await page.setViewportSize({width,height});await navigateStyled(page,url);
      await expect(button("Observe external MCP",mode())).toBeEnabled(opt);await ready();
      current={status:"unknown",active_count:0};forcedSeq=null;
      const before=modelCalls.length,transcript=await readThread(id),draft="Wave81 "+width+" preserved draft";
      await ask().fill(draft);await toggle("Observe external MCP");await readonly(draft);
      await expect(status()).toHaveText(unknown,opt);
      await refresh({status:"active",active_count:2},"External MCP — applying changes (2)",draft,before,id,transcript);
      // Focus is held on the same mode button across successive real polling responses.
      await refresh({status:"active",active_count:1},"External MCP — applying changes (1)",draft,before,id,transcript);
      await refresh({status:"recent",active_count:0,last_tool:"update_canvas_entity",last_result:"committed"},"Last observed operation completed — Update canvas entity",draft,before,id,transcript);
      await refresh({status:"active",active_count:1},"External MCP — applying changes (1)",draft,before,id,transcript);
      forcedSeq=seq;
      await refresh({status:"active",active_count:2},unknown,draft,before,id,transcript);
      forcedSeq=null;epoch=randomUUID();seq=0;
      await refresh({status:"active",active_count:2},"External MCP — applying changes (2)",draft,before,id,transcript);
      const geometry=await activityGeometryProof({page,width,height,evidence,phase:"compact"});
      await ask().press("Enter");await send().dispatchEvent("click");
      await page.waitForTimeout(200);assert.equal(modelCalls.length,before);assert.deepEqual(await readThread(id),transcript);
      await button("Open full chat",island()).click();
      await expect(page.getByLabel("Conversation",{exact:true})).toHaveValue(id,opt);
      await expect(log()).toContainText(modelCalls[0].answer,opt);await readonly(draft);
      const drawerGeometry=await activityGeometryProof({page,width,height,evidence,phase:"drawer"});
      await ask().press("Enter");await send().dispatchEvent("click");await ask().locator("xpath=ancestor::form").dispatchEvent("submit");
      await page.waitForTimeout(200);assert.equal(modelCalls.length,before);assert.deepEqual(await readThread(id),transcript);
      await button("Return to assistant",mode()).focus();
      await refresh({status:"unknown",active_count:0},unknown,draft,before,id,transcript);
      await toggle("Return to assistant");await ready();await expect(ask()).toHaveValue(draft,opt);await none();
      expectedQuestion=draft;await send().click();
      await expect.poll(()=>modelCalls.length,opt).toBe(before+1);await expect(log()).toContainText(modelCalls.at(-1).answer,opt);await ready();
      const committed=await readThread(id);
      assert.ok(committed.messages.some(m=>m.role==="user"&&m.content.markdown===draft));assert.ok(committed.messages.some(m=>m.role==="assistant"&&m.content.markdown===modelCalls.at(-1).answer));
      assert.deepEqual(errors,[]);
      const record={width,height,geometry,drawerGeometry,keyboardFocus:true,draftPreserved:true,historyPreserved:true,staleUnknown:true,restartFresh:true,blockedModelCalls:0,afterReturnModelCalls:1,pollAfterReturn:0};
      results.push(record);await save("wave81-en-"+width+"-case-result",record);
      console.log("WAVE81_ACTIVITY_UI_CASE_PASS "+JSON.stringify({width,blockedModelCalls:0,afterReturnModelCalls:1,focusPreserved:true}));
      await button("Close").click();
    }
    await toggle("Observe external MCP");await expect(status()).toHaveText(unknown,opt);
    await navigateStyled(page,origin+"/boards");await none();
    assert.equal(modelCalls.length,3);assert.ok(statusCalls.every(m=>m==="GET"));assert.deepEqual(errors,[]);
    await save("wave81-activity-ui-result",{boardId:board,actualInitialRoute:empty,results,modelCalls,statusRequests:statusCalls.length,pollAfterNavigation:0,controlledActivity:true,liveProvider:false,externalClient:false,newGrant:false,russianQualified:false});
    console.log("WAVE81_ACTIVITY_UI_PASS");
  }finally{page.off("request",requestObserver);await page.unroute(pattern,activityHandler).catch(()=>{});await page.unroute(capability,capsHandler).catch(()=>{});await page.unroute(completion,completeHandler).catch(()=>{})}
}
