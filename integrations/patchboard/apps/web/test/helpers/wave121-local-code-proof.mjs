import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

export async function wave121LocalCodeProof({owner,origin,save,boardId,docId,markAction=()=>{}}){
  const page=owner.page,opt={timeout:30000},url=origin+"/local/"+boardId;
  const provider="https://api.openai.com/v1/chat/completions",root=origin+"/patchboard-private/api/assistant-code/";
  const endpoint=root+"run?scope=device-local";
  const args={language:"python",code:"print(6*7)"},deniedArgs={language:"python",code:"print(8*9)"};
  const answer="Wave121 calculated 42 in the isolated interpreter.",deniedAnswer="Wave121 second calculation declined.";
  const calls=[],turns=[],errors=[],unexpected=[],caps=[];
  const observed=r=>{
    const u=new URL(r.url());
    if(u.href===root+"capabilities?scope=device-local")caps.push(r.method());
    if(r.method()==="POST"&&/^\/patchboard-private\/api\/(?:assistant-web|document-parser|assistant-local-document-parser|canvas(?:\/|$)|assistant\/threads)/.test(u.pathname))unexpected.push(u.pathname);
    if(u.hostname==="daytona.fixture.invalid")unexpected.push(u.hostname);
  };
  page.on("request",observed);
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
      const runId=await req.headerValue("x-run-id");assert.match(runId,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      const response=await route.fetch();assert.equal(response.status(),200);
      const result=await response.json();assert.equal(result.status,"success");assert.equal(result.stdout,"42\n");assert.equal(result.stderr,"");
      assert.ok(Number.isInteger(result.duration_ms)&&result.duration_ms>=0);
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
        await route.fulfill({json:{choices:[{message:{role:"assistant",content:"Disposable Wave121 calculation."},finish_reason:"stop"}]}});return;
      }
      const names=req.tools.map(t=>t.function.name);
      assert.ok(names.includes("code_interpreter")&&names.includes("doc_search")&&names.includes("search_notes"));
      assert.ok(!JSON.stringify(req.messages).includes("synthetic-wave121-personal"));
      let delta,finish;
      if(round===0){delta={tool_calls:[{index:0,id:"wave121-"+phase,type:"function",function:{name:"code_interpreter",arguments:JSON.stringify(phase==="allowed"?args:deniedArgs)}}]};finish="tool_calls";}
      else if(round===1){
        const result=JSON.parse(req.messages.at(-1).content);
        if(phase==="allowed")assert.deepEqual(result,{ok:true,stdout:"42\n",stderr:""});
        else{assert.equal(result.ok,false);assert.equal(result.error,"user_declined");assert.equal(result.tool,"code_interpreter");assert.ok(!JSON.stringify(req.messages).includes(answer));}
        turns.push({phase,result});delta={content:phase==="allowed"?answer:deniedAnswer};finish="stop";
      }else throw Error("Unexpected model round");
      round++;
      const chunk=(delta,finish_reason=null)=>({id:"wave121-local",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
      await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk(delta))+"\n\ndata: "+JSON.stringify(chunk({},finish))+"\n\ndata: [DONE]\n\n"});
    }catch(error){modelError=error;await route.abort().catch(()=>{})}
  };
  const inventory=()=>page.evaluate(async boardId=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{
      const tx=db.transaction(["documents","chunks","boards","chats","chat_messages"],"readonly");
      const get=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
      const [documents,chunks,board,chats]=await Promise.all([get(tx.objectStore("documents").index("by-board").getAll(IDBKeyRange.only(boardId))),get(tx.objectStore("chunks").index("by-board").getAll(IDBKeyRange.only(boardId))),get(tx.objectStore("boards").get(boardId)),get(tx.objectStore("chats").index("by-board").getAll(IDBKeyRange.only(boardId)))]);
      const messages=(await Promise.all(chats.map(chat=>get(tx.objectStore("chat_messages").getAll(IDBKeyRange.bound([chat.id,""],[chat.id,"\uffff"])))))).flat();
      return {documents,chunks,kind:board.kind,chats,messages};
    }finally{db.close()}
  },boardId);
  const submit=async(next,decision,expected,beforeCount)=>{
    phase=next;round=0;markAction("Wave121 "+phase+" local calculation");
    await expect(input).toBeEnabled(opt);await input.fill("Wave121 "+phase+" calculation");await input.press("Enter");
    const dialog=page.getByRole("alertdialog",{name:"Allow the assistant to run this code?",exact:true});
    await expect(dialog).toBeVisible(opt);await expect(dialog).toContainText(phase==="allowed"?args.code:deniedArgs.code);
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
    await island.getByRole("button",{name:"Agent settings",exact:true}).click();
    const settings=page.getByRole("dialog",{name:"Agent settings"});
    await settings.getByRole("button",{name:"Code interpreter",exact:true}).click();
    await settings.locator('input[type="password"]').fill("synthetic-wave121-personal");
    await settings.getByRole("button",{name:"Save",exact:true}).click();
    const available=settings.getByText("Server-configured Daytona is available for this account.",{exact:false});
    await expect(available).toBeVisible(opt);
    await expect(settings.getByRole("switch",{name:"Always allow running code"})).not.toBeChecked(opt);
    await page.context().setOffline(true);await expect(settings.getByText("Code interpreter is unavailable on this device.",{exact:false})).toBeVisible(opt);
    await page.context().setOffline(false);await expect(available).toBeVisible(opt);
    await page.keyboard.press("Escape");await expect(settings).toHaveCount(0,opt);
    await submit("allowed","Allow once",answer,0);
    const approved=await inventory(),message=approved.messages.find(m=>m.content?.markdown===answer);
    assert.ok(message);
    const chat=approved.chats.find(c=>c.id===message.chatUid);assert.ok(chat?.label);
    const output=message.properties.reasoning.reasoning.find(s=>s.name==="code_interpreter"&&s.state==="completed")?.output;
    assert.deepEqual(output,{type:"code_interpreter",status:"success",stdout:"42\n",stderr:""});
    assert.equal(calls.length,1);
    await open();await drawer().getByRole("button",{name:"Open chat history",exact:true}).click();
    await page.getByRole("menuitem",{name:"Create new chat",exact:true}).click();
    await expect(drawer().getByText(answer,{exact:true})).toHaveCount(0,opt);
    await drawer().getByRole("button",{name:"Close",exact:true}).click();
    await submit("denied","Don't allow",deniedAnswer,1);assert.equal(calls.length,1);
    await navigateStyled(page,url);
    const after=await inventory(),denied=after.messages.find(m=>m.content?.markdown===deniedAnswer);
    assert.ok(denied);assert.notEqual(denied.chatUid,message.chatUid);
    assert.deepEqual(after.messages.filter(m=>m.chatUid===message.chatUid),approved.messages.filter(m=>m.chatUid===message.chatUid));
    assert.ok(!JSON.stringify(after.messages.filter(m=>m.chatUid===denied.chatUid)).includes('"stdout":"42'));
    assert.deepEqual(after.documents,before.documents);assert.deepEqual(after.chunks,before.chunks);assert.equal(after.kind,"local-only");
    await open();await drawer().getByRole("button",{name:"Open chat history",exact:true}).click();
    await page.getByRole("menuitem").filter({hasText:chat.label}).click();
    await expect(drawer().getByText(answer,{exact:true})).toBeVisible(opt);
    const codeCard=drawer().getByRole("heading",{name:"Interpret code",exact:true});
    await expect(codeCard).toHaveCount(1,opt);
    await codeCard.locator("../..").getByRole("button",{name:"Expand details",exact:true}).click();
    await expect(drawer().getByText("stdout",{exact:true})).toBeVisible(opt);
    await expect(drawer().getByText("42",{exact:true})).toBeVisible(opt);
    assert.deepEqual(unexpected,[]);assert.ok(caps.includes("GET"));
    await drawer().getByRole("button",{name:"Close",exact:true}).click();
    await save("wave121-local-code-result",{actualSettings:true,offlineOnline:true,localOnly:true,boardId,docId,documentPreserved:true,deniedDispatches:0,calls,turns,originChatId:message.chatUid,deniedChatId:denied.chatUid,originTranscriptUnchanged:true,visibleReopenedStdout:true,canonicalRoute:true,controlledProvider:true,liveProvider:false});
    console.log("WAVE121_LOCAL_CODE_PASS",JSON.stringify({approved:1,denied:0,reopenedStdout:true,isolatedTranscript:true}));
  }finally{page.off("request",observed);await page.context().setOffline(false).catch(()=>{});await page.unroute(endpoint,handler).catch(()=>{});await page.unroute(provider,modelHandler).catch(()=>{})}
}
