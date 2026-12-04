import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {wave75NewsletterMapifyProof} from "./wave75-newsletter-mapify-proof.mjs";

const root="/patchboard-private/api/assistant-model/",opt={timeout:30000};
export async function managedModelProof({owner,board,origin,api,save,fixture}){
  const page=owner.page,scope={subjectId:owner.identity.id,accountId:owner.identity.accountId};
  const headers={"x-expected-account-id":scope.accountId,"x-expected-subject-id":scope.subjectId};
  const caps={auto:true,models:["fixture-a","fixture-b"]};
  const calls=[],errors=[];
  const state={available:false,mode:"board",reply:null,capabilityRequests:0,calls};
  const production=await page.request.get(origin+root+"capabilities",{headers});
  assert.equal(production.status(),200);assert.deepEqual(await production.json(),{...scope,auto:false,models:[]});
  const unavailable=await page.request.post(origin+root+"complete",{headers:{...headers,origin},
    data:{model:"auto",messages:[{role:"user",content:"Unconfigured disposable probe"}]}});
  assert.equal(unavailable.status(),503);
  const verifyRequest=route=>{
    const r=route.request(),h=r.headers();
    assert.equal(new URL(r.url()).origin,origin);
    assert.equal(h["x-expected-account-id"],scope.accountId);assert.equal(h["x-expected-subject-id"],scope.subjectId);
    assert.equal(h.authorization,undefined);assert.equal(h["x-provider-key"],undefined);
    return r;
  };
  const discover=async route=>{
    try{
      const r=verifyRequest(route);assert.equal(r.method(),"GET");state.capabilityRequests++;
      if(!state.available)return route.continue();
      await route.fulfill({json:{...scope,...caps}});
    }catch(error){errors.push(String(error));await route.abort().catch(()=>{});}
  };
  const complete=async route=>{
    try{
      const r=verifyRequest(route);assert.equal(r.method(),"POST");
      assert.equal(state.available,true);
      const body=r.postDataJSON();
      assert.deepEqual(Object.keys(body).sort(),body.tools?["messages","model","tools"]:["messages","model"]);
      assert.equal(body.model,state.mode==="board"?"auto":"fixture-b");
      calls.push({mode:state.mode,model:body.model});
      let message;
      if(state.mode==="newsletter")message=state.reply(body);
      else{
        const marker=state.mode==="board"?"Wave75 board controlled turn":"Wave75 global controlled turn";
        assert.ok(body.messages.some(m=>m.role==="user"&&typeof m.content==="string"&&m.content.includes(marker)));
        if(state.mode==="global")assert.ok(!body.tools||body.tools.length===0);
        message={role:"assistant",content:state.mode==="board"?"Wave75 board managed answer":"Wave75 global managed answer"};
      }
      await route.fulfill({json:{...scope,choices:[{message}]}});
    }catch(error){errors.push(String(error));await route.abort().catch(()=>{});}
  };
  const capUrl="**"+root+"capabilities",completeUrl="**"+root+"complete";
  const settings=()=>page.getByRole("button",{name:"Model settings",exact:true});
  const routing=()=>page.getByLabel("Model routing",{exact:true});
  const done=()=>page.getByRole("button",{name:"Done",exact:true}).click();
  const options=()=>routing().evaluate(el=>Array.from(el.options,o=>o.value));
  try{
    await page.route(capUrl,discover);await page.route(completeUrl,complete);
    await navigateStyled(page,origin+"/boards/"+board);
    await settings().click();await expect(page.getByText("Managed models are not available for Jazz accounts yet.",{exact:true})).toBeVisible(opt);
    await expect(routing()).toHaveCount(0,opt);await done();
    state.available=true;
    await settings().click();await expect(routing()).toBeVisible(opt);
    await expect.poll(options,opt).toEqual(["","auto","fixture-a","fixture-b"]);
    await routing().selectOption("auto");await done();
    const boardInput=page.getByLabel("Ask this board");
    await expect(boardInput).toBeEnabled(opt);await boardInput.fill("Wave75 board controlled turn");
    await page.getByRole("button",{name:"Send",exact:true}).click();
    await expect(page.getByRole("log")).toContainText("Wave75 board managed answer",opt);
    await expect(boardInput).toBeEnabled(opt);
    assert.deepEqual(calls,[{mode:"board",model:"auto"}]);
    state.mode="global";
    await navigateStyled(page,origin+"/chats");
    await expect(page.getByLabel("Attach board",{exact:true})).toHaveValue("",opt);
    await settings().click();await expect(routing()).toHaveValue("auto",opt);
    await expect.poll(options,opt).toEqual(["","auto","fixture-a","fixture-b"]);
    await routing().selectOption("fixture-b");await done();
    const globalInput=page.getByLabel("Ask anything...");
    await expect(globalInput).toBeEnabled(opt);await globalInput.fill("Wave75 global controlled turn");
    await page.getByRole("button",{name:"Send",exact:true}).click();
    await expect(page.getByRole("log")).toContainText("Wave75 global managed answer",opt);
    await expect(globalInput).toBeEnabled(opt);
    const threadId=new URL(page.url()).pathname.split("/").at(-1);
    const thread=await api(page,"assistant/threads/read?thread_id="+threadId);
    assert.equal(thread.status,200);assert.equal(thread.body.thread.scopeKey,"global");
    assert.equal(thread.body.thread.attachedBoardId??null,null);
    assert.ok(thread.body.messages.some(m=>m.role==="assistant"&&m.content.markdown==="Wave75 global managed answer"));
    assert.deepEqual(calls,[{mode:"board",model:"auto"},{mode:"global",model:"fixture-b"}]);
    assert.deepEqual(errors,[]);
    await save("wave75-managed-chat-result",{productionUnavailable:true,productionCompletion503:true,controlledTransport:true,
      boardAuto:true,globalExplicit:true,sharedSelection:true,globalThreadId:threadId,globalUnattached:true,committedGlobalAnswer:true,
      calls:[...calls],liveManagedProvider:false});
    state.mode="newsletter";
    await wave75NewsletterMapifyProof({owner,board,origin,api,save,fixture,state});
    assert.deepEqual(calls,[{mode:"board",model:"auto"},{mode:"global",model:"fixture-b"},{mode:"newsletter",model:"fixture-b"}]);
    assert.deepEqual(errors,[]);
    console.log("WAVE75_MANAGED_MODEL_PASS");
  }finally{await page.unroute(capUrl,discover).catch(()=>{});await page.unroute(completeUrl,complete).catch(()=>{});}
}
