import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

export async function wave115LocalConfiguredSearchProof({owner,origin,save,boardId,docId,markAction=()=>{}}){
  const page=owner.page,opt={timeout:30000},url=origin+"/local/"+boardId;
  const provider="https://api.openai.com/v1/chat/completions",path=origin+"/patchboard-private/api/assistant-web/search";
  const source={url:"https://example.com/wave115-source",title:"Wave115 fixture source",content:"Verified configured provider passage."};
  const calls=[],turns=[],errors=[],unexpected=[],caps=[];
  const observed=r=>{
    const u=new URL(r.url());
    if(u.origin===origin&&u.pathname==="/patchboard-private/api/assistant-web/capabilities")caps.push({method:r.method(),local:r.headers()["x-device-local-search"]==="1"});
    if(r.method()==="POST"&&/^\/patchboard-private\/api\/(?:assistant-web\/(?:fetch|preview)|assistant-code|document-parser|canvas(?:\/|$)|assistant\/threads)/.test(u.pathname))unexpected.push(u.pathname);
    if(u.hostname==="api.tavily.com"||u.hostname==="search.parallel.ai")unexpected.push(u.hostname);
  };
  page.on("request",observed);
  let phase="",round=0,modelError;
  const island=page.locator('[data-coachmark="ai-island"]'),input=island.locator("textarea");
  const guard=fn=>async route=>{try{await fn(route)}catch(error){errors.push(String(error));await route.abort().catch(()=>{})}};
  const query=()=>phase==="quota"?"Wave115 quota fixture":"Wave115 configured source";
  const answer=()=>phase==="allowed"?"Configured result: [Wave115 fixture source]("+source.url+")":
    phase==="denied"?"Configured search declined.":phase==="quota"?"Configured provider quota refused.":"Unsupported search omitted.";
  const searchHandler=guard(async route=>{
    assert.ok(phase==="allowed"||phase==="quota","Denied/unavailable search dispatched");
    const request=route.request();
    assert.equal(request.method(),"POST");
    assert.equal(await request.headerValue("x-expected-account-id"),owner.identity.accountId);
    assert.equal(await request.headerValue("x-expected-subject-id"),owner.identity.id);
    assert.equal(await request.headerValue("x-device-local-search"),"1");
    assert.equal(await request.headerValue("x-provider-key"),null);
    const runId=await request.headerValue("x-run-id");
    assert.match(runId,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.ok(!calls.some(c=>c.runId===runId));
    assert.deepEqual(request.postDataJSON(),{query:query(),engine:"tavily"});
    // Exercise the real authenticated route and actual provider adapter. Only
    // the external Tavily fetch in the disposable backend is controlled.
    const response=await route.fetch();const status=response.status();
    assert.equal(status,phase==="quota"?429:200);
    const body=await response.json();
    if(phase==="allowed")assert.deepEqual(body,{answer:"",results:[source]});
    else assert.deepEqual(body,{error:"Search provider quota exceeded"});
    calls.push({phase,runId,status,accountScoped:true,subjectScoped:true});
    await route.fulfill({response});
  });
  const modelHandler=async route=>{
    try{
      const req=route.request().postDataJSON();assert.equal(req.model,"fixture-model");
      if(await fulfillContextSummary(route,req))return;
      if(!req.tools?.length){
        const system=req.messages[0]?.content??"";
        const summary=system.startsWith("You maintain a running summary of an ongoing chat between a user and a board assistant.");
        const derive=system.startsWith("Given the conversation below, generate a concise board name")||system.startsWith("You describe what a visual board is fundamentally about");
        assert.ok(summary||derive,"Unexpected tool-free local model request");assert.ok(!req.stream);
        if(summary){const input=req.messages.at(-1)?.content??"";assert.ok(input.startsWith("Summary so far:\n")&&input.includes("\n\nNew turns:\n"))}
        await route.fulfill({json:{choices:[{message:{role:"assistant",content:"Local configured search verification."},finish_reason:"stop"}]}});
        return;
      }
      const names=req.tools.map(t=>t.function.name);
      assert.ok(names.includes("doc_search")&&names.includes("search_notes"));
      assert.ok(!names.includes("code_interpreter")&&!names.includes("fetch"));
      assert.equal(names.includes("web_search"),phase!=="unavailable");
      assert.ok(!JSON.stringify(req.messages).includes("synthetic-wave115-personal"));
      let delta,finish;
      if(phase==="unavailable"){
        assert.equal(round,0);delta={content:answer()};finish="stop";
      }else if(round===0){
        delta={tool_calls:[{index:0,id:"wave115-"+phase,type:"function",function:{name:"web_search",arguments:JSON.stringify({query:query()})}}]};finish="tool_calls";
      }else if(round===1){
        const result=JSON.parse(req.messages.at(-1).content);
        if(phase==="allowed")assert.deepEqual(result,{results:[source]});
        else{assert.equal(result.ok,false);assert.equal(result.tool,"web_search");assert.ok(result.message);if(phase==="quota")assert.match(result.message,/429/)}
        turns.push({phase,result});delta={content:answer()};finish="stop";
      }else throw Error("Unexpected configured model round "+phase+" "+round);
      round++;
      const chunk=(delta,finish_reason=null)=>({id:"wave115-local",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
      await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk(delta))+"\n\ndata: "+JSON.stringify(chunk({},finish))+"\n\ndata: [DONE]\n\n"});
    }catch(error){modelError=error;await route.abort().catch(()=>{})}
  };
  const submit=async(next,decision,before,after)=>{
    phase=next;round=0;markAction("configured local "+phase);
    await expect(input).toBeEnabled(opt);await input.fill("Wave115 "+phase+" fixture");await input.press("Enter");
    if(decision){
      const dialog=page.getByRole("alertdialog",{name:"Allow the assistant to search the web?"});
      await expect(dialog).toBeVisible(opt);await expect(dialog).toContainText(query());
      assert.equal(calls.length,before);
      await dialog.getByRole("button",{name:decision,exact:true}).click();
    }
    await expect.poll(()=>round===(phase==="unavailable"?1:2)||!!modelError||errors.length>0,opt).toBe(true);
    if(modelError)throw modelError;assert.deepEqual(errors,[]);
    if(phase==="allowed"){
      await expect(page.getByText("Configured result:",{exact:false}).first()).toBeVisible(opt);
      await expect(page.locator('a[href="'+source.url+'"]').first()).toBeVisible(opt);
    }else await expect(page.getByText(answer(),{exact:true})).toBeVisible(opt);
    assert.equal(calls.length,after);
    console.log("WAVE115_LOCAL_TURN_PASS",phase);
  };
  const open=async()=>{
    await island.getByRole("button",{name:"Agent settings",exact:true}).click();
    const settings=page.getByRole("dialog",{name:"Agent settings"});
    await expect(settings).toBeVisible(opt);
    await settings.getByRole("button",{name:"Web search",exact:true}).click();
    return settings;
  };
  const close=async settings=>{await page.keyboard.press("Escape");await expect(settings).toHaveCount(0,opt)};
  const select=async(settings,provider)=>settings.getByRole("button").filter({hasText:provider}).click();
  const status=settings=>settings.getByRole("button",{name:"Web search",exact:true});
  const inventory=()=>page.evaluate(async boardId=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{
      const tx=db.transaction(["documents","chunks"],"readonly");
      const get=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
      return {documents:await get(tx.objectStore("documents").index("by-board").getAll(IDBKeyRange.only(boardId))),chunks:await get(tx.objectStore("chunks").index("by-board").getAll(IDBKeyRange.only(boardId)))};
    }finally{db.close()}
  },boardId);
  try{
    await page.route(path,searchHandler);await page.route(provider,modelHandler);
    await navigateStyled(page,url);
    const before=await inventory();assert.equal(before.documents.length,1);assert.equal(before.documents[0].id,docId);
    let settings=await open();await select(settings,"Exa");
    await settings.locator('input[type="password"]').fill("synthetic-wave115-personal-exa");
    await settings.getByRole("button",{name:"Save",exact:true}).click();
    await expect(status(settings)).toHaveAttribute("aria-description","Unavailable",opt);
    await close(settings);await submit("unavailable",null,0,0);
    settings=await open();await select(settings,"Tavily");
    await settings.locator('input[type="password"]').fill("synthetic-wave115-personal-tavily");
    await settings.getByRole("button",{name:"Save",exact:true}).click();
    await expect(status(settings)).toHaveAttribute("aria-description","Available",opt);
    await expect(settings.getByRole("status")).toContainText("Server-configured Tavily");
    await expect(settings.getByRole("switch",{name:"Always allow web search"})).not.toBeChecked(opt);
    await page.context().setOffline(true);await expect(status(settings)).toHaveAttribute("aria-description","Unavailable",opt);
    await page.context().setOffline(false);await expect(status(settings)).toHaveAttribute("aria-description","Available",opt);
    await close(settings);
    await submit("denied","Don't allow",0,0);
    await submit("allowed","Allow once",0,1);
    await submit("quota","Allow once",1,2);
    assert.deepEqual(calls.map(c=>[c.phase,c.status]),[["allowed",200],["quota",429]]);
    assert.deepEqual(unexpected,[]);assert.ok(caps.some(c=>c.method==="GET"&&c.local));
    await navigateStyled(page,url);
    assert.deepEqual(await inventory(),before);
    await save("wave115-local-search-result",{actualSettings:true,unsupportedKeyUnavailable:true,offlineOnline:true,localOnly:true,
      noOtherExecutionRequests:true,docId,boardId,documentPreserved:true,deniedDispatches:0,calls,turns,source,
      canonicalRoute:true,controlledUpstream:true,liveProvider:false,visibleCitation:true,capabilityReads:caps.length});
    console.log("WAVE115_LOCAL_SEARCH_PASS");
  }finally{page.off("request",observed);await page.context().setOffline(false).catch(()=>{});await page.unroute(path,searchHandler).catch(()=>{});await page.unroute(provider,modelHandler).catch(()=>{})}
}
