import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {join} from "node:path";
import {navigateStyled} from "./styled-navigation.mjs";

const opt={timeout:30000},root="/patchboard-private/api/";
const cases=[
  {locale:"en",width:1440,height:900,observe:"Observe external MCP",back:"Return to assistant",unknown:"External MCP mode — activity not monitored",unavailable:"Native chat unavailable. Open Model settings.",ask:"Ask this board",send:"Send",open:"Open full chat",close:"Close",thread:"Conversation",settings:"Model settings",routing:"Model routing",done:"Done"},
  {locale:"en",width:430,height:756,observe:"Observe external MCP",back:"Return to assistant",unknown:"External MCP mode — activity not monitored",unavailable:"Native chat unavailable. Open Model settings.",ask:"Ask this board",send:"Send",open:"Open full chat",close:"Close",thread:"Conversation",settings:"Model settings",routing:"Model routing",done:"Done"},
  {locale:"ru",width:1440,height:900,observe:"Наблюдать за внешним MCP",back:"Вернуться к ассистенту",unknown:"Режим внешнего MCP — активность не отслеживается",unavailable:"Встроенный чат недоступен. Откройте настройки модели.",ask:"Задать вопрос о доске",send:"Отправить",open:"Открыть полный чат",close:"Закрыть",thread:"Разговор",settings:"Настройки модели",routing:"Выбор способа подключения модели",done:"Готово"},
  {locale:"ru",width:430,height:756,observe:"Наблюдать за внешним MCP",back:"Вернуться к ассистенту",unknown:"Режим внешнего MCP — активность не отслеживается",unavailable:"Встроенный чат недоступен. Откройте настройки модели.",ask:"Задать вопрос о доске",send:"Отправить",open:"Открыть полный чат",close:"Закрыть",thread:"Разговор",settings:"Настройки модели",routing:"Выбор способа подключения модели",done:"Готово"},
];
const inside=(r,w,h)=>r&&r.x>=-1&&r.y>=-1&&r.x+r.width<=w+1&&r.y+r.height<=h+1;
const intersects=(a,b)=>a&&b&&Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>1&&Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>1;

