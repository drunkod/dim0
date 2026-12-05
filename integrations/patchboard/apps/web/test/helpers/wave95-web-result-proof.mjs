import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

const provider="https://api.openai.com/v1/chat/completions",opt={timeout:30000};
const prefix="**/patchboard-private/api/assistant-web/";
const query="Wave95 controlled search",source="https://example.com/wave95-controlled";
const fetched="Controlled Wave95 page evidence";
const title="Wave95 saved web result",markdown=fetched+"\n\n[Fixture source]("+source+")";
const answer="Wave95 saved the confirmed result: [Fixture source]("+source+")";
const deniedAnswer="Wave95 search declined. Nothing saved.";
const stream=(route,delta,finish="stop")=>{
  const chunk=(delta,finish_reason=null)=>({id:"wave95",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
  return route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk(delta))+"\n\ndata: "+JSON.stringify(chunk({},finish))+"\n\ndata: [DONE]\n\n"});
};
export async function nativeWebResultProof({owner,board,origin,api,save,reader}){
  const page=owner.page,url=origin+"/boards/"+board,id=randomUUID(),scope=owner.identity.accountId;
  const calls=[],modelCalls=[],errors=[],writes=[],capabilityReads=[];
  let phase="deny",round=0,configured=false;
  const guard=fn=>async route=>{try{await fn(route)}catch(e){errors.push(String(e));await route.abort().catch(()=>{})}};
  const inventory=async()=>{const r=await api(page,"canvas?board_id="+board);assert.equal(r.status,200);return r.body.entities};
  const get=async()=>{const r=await api(page,"canvas/entity?board_id="+board+"&entity_id="+id);assert.equal(r.status,200);return r.body};
  const tool=(route,name,input)=>stream(route,{tool_calls:[{index:0,id:"wave95-"+phase+"-"+round,type:"function",function:{name,arguments:JSON.stringify(input)}}]},"tool_calls");
  const check=async route=>{assert.equal(new URL(route.request().url()).origin,origin);assert.equal(await route.request().headerValue("x-expected-account-id"),scope)};
  const handlers=[
    [prefix+"capabilities",guard(async route=>{const r=route.request();assert.equal(new URL(r.url()).origin,origin);assert.equal(r.method(),"GET");const account=await r.headerValue("x-expected-account-id");assert.ok(account===null||account===scope);capabilityReads.push({configured,accountScoped:account===scope});await route.fulfill({json:{search:configured?["tavily"]:[],fetch:configured,preview:false}})})],
    [prefix+"search",guard(async route=>{await check(route);assert.equal(phase,"allow");assert.deepEqual(route.request().postDataJSON(),{query,engine:"tavily"});calls.push("search");await route.fulfill({json:{answer:"",results:[{url:source,title:"Fixture source",content:"Controlled search evidence"}]}})})],
    [prefix+"fetch",guard(async route=>{await check(route);assert.equal(phase,"allow");assert.deepEqual(route.request().postDataJSON(),{url:source});calls.push("fetch");await route.fulfill({json:{url:source,title:"Fixture source",text:fetched}})})],
    [provider,guard(async route=>{
      const req=route.request().postDataJSON();if(await fulfillContextSummary(route,req))return;
      const names=(req.tools??[]).map(t=>t.function.name);
      modelCalls.push({phase,round:++round});
      if(phase==="plain"){assert.ok(!names.includes("web_search")&&!names.includes("fetch"));return stream(route,{content:"Wave95 no configured web service"});}
      assert.ok(names.includes("web_search")&&names.includes("fetch")&&names.includes("write_note"));
      if(round===1)return tool(route,"web_search",{query});
      const result=JSON.parse(req.messages.at(-1).content);
      if(phase==="deny"){assert.equal(round,2);assert.ok(result.error||result.message);return stream(route,{content:deniedAnswer})}
      if(round===2){assert.equal(result.results[0].url,source);return tool(route,"fetch",{url:source})}
      if(round===3){assert.equal(result.text,fetched);return tool(route,"write_note",{id,title,markdown,note_type:"sheet",x:0,y:0,parent_id:null})}
      assert.equal(round,4);assert.deepEqual(result,await get());assert.equal(result.id,id);assert.equal(result.version,1);
      return stream(route,{content:answer});
    })],
  ];
  const observe=r=>{const u=new URL(r.url());if(u.origin===origin&&r.method()==="POST"&&u.pathname.startsWith("/patchboard-private/api/canvas")&&!u.pathname.endsWith("/presence"))writes.push(u.pathname)};
  const button=(name,where=page)=>where.getByRole("button",{name,exact:true});
  const input=()=>page.getByLabel("Ask this board",{exact:true});
  const settings=()=>button("Model settings").click();
  const configure=async()=>{
    await settings();await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");await page.getByLabel("Provider API key").fill("synthetic-test-key");
    await button("Web search").click();
    const search=page.getByLabel("Search provider",{exact:true});
    await expect(search.locator('option[value="tavily"]')).toHaveCount(configured?1:0,opt);
    if(configured){await search.selectOption("tavily");await page.getByLabel("Enable URL fetch",{exact:true}).check()}
    await button("Done").click();
  };
  const submit=async(next)=>{phase=next;round=0;await expect(input()).toBeEnabled(opt);await input().fill("Wave95 "+next+" search, fetch and save one result to this board only if allowed.");await button("Send").click()};
  const decide=async(title,decision,count)=>{const dialog=page.getByRole("alertdialog",{name:title});await expect(dialog).toBeVisible(opt);assert.equal(calls.length,count);await button(decision,dialog).click()};
  const settle=async(text)=>{await expect(page.getByRole("log")).toContainText(text,opt);await expect(input()).toBeEnabled(opt)};
  for(const [pattern,handler] of handlers)await page.route(pattern,handler);
  page.on("request",observe);
  try{
    await navigateStyled(page,url);
    const before=await inventory();assert.deepEqual(before,[]);await reader.absent(id);
    // Unconfigured service must not be offered; then enable only the fixture.
    await configure();await submit("plain");await settle("Wave95 no configured web service");
    assert.ok(capabilityReads.some(r=>!r.configured&&r.accountScoped));
    configured=true;await navigateStyled(page,url);await configure();
    await submit("deny");await decide("Allow the assistant to search the web?","Don't allow",0);
    await settle(deniedAnswer);assert.deepEqual(calls,[]);assert.deepEqual(writes,[]);assert.deepEqual(await inventory(),before);await reader.absent(id);
    await submit("allow");await decide("Allow the assistant to search the web?","Allow once",0);
    await decide("Allow the assistant to fetch a web page?","Allow once",1);
    await settle("Wave95 saved the confirmed result:");
    assert.deepEqual(calls,["search","fetch"]);assert.equal(round,4);assert.equal(writes.length,1);assert.deepEqual(errors,[]);
    const row=await get();assert.equal(row.id,id);assert.equal(row.boardId,board);assert.equal(row.version,1);assert.equal(row.updatedBy,scope);
    assert.equal(row.payload.label.markdown,title);assert.equal(row.payload.content.markdown,markdown);
    assert.deepEqual(await inventory(),[row]);
    await expect(page.getByRole("log").getByRole("link",{name:"Fixture source",exact:true})).toHaveAttribute("href",source,opt);
    const threads=await api(page,"assistant/threads?scope_key="+board);assert.equal(threads.status,200);assert.equal(threads.body.threads.length,1);
    const threadId=threads.body.threads[0].threadId;
    await expect.poll(async()=>{const r=await api(page,"assistant/threads/read?thread_id="+threadId);return r.body.messages.some(m=>m.role==="assistant"&&m.content.markdown===answer)},opt).toBe(true);
    const transcript=(await api(page,"assistant/threads/read?thread_id="+threadId)).body;
    await page.reload({waitUntil:"load"});
    await expect(page.getByRole("button",{name:title,exact:true})).toBeVisible(opt);
    await expect(page.locator(".ProseMirror").getByText(fetched,{exact:true})).toBeVisible(opt);
    await expect(page.locator(".ProseMirror").getByRole("link",{name:"Fixture source",exact:true})).toHaveAttribute("href",source,opt);
    assert.deepEqual(await get(),row);assert.deepEqual(await inventory(),[row]);assert.equal(writes.length,1);
    const after=(await api(page,"assistant/threads/read?thread_id="+threadId)).body;assert.deepEqual(after,transcript);
    const independent=await reader.readAfterReload(row);
    assert.deepEqual(errors,[]);assert.ok(capabilityReads.some(r=>r.configured&&r.accountScoped));
    await save("wave95-web-result",{boardId:board,entityId:id,version:row.version,writer:row.updatedBy,source,title,body:markdown,unconfiguredHidden:true,cancelNoServiceOrCanvasWrite:true,confirmedCalls:calls,oneNativeWrite:true,canonicalReload:true,citationPreserved:true,threadPersisted:true,scriptedProvider:true,liveProvider:false,independent,modelCalls,capabilityReads});
    console.log("WAVE95_WEB_RESULT_PASS");
  }finally{page.off("request",observe);for(const [pattern,handler] of handlers)await page.unroute(pattern,handler).catch(()=>{})}
}
