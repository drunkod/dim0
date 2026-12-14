import { localBoardCardAction } from "./local-board-card-actions.mjs";
import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";
import {folderLocalRasterProof} from "./wave126-folder-raster-proof.mjs";
import {wave126IndependentFolderPdfReader} from "./wave126-folder-pdf-reader.mjs";
import {resumeFolderPdfBody} from "./wave126-folder-pdf-replay.mjs";
import {compareFolderPdfRows,compareLocalCapture} from "./wave126-folder-pdf-comparison.mjs";

export async function wave126FolderPdfTextProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner,markAction=()=>{}}){
  let a=owner.page,boardId,first,firstBytes,receipt,modelError,current,localHit,routeError,peer,releaseInitial;
  const gate=new Promise(resolve=>{releaseInitial=resolve});
  const dir=origin+"/boards",opt={timeout:30000},boardTitle="Wave126 nested PDF adoption";
  const provider="https://api.openai.com/v1/chat/completions",parser="/patchboard-private/api/assistant-local-document-parser";
  const endpoint="**/patchboard-private/api/boards/adopt",verifyPath="**/patchboard-private/api/boards/adopt/verify-capture";
  const prompt="Wave126 local search: find the lighthouse.",answer="Wave126 verified source page 2.";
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
      return {documents:documents.sort((x,y)=>x.id.localeCompare(y.id)),chunks:chunks.sort((x,y)=>x.docId.localeCompare(y.docId)||x.index-y.index),board,sync,chats,messages};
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
      if(current.round===0){delta={tool_calls:[{index:0,id:"wave121-page-search",type:"function",function:{name:"doc_search",arguments:JSON.stringify({query:"lighthouse"})}}]};finish="tool_calls";}
      else if(current.round===1){
        const result=JSON.parse(req.messages.at(-1).content);
        localHit={chunkId:current.docId+"#1",docId:current.docId,docTitle:current.title,text:"The amber lighthouse is ready.",page:2};
        assert.deepEqual(result,{results:[localHit]});current.result=result;
        delta={content:answer};finish="stop";
      }else throw Error("Unexpected PDF model round");
      current.round++;
      const chunk=(delta,finish_reason=null)=>({id:"wave121-local",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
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
    markAction("Wave126 local board creation");
    await navigateStyled(a,dir);await list().getByText("New Board",{exact:true}).click();
    await expect(a).toHaveURL(/\/local\/.+/,opt);boardId=new URL(a.url()).pathname.split("/")[2];
    const url=origin+"/local/"+boardId;
    const ops=(page=a)=>page.evaluate(async boardId=>{
      const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
      try{return (await new Promise((resolve,reject)=>{const r=db.transaction("oplog","readonly").objectStore("oplog").getAll(IDBKeyRange.bound([boardId,0],[boardId,Number.MAX_SAFE_INTEGER]));r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})).flatMap(row=>row.batch.ops??[])}finally{db.close()}
    },boardId);
    const folderIds=[];
    for(const [x,y,x2,y2] of [[580,310,850,580],[270,310,520,580]]){
      await navigateStyled(a,folderIds.length?url+"?root_id="+folderIds[0]:url);
      await a.getByRole("button",{name:"More actions",exact:true}).click();
      await a.getByRole("menuitem",{name:/^Sub-board/}).click();
      await expect(a.getByRole("menu")).toHaveCount(0,opt);
      await a.mouse.move(x,y);await a.mouse.down();await a.mouse.move(x2,y2,{steps:10});await a.mouse.up();
      const getFolder=async()=> (await ops()).find(op=>op.type==="node.add"&&op.node.type==="folder"&&!folderIds.includes(op.node.id))?.node.id??null;
      await expect.poll(getFolder,opt).not.toBeNull();folderIds.push(await getFolder());
      await a.keyboard.press("Escape");await a.keyboard.press("Escape");
    }
    const parentId=folderIds[1],noteBody="Wave126 nested ordinary note",editedBody="Wave126 edited during Enable Sync";
    const originalCaption="Wave126 original caption",editedCaption="Wave126 updated caption";
    const rename=async(page,id,body,previous,next)=>{
      const sheet=page.getByTitle("Double-click to edit",{exact:true}).filter({has:page.getByText(body,{exact:true})});
      await expect(sheet).toHaveCount(1,opt);
      const wrapper=sheet.locator(".."),caption=wrapper.getByRole("button",{name:previous,exact:true});
      await caption.click();const input=wrapper.locator('input[placeholder="Untitled"]');
      await expect(input).toBeFocused(opt);await input.fill(next);await input.press("Enter");
      await expect(wrapper.getByRole("button",{name:next,exact:true})).toBeVisible(opt);
      await expect.poll(async()=> (await ops(page)).some(op=>op.type==="node.update"&&op.id===id&&op.patch?.data?.label?.markdown===next),opt).toBe(true);
    };
    const known=[]
    const createNote=async(rootId,body,caption)=>{
      await navigateStyled(a,url+"?root_id="+rootId);
      await a.getByRole("button",{name:"Note",exact:true}).click();
      await a.mouse.move(580,310);await a.mouse.down();await a.mouse.move(920,540,{steps:10});await a.mouse.up();
      const getId=async()=> (await ops()).find(op=>op.type==="node.add"&&op.node.type==="sheet"&&!known.includes(op.node.id))?.node.id??null;
      await expect.poll(getId,opt).not.toBeNull();const id=await getId();known.push(id);
      const control=a.getByTitle("Double-click to edit",{exact:true}).filter({has:a.getByText("Empty sheet",{exact:true})});
      await expect(control).toHaveCount(1,opt);await control.dblclick();const editor=a.locator(".ProseMirror[contenteditable=true]");
      await expect(editor).toBeVisible(opt);await editor.click();await editor.press("ControlOrMeta+a");await editor.press("Backspace");await editor.fill(body);
      await editor.press("Escape");await expect(a.getByText(body,{exact:true})).toBeVisible(opt);
      await expect.poll(async()=> (await ops()).some(op=>op.type==="node.update"&&op.id===id&&op.patch?.content===body),opt).toBe(true);
      await rename(a,id,body,"Untitled",caption);
      await a.keyboard.press("Escape");return id;
    };
    const secondBody="Wave126 outer nested ordinary note",secondCaption="Wave126 outer original caption";
    const secondId=await createNote(folderIds[0],secondBody,secondCaption);
    const secondEdit={id:secondId,parentId:folderIds[0],body:"Wave126 outer note edited during Enable Sync",caption:secondCaption};
    const noteId=await createNote(parentId,noteBody,originalCaption);
    const island=a.locator('[data-coachmark="ai-island"]');
    await island.getByRole("button",{name:"Agent settings",exact:true}).click();
    const settings=a.getByRole("dialog",{name:"Agent settings"});
    await settings.getByRole("button",{name:"Model providers",exact:true}).click();
    await settings.getByRole("button",{name:"OpenAI",exact:true}).click();
    await settings.getByLabel("API key",{exact:true}).fill("synthetic-wave121-local");
    await settings.getByLabel("Model",{exact:true}).fill("fixture-model");
    await settings.getByRole("button",{name:"Save",exact:true}).click();
    await a.keyboard.press("Escape");await expect(settings).toHaveCount(0,opt);
    await a.route(provider,modelHandler);
    markAction("Wave126 actual raster toolbar import and local page search");
    const raster=await folderLocalRasterProof({page:a,origin,boardId,rootId:parentId,save,mode:"controlled",readParsedResult,searchLocalDocument,resultName:"wave126-local-raster-result"});
    assert.deepEqual(raster.expected,localHit);
    // A second actual toolbar PDF import in the other folder. The controlled
    // OCR fixture has a distinct raster marker and distinct page text; local
    // assistant evidence above is reused, and MCP independently searches both.
    const secondRaster=await folderLocalRasterProof({page:a,origin,boardId,rootId:folderIds[0],save,mode:"controlled",readParsedResult,resultName:"wave126-second-raster-result",
      fixture:{title:"Wave126 cobalt raster.pdf",passage:"The cobalt observatory is ready.",decoy:"SAPPHIRE FIRST PAGE",query:"observatory",marker:"%WAVE126_COBALT"}});
    const secondHit=secondRaster.expected;assert.notEqual(raster.docId,secondRaster.docId);
    const expectedParents={[folderIds[0]]:null,[parentId]:folderIds[0],[noteId]:parentId,[secondId]:folderIds[0],[raster.docId]:parentId,[secondRaster.docId]:folderIds[0]};
    await navigateStyled(a,dir);
    const before=await readState();
    assert.equal(before.board.kind,"local-only");assert.equal(before.documents.length,2);
    assert.deepEqual(before.documents.map(({id,title,pages})=>({id,title,pages})),[raster,secondRaster].map(r=>({id:r.docId,title:r.title,pages:2})).sort((x,y)=>x.id.localeCompare(y.id)));
    assert.deepEqual(before.chunks.map(({docId,index,text,page,chunkId})=>({docId,index,text,page,chunkId})),[
      {docId:raster.docId,index:0,text:"PAGE ONE DECOY",page:1,chunkId:raster.docId+"#0"},
      {docId:raster.docId,index:1,text:localHit.text,page:2,chunkId:localHit.chunkId},
      {docId:secondRaster.docId,index:0,text:"SAPPHIRE FIRST PAGE",page:1,chunkId:secondRaster.docId+"#0"},
      {docId:secondRaster.docId,index:1,text:secondHit.text,page:2,chunkId:secondHit.chunkId}
    ].sort((x,y)=>x.docId.localeCompare(y.docId)||x.index-y.index));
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
    const expectedDocs=before.documents.map(d=>({id:d.id,title:d.title,pages:d.pages,chunks:before.chunks.filter(c=>c.docId===d.id).map(({index,text,page})=>({index,text,page}))}));
    if(before.board.title!==boardTitle){
      await list().getByRole("heading",{name:before.board.title,exact:true}).dispatchEvent("dblclick");
      await list().getByRole("textbox").fill(boardTitle);await list().getByRole("textbox").press("Enter");
    }
    await expect(card()).toBeVisible(opt);
    assert.equal((await api(a,"boards")).body.boards.some(row=>row.board_id===boardId),false);
    await save("wave126-local-capture-result",{boardId,docId:raster.docId,secondDocId:secondRaster.docId,localHit,secondHit,documents:expectedDocs,transcript:expectedTranscript,actualSourcesPageLabel:true,
      originalLocalMessageIds:expectedMessages.map(m=>m.id),localTranscriptIntact:true});
    markAction("Wave126 explicit Enable sync and lost committed acknowledgement");
    await a.route(endpoint,async route=>{
      try{
        assert.equal(first,undefined);firstBytes=route.request().postData();first=route.request().postDataJSON();const response=await route.fetch();
        receipt={status:response.status(),body:await response.json()};assert.equal(receipt.status,200);
        await gate;await route.abort("failed").catch(()=>{});
      }catch(error){routeError=error;await route.abort().catch(()=>{})}
    });
    await promote();await expect.poll(()=>!!receipt||!!routeError,opt).toBe(true);if(routeError)throw routeError;
    assert.equal(first.boardId,boardId);assert.equal(first.actorId,owner.identity.accountId);
    assert.deepEqual(first.documents,expectedDocs);assert.deepEqual(first.transcript,expectedTranscript);assert.equal(first.entities.length,6);
    assert.deepEqual(Object.fromEntries(first.entities.map(row=>[row.payload.id,row.payload.parentId??null])),expectedParents);
    assert.equal(first.entities.find(row=>row.payload.id===noteId).payload.content.markdown,noteBody);
    assert.equal(first.entities.find(row=>row.payload.id===noteId).payload.label.markdown,originalCaption);
    assert.equal(first.entities.find(row=>row.payload.id===secondId).payload.content.markdown,secondBody);
    assert.equal(first.entities.find(row=>row.payload.id===secondId).payload.label.markdown,secondCaption);
    assert.equal(receipt.body.adopted,true);assert.equal(receipt.body.replayed,false);
    const canonical=async()=>{const r=await api(a,"canvas?board_id="+boardId);assert.equal(r.status,200);return r.body.entities};
    const originalRows=await canonical();
    assert.equal(originalRows.find(row=>row.id===noteId).payload.content.markdown,noteBody);
    assert.ok(originalRows.every(row=>row.version===1));
    markAction("Wave126 second-tab edit with committed initial response held");
    peer=await owner.context.newPage();
    await navigateStyled(peer,url+"?root_id="+parentId);await peer.bringToFront();
    await rename(peer,noteId,noteBody,originalCaption,editedCaption);
    const controls=peer.getByTitle("Double-click to edit",{exact:true});
    const peerControl=controls.filter({has:peer.getByText(noteBody,{exact:true})});
    await expect(peerControl).toHaveCount(1,opt);await peerControl.dblclick();
    const peerEditor=peer.locator(".ProseMirror[contenteditable=true]");
    await expect(peerEditor).toHaveCount(1,opt);await peerEditor.click();await expect(peerEditor).toBeFocused(opt);
    await peerEditor.press("ControlOrMeta+a");await peerEditor.press("Backspace");await peerEditor.fill(editedBody);
    await expect(peerEditor).toHaveText(editedBody,opt);await peerEditor.press("Escape");
    await expect(controls.getByText(editedBody,{exact:true})).toBeVisible(opt);
    await expect.poll(async()=> (await ops(peer)).some(op=>op.type==="node.update"&&op.id===noteId&&op.patch?.content===editedBody),opt).toBe(true);
    await navigateStyled(peer,url+"?root_id="+secondEdit.parentId);
    const outerControl=peer.getByTitle("Double-click to edit",{exact:true}).filter({has:peer.getByText(secondBody,{exact:true})});
    await expect(outerControl).toHaveCount(1,opt);await outerControl.dblclick();
    const outerEditor=peer.locator(".ProseMirror[contenteditable=true]");
    await expect(outerEditor).toHaveCount(1,opt);await outerEditor.click();await expect(outerEditor).toBeFocused(opt);
    await outerEditor.press("ControlOrMeta+a");await outerEditor.press("Backspace");await outerEditor.fill(secondEdit.body);
    await expect(outerEditor).toHaveText(secondEdit.body,opt);await outerEditor.press("Escape");
    await expect(peer.getByText(secondEdit.body,{exact:true})).toBeVisible(opt);
    await expect.poll(async()=> (await ops(peer)).some(op=>op.type==="node.update"&&op.id===secondId&&op.patch?.content===secondEdit.body),opt).toBe(true);
    await save("wave126-held-edit-result",{boardId,noteId,editedBody,editedCaption,secondEdit,rendered:true,exactOplogEdit:true,exactCaptionOplogEdit:true,exactSecondOplogEdit:true});
    await peer.close();peer=undefined;await a.bringToFront();
    assert.deepEqual(await canonical(),originalRows);
    releaseInitial();await expect(a.getByRole("alert")).toBeVisible(opt);
    const pending=await readState();assert.equal(pending.board.kind,"local-only");assert.deepEqual(pending.sync.jazzAdoption.initial,first);assert.deepEqual(pending.messages,before.messages);
    await a.unroute(provider,modelHandler).catch(()=>{});
    const replay=await resumeFolderPdfBody({
      getPage:()=>a,restart:async()=>{a=await restartOwner();return a},dir,boardId,first,firstBytes,receipt,
      readState,card,promote,canonical,originalRows,noteId,editedBody,editedCaption,secondEdit,threadId,markAction,opt,endpoint,verifyPath
    });
    const adopted=await readState();assert.equal(adopted.board.kind,"synced");
    compareLocalCapture(before,adopted);
    await navigateStyled(a,dir+"/"+boardId+"?root_id="+parentId);
    await expect(a.locator("[data-document-id]").filter({has:a.getByText(raster.title,{exact:true})})).toHaveCount(1,opt);
    const initial=await readThread(threadId);
    assert.equal(initial.thread.threadId,threadId);assert.equal(initial.thread.version,1);assert.equal(initial.thread.nextOrder,2);
    assert.deepEqual(initial.messages,expectedMessages);assert.equal(initial.thread.label,expectedTranscript.label);
    assert.deepEqual((await listThreads()).map(t=>t.threadId),[threadId]);
    markAction("Wave126 independent Viewer MCP and nested PDF citations");
    const comparison=compareFolderPdfRows(originalRows,await canonical(),noteId,editedBody,editedCaption,secondEdit);
    const independent=await wave126IndependentFolderPdfReader({ownerPage:a,viewer,origin,api,authorize,connect,success,boardId,localHit,secondHit,expectedDocs,expectedParents,parentId,noteId,noteBody:editedBody,noteCaption:editedCaption,secondEdit});
    await expect(a.getByText(editedBody,{exact:true})).toBeVisible(opt);
    await expect(a.getByText(editedCaption,{exact:true})).toBeVisible(opt);
    const denied=await api(viewer.page,"assistant/threads/read?thread_id="+threadId);assert.equal(denied.status,404);
    const proof={boardId,docId:raster.docId,secondDocId:secondRaster.docId,threadId,parentId,secondEdit,expectedParents,localHit,secondHit,canonical:independent,first,replay,comparison,initial,
      lostResponseAfterCommit:true,exactReplay:true,readOnlyFinalVerification:true,profileRestart:true,oneBoard:true,twoDocuments:true,
      localPages:2,controlledUpstream:true,liveProvider:false,localTranscriptRetained:true,sourceSidecarsAndTranscriptUnchanged:true,editedWhileInitialHeld:true,viewerThreadDenied:true};
    await save("wave126-folder-pdf-text-result",proof);
    console.log("WAVE126_FOLDER_PDF_TEXT_PASS",JSON.stringify({boardId,docId:raster.docId,parentId,page:2,entities:6,exactReplay:true,noteVersions:[2,2],documentVersions:[1,1],secondDocId:secondRaster.docId}));
    return proof;
  }finally{releaseInitial();if(peer)await peer.close().catch(()=>{});await a.unroute(provider,modelHandler).catch(()=>{});await a.unroute(endpoint).catch(()=>{});await a.unroute(verifyPath).catch(()=>{})}
}
