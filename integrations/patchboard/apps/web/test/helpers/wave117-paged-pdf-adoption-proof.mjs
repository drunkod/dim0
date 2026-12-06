import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";
import {futureLocalRasterProof} from "./wave115-local-raster-future-proof.mjs";
import {wave117IndependentPdfReader} from "./wave117-paged-pdf-reader.mjs";

export async function wave117PagedPdfAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner,markAction=()=>{}}){
  let a=owner.page,boardId,first,receipt,modelError,current,localHit,routeError;
  const dir=origin+"/boards",opt={timeout:30000},boardTitle="Wave117 paged PDF adoption";
  const provider="https://api.openai.com/v1/chat/completions",parser="/patchboard-private/api/assistant-local-document-parser";
  const endpoint="**/patchboard-private/api/boards/adopt",verifyPath="**/patchboard-private/api/boards/adopt/verify-documents";
  const prompt="Wave117 disposable search: find the lighthouse.",answer="Wave117 verified source page 2.";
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
      const messages=(await Promise.all(chats.map(chat=>get(tx.objectStore("chat_messages").getAll(IDBKeyRange.bound([chat.id,""],[chat.id,"\uffff"])))))).flat();
      return {documents,chunks:chunks.sort((x,y)=>x.index-y.index),board,sync,chats,messages};
    }finally{db.close()}
  },boardId);
  // This is a disposable fixture, not a production chat deletion or migration.
  // Prove the existing no-transcript-loss admission first; then explicitly
  // remove only the exact synthetic question/answer from this new QA board.
  const removeFixtureTranscript=async expected=>a.evaluate(async({boardId,expected,prompt,answer})=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{
      const tx=db.transaction(["chats","chat_messages"],"readwrite");
      const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??Error("Fixture transcript cleanup aborted"))});
      const get=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
      const chats=await get(tx.objectStore("chats").index("by-board").getAll(IDBKeyRange.only(boardId)));
      if(chats.length!==1||chats[0].id!==expected)throw Error("Unexpected non-fixture conversation");
      const messages=await get(tx.objectStore("chat_messages").getAll(IDBKeyRange.bound([expected,""],[expected,"\uffff"])));
      if(messages.length!==2||!messages.some(m=>m.role==="user"&&m.content.markdown===prompt)||!messages.some(m=>m.role==="assistant"&&m.content.markdown===answer))throw Error("Refusing to delete non-fixture messages");
      for(const row of messages)tx.objectStore("chat_messages").delete([expected,row.id]);
      tx.objectStore("chats").delete(expected);await done;
    }finally{db.close()}
  },{boardId,expected,prompt,answer});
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
    await expect(input).toBeEnabled(opt);await input.fill(prompt);await input.press("Enter");
    await expect.poll(()=>current.round===2||!!modelError,opt).toBe(true);
    if(modelError)throw modelError;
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
  const promote=async()=>{await card().hover();await card().getByRole("button",{name:/^(Enable|Resume) sync$/}).click()};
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
    // User-facing local chat retention remains outside this promotion slice.
    // Prove that a populated transcript blocks cutover before any adoption.
    assert.equal(before.chats.length,1);assert.equal(before.messages.length,2);
    if(before.board.title!==boardTitle){
      await list().getByRole("heading",{name:before.board.title,exact:true}).dispatchEvent("dblclick");
      await list().getByRole("textbox").fill(boardTitle);await list().getByRole("textbox").press("Enter");
    }
    await expect(card()).toBeVisible(opt);
    const blockedRequests=[];const observeBlocked=req=>{if(req.method()==="POST"&&new URL(req.url()).pathname==="/patchboard-private/api/boards/adopt")blockedRequests.push(req)};
    a.on("request",observeBlocked);
    markAction("Wave117 existing transcript guard");
    await promote();await expect(a.getByRole("alert")).toContainText("local conversations that cannot be synced yet",opt);
    a.off("request",observeBlocked);assert.deepEqual(blockedRequests,[]);
    const still=await readState();assert.equal(still.board.kind,"local-only");assert.deepEqual(still.messages,before.messages);
    assert.equal((await api(a,"boards")).body.boards.some(row=>row.board_id===boardId),false);
    await removeFixtureTranscript(before.chats[0].id);
    const clean=await readState();assert.equal(clean.messages.length,0);assert.equal(clean.chats.length,0);
    assert.deepEqual(clean.documents,before.documents);assert.deepEqual(clean.chunks,before.chunks);
    const expectedDocs=[{id:raster.docId,title:raster.title,pages:2,chunks:clean.chunks.map(({index,text,page})=>({index,text,page}))}];
    await save("wave117-local-page-result",{boardId,docId:raster.docId,localHit,documents:expectedDocs,actualSourcesPageLabel:true,
      transcriptGuard:true,blockedRequests:blockedRequests.length,syntheticTranscriptRemoved:true,onlyFixtureCleanup:true});
    markAction("Wave117 explicit Enable sync and lost committed acknowledgement");
    await a.route(endpoint,async route=>{
      try{
        assert.equal(first,undefined);first=route.request().postDataJSON();const response=await route.fetch();
        receipt={status:response.status(),body:await response.json()};assert.equal(receipt.status,200);
        await route.abort("failed").catch(()=>{});
      }catch(error){routeError=error;await route.abort().catch(()=>{})}
    });
    await promote();await expect.poll(()=>!!receipt||!!routeError,opt).toBe(true);if(routeError)throw routeError;
    assert.equal(first.boardId,boardId);assert.equal(first.actorId,owner.identity.accountId);
    assert.deepEqual(first.documents,expectedDocs);assert.equal(first.entities.length,1);assert.equal(first.entities[0].payload.id,raster.docId);
    assert.equal(receipt.body.adopted,true);assert.equal(receipt.body.replayed,false);
    await expect(a.getByRole("alert")).toBeVisible(opt);
    const pending=await readState();assert.equal(pending.board.kind,"local-only");assert.deepEqual(pending.sync.jazzAdoption.initial,first);
    await a.unroute(provider,modelHandler).catch(()=>{});
    markAction("Wave117 reopen original profile and exact Resume sync");
    a=await restartOwner();await navigateStyled(a,dir);
    assert.deepEqual((await readState()).sync.jazzAdoption.initial,first);
    const replays=[],verifications=[];let replayResponse,verified;
    await a.route(endpoint,async route=>{
      try{
        replays.push(route.request().postDataJSON());const response=await route.fetch();
        replayResponse={status:response.status(),body:await response.json()};await route.fulfill({response});
      }catch(error){routeError=error;await route.abort().catch(()=>{})}
    });
    await a.route(verifyPath,async route=>{
      try{
        verifications.push(route.request().postDataJSON());const response=await route.fetch();
        verified={status:response.status(),body:await response.json()};await route.fulfill({response});
      }catch(error){routeError=error;await route.abort().catch(()=>{})}
    });
    await card().hover();await expect(card().getByRole("button",{name:"Resume sync",exact:true})).toBeVisible(opt);
    await promote();await expect(a).toHaveURL(dir+"/"+boardId,opt);if(routeError)throw routeError;
    assert.deepEqual(replays,[first]);assert.equal(replayResponse.status,200);assert.deepEqual(replayResponse.body,{...receipt.body,replayed:true});
    assert.deepEqual(verifications,[first]);assert.deepEqual(verified,{status:200,body:{boardId,verified:true,documentCount:1}});
    const adopted=await readState();assert.equal(adopted.board.kind,"synced");
    assert.deepEqual(adopted.documents,before.documents);assert.deepEqual(adopted.chunks,before.chunks);
    await expect(a.locator("[data-document-id]").filter({has:a.getByText(raster.title,{exact:true})})).toHaveCount(1,opt);
    markAction("Wave117 independent Viewer MCP and reload");
    const canonical=await wave117IndependentPdfReader({ownerPage:a,viewer,origin,api,authorize,connect,success,boardId,localHit,expectedDocs});
    await save("wave117-paged-pdf-adoption-result",{boardId,docId:raster.docId,localHit,canonical,first,replayed:replayResponse.body,
      lostResponseAfterCommit:true,exactReplay:true,readOnlyFinalVerification:true,profileRestart:true,oneBoard:true,oneDocument:true,
      localPages:2,controlledUpstream:true,liveProvider:false,transcriptGuard:true,syntheticTranscriptRemoved:true});
    console.log("WAVE117_PAGED_PDF_ADOPTION_PASS",JSON.stringify({boardId,docId:raster.docId,page:2,documentVersion:1,entityVersion:1,exactReplay:true}));
  }finally{await a.unroute(provider,modelHandler).catch(()=>{});await a.unroute(endpoint).catch(()=>{});await a.unroute(verifyPath).catch(()=>{})}
}
