import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

/** Prove explicit offline Markdown drafts replay or remain recoverable after a role downgrade. */
export async function offlineMarkdownEditProof({owner,editor,viewer,board,origin,api,authorize,connect,success,save,evidence,restartEditor}){
  const options={timeout:30000},boardUrl=origin+"/boards/"+board;
  const successfulId=randomUUID(),deniedId=randomUUID();
  const successfulTitle="Offline Markdown success note",deniedTitle="Offline Markdown denied note";
  const successfulBody="Original success body",deniedBody="Original denied body";
  const successfulDraft="Explicit success draft with exact spacing",deniedDraft="Recoverable denied draft with exact spacing";
  const trace=[],offlineWrites=[],reconnectTrace=[],requests=new Map(),clients=[];
  let disconnected=false;
  let page=editor.page,stage="invite editor and viewer",successfulBaseline,deniedBaseline,successRow,deniedRow,conflictRow,error;

  const attachTrace=target=>{
    target.on("request",request=>{
      const url=new URL(request.url());
      if(url.origin!==origin)return;
      if(disconnected&&url.pathname.startsWith("/patchboard-private/api/")&&request.method()!=="GET")offlineWrites.push({path:url.pathname,method:request.method()});
      if(request.method()!=="POST"||url.pathname!=="/patchboard-private/api/canvas/patch")return;
      let payload;try{payload=request.postDataJSON()}catch{return;}
      if(![successfulId,deniedId].includes(payload.entity_id))return;
      const entry={path:url.pathname,payload:structuredClone(payload),at:new Date().toISOString()};
      requests.set(request,entry);trace.push(entry);
    });
    target.on("requestfailed",request=>{
      if(request.url().startsWith(origin+"/patchboard-private/api/")&&reconnectTrace.length<200)
        reconnectTrace.push({kind:"failed",path:new URL(request.url()).pathname,error:request.failure()?.errorText});
    });
    target.on("response",response=>{
      if(response.url().startsWith(origin+"/patchboard-private/api/")&&reconnectTrace.length<200){
        const path=new URL(response.url()).pathname;
        if(path.endsWith("/me")||path.endsWith("/canvas"))reconnectTrace.push({kind:"response",path,status:response.status()});
      }
      const entry=requests.get(response.request());if(entry)entry.status=response.status();
    });
  };
  attachTrace(page);
  const call=async(client,name,args)=>success(await client.callTool({name,arguments:{board_id:board,...args}}));
  const readEntity=async(client,id)=>call(client,"get_canvas_entity",{entity_id:id});
  const readJournal=target=>target.evaluate(async({boardId,accountId,ids})=>{
    const db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open("dim0");request.onerror=()=>reject(request.error);request.onsuccess=()=>resolve(request.result);
    });
    try{
      const rows=await new Promise((resolve,reject)=>{
        const tx=db.transaction("jazz_note_outbox","readonly");
        const request=tx.objectStore("jazz_note_outbox").index("by-account-board")
          .getAll(IDBKeyRange.only(JSON.stringify([accountId,boardId])));
        request.onsuccess=()=>resolve(request.result.filter(row=>ids.includes(row.entityId)));
        request.onerror=()=>reject(request.error);
      });
      return rows.sort((a,b)=>a.entityId.localeCompare(b.entityId));
    }finally{db.close();}
  },{boardId:board,accountId:editor.identity.accountId,ids:[successfulId,deniedId]});
  const role=async target=>{
    const result=await api(target,"canvas?board_id="+board);assert.equal(result.status,200);return result.body.role;
  };
  const openOfflineBoard=async target=>{
    await target.goto(origin+"/offline",{waitUntil:"domcontentloaded"});
    await expect.poll(()=>target.evaluate(()=>navigator.onLine),options).toBe(false);
    assert.equal(await target.evaluate(async()=>{try{await fetch("/patchboard-private/api/me",{cache:"no-store"});return false}catch{return true}}),true);
    await expect(target.getByRole("link",{name:/Persistent catalog rehearsal/})).toBeVisible(options);
    await target.getByRole("link",{name:/Persistent catalog rehearsal/}).click();
    await expect(target).toHaveURL(origin+"/offline/"+board,options);
  };
  const articleFor=async(target,id,title,body)=>{
    const article=target.locator('article[data-entity-id="'+id+'"]');
    await expect(article).toBeVisible(options);
    await article.getByRole("button",{name:"Open note "+title,exact:true}).click();
    await expect(article.getByText(body,{exact:true})).toBeVisible(options);
    return article;
  };
  const journalRow=(rows,id)=>rows.find(row=>row.entityId===id);
  const saveDraft=async(article,draft)=>{
    await expect(article.getByRole("button",{name:"Edit offline Markdown",exact:true})).toBeVisible(options);
    await article.getByRole("button",{name:"Edit offline Markdown",exact:true}).click();
    const input=article.getByRole("textbox",{name:"Offline Markdown draft",exact:true});
    await expect(input).toBeVisible(options);await input.fill(draft);
    await article.getByRole("button",{name:"Save offline draft",exact:true}).click();
    await expect(article.getByText(draft,{exact:true})).toBeVisible(options);
    await expect(article.getByText("Pending sync",{exact:true})).toBeVisible(options);
    await expect(article.getByRole("textbox",{name:"Offline Markdown draft",exact:true})).toHaveCount(0,options);
  };
  const invite=async(person,inviteRole)=>{
    const invitation=await api(owner.page,"invite",{board_id:board,role:inviteRole});
    assert.equal(invitation.status,201);
    const token=new URL(invitation.body.invite_url).searchParams.get("invite");assert.ok(token);
    assert.equal((await api(person.page,"join",{board_id:board,token})).status,200);
    assert.equal(await role(person.page),inviteRole==="editor"?"member":"viewer");
  };
  const downgradeEditor=async()=>{
    // Use the actual authenticated owner role-change endpoint while the
    // Editor remains disconnected. Never probe role through the offline page.
    const members=await api(owner.page,"members?board_id="+board);assert.equal(members.status,200);
    const member=members.body.members.find(row=>row.id===editor.identity.accountId);assert.ok(member);
    assert.equal(member.role,"editor");assert.ok(Number.isInteger(member.role_version));
    const changed=await api(owner.page,"members/role",{board_id:board,user_id:member.id,role:"viewer",expected_version:member.role_version,request_id:randomUUID()});
    assert.equal(changed.status,200);assert.equal(changed.body.assigned_role,"viewer");
  };
  const networkSessions=new WeakMap();
  const setOffline=async(target,offline)=>{
    let cdp=target===editor.page?editor.offlineCdp:networkSessions.get(target);
    if(!cdp){
      cdp=await target.context().newCDPSession(target);
      await cdp.send("Network.enable");
      networkSessions.set(target,cdp);
      if(target===editor.page)editor.offlineCdp=cdp;
    }
    await target.context().setOffline(offline);
    await cdp.send("Network.emulateNetworkConditions",{offline,latency:0,downloadThroughput:offline?0:-1,uploadThroughput:offline?0:-1});
    await expect.poll(()=>target.evaluate(()=>navigator.onLine),options).toBe(!offline);
  };

  try{
    assert.notEqual(owner.identity.accountId,editor.identity.accountId,"Owner and editor must have independent accounts");
    await invite(editor,"editor");await invite(viewer,"viewer");
    const ownerClient=await connect(await authorize(owner,board,"board:read board:write","Offline Markdown fixture owner"));clients.push(ownerClient);
    const editorClient=await connect(await authorize(editor,board,"board:read board:write","Offline Markdown fixture editor"));clients.push(editorClient);

    stage="owner creates two independent ordinary Markdown fixtures";
    await call(ownerClient,"write_note",{id:successfulId,title:successfulTitle,markdown:successfulBody,note_type:"rectangle",x:40,y:40});
    await call(ownerClient,"write_note",{id:deniedId,title:deniedTitle,markdown:deniedBody,note_type:"rectangle",x:280,y:40});
    successfulBaseline=await readEntity(ownerClient,successfulId);deniedBaseline=await readEntity(ownerClient,deniedId);
    for(const [entity,title,body] of [[successfulBaseline,successfulTitle,successfulBody],[deniedBaseline,deniedTitle,deniedBody]]){
      assert.equal(entity.version,1);assert.equal(entity.payload.label.markdown,title);assert.equal(entity.payload.content.markdown,body);
      assert.equal(entity.payload.style.type,"rectangle");
    }
    assert.equal((await readEntity(editorClient,successfulId)).version,1);

    stage="editor and viewer download offline copies";
    await navigateStyled(page,boardUrl);
    await page.getByRole("button",{name:"Download for offline use",exact:true}).click();
    await expect(page.getByText("Available offline",{exact:true})).toBeVisible(options);
    await navigateStyled(viewer.page,boardUrl);
    await viewer.page.getByRole("button",{name:"Download for offline use",exact:true}).click();
    await expect(viewer.page.getByText("Available offline",{exact:true})).toBeVisible(options);
    await page.getByRole("button",{name:"Refresh offline copy",exact:true}).waitFor();
    for(const target of [page,viewer.page]){
      await expect.poll(()=>target.evaluate(()=>!!navigator.serviceWorker.controller),options).toBe(true);
      await navigateStyled(target,origin+"/offline");
      await expect(target.getByRole("link",{name:"Persistent catalog rehearsal",exact:true})).toBeVisible(options);
    }

    stage="viewer opens downloaded note without edit control";
    await setOffline(viewer.page,true);
    await openOfflineBoard(viewer.page);
    const viewerArticle=await articleFor(viewer.page,successfulId,successfulTitle,successfulBody);
    await expect(viewerArticle.getByRole("button",{name:"Edit offline Markdown",exact:true})).toHaveCount(0);
    await expect(viewerArticle.getByRole("textbox",{name:"Offline Markdown draft",exact:true})).toHaveCount(0);
    await expect(viewer.page.locator("[contenteditable=true]")).toHaveCount(0);
    await setOffline(viewer.page,false);

    stage="first persistent offline restart and explicit save";
    disconnected=true;await setOffline(page,true);
    page=await restartEditor(true);editor.page=page;attachTrace(page);
    await openOfflineBoard(page);
    let rows=await readJournal(page);assert.deepEqual(rows,[]);
    const successArticle=await articleFor(page,successfulId,successfulTitle,successfulBody);
    await expect(successArticle.getByRole("button",{name:"Edit offline Markdown",exact:true})).toBeVisible(options);
    assert.deepEqual(await readJournal(page),[],"Opening a note must not journal a draft");
    await saveDraft(successArticle,successfulDraft);
    rows=await readJournal(page);assert.equal(rows.length,1);successRow=journalRow(rows,successfulId);
    assert.equal(successRow.expectedVersion,1);assert.equal(successRow.patch.content_markdown,successfulDraft);
    assert.equal(successRow.state,"pending");assert.ok(successRow.requestId);assert.equal(typeof successRow.requestId,"string");
    await expect.poll(()=>trace.length,options).toBe(0);
    await expect(successArticle.getByText("Pending sync",{exact:true})).toBeVisible(options);
    await page.screenshot({path:join(evidence,"offline-markdown-pending.png"),animations:"disabled"});

    stage="second offline restart restores immutable pending draft";
    page=await restartEditor(true);editor.page=page;attachTrace(page);
    await openOfflineBoard(page);
    const restoredArticle=await articleFor(page,successfulId,successfulTitle,successfulDraft);
    rows=await readJournal(page);assert.deepEqual(rows,[successRow]);
    await expect(restoredArticle.getByText(successfulDraft,{exact:true})).toBeVisible(options);
    await expect(restoredArticle.getByText("Pending sync",{exact:true})).toBeVisible(options);
    await expect(restoredArticle.getByRole("button",{name:"Edit offline Markdown",exact:true})).toHaveCount(0);
    await expect(restoredArticle.getByRole("textbox",{name:"Offline Markdown draft",exact:true})).toHaveCount(0);
    assert.deepEqual(trace,[]);
    await page.screenshot({path:join(evidence,"offline-markdown-restored.png"),animations:"disabled"});

    stage="reconnect and automatically replay one stable patch";
    disconnected=false;await setOffline(page,false);
    await expect.poll(()=>page.evaluate(()=>navigator.onLine),options).toBe(true);
    await expect.poll(()=>trace.filter(entry=>entry.payload.entity_id===successfulId&&entry.status!==undefined),options).toHaveLength(1);
    const patched=trace.find(entry=>entry.payload.entity_id===successfulId&&entry.status!==undefined);
    assert.equal(patched.status,200);
    assert.deepEqual(patched.payload,{board_id:board,entity_id:successfulId,expected_version:1,request_id:successRow.requestId,field_patch:{content_markdown:successfulDraft}});
    await expect.poll(async()=>journalRow(await readJournal(page),successfulId),options).toBeUndefined();
    const saved=await readEntity(ownerClient,successfulId);
    assert.equal(saved.version,2);assert.equal(saved.payload.content.markdown,successfulDraft);
    assert.equal((await readEntity(ownerClient,successfulId)).version,2);
    await expect(page.getByText("Draft synced — refresh offline copy",{exact:true})).toBeVisible(options);
    assert.equal(trace.filter(entry=>entry.payload.entity_id===successfulId).length,1);
    await page.screenshot({path:join(evidence,"offline-markdown-synced.png"),animations:"disabled"});

    stage="refresh downloaded historical snapshot before denied draft";
    await navigateStyled(page,boardUrl);
    const refreshed=page.waitForResponse(response=>response.url().includes("/patchboard-private/api/canvas?board_id="+board)&&response.request().method()==="GET");
    await page.getByRole("button",{name:"Refresh offline copy",exact:true}).click();
    assert.equal((await refreshed).status(),200);
    await expect(page.getByRole("button",{name:"Refresh offline copy",exact:true})).toBeEnabled(options);
    await expect(page.getByText("Available offline",{exact:true})).toBeVisible(options);
    await navigateStyled(page,origin+"/offline");

    stage="save denied draft offline, then owner downgrades editor";
    disconnected=true;await setOffline(page,true);
    page=await restartEditor(true);editor.page=page;attachTrace(page);
    await openOfflineBoard(page);
    const deniedArticle=await articleFor(page,deniedId,deniedTitle,deniedBody);
    await saveDraft(deniedArticle,deniedDraft);
    rows=await readJournal(page);assert.equal(rows.length,1);deniedRow=rows[0];
    assert.equal(deniedRow.entityId,deniedId);assert.equal(deniedRow.expectedVersion,1);
    assert.equal(deniedRow.patch.content_markdown,deniedDraft);assert.equal(deniedRow.state,"pending");
    page=await restartEditor(true);editor.page=page;attachTrace(page);
    await openOfflineBoard(page);
    await articleFor(page,deniedId,deniedTitle,deniedDraft);
    assert.deepEqual(await readJournal(page),[deniedRow]);
    assert.deepEqual(await readEntity(ownerClient,deniedId),deniedBaseline);
    await downgradeEditor();
    assert.deepEqual(await readEntity(ownerClient,deniedId),deniedBaseline);

    stage="viewer reconnect retains exact denied draft without submitting a patch";
    reconnectTrace.length=0;
    reconnectTrace.push({kind:"before",rows:await readJournal(page)});
    if(process.env.DIM0_QA_RECONNECT_TRANSIENT==="1"){
      let injected=false;
      await page.route("**/patchboard-private/api/me",async route=>{
        if(!injected){injected=true;reconnectTrace.push({kind:"injected-me-transport-failure"});await route.abort("failed");return;}
        await route.continue();
      });
    }
    disconnected=false;await setOffline(page,false);
    await expect.poll(()=>role(page),options).toBe("viewer");
    await expect.poll(()=>trace.filter(entry=>entry.payload.entity_id===deniedId&&entry.status!==undefined),options).toHaveLength(0);
    await expect.poll(async()=>{
      const rows=await readJournal(page);
      const state=await page.evaluate(()=>({online:navigator.onLine,binding:localStorage.getItem("sashai:offline-board-identity"),text:document.querySelector("main")?.innerText.slice(0,1600)}));
      if(reconnectTrace.length<200)reconnectTrace.push({kind:"poll",rows,...state});
      return journalRow(rows,deniedId)?.state;
    },options).toBe("conflict");
    if(process.env.DIM0_QA_RECONNECT_TRANSIENT==="1")assert.equal(reconnectTrace.filter(item=>item.kind==="injected-me-transport-failure").length,1);
    await navigateStyled(page,origin+"/offline/"+board);
    const recovered=await articleFor(page,deniedId,deniedTitle,deniedDraft);
    await expect(recovered).toBeVisible(options);
    await expect(recovered.getByText(deniedDraft,{exact:true})).toBeVisible(options);
    await expect(recovered.getByText("Draft needs attention",{exact:true})).toBeVisible(options);
    await expect(recovered.getByRole("button",{name:"Edit offline Markdown",exact:true})).toHaveCount(0);
    await expect(recovered.getByRole("textbox",{name:"Offline Markdown draft",exact:true})).toHaveCount(0);
    conflictRow=journalRow(await readJournal(page),deniedId);
    assert.ok(conflictRow);assert.equal(conflictRow.requestId,deniedRow.requestId);assert.equal(conflictRow.expectedVersion,deniedRow.expectedVersion);
    assert.deepEqual(conflictRow.patch,deniedRow.patch);assert.equal(conflictRow.state,"conflict");
    assert.deepEqual(await readEntity(ownerClient,deniedId),deniedBaseline);
    assert.equal(trace.filter(entry=>entry.payload.entity_id===deniedId).length,0);
    await page.screenshot({path:join(evidence,"offline-markdown-denied-recovered.png"),animations:"disabled"});

    assert.deepEqual(offlineWrites,[]);
    const result={boardId:board,successfulId,deniedId,successVersionBefore:1,successVersionAfter:saved.version,
      successRequestId:successRow.requestId,successPatchCount:trace.filter(entry=>entry.payload.entity_id===successfulId).length,
      deniedRequestId:conflictRow.requestId,deniedState:conflictRow.state,deniedVersion:deniedBaseline.version,
      viewerNoEditControl:true,offlineRestart:true,noPrivateWritesOffline:true,noWritesOpeningNote:true,successDraftExact:true,deniedDraftRecoverable:true};
    await save("offline-markdown-edit-result",result);
    console.log("OFFLINE_MARKDOWN_EDIT_PASS",JSON.stringify(result));
    return result;
  }catch(cause){error=cause;throw cause;}
  finally{
    for(const client of clients)await client.close().catch(()=>{});
    for(const target of [editor.page,viewer.page]){
      await target.context().setOffline(false).catch(()=>{});
      const cdp=target===editor.page?editor.offlineCdp:networkSessions.get(target);
      if(cdp)await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1}).catch(()=>{});
    }
    await save("offline-markdown-edit-trace",{stage,boardId:board,successfulId,deniedId,successfulBaseline,deniedBaseline,successRow,deniedRow,conflictRow,requests:trace,offlineWrites,reconnectTrace,error:error?.message??null});
  }
}