export async function observationModeProof({owner,board,origin,api,save,evidence}){
  const page=owner.page,url=origin+"/boards/"+board,scope={subjectId:owner.identity.id,accountId:owner.identity.accountId};
  let c=cases[0],expectedQuestion="Wave80 seed history",hold=true,release;
  const gate=new Promise(resolve=>{release=resolve});
  const calls=[],errors=[],results=[],activityRequests=[];
  const requestObserver=r=>{if(r.url().includes(root+"agent-activity"))activityRequests.push(r.method())};
  page.on("request",requestObserver);
  const guarded=fn=>async route=>{try{await fn(route)}catch(error){errors.push(String(error));await route.abort().catch(()=>{})}};
  const check=async r=>{
    assert.equal(new URL(r.url()).origin,origin);
    assert.equal(await r.headerValue("x-expected-account-id"),scope.accountId);
    assert.equal(await r.headerValue("x-expected-subject-id"),scope.subjectId);
    assert.equal(await r.headerValue("x-provider-key"),null);
  };
  const handlers=[
    ["**"+root+"assistant-model/capabilities",guarded(async route=>{
      const r=route.request();await check(r);assert.equal(r.method(),"GET");assert.equal(await r.headerValue("x-run-id"),null);
      await route.fulfill({json:{...scope,auto:true,models:["fixture-lite"]}});
    })],
    ["**"+root+"assistant-model/complete",guarded(async route=>{
      const r=route.request();await check(r);assert.equal(r.method(),"POST");
      const body=r.postDataJSON();assert.equal(body.model,"auto");
      assert.ok(body.messages.at(-1).content.includes(expectedQuestion),"unexpected inference request");
      const runId=await r.headerValue("x-run-id");assert.match(runId,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      assert.ok(!calls.some(call=>call.runId===runId),"unexpected second model request for a single text answer");
      const answer="Wave80 controlled answer "+(calls.length+1);
      calls.push({question:expectedQuestion,answer,runId});
      if(hold)await gate;
      await route.fulfill({json:{...scope,choices:[{message:{role:"assistant",content:answer}}]}});
    })],
  ];
  for(const [pattern,handler] of handlers)await page.route(pattern,handler);
  const button=(name,where=page)=>where.getByRole("button",{name,exact:true});
  const mode=()=>page.getByTestId("jazz-observation-mode");
  const ask=()=>page.getByLabel(c.ask,{exact:true});
  const send=()=>button(c.send);
  const island=()=>page.locator('[data-coachmark="ai-island"]');
  const log=()=>page.getByRole("log");
  const readThread=async id=>{const r=await api(page,"assistant/threads/read?thread_id="+id);assert.equal(r.status,200);return r.body};
  const getThread=async()=>{
    const r=await api(page,"assistant/threads?scope_key="+board);
    assert.equal(r.status,200);assert.equal(r.body.threads.length,1);return r.body.threads[0].threadId;
  };
  const enabled=async()=>{await expect(ask()).toBeEnabled(opt);await expect(ask()).toBeEditable(opt)};
  const readonly=async draft=>{
    await expect(ask()).toHaveValue(draft,opt);await expect(ask()).not.toBeEditable(opt);
    assert.equal(await ask().evaluate(el=>el.readOnly),true);await expect(send()).toBeDisabled(opt);
    await expect(mode().getByRole("status")).toContainText(c.unknown,opt);
    assert.equal(await button(c.back,mode()).getAttribute("aria-pressed"),"true");
  };
  const toggle=async name=>{
    const b=button(name,mode());await expect(b).toBeEnabled(opt);await b.focus();await b.press("Enter");
    await expect(button(name===c.observe?c.back:c.observe,mode())).toBeFocused(opt);
  };
  const assertZero=async(before,threadId,transcript)=>{
    await page.waitForTimeout(200);
    assert.equal(calls.length,before);assert.deepEqual(errors,[]);
    assert.deepEqual(await readThread(threadId),transcript);
    assert.deepEqual(activityRequests,[]);
  };
  const bounds=async(drawer)=>{
    const selector=mode();
    let rects=[];
    const valid=()=>rects.every(r=>inside(r,c.width,c.height))&&!intersects(rects[0],rects[1])&&!intersects(rects[0],rects[2])&&!intersects(rects[1],rects[2]);
    // Wait for the existing Radix opening animation to settle. Keep the
    // original viewport and intersection assertions, with bounded polling.
    await expect.poll(async()=>{
      rects=await Promise.all([selector.boundingBox(),ask().boundingBox(),send().boundingBox(),button(c.back,selector).boundingBox()]);
      return valid();
    },opt).toBe(true);
    assert.ok(valid(),JSON.stringify({locale:c.locale,width:c.width,drawer,rects}));
    return rects;
  };
  const locale=async tag=>page.evaluate(async tag=>{
    const endpoint="/patchboard-private/api/account/preferences";
    const before=await fetch(endpoint).then(r=>r.json());
    if(before.locale===tag)return 200;
    return (await fetch(endpoint,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({locale:tag,expected_version:before.version,request_id:crypto.randomUUID()})})).status;
  },tag);
  let manual;
  try{
    await page.setViewportSize({width:c.width,height:c.height});await navigateStyled(page,url);
    await expect(button(c.observe,mode())).toBeEnabled(opt);
    await expect(mode().getByRole("status")).toContainText(c.unavailable,opt);
    await expect(ask()).toBeDisabled(opt);
    await toggle(c.observe);await expect(mode().getByRole("status")).toContainText(c.unknown,opt);await expect(ask()).toBeDisabled(opt);
    await toggle(c.back);await expect(ask()).toBeDisabled(opt);
    await button(c.settings).click();const route=page.getByLabel(c.routing,{exact:true});
    await expect(route.locator('option[value="auto"]')).toHaveCount(1,opt);await route.selectOption("auto");await button(c.done).click();
    await enabled();await ask().fill(expectedQuestion);await send().click();
    await expect.poll(()=>calls.length,opt).toBe(1);
    await expect(button(c.observe,mode())).toBeDisabled(opt);
    hold=false;release();await expect(log()).toContainText(calls[0].answer,opt);await enabled();
    const id=await getThread(),seed=await readThread(id);
    assert.ok(seed.messages.some(m=>m.role==="assistant"&&m.content.markdown===calls[0].answer));
    let lastLocale="en";
    for(const entry of cases){
      c=entry;
      if(c.locale!==lastLocale){assert.equal(await locale(c.locale),200);lastLocale=c.locale}
      await page.setViewportSize({width:c.width,height:c.height});await navigateStyled(page,url);
      await expect(page.locator("html")).toHaveAttribute("lang",c.locale,opt);
      await expect(button(c.observe,mode())).toBeEnabled(opt);await enabled();
      const before=calls.length,transcript=await readThread(id),draft="Wave80 "+c.locale+" "+c.width+" preserved draft";
      await ask().fill(draft);await toggle(c.observe);await readonly(draft);
      const compact=await bounds(false);
      await page.screenshot({path:join(evidence,"wave80-"+c.locale+"-"+c.width+"-compact.png"),animations:"disabled"});
      await ask().press("Enter");await send().dispatchEvent("click");
      await assertZero(before,id,transcript);
      await button(c.open,island()).click();
      await expect(page.getByLabel(c.thread,{exact:true})).toHaveValue(id,opt);
      await expect(log()).toContainText(calls[0].answer,opt);await readonly(draft);
      const drawer=await bounds(true);
      await page.screenshot({path:join(evidence,"wave80-"+c.locale+"-"+c.width+"-drawer.png"),animations:"disabled"});
      await ask().press("Enter");await send().dispatchEvent("click");
      await ask().locator("xpath=ancestor::form").dispatchEvent("submit");
      await assertZero(before,id,transcript);
      if(c.locale==="en"&&c.width===1440){
        await button(c.close).click();await readonly(draft);
        // Original manual note gesture from offline-note-proof, not an MCP call.
        await expect(button("Note")).toBeEnabled(opt);await button("Note").click();
        const created=page.waitForResponse(r=>r.url().endsWith("/canvas/create")&&r.request().method()==="POST");
        void created.catch(()=>{});
        await page.mouse.move(580,310);await page.mouse.down();await page.mouse.move(920,540,{steps:10});await page.mouse.up();
        const response=await created;assert.equal(response.status(),201);const entity=await response.json();
        await expect(button("Untitled")).toBeVisible(opt);await button("Untitled").click();
        const title=page.getByPlaceholder("Untitled",{exact:true});await title.fill("Wave80 manual note");await title.press("Enter");
        // Same canonical snapshot/readback as offline-note-proof. An empty
        // initial Note has no optional label until the manual patch commits.
        const read=async()=>{
          const r=await api(page,"canvas?board_id="+board);assert.equal(r.status,200);
          return r.body.entities.find(item=>item.id===entity.id);
        };
        await expect.poll(async()=>(await read())?.payload.label?.markdown,opt).toBe("Wave80 manual note");
        const committed=await read();assert.ok(committed);assert.equal(committed.id,entity.id);
        assert.equal(committed.updatedBy,scope.accountId);assert.ok(committed.version>entity.version);
        await readonly(draft);await assertZero(before,id,transcript);
        manual={id:entity.id,createdVersion:entity.version,editedVersion:committed.version,title:committed.payload.label.markdown,updatedBy:committed.updatedBy};
        await save("wave80-manual-edit-result",{manual,observing:true,modelCallsBefore:before,modelCallsAfter:calls.length,transcriptUnchanged:true});
        await page.screenshot({path:join(evidence,"wave80-manual-edit-observing.png"),animations:"disabled"});
      }
      await toggle(c.back);await enabled();await expect(ask()).toHaveValue(draft,opt);
      expectedQuestion=draft;await send().click();
      await expect.poll(()=>calls.length,opt).toBe(before+1);
      await expect(log()).toContainText(calls.at(-1).answer,opt);await enabled();
      const committed=await readThread(id);assert.ok(committed.messages.some(m=>m.role==="user"&&m.content.markdown===draft));
      assert.ok(committed.messages.some(m=>m.role==="assistant"&&m.content.markdown===calls.at(-1).answer));
      assert.deepEqual(errors,[]);results.push({locale:c.locale,width:c.width,height:c.height,modeDefaultEmbedded:true,keyboardFocus:true,compactBounds:compact,drawerBounds:drawer,
        historyReadable:true,draftPreserved:true,blockedModelCalls:0,afterReturnModelCalls:1,threadId:id});
      await save("wave80-"+c.locale+"-"+c.width+"-case-result",{case:results.at(-1),manual:manual??null,calls:[...calls],
        unavailableHonest:true,busySwitchDenied:true,activityRequests:activityRequests.length,controlledModel:true,liveProvider:false,externalClient:false});
      console.log("WAVE80_OBSERVATION_CASE_PASS "+JSON.stringify({locale:c.locale,width:c.width,blockedModelCalls:0,afterReturnModelCalls:1}));
      if(c.locale==="en"&&c.width===430){
        // Independently record completed English acceptance before testing RU.
        const count=calls.length,confirmed=await readThread(id);
        if(await page.getByLabel(c.thread,{exact:true}).isVisible())await button(c.close).click();
        await toggle(c.observe);await navigateStyled(page,url);
        await expect(button(c.observe,mode())).toBeEnabled(opt);await enabled();
        await assertZero(count,id,confirmed);
        await save("wave80-en-reload-result",{reloadResetsEmbedded:true,historyPreserved:true,modelCallsBefore:count,modelCallsAfter:calls.length,activityRequests:0});
      }
    }
    const before=calls.length,transcript=await readThread(id);
    if(await page.getByLabel(c.thread,{exact:true}).isVisible())await button(c.close).click();
    await toggle(c.observe);await navigateStyled(page,url);await expect(button(c.observe,mode())).toBeEnabled(opt);await enabled();
    await assertZero(before,id,transcript);assert.deepEqual(activityRequests,[]);
    assert.equal(calls.length,5);assert.ok(manual);
    await save("wave80-observation-result",{boardId:board,flag:"VITE_SASHAI_MCP_OBSERVE=1",modeDefaultEmbedded:true,unavailableHonest:true,busySwitchDenied:true,
      cases:results,manual,calls,activityRequests:0,observationModelCalls:0,reloadResetsEmbedded:true,historyPreserved:true,controlledModel:true,liveProvider:false,externalClient:false});
    console.log("WAVE80_OBSERVATION_MODE_PASS");
  }finally{hold=false;release();page.off("request",requestObserver);for(const [pattern,handler] of handlers)await page.unroute(pattern,handler).catch(()=>{})}
}
