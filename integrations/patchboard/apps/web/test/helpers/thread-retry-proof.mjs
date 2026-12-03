import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

/** Genuine committed tool-trace response loss, process restart, and same-account
 * independent passkey login. Never copy session cookies or log a credential. */
export async function threadRetryProof({owner,browser,board,origin,api,save,restartOwner}){
  let page=owner.page,secondary;
  const opt={timeout:30000},url=origin+"/boards/"+board,root="assistant/threads";
  const a=randomUUID(),b=randomUUID(),bMessage=randomUUID(),question="Read the board inventory for retry QA.";
  const provider="https://api.openai.com/v1/chat/completions",mutate="**/patchboard-private/api/assistant/threads/mutate";
  const create=async(id,label)=>{
    const r=await api(page,root,{threadId:id,scopeKey:board,label,requestId:randomUUID()});assert.equal(r.status,200);return r.body.thread;
  };
  const read=async(p,id)=>{
    const r=await api(p,root+"/read?thread_id="+id);assert.equal(r.status,200);return r.body;
  };
  const pendingRows=p=>p.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const req=indexedDB.open("dim0-jazz-thread-commands-v1",1);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
    try{
      const tx=db.transaction("pending","readonly"),req=tx.objectStore("pending").getAll();
      return await new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
    }finally{db.close();}
  });
  const openChat=async p=>{
    const pick=p.getByRole("combobox",{name:"Conversation",exact:true});
    if(!await pick.isVisible())await p.locator('[data-coachmark="ai-island"]').getByRole("button",{name:"Open full chat",exact:true}).click();
    await expect(pick).toBeEnabled(opt);return pick;
  };
  await create(a,"Origin A");await create(b,"Other B");
  const seed={id:bMessage,role:"user",chatUid:b,content:{markdown:"Independent conversation B sentinel"},properties:{}};
  const seeded=await api(page,root+"/mutate",{threadId:b,expectedVersion:1,requestId:randomUUID(),change:{kind:"merge",messages:[seed]}});
  assert.equal(seeded.status,200);
  const untouched=await read(page,b);
  await navigateStyled(page,url);
  await page.getByRole("button",{name:"Model settings",exact:true}).click();
  await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
  await page.getByLabel("Provider API key").fill("synthetic-test-key");
  await page.getByRole("button",{name:"Done",exact:true}).click();
  const pick=await openChat(page);
  await pick.selectOption(a);
  await expect(pick).toHaveValue(a,opt);
  await expect(page.getByRole("log")).not.toContainText("Independent conversation B sentinel");
  let committedResolve,committedReject,release;
  const committed=new Promise((yes,no)=>{committedResolve=yes;committedReject=no;});
  const gate=new Promise(yes=>{release=yes;});
  let modelCalls=0,held=false;
  await page.route(provider,async route=>{
    modelCalls++;
    const req=route.request().postDataJSON();
    assert.ok(req.tools.some(t=>t.function.name==="list_canvas_entities"));
    assert.equal(modelCalls,1,"Model should not advance while the durable tool result is unacknowledged");
    const delta={tool_calls:[{index:0,id:"retry-tool-1",type:"function",function:{name:"list_canvas_entities",arguments:"{}"}}]};
    await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
  });
  await page.route(mutate,async route=>{
    const body=route.request().postDataJSON();
    if(held||body.threadId!==a||!body.change?.messages?.some(m=>m.properties?.reasoning?.reasoning?.some(s=>s.name==="list_canvas_entities")))return route.continue();
    held=true;
    try{
      const frozen=await pendingRows(page);
      assert.equal(frozen.length,1);assert.equal(frozen[0].threadId,a);assert.equal(frozen[0].body,route.request().postData());
      const response=await route.fetch();assert.equal(response.status(),200);
      const result=await response.json();assert.equal(result.replayed,false);
      committedResolve({body:route.request().postData(),result,requestId:body.requestId});
      await gate;
    }catch(error){committedReject(error);}
    finally{await route.abort("failed").catch(()=>{});}
  });
  try{
    await page.getByLabel("Ask this board").fill(question);
    await page.getByRole("button",{name:"Send",exact:true}).click();
    const dropped=await Promise.race([committed,new Promise((_,no)=>setTimeout(()=>no(new Error("Tool trace commit not intercepted")),30000))]);
    assert.equal(modelCalls,1);
    const committedA=await read(page,a);
    assert.equal(committedA.thread.version,dropped.result.thread.version);
    assert.equal(committedA.messages.length,2);
    const user=committedA.messages.find(m=>m.role==="user"),assistant=committedA.messages.find(m=>m.role==="assistant");
    assert.equal(user.content.markdown,question);assert.equal(assistant.properties.reasoning.reasoning.length,1);
    assert.equal(assistant.properties.reasoning.reasoning[0].name,"list_canvas_entities");
    await pick.selectOption(b);await expect(pick).toHaveValue(b,opt);
    await expect(page.getByRole("log")).toContainText(seed.content.markdown,opt);
    await expect(page.getByRole("log")).not.toContainText(question);
    assert.deepEqual(await read(page,b),untouched);
    // Make B most recently used without changing its transcript; the actual
    // restart selector should restore B while the earlier A command replays.
    const renamed=await api(page,root+"/mutate",{threadId:b,expectedVersion:untouched.thread.version,requestId:randomUUID(),change:{kind:"rename",label:"Other B selected"}});
    assert.equal(renamed.status,200);
    const expectedB=await read(page,b);
    assert.deepEqual(expectedB.messages,untouched.messages);
    await restartOwner();page=owner.page;release();
    let replayedResolve,replayedReject;
    const replayed=new Promise((yes,no)=>{replayedResolve=yes;replayedReject=no;});
    await page.route(mutate,async route=>{
      try{
        assert.equal(route.request().postData(),dropped.body);
        const response=await route.fetch();assert.equal(response.status(),200);
        const result=await response.json();assert.equal(result.replayed,true);assert.equal(result.thread.version,committedA.thread.version);
        await route.fulfill({response});replayedResolve(result);
      }catch(error){replayedReject(error);await route.abort().catch(()=>{});}
    });
    await navigateStyled(page,url);
    await Promise.race([replayed,new Promise((_,no)=>setTimeout(()=>no(new Error("Durable replay not observed")),30000))]);
    await expect.poll(async()=> (await pendingRows(page)).length,opt).toBe(0);
    const restored=await openChat(page);await expect(restored).toHaveValue(b,opt);
    await expect(page.getByRole("log")).toContainText(seed.content.markdown,opt);
    await expect(page.getByRole("log")).not.toContainText(question);
    await restored.selectOption(a);await expect(page.getByRole("log")).toContainText(question,opt);
    assert.deepEqual(await read(page,a),committedA);assert.deepEqual(await read(page,b),expectedB);

    // Independent browser context, no copied cookies. Recreate only the
    // disposable virtual authenticator credential in memory and sign in.
    assert.ok(owner.credential,"Missing disposable owner passkey");
    secondary=await browser.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true,serviceWorkers:"block"});
    await secondary.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===origin||["data:","blob:"].includes(u.protocol)?route.continue():route.abort();});
    const p=await secondary.newPage(),cdp=await secondary.newCDPSession(p);
    await cdp.send("WebAuthn.enable");
    const auth=await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
    await cdp.send("WebAuthn.addCredential",{...auth,credential:owner.credential});
    await navigateStyled(p,origin+"/signin");
    await p.getByRole("button",{name:"Sign in with passkey",exact:true}).click();
    await expect(p).toHaveURL(origin+"/boards",opt);
    const identity=await api(p,"me");assert.equal(identity.body.id,owner.identity.id);assert.equal(identity.body.accountId,owner.identity.accountId);
    await navigateStyled(p,url);
    const secondPicker=await openChat(p);
    await secondPicker.selectOption(a);await expect(p.getByRole("log")).toContainText(question,opt);
    assert.deepEqual(await read(p,a),committedA);
    await secondPicker.selectOption(b);await expect(p.getByRole("log")).toContainText(seed.content.markdown,opt);
    await expect(p.getByRole("log")).not.toContainText(question);assert.deepEqual(await read(p,b),expectedB);
    const result={committedResponseLost:true,browserProcessRestart:true,exactReplay:true,otherThreadSelected:true,independentPasskeyLogin:true,originMessageCount:2,toolResultCount:1,otherTranscriptUnchanged:true,journalEmpty:true};
    await save("thread-retry-result",result);console.log("THREAD_RETRY_PROOF_PASS",JSON.stringify(result));return result;
  }finally{release();await secondary?.close().catch(()=>{});}
}
