import { localBoardCardAction } from "./local-board-card-actions.mjs";
import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";
import {futureLocalRasterProof} from "./wave115-local-raster-future-proof.mjs";
import {wave117IndependentPdfReader} from "./wave117-paged-pdf-reader.mjs";
import {wave118IndependentThreadReader} from "./wave118-independent-thread-reader.mjs";

export async function wave117PagedPdfAdoptionProof({owner,viewer,browser,origin,api,authorize,connect,success,save,restartOwner,markAction=()=>{},attachAudit=()=>{}}){
  let a=owner.page,boardId,first,firstBytes,receipt,modelError,current,localHit,routeError;
  const dir=origin+"/boards",opt={timeout:30000},boardTitle="Wave118 private transcript adoption";
  const provider="https://api.openai.com/v1/chat/completions",parser="/patchboard-private/api/assistant-local-document-parser";
  const endpoint="**/patchboard-private/api/boards/adopt",verifyPath="**/patchboard-private/api/boards/adopt/verify-capture";
  const prompt="Wave118 local search: find the lighthouse.",answer="Wave118 verified source page 2.";
  const followUp="Wave118 follow-up: remember our lighthouse passage.",followAnswer="Wave118 retained conversation and lighthouse passage confirmed.";
  const list=()=>a.getByRole("list",{name:"On this device"});
  const card=()=>list().getByRole("button",{name:boardTitle,exact:true});
  const readState=()=>a.evaluate(async boardId=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{
      const tx=db.transaction(["documents","chunks","boards","sync_meta","chats","chat_messages"],"readonly");
      const get=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
      const [documents,chunks,board,sync,chats]=await Promise.all([
        get(tx.objectStore("documents").index("by-board").getAll(IDBKeyRange.only(boardId))),
        get(tx.objectStore("chunks").index("by-board").getAll(IDBKeyRange.only(boardId))),
        get(tx.objectStore("boards").get(boardId)),get(tx.objectStore("sync_meta").get(boardId)),
        get(tx.objectStore("chats").index("by-board").getAll(IDBKeyRange.only(boardId)))]);
      const messages=(await Promise.all(chats.map(chat=>get(tx.objectStore("chat_messages").getAll(IDBKeyRange.bound([chat.id,""],[chat.id,"\uffff"])))))).flat().sort((x,y)=>x.order-y.order);
      return {documents,chunks:chunks.sort((x,y)=>x.index-y.index),board,sync,chats,messages};
    }finally{db.close()}
  },boardId);
  const readThread=async(threadId,target=a)=>{
    const r=await api(target,"assistant/threads/read?thread_id="+threadId);
    assert.equal(r.status,200);assert.equal(r.body.thread.scopeKey,boardId);return r.body;
  };
  const listThreads=async(target=a)=>{
    const r=await api(target,"assistant/threads?scope_key="+boardId);
    assert.equal(r.status,200);return r.body.threads;
  };
  const modelHandler=async route=>{
    try{
      const req=route.request().postDataJSON();assert.equal(req.model,"fixture-model");
      if(await fulfillContextSummary(route,req))return;
      if(!req.tools?.length){
        const system=req.messages[0]?.content??"";
        const title=system.startsWith("Given the conversation below, generate a concise board name");
        const purpose=system.startsWith("You describe what a visual board is fundamentally about");
        const summary=system.startsWith("You maintain a running summary of an ongoing chat between a user and a board assistant.");
        assert.ok(title||purpose||summary);assert.ok(!req.stream);
        await route.fulfill({json:{choices:[{message:{role:"assistant",content:title?boardTitle:"Disposable document citation rehearsal."},finish_reason:"stop"}]}});
        return;
      }
      assert.ok(current);assert.ok(req.tools.some(t=>t.function.name==="doc_search"));
      let delta,finish;
      if(current.round===0){delta={tool_calls:[{index:0,id:"wave117-page-search",type:"function",function:{name:"doc_search",arguments:JSON.stringify({query:"lighthouse"})}}]};finish="tool_calls";}
      else if(current.round===1){
        const result=JSON.parse(req.messages.at(-1).content);
        localHit={chunkId:current.docId+"#1",docId:current.docId,docTitle:current.title,text:"The amber lighthouse is ready.",page:2};
        assert.deepEqual(result,{results:[localHit]});current.result=result;
        delta={content:answer};finish="stop";
      }else throw Error("Unexpected PDF model round");
      current.round++;
      const chunk=(delta,finish_reason=null)=>({id:"wave117-local",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
      await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk(delta))+"\n\ndata: "+JSON.stringify(chunk({},finish))+"\n\ndata: [DONE]\n\n"});
    }catch(error){modelError=error;await route.abort().catch(()=>{})}
  };
  const searchLocalDocument=async args=>{
    current={...args,round:0};
    const input=a.locator('[data-coachmark="ai-island"] textarea');
    await expect(input).toBeEnabled(opt);
    await a.evaluate(()=>{
      window.__wave118SubmitErrors=[];
      const observer=new MutationObserver(()=>{
        for(const toast of document.querySelectorAll('[data-sonner-toast][data-type="error"]')){
          const text=toast.textContent??"";
          if(text&&!window.__wave118SubmitErrors.includes(text))window.__wave118SubmitErrors.push(text);
        }
      });
      observer.observe(document.body,{subtree:true,childList:true});
    });
    await input.fill(prompt);await input.press("Enter");
    await expect.poll(async()=>current.round===2||!!modelError||(await a.evaluate(()=>window.__wave118SubmitErrors.length>0)),opt).toBe(true);
    if(modelError)throw modelError;
    assert.deepEqual(await a.evaluate(()=>window.__wave118SubmitErrors),[],"Local submit emitted an error toast");
    await expect(a.getByText(answer,{exact:true})).toBeVisible(opt);
    // Sources are rendered from actual structured doc_search refs, not the
    // scripted answer. Open the full chat and reveal the persisted page label.
    await a.locator('[data-coachmark="ai-island"]').getByRole("button",{name:"Open full chat",exact:true}).click();
    await a.getByRole("button",{name:"Show passages",exact:true}).click();
    await expect(a.getByText("Page 2: "+localHit.text,{exact:true})).toBeVisible(opt);
    await a.getByRole("dialog",{name:"Board Assistant"}).getByRole("button",{name:"Close",exact:true}).click();
    return current.result;
  };
  const readParsedResult=async()=>{
    const response=await a.waitForResponse(r=>new URL(r.url()).pathname===parser&&r.request().method()==="POST",opt);
    assert.equal(response.status(),200);
    const req=response.request();
    assert.equal(await req.headerValue("x-expected-account-id"),owner.identity.accountId);
    assert.equal(await req.headerValue("x-expected-subject-id"),owner.identity.id);
    assert.equal(await req.headerValue("x-provider-key"),null);
    return Promise.race([response.json(),new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error("PDF response timed out")),15000);timer.unref()})]);
  };
  const promote=async()=>{await card().hover();await localBoardCardAction(card(),/^(Enable|Resume) sync$/).click()};
  try{
    markAction("Wave117 local board creation");
    await navigateStyled(a,dir);await list().getByText("New Board",{exact:true}).click();
    await expect(a).toHaveURL(/\/local\/.+/,opt);boardId=new URL(a.url()).pathname.split("/")[2];
    const url=origin+"/local/"+boardId;
    const island=a.locator('[data-coachmark="ai-island"]');
    await island.getByRole("button",{name:"Agent settings",exact:true}).click();
    const settings=a.getByRole("dialog",{name:"Agent settings"});
    await settings.getByRole("button",{name:"Model providers",exact:true}).click();
    await settings.getByRole("button",{name:"OpenAI",exact:true}).click();
    await settings.getByLabel("API key",{exact:true}).fill("synthetic-wave117-local");
    await settings.getByLabel("Model",{exact:true}).fill("fixture-model");
    await settings.getByRole("button",{name:"Save",exact:true}).click();
    await a.keyboard.press("Escape");await expect(settings).toHaveCount(0,opt);
    await a.route(provider,modelHandler);
    markAction("Wave117 actual raster toolbar import and local page search");
    const raster=await futureLocalRasterProof({page:a,origin,boardId,save,mode:"controlled",readParsedResult,searchLocalDocument,resultName:"wave117-local-raster-result"});
    assert.deepEqual(raster.expected,localHit);
    await navigateStyled(a,dir);
    const before=await readState();
    assert.equal(before.board.kind,"local-only");assert.equal(before.documents.length,1);assert.equal(before.documents[0].id,raster.docId);
    assert.equal(before.documents[0].pages,2);
    assert.deepEqual(before.chunks.map(({index,text,page,chunkId})=>({index,text,page,chunkId})),[
      {index:0,text:"PAGE ONE DECOY",page:1,chunkId:raster.docId+"#0"},
      {index:1,text:localHit.text,page:2,chunkId:localHit.chunkId}
    ]);
    // Capture the real persisted local conversation. Never delete or seed a
    // transcript to make promotion pass: local storage is read-only evidence.
    assert.equal(before.chats.length,1);assert.equal(before.messages.length,2);
    const chat=before.chats[0],sourceChatId=chat.id;
    assert.match(sourceChatId,/^[a-f0-9]{32}$/);
    const threadId=[sourceChatId.slice(0,8),sourceChatId.slice(8,12),sourceChatId.slice(12,16),sourceChatId.slice(16,20),sourceChatId.slice(20)].join("-");
    assert.deepEqual(before.messages.map(m=>[m.role,m.content.markdown,m.order]),[["user",prompt,0],["assistant",answer,1]]);
    const expectedMessages=before.messages.map(({order,streaming,chatUid,...rest})=>{
      assert.equal(chatUid,sourceChatId);assert.ok(!streaming);return JSON.parse(JSON.stringify({...rest,chatUid:threadId}));
    });
    const expectedTranscript={sourceChatId,threadId,label:chat.label??"",createdAtEpochMs:chat.createdAt,updatedAtEpochMs:chat.updatedAt,messages:expectedMessages};
    const expectedDocs=[{id:raster.docId,title:raster.title,pages:2,chunks:before.chunks.map(({index,text,page})=>({index,text,page}))}];
    if(before.board.title!==boardTitle){
      await list().getByRole("heading",{name:before.board.title,exact:true}).dispatchEvent("dblclick");
      await list().getByRole("textbox").fill(boardTitle);await list().getByRole("textbox").press("Enter");
    }
    await expect(card()).toBeVisible(opt);
    assert.equal((await api(a,"boards")).body.boards.some(row=>row.board_id===boardId),false);
    await save("wave118-local-capture-result",{boardId,docId:raster.docId,localHit,documents:expectedDocs,transcript:expectedTranscript,actualSourcesPageLabel:true,
      originalLocalMessageIds:expectedMessages.map(m=>m.id),localTranscriptIntact:true});
    markAction("Wave117 explicit Enable sync and lost committed acknowledgement");
    await a.route(endpoint,async route=>{
      try{
        assert.equal(first,undefined);firstBytes=route.request().postData();first=route.request().postDataJSON();const response=await route.fetch();
        receipt={status:response.status(),body:await response.json()};assert.equal(receipt.status,200);
        await route.abort("failed").catch(()=>{});
      }catch(error){routeError=error;await route.abort().catch(()=>{})}
    });
    await promote();await expect.poll(()=>!!receipt||!!routeError,opt).toBe(true);if(routeError)throw routeError;
    assert.equal(first.boardId,boardId);assert.equal(first.actorId,owner.identity.accountId);
    assert.deepEqual(first.documents,expectedDocs);assert.deepEqual(first.transcript,expectedTranscript);assert.equal(first.entities.length,1);assert.equal(first.entities[0].payload.id,raster.docId);
    assert.equal(receipt.body.adopted,true);assert.equal(receipt.body.replayed,false);
    await expect(a.getByRole("alert")).toBeVisible(opt);
    const pending=await readState();assert.equal(pending.board.kind,"local-only");assert.deepEqual(pending.sync.jazzAdoption.initial,first);assert.deepEqual(pending.messages,before.messages);
    await a.unroute(provider,modelHandler).catch(()=>{});
    markAction("Wave117 reopen original profile and exact Resume sync");
    a=await restartOwner();await navigateStyled(a,dir);
    assert.deepEqual((await readState()).sync.jazzAdoption.initial,first);
    const replays=[],verifications=[];let replayResponse,verified;
    await a.route(endpoint,async route=>{
      try{
        assert.equal(route.request().postData(),firstBytes);replays.push(route.request().postDataJSON());const response=await route.fetch();
        replayResponse={status:response.status(),body:await response.json()};await route.fulfill({response});
      }catch(error){routeError=error;await route.abort().catch(()=>{})}
    });
    await a.route(verifyPath,async route=>{
      try{
        assert.equal(route.request().postData(),firstBytes);verifications.push(route.request().postDataJSON());const response=await route.fetch();
        verified={status:response.status(),body:await response.json()};await route.fulfill({response});
      }catch(error){routeError=error;await route.abort().catch(()=>{})}
    });
    await card().hover();await expect(localBoardCardAction(card(),"Resume sync")).toBeVisible(opt);
    await promote();await expect(a).toHaveURL(dir+"/"+boardId,opt);if(routeError)throw routeError;
    assert.deepEqual(replays,[first]);assert.equal(replayResponse.status,200);assert.deepEqual(replayResponse.body,{...receipt.body,replayed:true});
    assert.deepEqual(verifications,[first]);assert.deepEqual(verified,{status:200,body:{boardId,verified:true,documentCount:1,threadId}});
    const adopted=await readState();assert.equal(adopted.board.kind,"synced");
    assert.deepEqual(adopted.documents,before.documents);assert.deepEqual(adopted.chunks,before.chunks);
    assert.deepEqual(adopted.messages,before.messages);assert.deepEqual(adopted.chats,before.chats);
    await expect(a.locator("[data-document-id]").filter({has:a.getByText(raster.title,{exact:true})})).toHaveCount(1,opt);
    markAction("Wave118 adopted owner conversation and canonical follow-up");
    const initial=await readThread(threadId);
    assert.equal(initial.thread.threadId,threadId);assert.equal(initial.thread.version,1);assert.equal(initial.thread.nextOrder,2);
    assert.deepEqual(initial.messages,expectedMessages);assert.equal(initial.thread.label,expectedTranscript.label);
    assert.deepEqual((await listThreads()).map(t=>t.threadId),[threadId]);
    const syncedIsland=()=>a.locator('[data-coachmark="ai-island"]');
    const picker=()=>a.getByRole("combobox",{name:"Conversation",exact:true});
    const openDrawer=async()=>{
      if(!await picker().isVisible())await syncedIsland().getByRole("button",{name:"Open full chat",exact:true}).click();
      await expect(picker()).toHaveValue(threadId,opt);
      await expect(a.getByRole("log")).toContainText(prompt,opt);await expect(a.getByRole("log")).toContainText(answer,opt);
    };
    await openDrawer();
    // The synced native drawer renders durable tool output inside Tool results.
    // The earlier local drawer independently proved the human-readable Sources label.
    const trace=a.getByRole("log").locator("details").filter({hasText:"doc_search:"});
    await expect(trace).toHaveCount(1,opt);
    await trace.locator("summary").click();
    const raw=trace.locator("pre").filter({hasText:"doc_search:"});
    await expect(raw).toBeVisible(opt);
    await expect(raw).toContainText('"page":2',opt);
    await expect(raw).toContainText(localHit.text,opt);
    await a.locator('[data-slot="sheet-content"][data-fit-edge="right"]').getByRole("button",{name:"Close",exact:true}).click();
    await a.getByRole("button",{name:"Model settings",exact:true}).click();
    await a.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await a.getByLabel("Provider API key").fill("synthetic-wave118-canonical");
    await a.getByRole("button",{name:"Done",exact:true}).click();
    const writes=[],observed=async req=>{
      const path=new URL(req.url()).pathname;
      if(req.method()==="POST"&&path.startsWith("/patchboard-private/api/assistant/threads")){
        writes.push({path,body:req.postDataJSON(),account:req.headers()["x-expected-account-id"]});
      }
    };
    a.on("request",observed);
    let canonicalModelCalls=0,canonicalModelError;
    const canonicalModel=async route=>{
      try{
        const req=route.request().postDataJSON();
        if(await fulfillContextSummary(route,req))return;
        assert.equal(req.model,"fixture-model");assert.ok(req.tools.some(t=>t.function.name==="list_canvas_entities"));
        const history=JSON.stringify(req.messages);
        assert.ok(history.includes(prompt)&&history.includes(answer)&&history.includes(followUp),"Missing promoted conversation in model-facing history");
        canonicalModelCalls++;assert.equal(canonicalModelCalls,1);
        await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta:{content:followAnswer}}]})+"\n\ndata: [DONE]\n\n"});
      }catch(error){canonicalModelError=error;await route.abort().catch(()=>{})}
    };
    await a.route(provider,canonicalModel);
    try{
      await syncedIsland().getByLabel("Ask this board").fill(followUp);
      await syncedIsland().getByRole("button",{name:"Send",exact:true}).click();
      await expect.poll(()=>canonicalModelCalls===1||!!canonicalModelError,opt).toBe(true);
      if(canonicalModelError)throw canonicalModelError;
      await expect(a.locator("[data-assistant-answer]")).toContainText(followAnswer,opt);
      await expect.poll(async()=> (await readThread(threadId)).thread.version,opt).toBe(3);
    }finally{a.off("request",observed);await a.unroute(provider,canonicalModel).catch(()=>{})}
    const committed=await readThread(threadId);
    assert.equal(committed.thread.nextOrder,4);assert.deepEqual(committed.messages.slice(0,2),expectedMessages);
    assert.deepEqual(committed.messages.slice(2).map(m=>[m.role,m.content.markdown]),[["user",followUp],["assistant",followAnswer]]);
    assert.ok(committed.messages.every(m=>m.chatUid===threadId));assert.equal(new Set(committed.messages.map(m=>m.id)).size,4);
    assert.equal(writes.length,2);assert.ok(writes.every(w=>w.path==="/patchboard-private/api/assistant/threads/mutate"&&w.account===owner.identity.accountId&&w.body.threadId===threadId));
    assert.deepEqual(writes.map(w=>w.body.expectedVersion),[1,2]);assert.equal(new Set(writes.map(w=>w.body.requestId)).size,2);
    assert.deepEqual(writes[1].body.change.messages,committed.messages.slice(2));
    assert.deepEqual((await listThreads()).map(t=>t.threadId),[threadId]);assert.deepEqual((await readState()).messages,before.messages);
    await openDrawer();await expect(a.getByRole("log")).toContainText(followAnswer,opt);
    await a.getByRole("button",{name:"Open full chat view",exact:true}).click();
    await expect(a).toHaveURL(u=>u.pathname==="/boards/"+boardId+"/chats/"+threadId,opt);
    await a.reload({waitUntil:"load"});await expect(picker()).toHaveValue(threadId,opt);
    for(const message of committed.messages)await expect(a.getByRole("log")).toContainText(message.content.markdown,opt);
    assert.deepEqual(await readThread(threadId),committed);
    markAction("Wave118 independent Viewer MCP and PDF citations");
    const canonical=await wave117IndependentPdfReader({ownerPage:a,viewer,origin,api,authorize,connect,success,boardId,localHit,expectedDocs});
    markAction("Wave118 independent owner and Viewer thread authority");
    const independent=await wave118IndependentThreadReader({owner,browser,viewer,boardId,origin,api,committed,attachAudit});
    const proof={boardId,docId:raster.docId,threadId,localHit,canonical,first,replayed:replayResponse.body,initial,committed,writes,independent,
      lostResponseAfterCommit:true,exactReplay:true,readOnlyFinalVerification:true,profileRestart:true,oneBoard:true,oneDocument:true,onePrivateThread:true,
      localPages:2,controlledUpstream:true,liveProvider:false,localTranscriptRetained:true,followUpUsesOriginalThread:true,modelReceivedOriginalHistory:true,sourceRowsUnchanged:true};
    await save("wave118-transcript-adoption-result",proof);
    await save("wave117-paged-pdf-adoption-result",proof);
    console.log("WAVE117_PAGED_PDF_ADOPTION_PASS",JSON.stringify({boardId,docId:raster.docId,page:2,documentVersion:1,entityVersion:1,exactReplay:true}));
    console.log("WAVE118_TRANSCRIPT_ADOPTION_PASS",JSON.stringify({boardId,threadId,originalMessages:2,canonicalMessages:4,threadVersion:3,exactReplay:true,ownerOnly:true}));
    return proof;
  }finally{await a.unroute(provider,modelHandler).catch(()=>{});await a.unroute(endpoint).catch(()=>{});await a.unroute(verifyPath).catch(()=>{})}
}
