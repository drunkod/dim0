import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {join} from "node:path";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";
import {readBoardAuthorityIndependently} from "./wave108-board-authority-reader.mjs";

// A disposable profile deliberately seeded with the obsolete v1 local
// transcript. Only this fixture writes those synthetic rows; every product
// operation is performed through the real native UI and Jazz service.
export async function boardAuthorityProof({owner,browser,foreign,board,origin,api,save,evidence,restartOwner}){
  let page=owner.page,routeError;
  const opt={timeout:30000},url=origin+"/boards/"+board,root="assistant/threads";
  const provider="https://api.openai.com/v1/chat/completions",createEndpoint="**/patchboard-private/api/assistant/threads";
  const legacyKey="jazz-assistant:v1:"+[owner.identity.id,owner.identity.accountId,board].map(encodeURIComponent).join(":");
  const sentinel="Wave108 device-only historical sentinel",legacyLabel="Wave108 historical conversation";
  const question="Wave108 canonical first question",answer="Wave108 canonical first answer";
  const secondQuestion="Wave108 after deleting last thread",secondAnswer="Wave108 new thread answer";
  const modelInputs=[],creates=[],recovered=[],writes=[];
  const legacy=async(target,seed=false)=>target.evaluate(async({key,sentinel,label,seed})=>{
    const db=await new Promise((ok,no)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
    const result=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
    const done=tx=>new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=tx.onerror=()=>no(tx.error)});
    try{
      if(seed){
        const tx=db.transaction(["chats","chat_messages"],"readwrite"),end=done(tx);
        const chats=tx.objectStore("chats"),messages=tx.objectStore("chat_messages");
        if(await result(chats.get(key)))throw Error("Legacy fixture already exists");
        chats.add({id:key,boardId:key,label,createdAt:1000,updatedAt:1001});
        messages.add({id:"legacy-user",chatUid:key,role:"user",createdAt:"2026-01-01T00:00:00Z",content:{markdown:sentinel},properties:{},order:0});
        messages.add({id:"legacy-assistant",chatUid:key,role:"assistant",createdAt:"2026-01-01T00:00:01Z",content:{markdown:sentinel+" answer"},properties:{},order:1});
        await end;
      }
      const tx=db.transaction(["chats","chat_messages"],"readonly"),end=done(tx);
      const chat=await result(tx.objectStore("chats").get(key));
      const messages=(await result(tx.objectStore("chat_messages").getAll(IDBKeyRange.bound([key,""],[key,"\uffff"])))).sort((a,b)=>a.order-b.order);
      await end;return {chat:chat??null,messages};
    }finally{db.close()}
  },{key:legacyKey,sentinel,label:legacyLabel,seed});
  const journal=target=>target.evaluate(async({subjectId,accountId,board})=>{
    const db=await new Promise((ok,no)=>{const r=indexedDB.open("dim0-jazz-thread-commands-v1",1);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
    try{return (await new Promise((ok,no)=>{const r=db.transaction("pending","readonly").objectStore("pending").getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)}))
      .filter(row=>row.subjectId===subjectId&&row.accountId===accountId&&row.boardId===board)}
    finally{db.close()}
  },{subjectId:owner.identity.id,accountId:owner.identity.accountId,board});
  const list=async(target=page)=>{const r=await api(target,root+"?scope_key="+board);assert.equal(r.status,200);assert.equal(r.body.nextOffset,null);return r.body.threads};
  const read=async(id,target=page)=>{const r=await api(target,root+"/read?thread_id="+id);assert.equal(r.status,200);assert.equal(r.body.thread.scopeKey,board);return r.body};
  const island=()=>page.locator('[data-coachmark="ai-island"]');
  const picker=()=>page.getByRole("combobox",{name:"Conversation",exact:true});
  const log=()=>page.getByRole("log");
  const openDrawer=async()=>{
    if(!await picker().isVisible())await island().getByRole("button",{name:"Open full chat",exact:true}).click();
    await expect(picker()).toBeEnabled(opt);return picker();
  };
  const closeDrawer=async()=>page.locator('[data-slot="sheet-content"][data-fit-edge="right"]').getByRole("button",{name:"Close",exact:true}).click();
  const configure=async()=>{
    await page.getByRole("button",{name:"Model settings",exact:true}).click();
    await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await page.getByLabel("Provider API key").fill("synthetic-test-key");
    await page.getByRole("button",{name:"Done",exact:true}).click();
  };
  const model=target=>target.route(provider,async route=>{
    const req=route.request().postDataJSON();
    if(await fulfillContextSummary(route,req))return;
    assert.ok(!JSON.stringify(req.messages).includes(sentinel));
    assert.ok(req.tools.some(t=>t.function.name==="list_canvas_entities"));
    const text=modelInputs.length===0?answer:secondAnswer;
    modelInputs.push(req.messages);assert.ok(modelInputs.length<=2);
    await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta:{content:text}}]})+"\n\ndata: [DONE]\n\n"});
  });
  const capture=target=>target.on("request",r=>{
    const path=new URL(r.url()).pathname;
    if(r.method()==="POST"&&path.startsWith("/patchboard-private/api/assistant/threads")){
      writes.push({path,body:r.postData(),account:r.headers()["x-expected-account-id"]});
    }
  });
  const assertEmpty=async()=>{
    await expect(picker()).toHaveValue("",opt);
    await expect(picker().locator("option")).toHaveCount(2,opt);
    await expect(picker().locator('option[value="legacy"]')).toHaveCount(0,opt);
    await expect(log()).not.toContainText(sentinel);
  };
  const assertCanonical=async(id,text,result)=>{
    const current=await read(id);assert.deepEqual(current,result);
    await expect(picker()).toHaveValue(id,opt);await expect(log()).toContainText(text,opt);
    await expect(log()).not.toContainText(sentinel);
  };
  await navigateStyled(page,url);
  assert.deepEqual(await list(),[]);
  const historical=await legacy(page,true);
  assert.equal(historical.messages.length,2);
  await navigateStyled(page,url);
  await openDrawer();await assertEmpty();await closeDrawer();
  await configure();await model(page);capture(page);
  // Controlled create refusal. No real service dispatch, no model, no
  // transcript merge; the original immutable create is retained.
  await page.route(createEndpoint,async route=>{
    if(route.request().method()!=="POST")return route.continue();
    try{
      const body=route.request().postData(),rows=await journal(page);
      assert.equal(rows.length,1);assert.equal(rows[0].body,body);
      creates.push(body);assert.equal(creates.length,1);
      await route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"COMMIT_OUTCOME_UNKNOWN",retry_same_request_only:true})});
    }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
  });
  await island().getByLabel("Ask this board").fill(question);
  await island().getByRole("button",{name:"Send",exact:true}).click();
  await expect(page.getByText(/Turn interrupted\. Reload to reconcile/)).toBeVisible(opt);
  await expect(island().getByRole("button",{name:"Send",exact:true})).toBeDisabled(opt);
  await expect(island().getByLabel("Ask this board")).toHaveValue(question,opt);
  assert.equal(routeError,undefined);assert.equal(modelInputs.length,0);assert.deepEqual(await list(),[]);
  assert.deepEqual(await legacy(page),historical);assert.equal(writes.length,1);
  const frozen=await journal(page);assert.equal(frozen.length,1);assert.equal(frozen[0].body,creates[0]);
  const id=frozen[0].threadId;
  // Actual committed create after process restart. Drop first real response,
  // permit only exact replay on the automatic transport retry.
  page=await restartOwner();capture(page);
  await page.route(createEndpoint,async route=>{
    if(route.request().method()!=="POST")return route.continue();
    try{
      const body=route.request().postData();assert.equal(body,creates[0]);
      assert.deepEqual(await journal(page),frozen);
      const response=await route.fetch();assert.equal(response.status(),200);
      const value=await response.json();assert.equal(value.thread.threadId,id);assert.equal(value.thread.version,1);
      assert.equal(value.replayed,recovered.length>0);
      recovered.push({body,value});
      if(recovered.length===1)await route.abort("failed");
      else{assert.equal(recovered.length,2);assert.deepEqual(value,{...recovered[0].value,replayed:true});await route.fulfill({response})}
    }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
  });
  await navigateStyled(page,url);
  await expect.poll(()=>recovered.length,opt).toBe(2);assert.equal(routeError,undefined);
  await expect.poll(()=>journal(page),opt).toEqual([]);
  await openDrawer();await expect(picker()).toHaveValue(id,opt);await expect(log()).not.toContainText(sentinel);
  assert.deepEqual((await list()).map(t=>t.threadId),[id]);
  const empty=await read(id);assert.equal(empty.thread.version,1);assert.deepEqual(empty.messages,[]);
  assert.deepEqual(await legacy(page),historical);
  await page.unroute(createEndpoint);await closeDrawer();
  await configure();await model(page);
  await island().getByLabel("Ask this board").fill(question);
  await island().getByRole("button",{name:"Send",exact:true}).click();
  const card=page.locator("[data-assistant-answer]");
  await expect(card).toContainText(answer,opt);
  await expect.poll(async()=> (await read(id)).thread.version,opt).toBe(3);
  const committed=await read(id);
  assert.deepEqual(committed.messages.map(m=>[m.role,m.content.markdown]),[["user",question],["assistant",answer]]);
  assert.ok(committed.messages.every(m=>m.chatUid===id));
  assert.equal(modelInputs.length,1);assert.deepEqual(await legacy(page),historical);assert.deepEqual(await journal(page),[]);
  assert.deepEqual((await list()).map(t=>t.threadId),[id]);
  assert.equal(writes.length,5);assert.ok(writes.every(w=>w.account===owner.identity.accountId&&JSON.parse(w.body).threadId===id));
  const openingWrites=writes.length;
  await card.getByRole("button",{name:"Open full chat",exact:true}).click();
  await assertCanonical(id,answer,committed);
  await page.getByRole("button",{name:"Open full chat view",exact:true}).click();
  await expect(page).toHaveURL(u=>u.pathname==="/boards/"+board+"/chats/"+id&&u.searchParams.get("current_chat_id")===id,opt);
  await assertCanonical(id,answer,committed);
  await page.reload({waitUntil:"load"});
  await assertCanonical(id,answer,committed);
  assert.equal(writes.length,openingWrites);
  const independent=await readBoardAuthorityIndependently({owner,browser,foreign,board,origin,api,expected:committed,sentinel,evidence,opt});
  assert.deepEqual(await legacy(page),historical);
  await page.getByRole("button",{name:"Back to board",exact:true}).click();
  await expect(page).toHaveURL(u=>u.pathname==="/boards/"+board&&u.searchParams.get("current_chat_id")===id,opt);
  await expect(picker()).toHaveValue(id,opt);
  page.once("dialog",dialog=>dialog.accept());
  await page.getByRole("button",{name:"Delete",exact:true}).click();
  await assertEmpty();await expect.poll(()=>list(),opt).toEqual([]);
  const tombstone=await read(id);assert.equal(tombstone.thread.deleted,true);assert.equal(tombstone.thread.version,4);assert.deepEqual(tombstone.messages,[]);
  assert.deepEqual(await legacy(page),historical);
  await closeDrawer();await configure();
  await island().getByLabel("Ask this board").fill(secondQuestion);
  await island().getByRole("button",{name:"Send",exact:true}).click();
  await expect(card).toContainText(secondAnswer,opt);
  await expect.poll(async()=>{const rows=await list();return rows.length===1?rows[0].version:null},opt).toBe(3);
  const nextId=(await list())[0].threadId;assert.notEqual(nextId,id);
  const next=await read(nextId);
  assert.deepEqual(next.messages.map(m=>[m.role,m.content.markdown]),[["user",secondQuestion],["assistant",secondAnswer]]);
  assert.equal(modelInputs.length,2);assert.deepEqual(await legacy(page),historical);assert.deepEqual(await journal(page),[]);
  assert.deepEqual(await read(id),tombstone);
  assert.equal(writes.length,openingWrites+4);
  await save("diagnostics/wave108-board-authority-result",{board,legacyKey,historical,legacyAfter:await legacy(page),failedCreate:frozen[0],recovered,committed,tombstone,next,modelCalls:modelInputs.length,
    writes,openingWrites:0,failedCreateModelCalls:0,failedCreateMerges:0,profileRestarts:1,scriptedProvider:true,legacyNeverSelected:true,legacyUnchanged:true,journalEmpty:true,...independent});
  console.log("WAVE108_BOARD_AUTHORITY_PASS",JSON.stringify({initialVersion:3,exactCreateReplay:true,legacyUnchanged:true,independentRead:true,lastDeleteNewThread:true,modelCalls:2}));
}
