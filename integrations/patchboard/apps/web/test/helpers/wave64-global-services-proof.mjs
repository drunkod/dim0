import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

const provider="https://api.openai.com/v1/chat/completions",opt={timeout:30000};
const stream=async(route,delta,finish="stop")=>{
  const chunk=(delta,finish_reason=null)=>({id:"wave64",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
  await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk(delta))+"\n\ndata: "+JSON.stringify(chunk({},finish))+"\n\ndata: [DONE]\n\n"});
};
export async function globalServicesProof({owner,other,board,origin,api,save}){
  const p=owner.page,account=owner.identity.accountId,root="assistant/threads",url=origin+"/chats";
  const webCaps="**/patchboard-private/api/assistant-web/capabilities",searchPath="**/patchboard-private/api/assistant-web/search",fetchPath="**/patchboard-private/api/assistant-web/fetch";
  const codeCaps="**/patchboard-private/api/assistant-code/capabilities?*",codePath="**/patchboard-private/api/assistant-code/run?*";
  const query="Wave64 controlled search",source="https://example.com/wave64",args={language:"python",code:"print(2+2)"};
  const calls=[],modelCalls=[],errors=[];
  let configured=false,phase="plain",round=0;
  const guard=fn=>async route=>{try{await fn(route)}catch(error){errors.push(String(error));await route.abort().catch(()=>{});}};
  const thread=()=>new URL(p.url()).pathname.split("/").at(-1);
  const read=async(page,id)=>{const r=await api(page,root+"/read?thread_id="+id);assert.equal(r.status,200);return r.body;};
  const checkAccount=async request=>assert.equal(await request.headerValue("x-expected-account-id"),account);
  const checkCode=route=>{
    const params=new URL(route.request().url()).searchParams;
    assert.equal(params.get("scope"),"global");assert.equal(params.get("expected_account_id"),account);assert.equal(params.has("board_id"),false);
    return params;
  };
  const handlers=[
    [webCaps,guard(async route=>{await checkAccount(route.request());await route.fulfill({json:{search:configured?["tavily"]:[],fetch:configured,preview:false}})})],
    [codeCaps,guard(async route=>{const params=checkCode(route);assert.equal(params.has("thread_id"),false);await route.fulfill({json:{managed:configured,byok:configured}})})],
    [searchPath,guard(async route=>{await checkAccount(route.request());assert.deepEqual(route.request().postDataJSON(),{query,engine:"tavily"});assert.equal(phase,"search");calls.push("search");await route.fulfill({json:{answer:"",results:[{url:source,title:"Wave64 source",content:"Controlled search evidence"}]}})})],
    [fetchPath,guard(async route=>{await checkAccount(route.request());assert.deepEqual(route.request().postDataJSON(),{url:source});assert.equal(phase,"fetch");calls.push("fetch");await route.fulfill({json:{url:source,title:"Wave64 source",text:"Controlled fetch evidence"}})})],
    [codePath,guard(async route=>{const params=checkCode(route);assert.equal(params.get("thread_id"),thread());const current=await read(p,thread());assert.equal(Number(params.get("expected_version")),current.thread.version);assert.equal(current.thread.attachedBoardId,null);assert.deepEqual(route.request().postDataJSON(),args);assert.equal(await route.request().headerValue("x-provider-key"),null);assert.equal(phase,"code");calls.push("code");await route.fulfill({json:{status:"success",stdout:"4\n",stderr:"",duration_ms:1}})})],
    [provider,guard(async route=>{
      const req=route.request().postDataJSON(),names=(req.tools??[]).map(t=>t.function.name).sort();
      assert.ok(!JSON.stringify(req.messages).includes(board));modelCalls.push({phase,names});
      if(phase==="plain"){assert.deepEqual(names,[]);return stream(route,{content:"Wave64 plain answer"});}
      const name=phase.startsWith("search")?"web_search":phase==="fetch"?"fetch":"code_interpreter";
      const expected=phase.startsWith("search")?["code_interpreter","web_search"]:phase==="fetch"?["code_interpreter","fetch","web_search"]:["code_interpreter","fetch","web_search"];
      assert.deepEqual(names,expected);
      if(round++===0)return stream(route,{tool_calls:[{index:0,id:"wave64-"+phase,type:"function",function:{name,arguments:JSON.stringify(name==="web_search"?{query}:name==="fetch"?{url:source}:args)}}]},"tool_calls");
      assert.equal(round,2);const result=JSON.parse(req.messages.at(-1).content);
      if(phase.endsWith("deny"))assert.ok(result.error||result.message);
      else if(phase==="search")assert.equal(result.results[0].url,source);
      else if(phase==="fetch")assert.equal(result.text,"Controlled fetch evidence");
      else assert.equal(result.stdout,"4\n");
      return stream(route,{content:phase==="search"?"Wave64 search answer [source]("+source+")":"Wave64 "+phase+" answer"});
    })],
  ];
  const button=(name,page=p)=>page.getByRole("button",{name,exact:true});
  const settings=()=>button("Model settings").click();
  const done=()=>button("Done").click();
  const input=()=>p.getByLabel("Ask anything...");
  const log=()=>p.getByRole("log");
  const turn=async(next,decision,title)=>{
    phase=next;round=0;const before=calls.length;
    await expect(input()).toBeEnabled(opt);await input().fill("Wave64 "+next+" question");await button("Send").click();
    if(decision){
      const dialog=p.getByRole("alertdialog",{name:title});
      await expect(dialog).toBeVisible(opt);assert.equal(calls.length,before);
      await button(decision,dialog).click();
    }
    await expect(log()).toContainText("Wave64 "+next+" answer",opt);await expect(input()).toBeEnabled(opt);
    if(decision)assert.equal(round,2);
  };
  try{
    await navigateStyled(p,url);await navigateStyled(other.page,url);
    const realCaps=await api(p,"assistant-code/capabilities?scope=global&expected_account_id="+account);
    assert.equal(realCaps.status,200);
    const wrong=await api(p,"assistant-code/capabilities?scope=global&expected_account_id="+other.identity.accountId);assert.equal(wrong.status,403);
    for(const [pattern,handler] of handlers)await p.route(pattern,handler);
    await settings();await p.getByLabel("Model ID",{exact:true}).fill("fixture-model");await p.getByLabel("Provider API key",{exact:true}).fill("synthetic-test-key");
    await expect(p.getByText("Code interpreter provider is not configured.",{exact:true})).toBeVisible(opt);
    await expect(p.getByLabel("Enable code interpreter",{exact:true})).toBeDisabled(opt);
    await expect(p.getByLabel("Search provider",{exact:true}).locator('option[value="tavily"]')).toHaveCount(0,opt);
    await done();await turn("plain");
    const id=thread(),first=await read(p,id);assert.equal(first.thread.attachedBoardId,null);
    // Actual HTTP admission, never invoking a configured provider on these denials.
    const realRun=origin+"/patchboard-private/api/assistant-code/run?scope=global&thread_id="+id+"&expected_version="+first.thread.version;
    assert.equal((await other.page.request.post(realRun+"&expected_account_id="+other.identity.accountId,{headers:{origin},data:args})).status(),404);
    assert.equal((await p.request.post(realRun+"&expected_account_id="+account,{headers:{origin:"https://wrong.invalid"},data:args})).status(),403);
    assert.equal((await p.request.post(realRun+"&expected_account_id="+other.identity.accountId,{headers:{origin},data:args})).status(),403);
    if(!realCaps.body.byok)assert.equal((await p.request.post(realRun+"&expected_account_id="+account,{headers:{origin},data:args})).status(),503);

    configured=true;await settings();await expect(p.getByLabel("Search provider",{exact:true}).locator('option[value="tavily"]')).toHaveCount(1,opt);
    await p.getByLabel("Search provider",{exact:true}).selectOption("tavily");
    await expect(p.getByLabel("Enable URL fetch",{exact:true})).not.toBeChecked();
    await expect(p.getByLabel("Enable code interpreter",{exact:true})).toBeEnabled(opt);
    await p.getByLabel("Enable code interpreter",{exact:true}).check();
    await expect(p.getByLabel("Always allow running code",{exact:true})).not.toBeChecked();await done();
    await turn("search-deny","Don't allow","Allow the assistant to search the web?");assert.deepEqual(calls,[]);
    await turn("search","Allow once","Allow the assistant to search the web?");assert.deepEqual(calls,["search"]);
    await expect(log().getByRole("link",{name:"source",exact:true})).toHaveAttribute("href",source,opt);
    await settings();await p.getByLabel("Enable URL fetch",{exact:true}).check();await done();
    await turn("fetch","Allow once","Allow the assistant to fetch a web page?");assert.deepEqual(calls,["search","fetch"]);
    await turn("code-deny","Don't allow","Allow the assistant to run this code?");assert.deepEqual(calls,["search","fetch"]);
    await turn("code","Allow once","Allow the assistant to run this code?");assert.deepEqual(calls,["search","fetch","code"]);
    assert.equal(thread(),id);const committed=await read(p,id);assert.equal(committed.thread.attachedBoardId,null);
    const steps=committed.messages.flatMap(m=>m.properties.reasoning?.reasoning??[]);
    assert.deepEqual(steps.map(s=>s.name),["web_search","web_search","fetch","code_interpreter","code_interpreter"]);
    assert.match(JSON.stringify(steps),/Controlled search evidence/);assert.match(JSON.stringify(steps),/Controlled fetch evidence/);
    assert.ok(steps.some(s=>s.name==="code_interpreter"&&JSON.stringify(s.output).includes("stdout")));
    // Read-only reload through the established stylesheet-ready navigation helper.
    await navigateStyled(p,url+"/"+id);await expect(log()).toContainText("Wave64 code answer",opt);
    await expect(log().getByRole("link",{name:"source",exact:true})).toHaveAttribute("href",source,opt);
    assert.deepEqual(await read(p,id),committed);
    await settings();await expect(p.getByLabel("Search provider",{exact:true})).toHaveValue("tavily",opt);await expect(p.getByLabel("Enable URL fetch",{exact:true})).toBeChecked(opt);await done();
    await button("Model settings",other.page).click();
    await expect(other.page.getByLabel("Search provider",{exact:true})).toHaveValue("",opt);
    await expect(other.page.getByLabel("Enable URL fetch",{exact:true})).not.toBeChecked();
    await button("Done",other.page).click();
    assert.deepEqual(errors,[]);
    await save("wave64-global-services-result",{threadId:id,searchWithFetchDisabled:true,searchDeniedZero:true,fetchApproved:true,codeDeniedZero:true,codeApproved:true,sourceLink:true,privateTraceReload:true,foreignThreadDenied:true,wrongOriginDenied:true,wrongAccountDenied:true,preferencesSeparate:true,controlledModel:true,controlledSearch:true,controlledCode:true,liveProvider:false,requests:calls,modelCalls});
    console.log("WAVE64_GLOBAL_SERVICES_PASS");
  }finally{for(const [pattern,handler] of handlers)await p.unroute(pattern,handler).catch(()=>{})}
}
