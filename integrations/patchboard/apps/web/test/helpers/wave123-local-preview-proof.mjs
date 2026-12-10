import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";
import {assertPreviewOnlySettings} from "./wave123-preview-settings.mjs";
import {previewLocalInventory,assertReopenedPreview} from "./wave123-preview-card.mjs";
import {observeLocalPreviewRequests} from "./wave123-preview-accounting.mjs";

export async function wave123LocalPreviewProof({owner,origin,save,boardId,docId,markAction=()=>{}}){
  const page=owner.page,opt={timeout:30000},url=origin+"/local/"+boardId;
  const provider="https://api.openai.com/v1/chat/completions",root=origin+"/patchboard-private/api/assistant-web/";
  const endpoint=root+"preview",source={url:"https://example.com/wave123-preview",title:"Amber observatory",description:"Open on clear nights."};
  const args={url:source.url},deniedArgs={url:"https://example.com/wave123-denied"};
  const answer="Wave123 link preview approved.",deniedAnswer="Wave123 link preview declined.";
  const calls=[],turns=[],errors=[];
  const observed=observeLocalPreviewRequests({page,origin,sourceUrl:source.url,deniedUrl:deniedArgs.url});
  let phase="",round=0,modelError;
  const island=page.locator('[data-coachmark="ai-island"]'),input=island.locator("textarea");
  const handler=async route=>{
    try{
      assert.equal(phase,"allowed");
      const req=route.request();
      assert.equal(req.method(),"POST");
      assert.deepEqual(req.postDataJSON(),args);
      assert.equal(await req.headerValue("x-expected-account-id"),owner.identity.accountId);
      assert.equal(await req.headerValue("x-expected-subject-id"),owner.identity.id);
      assert.equal(await req.headerValue("x-provider-key"),null);
      assert.equal(await req.headerValue("x-device-local-search"),"1");
      const runId=await req.headerValue("x-run-id");assert.match(runId,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      const response=await route.fetch();assert.equal(response.status(),200);
      const result=await response.json();assert.deepEqual(result,source);
      calls.push({runId,body:args,result,accountScoped:true,subjectScoped:true});
      await route.fulfill({response});
    }catch(error){errors.push(String(error));await route.abort().catch(()=>{})}
  };
  const modelHandler=async route=>{
    try{
      const req=route.request().postDataJSON();assert.equal(req.model,"fixture-model");
      if(await fulfillContextSummary(route,req))return;
      if(!req.tools?.length){
        const system=req.messages[0]?.content??"";
        assert.ok(system.startsWith("You maintain a running summary of an ongoing chat between a user and a board assistant.")||
          system.startsWith("Given the conversation below, generate a concise board name")||system.startsWith("You describe what a visual board is fundamentally about"));
        await route.fulfill({json:{choices:[{message:{role:"assistant",content:"Disposable Wave123 preview."},finish_reason:"stop"}]}});return;
      }
      const names=req.tools.map(t=>t.function.name);
      assert.ok(names.includes("preview_link")&&names.includes("doc_search")&&names.includes("search_notes"));
      assert.ok(!names.includes("fetch")&&!names.includes("web_search")&&!names.includes("code_interpreter"));
      let delta,finish;
      if(round===0){delta={tool_calls:[{index:0,id:"wave123-"+phase,type:"function",function:{name:"preview_link",arguments:JSON.stringify(phase==="allowed"?args:deniedArgs)}}]};finish="tool_calls";}
      else if(round===1){
        const result=JSON.parse(req.messages.at(-1).content);
        if(phase==="allowed")assert.deepEqual(result,source);
        else{assert.equal(result.ok,false);assert.equal(result.error,"user_declined");assert.equal(result.tool,"preview_link");}
        turns.push({phase,result});delta={content:phase==="allowed"?answer:deniedAnswer};finish="stop";
      }else throw Error("Unexpected model round");
      round++;
      const chunk=(delta,finish_reason=null)=>({id:"wave123-local",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
      await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk(delta))+"\n\ndata: "+JSON.stringify(chunk({},finish))+"\n\ndata: [DONE]\n\n"});
    }catch(error){modelError=error;await route.abort().catch(()=>{})}
  };
  const inventory=()=>previewLocalInventory(page,boardId);
  const submit=async(next,decision,expected,beforeCount)=>{
    phase=next;round=0;markAction("Wave123 "+phase+" local preview");
    await expect(input).toBeEnabled(opt);await input.fill("Wave123 "+phase+" link preview");await input.press("Enter");
    const dialog=page.getByRole("alertdialog",{name:"Allow the assistant to preview a web page?",exact:true});
    await expect(dialog).toBeVisible(opt);await expect(dialog).toContainText(phase==="allowed"?args.url:deniedArgs.url);
    assert.equal(calls.length,beforeCount);await dialog.getByRole("button",{name:decision,exact:true}).click();
    await expect.poll(()=>round===2||!!modelError||errors.length>0,opt).toBe(true);
    if(modelError)throw modelError;assert.deepEqual(errors,[]);
    await expect(page.getByText(expected,{exact:true})).toBeVisible(opt);
    await expect.poll(async()=> (await inventory()).messages.some(m=>m.content?.markdown===expected&&!m.streaming),opt).toBe(true);
  };
  const drawer=()=>page.getByRole("dialog",{name:"Board Assistant"});
  const open=()=>island.getByRole("button",{name:"Open full chat",exact:true}).click();
  try{
    await page.route(endpoint,handler);await page.route(provider,modelHandler);
    await navigateStyled(page,url);
    const before=await inventory();assert.equal(before.kind,"local-only");assert.equal(before.documents.length,1);assert.equal(before.documents[0].id,docId);
    await assertPreviewOnlySettings(page,opt);
    await submit("denied","Don't allow",deniedAnswer,0);assert.equal(calls.length,0);
    const denied=await inventory();const deniedMessage=denied.messages.find(m=>m.content?.markdown===deniedAnswer);assert.ok(deniedMessage);
    observed.assertDenied();
    await open();await drawer().getByRole("button",{name:"Open chat history",exact:true}).click();
    await page.getByRole("menuitem",{name:"Create new chat",exact:true}).click();
    await expect(drawer().getByText(deniedAnswer,{exact:true})).toHaveCount(0,opt);
    await drawer().getByRole("button",{name:"Close",exact:true}).click();
    await submit("allowed","Allow once",answer,0);assert.equal(calls.length,1);
    const approved=await inventory();
    const cardProof=await assertReopenedPreview({page,url,inventory,before,denied,approved,deniedMessage,source,answer,open,drawer,opt});
    const accounting=observed.assertComplete();assert.equal(calls.length,1);
    await save("wave123-local-preview-result",{actualSettings:true,offlineOnline:true,localOnly:true,boardId,docId,documentPreserved:true,deniedDispatches:0,calls,turns,source,...cardProof,accounting,canonicalRoute:true,controlledProvider:true,liveProvider:false});
    console.log("WAVE123_LOCAL_PREVIEW_PASS",JSON.stringify({approved:1,denied:0,reopenedTitle:true,reopenedDescription:true}));
  }finally{observed.close();await page.context().setOffline(false).catch(()=>{});await page.unroute(endpoint,handler).catch(()=>{});await page.unroute(provider,modelHandler).catch(()=>{})}
}
