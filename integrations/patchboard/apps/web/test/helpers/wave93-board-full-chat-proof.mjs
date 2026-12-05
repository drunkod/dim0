import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

export async function boardFullChatProof({owner,board,origin,api,save}){
  const page=owner.page,opt={timeout:30000},url=origin+"/boards/"+board,root="assistant/threads";
  const a=randomUUID(),b=randomUUID(),first="Wave93 first conversation sentinel",second="Wave93 second conversation sentinel";
  const question="Wave93 reply in the second board conversation",answer="Wave93 answer card for the second conversation";
  const followup="Wave93 full-page continuation",followupAnswer="Wave93 same-thread followup answer";
  const provider="https://api.openai.com/v1/chat/completions";
  const seed=async(id,label,text)=>{
    const created=await api(page,root,{threadId:id,scopeKey:board,label,requestId:randomUUID()});
    assert.equal(created.status,200);
    const merged=await api(page,root+"/mutate",{threadId:id,expectedVersion:1,requestId:randomUUID(),change:{kind:"merge",messages:[
      {id:randomUUID(),role:"user",chatUid:id,content:{markdown:text},properties:{}}
    ]}});
    assert.equal(merged.status,200);
  };
  const read=async id=>{const r=await api(page,root+"/read?thread_id="+id);assert.equal(r.status,200);assert.equal(r.body.thread.scopeKey,board);return r.body};
  const list=async()=>{const r=await api(page,root+"?scope_key="+board);assert.equal(r.status,200);assert.equal(r.body.nextOffset,null);return r.body.threads.map(t=>t.threadId).sort()};
  const openDrawer=async()=>{
    await page.locator('[data-coachmark="ai-island"]').getByRole("button",{name:"Open full chat",exact:true}).click();
    const pick=page.getByRole("combobox",{name:"Conversation",exact:true});await expect(pick).toBeEnabled(opt);return pick;
  };
  const model=async()=>{
    await page.getByRole("button",{name:"Model settings",exact:true}).click();
    await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await page.getByLabel("Provider API key").fill("synthetic-test-key");
    await page.getByRole("button",{name:"Done",exact:true}).click();
  };
  const full=()=>page.getByRole("region",{name:"Board conversation",exact:true});
  const assertFull=async(text)=>{
    await expect(page).toHaveURL(u=>u.pathname==="/boards/"+board+"/chats/"+b,opt);
    await expect(full()).toBeVisible(opt);
    await expect(full().getByRole("combobox",{name:"Conversation",exact:true})).toHaveValue(b,opt);
    await expect(full().getByRole("log")).toContainText(second,opt);
    await expect(full().getByRole("log")).toContainText(text,opt);
    await expect(full().getByRole("log")).not.toContainText(first);
  };
  await navigateStyled(page,url);
  await seed(a,"First conversation",first);await seed(b,"Second conversation",second);
  const aOriginal=await read(a);
  await navigateStyled(page,url);
  const picker=await openDrawer();
  await picker.selectOption(b);
  await expect(page.getByRole("log")).toContainText(second,opt);
  await expect(page.getByRole("log")).not.toContainText(first);
  await expect(page.getByRole("button",{name:"Open full chat view",exact:true})).toBeVisible(opt);
  await model();
  await page.locator('[data-slot="sheet-content"][data-fit-edge="right"]').getByRole("button",{name:"Close",exact:true}).click();
  let requests=0;
  await page.route(provider,async route=>{
    const req=route.request().postDataJSON();if(await fulfillContextSummary(route,req))return;
    assert.ok(req.tools.some(t=>t.function.name==="list_canvas_entities"));
    assert.ok(!JSON.stringify(req.messages).includes(first));
    const delta={content:requests++===0?answer:followupAnswer};
    await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
  });
  const island=page.locator('[data-coachmark="ai-island"]');
  await island.getByLabel("Ask this board").fill(question);
  await island.getByRole("button",{name:"Send",exact:true}).click();
  const card=page.locator("[data-assistant-answer]");
  await expect(card).toContainText(answer,opt);
  assert.equal(requests,1);
  const before=await read(b);
  assert.ok(before.messages.some(m=>m.content.markdown===answer));
  assert.deepEqual(await list(),[a,b].sort());
  const writes=[];
  const onRequest=req=>{
    const pathname=new URL(req.url()).pathname;
    if(req.method()==="POST"&&pathname.startsWith("/patchboard-private/api/assistant/threads"))
      writes.push({path:pathname,threadId:req.postDataJSON()?.threadId});
  };
  page.on("request",onRequest);
  try{
    await card.getByRole("button",{name:"Open full chat",exact:true}).click();
    await expect(page.getByRole("log")).toContainText(answer,opt);
    await page.getByRole("button",{name:"Open full chat view",exact:true}).click();
    await assertFull(answer);
    assert.deepEqual(await read(b),before);assert.deepEqual(writes,[]);
    await page.reload({waitUntil:"load"});
    await assertFull(answer);
    assert.deepEqual(await read(b),before);assert.deepEqual(await read(a),aOriginal);assert.deepEqual(writes,[]);
    // Opening/reloading is read-only. Continuing uses the same native board
    // runtime and existing thread; the synthetic provider is reconfigured.
    await model();
    await full().getByLabel("Ask this board").fill(followup);
    await full().getByRole("button",{name:"Send",exact:true}).click();
    await expect(full().getByRole("log")).toContainText(followupAnswer,opt);
    assert.equal(requests,2);
    // Streaming text is rendered before the final journaled merge is committed.
    await expect(full().getByLabel("Ask this board")).toBeEnabled(opt);
    await expect.poll(async()=> (await read(b)).messages.some(m=>m.role==="assistant"&&m.content.markdown===followupAnswer),opt).toBe(true);
    const after=await read(b);
    assert.equal(after.messages.filter(m=>m.role==="assistant"&&m.content.markdown===followupAnswer).length,1);
    assert.equal(after.messages.filter(m=>m.role==="user"&&m.content.markdown===followup).length,1);assert.equal(after.thread.threadId,b);
    assert.deepEqual(await read(a),aOriginal);assert.deepEqual(await list(),[a,b].sort());
    assert.ok(writes.length>0&&writes.every(w=>w.path.endsWith("/mutate")&&w.threadId===b));
    const afterTurnWrites=writes.length;
    await full().getByRole("button",{name:"Back to board",exact:true}).click();
    await expect(page).toHaveURL(u=>u.pathname==="/boards/"+board&&u.searchParams.get("current_chat_id")===b,opt);
    await expect(page.getByRole("combobox",{name:"Conversation",exact:true})).toHaveValue(b,opt);
    await expect(page.getByRole("log")).toContainText(followupAnswer,opt);
    assert.equal(writes.length,afterTurnWrites);
    const other=await api(page,"boards",{title:"Wave93 other board"});assert.equal(other.status,201);
    await navigateStyled(page,origin+"/boards/"+other.body.board_id+"/chats/"+b);
    await expect(full()).toBeVisible(opt);
    await expect(full().getByText("Conversation unavailable",{exact:true})).toBeVisible(opt);
    await expect(full().getByRole("log")).toHaveCount(0,opt);
    await expect(full()).not.toContainText(first);
    await expect(full()).not.toContainText(answer);
    await navigateStyled(page,url+"/chats/"+b);
    await assertFull(followupAnswer);
    assert.deepEqual(await read(b),after);assert.deepEqual(await list(),[a,b].sort());
    assert.equal(writes.length,afterTurnWrites);
    const result={board,threadId:b,composerToDrawer:true,answerCardToDrawer:true,fullPage:true,reload:true,backPreserved:true,directRoute:true,wrongBoardDenied:true,
      noAdditionalThreads:true,openingWrites:0,sameThreadContinuation:true,firstThreadUnchanged:true,scriptedProvider:true,matchedOriginalRuntime:false};
    await save("wave93-full-chat-result",result);
    console.log("WAVE93_BOARD_FULL_CHAT_PASS",JSON.stringify(result));
  }finally{page.off("request",onRequest);await page.unroute(provider).catch(()=>{})}
}
