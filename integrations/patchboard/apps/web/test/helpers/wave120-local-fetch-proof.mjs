import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

export async function wave120LocalFetchProof({owner,origin,save,boardId,docId,markAction=()=>{}}){
  const page=owner.page,opt={timeout:30000},url=origin+"/local/"+boardId;
  const provider="https://api.openai.com/v1/chat/completions",root=origin+"/patchboard-private/api/assistant-web/";
  const source={url:"https://example.com/wave120-cited-source",title:"Wave120 fixture source",content:"Search snippet; extraction has a different passage."};
  const passage="The cobalt observatory opens only on clear nights.";
  const query="Wave120 cited source",fetched={url:source.url,title:source.title,text:passage};
  const calls=[],turns=[],errors=[],unexpected=[],caps=[];
  const observed=r=>{
    const u=new URL(r.url());
    if(u.origin===origin&&u.href===root+"capabilities")caps.push({method:r.method(),local:r.headers()["x-device-local-search"]==="1"});
    if(r.method()==="POST"&&/^\/patchboard-private\/api\/(?:assistant-web\/preview|assistant-code|document-parser|assistant-local-document-parser|canvas(?:\/|$)|assistant\/threads)/.test(u.pathname))unexpected.push(u.pathname);
    if(u.hostname==="api.tavily.com"||u.hostname==="search.parallel.ai"||u.href===source.url)unexpected.push(u.hostname);
  };
  page.on("request",observed);
  let phase="",round=0,modelError;
  const island=page.locator('[data-coachmark="ai-island"]'),input=island.locator("textarea");
  const guard=fn=>async route=>{try{await fn(route)}catch(error){errors.push(String(error));await route.abort().catch(()=>{})}};
  const handler=kind=>guard(async route=>{
    assert.equal(phase,"allowed","Declined extraction dispatched");
    const request=route.request();
    assert.equal(request.method(),"POST");
    assert.equal(await request.headerValue("x-expected-account-id"),owner.identity.accountId);
    assert.equal(await request.headerValue("x-expected-subject-id"),owner.identity.id);
    assert.equal(await request.headerValue("x-device-local-search"),"1");
    assert.equal(await request.headerValue("x-provider-key"),null);
    const runId=await request.headerValue("x-run-id");
    assert.match(runId,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.deepEqual(request.postDataJSON(),kind==="search"?{query,engine:"tavily"}:{url:source.url});
    const response=await route.fetch();assert.equal(response.status(),200);
    const body=await response.json();
    assert.deepEqual(body,kind==="search"?{answer:"",results:[source]}:fetched);
    calls.push({kind,runId,status:200,accountScoped:true,subjectScoped:true});
    await route.fulfill({response});
  });
  const searchHandler=handler("search"),fetchHandler=handler("fetch");
  const deniedAnswer="Wave120 fetch declined.",answer="Extracted passage: "+passage+" ["+source.title+"]("+source.url+")";
  const modelHandler=async route=>{
    try{
      const req=route.request().postDataJSON();assert.equal(req.model,"fixture-model");
      if(await fulfillContextSummary(route,req))return;
      if(!req.tools?.length){
        const system=req.messages[0]?.content??"";
        assert.ok(system.startsWith("You maintain a running summary of an ongoing chat between a user and a board assistant.")||
          system.startsWith("Given the conversation below, generate a concise board name")||system.startsWith("You describe what a visual board is fundamentally about"));
        await route.fulfill({json:{choices:[{message:{role:"assistant",content:"Disposable Wave120 web extraction."},finish_reason:"stop"}]}});
        return;
      }
      const names=req.tools.map(t=>t.function.name);
      assert.ok(names.includes("web_search")&&names.includes("fetch")&&names.includes("doc_search")&&names.includes("search_notes"));
      assert.ok(!names.includes("code_interpreter")&&!names.includes("preview_link"));
      assert.ok(!JSON.stringify(req.messages).includes("synthetic-wave120-personal"));
      const tool=(name,args)=>({tool_calls:[{index:0,id:"wave120-"+phase+"-"+round,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
      let delta,finish;
      if(phase==="denied"){
        if(round===0){delta=tool("fetch",{url:source.url});finish="tool_calls"}
        else if(round===1){const result=JSON.parse(req.messages.at(-1).content);assert.equal(result.ok,false);assert.equal(result.tool,"fetch");turns.push({phase,result});delta={content:deniedAnswer};finish="stop"}
        else throw Error("Unexpected denied model round");
      }else if(phase==="allowed"){
        if(round===0){delta=tool("web_search",{query});finish="tool_calls"}
        else if(round===1){
          const result=JSON.parse(req.messages.at(-1).content);assert.deepEqual(result,{results:[source]});turns.push({phase,kind:"search",result});
          delta=tool("fetch",{url:result.results[0].url});finish="tool_calls";
        }else if(round===2){
          const result=JSON.parse(req.messages.at(-1).content);assert.deepEqual(result,fetched);turns.push({phase,kind:"fetch",result});
          delta={content:answer};finish="stop";
        }else throw Error("Unexpected approved model round");
      }else throw Error("Unexpected configured model phase");
      round++;
      const chunk=(delta,finish_reason=null)=>({id:"wave120-local",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
      await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk(delta))+"\n\ndata: "+JSON.stringify(chunk({},finish))+"\n\ndata: [DONE]\n\n"});
    }catch(error){modelError=error;await route.abort().catch(()=>{})}
  };
  const submit=async(next)=>{
    phase=next;round=0;markAction("Wave120 "+next+" local extraction");
    await expect(input).toBeEnabled(opt);await input.fill("Wave120 "+phase+" cited URL "+source.url);await input.press("Enter");
  };
  const confirm=async(name,text,decision,count)=>{
    const dialog=page.getByRole("alertdialog",{name,exact:true});
    await expect(dialog).toBeVisible(opt);await expect(dialog).toContainText(text);
    assert.equal(calls.length,count);await dialog.getByRole("button",{name:decision,exact:true}).click();
  };
  const inventory=()=>page.evaluate(async boardId=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{
      const tx=db.transaction(["documents","chunks","boards"],"readonly");
      const get=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
      const [documents,chunks,board]=await Promise.all([get(tx.objectStore("documents").index("by-board").getAll(IDBKeyRange.only(boardId))),get(tx.objectStore("chunks").index("by-board").getAll(IDBKeyRange.only(boardId))),get(tx.objectStore("boards").get(boardId))]);
      return {documents,chunks,kind:board.kind};
    }finally{db.close()}
  },boardId);
  try{
    await page.route(root+"search",searchHandler);await page.route(root+"fetch",fetchHandler);await page.route(provider,modelHandler);
    await navigateStyled(page,url);
    const before=await inventory();assert.equal(before.kind,"local-only");assert.equal(before.documents.length,1);assert.equal(before.documents[0].id,docId);
    await island.getByRole("button",{name:"Agent settings",exact:true}).click();
    const settings=page.getByRole("dialog",{name:"Agent settings"});
    await settings.getByRole("button",{name:"Web search",exact:true}).click();
    await settings.getByRole("button").filter({hasText:"Tavily"}).click();
    await settings.locator('input[type="password"]').fill("synthetic-wave120-personal-tavily");
    await settings.getByRole("button",{name:"Save",exact:true}).click();
    const availability=settings.locator('[aria-label="URL fetch availability"]');
    await expect(availability).toHaveText("URL fetch: Server-configured Tavily is available for this account.",opt);
    await expect(settings.getByRole("switch",{name:"Always allow web search"})).not.toBeChecked(opt);
    await expect(settings.getByRole("switch",{name:"Always allow fetching web pages"})).not.toBeChecked(opt);
    await page.context().setOffline(true);await expect(availability).toHaveText("URL fetch: Unavailable on this device.",opt);
    await page.context().setOffline(false);await expect(availability).toHaveText("URL fetch: Server-configured Tavily is available for this account.",opt);
    await page.keyboard.press("Escape");await expect(settings).toHaveCount(0,opt);
    await submit("denied");
    await confirm("Allow the assistant to fetch a web page?",source.url,"Don't allow",0);
    await expect.poll(()=>round===2||!!modelError||errors.length>0,opt).toBe(true);
    if(modelError)throw modelError;assert.deepEqual(errors,[]);await expect(page.getByText(deniedAnswer,{exact:true})).toBeVisible(opt);
    assert.equal(calls.length,0);
    await submit("allowed");
    await confirm("Allow the assistant to search the web?",query,"Allow once",0);
    await confirm("Allow the assistant to fetch a web page?",source.url,"Allow once",1);
    await expect.poll(()=>round===3||!!modelError||errors.length>0,opt).toBe(true);
    if(modelError)throw modelError;assert.deepEqual(errors,[]);
    await expect(page.getByText(passage,{exact:false}).first()).toBeVisible(opt);
    await expect(page.locator('a[href="'+source.url+'"]').first()).toBeVisible(opt);
    assert.deepEqual(calls.map(c=>c.kind),["search","fetch"]);assert.equal(calls[0].runId,calls[1].runId);
    assert.deepEqual(unexpected,[]);assert.ok(caps.some(c=>c.method==="GET"&&c.local));
    await navigateStyled(page,url);assert.deepEqual(await inventory(),before);
    await island.getByRole("button",{name:"Open full chat",exact:true}).click();
    await expect(page.getByRole("dialog",{name:"Board Assistant"}).getByText(passage,{exact:false}).first()).toBeVisible(opt);
    await save("wave120-local-fetch-result",{actualSettings:true,offlineOnline:true,localOnly:true,docId,boardId,documentPreserved:true,deniedDispatches:0,calls,turns,source,fetched,canonicalRoute:true,controlledUpstream:true,liveProvider:false,visibleCitation:true,visiblePassage:true,reopened:true,capabilityReads:caps.length});
    console.log("WAVE120_LOCAL_FETCH_PASS",JSON.stringify({search:1,fetch:1,denied:0,sameRun:true,visiblePassage:true}));
  }finally{page.off("request",observed);await page.context().setOffline(false).catch(()=>{});await page.unroute(root+"search",searchHandler).catch(()=>{});await page.unroute(root+"fetch",fetchHandler).catch(()=>{});await page.unroute(provider,modelHandler).catch(()=>{})}
}
