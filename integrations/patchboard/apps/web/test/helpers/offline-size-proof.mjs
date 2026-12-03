import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

/** Prove offline size drafts replay once or remain recoverable after a version conflict. */
export async function offlineSizeProof({owner,editor,viewer,board,origin,api,authorize,connect,success,save,evidence,restartEditor}){
  const options={timeout:30000},boardUrl=origin+"/boards/"+board;
  const successfulId=randomUUID(),conflictId=randomUUID(),deniedId=randomUUID();
  const successfulTitle="Offline size success note",conflictTitle="Offline size conflict note",deniedTitle="Offline size downgrade note";
  const successfulBody="Original success body",conflictBody="Original conflict body",deniedBody="Original downgrade body";
  const trace=[],offlineWrites=[],unexpectedWrites=[],requests=new Map(),clients=[];
  let disconnected=false,measuring=false;
  let page=editor.page,stage="invite editor and viewer",successfulBaseline,conflictBaseline,successRow,conflictPendingRow,conflictRow,deniedBaseline,deniedPending,deniedRow,error;

  const attachTrace=target=>{
    target.on("request",request=>{
      const url=new URL(request.url());
      if(url.origin!==origin)return;
      if(disconnected&&url.pathname.startsWith("/patchboard-private/api/")&&request.method()!=="GET")offlineWrites.push({path:url.pathname,method:request.method()});
      if(measuring&&request.method()!=="GET"&&url.pathname.startsWith("/patchboard-private/api/canvas/")&&url.pathname!=="/patchboard-private/api/canvas/format"&&url.pathname!=="/patchboard-private/api/canvas/presence")unexpectedWrites.push({path:url.pathname,method:request.method()});
      if(request.method()!=="POST"||url.pathname!=="/patchboard-private/api/canvas/format")return;
      let payload;try{payload=request.postDataJSON()}catch{return;}
      if(![successfulId,conflictId,deniedId].includes(payload.entity_id))return;
      const entry={path:url.pathname,payload:structuredClone(payload),at:new Date().toISOString()};
      requests.set(request,entry);trace.push(entry);
    });
    target.on("response",response=>{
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
  },{boardId:board,accountId:editor.identity.accountId,ids:[successfulId,conflictId,deniedId]});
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
  const assertSizeDraft=async(article,x,y)=>{
    const position=`${String(x)}, ${String(y)}`;
    await expect(article.getByRole("button",{name:"Resize offline note",exact:true})).toBeVisible(options);
    await article.getByRole("button",{name:"Resize offline note",exact:true}).click();
    const inputX=article.getByRole("spinbutton",{name:"Offline width",exact:true});
    const inputY=article.getByRole("spinbutton",{name:"Offline height",exact:true});
    await expect(inputX).toBeVisible(options);await expect(inputY).toBeVisible(options);
    await inputX.fill(String(x));await inputY.fill(String(y));
    await article.getByRole("button",{name:"Save offline size",exact:true}).click();
    await expect(article.getByText("Draft size: "+position,{exact:true})).toBeVisible(options);
    await expect(article.getByText("Pending sync",{exact:true})).toBeVisible(options);
    await expect(article.getByRole("spinbutton",{name:"Offline width",exact:true})).toHaveCount(0,options);
    await expect(article.getByRole("spinbutton",{name:"Offline height",exact:true})).toHaveCount(0,options);
  };
  const invite=async(person,inviteRole)=>{
    const invitation=await api(owner.page,"invite",{board_id:board,role:inviteRole});
    assert.equal(invitation.status,201);
    const token=new URL(invitation.body.invite_url).searchParams.get("invite");assert.ok(token);
    assert.equal((await api(person.page,"join",{board_id:board,token})).status,200);
    assert.equal(await role(person.page),inviteRole==="editor"?"member":"viewer");
  };
  const networkSessions=new WeakMap();
  const setOffline=async(target,offline)=>{
    let cdp=target===editor.page?editor.offlineCdp:networkSessions.get(target);
    if(!cdp){
      cdp=await target.context().newCDPSession(target);
      await cdp.send("Network.enable");networkSessions.set(target,cdp);
      if(target===editor.page)editor.offlineCdp=cdp;
    }
    await target.context().setOffline(offline);
    await cdp.send("Network.emulateNetworkConditions",{offline,latency:0,downloadThroughput:offline?0:-1,uploadThroughput:offline?0:-1});
    await expect.poll(()=>target.evaluate(()=>navigator.onLine),options).toBe(!offline);
  };
  const positionOf=entity=>entity.payload.properties.nodePosition.position;
  const sizeOf=entity=>entity.payload.properties.nodeSize.size;
  const assertBodyAndSize=(actual,baseline,size)=>{
    assert.equal(actual.version,baseline.version+1);
    assert.equal(actual.payload.content.markdown,baseline.payload.content.markdown);
    assert.deepEqual(sizeOf(actual),size);assert.deepEqual(positionOf(actual),positionOf(baseline));
    const strip=(entity)=>{
      const copy=structuredClone(entity);delete copy.version;delete copy.updatedBy;delete copy.payload.version;
      delete copy.payload.properties.nodeSize.size;return copy;
    };
    assert.deepEqual(strip(actual),strip(baseline),"Formatting must preserve every non-size payload field");
  };
  const assertNoOtherPrivateMutations=()=>assert.deepEqual(unexpectedWrites,[]);

  try{
    assert.notEqual(owner.identity.accountId,editor.identity.accountId,"Owner and editor must have independent accounts");
    await invite(editor,"editor");await invite(viewer,"viewer");
    const ownerClient=await connect(await authorize(owner,board,"board:read board:write","Offline size fixture owner"));clients.push(ownerClient);
    const editorClient=await connect(await authorize(editor,board,"board:read board:write","Offline size fixture editor"));clients.push(editorClient);

    stage="owner creates three independent ordinary Markdown fixtures";
    await call(ownerClient,"write_note",{id:successfulId,title:successfulTitle,markdown:successfulBody,note_type:"rectangle",x:40,y:40});
    await call(ownerClient,"write_note",{id:conflictId,title:conflictTitle,markdown:conflictBody,note_type:"rectangle",x:280,y:40});
    await call(ownerClient,"write_note",{id:deniedId,title:deniedTitle,markdown:deniedBody,note_type:"rectangle",x:520,y:40});
    successfulBaseline=await readEntity(ownerClient,successfulId);conflictBaseline=await readEntity(ownerClient,conflictId);deniedBaseline=await readEntity(ownerClient,deniedId);
    assert.equal(deniedBaseline.version,1);assert.equal(deniedBaseline.payload.content.markdown,deniedBody);
    for(const [entity,title,body,position] of [[successfulBaseline,successfulTitle,successfulBody,{x:40,y:40}],[conflictBaseline,conflictTitle,conflictBody,{x:280,y:40}]]){
      assert.equal(entity.version,1);assert.equal(entity.payload.label.markdown,title);assert.equal(entity.payload.content.markdown,body);
      assert.equal(entity.payload.style.type,"rectangle");assert.deepEqual(positionOf(entity),position);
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

    stage="viewer cold offline cannot resize or write";
    await setOffline(viewer.page,true);await openOfflineBoard(viewer.page);
    const viewerArticle=await articleFor(viewer.page,successfulId,successfulTitle,successfulBody);
    await expect(viewerArticle.getByRole("button",{name:"Resize offline note",exact:true})).toHaveCount(0);
    await expect(viewerArticle.getByRole("spinbutton",{name:"Offline width",exact:true})).toHaveCount(0);
    await expect(viewerArticle.getByRole("spinbutton",{name:"Offline height",exact:true})).toHaveCount(0);
    await expect(viewer.page.locator("[contenteditable=true]")).toHaveCount(0);
    await expect.poll(()=>trace.length,options).toBe(0);
    await setOffline(viewer.page,false);

    stage="editor cold offline saves explicit size";
    measuring=true;
    disconnected=true;await setOffline(page,true);
    page=await restartEditor(true);editor.page=page;attachTrace(page);
    await openOfflineBoard(page);
    let rows=await readJournal(page);assert.deepEqual(rows,[]);
    const successArticle=await articleFor(page,successfulId,successfulTitle,successfulBody);
    await expect(successArticle.getByText("Downloaded size: "+sizeOf(successfulBaseline).width+", "+sizeOf(successfulBaseline).height,{exact:true})).toBeVisible(options);
    assert.deepEqual(await readJournal(page),[],"Opening a note must not journal a size draft");
    await assertSizeDraft(successArticle,480,240);
    rows=await readJournal(page);assert.equal(rows.length,1);successRow=journalRow(rows,successfulId);
    assert.equal(successRow.expectedVersion,1);assert.deepEqual(successRow.patch,{size:{width:480,height:240}});
    assert.equal(successRow.state,"pending");assert.equal(typeof successRow.requestId,"string");assert.ok(successRow.requestId.length>0);
    await expect.poll(()=>trace.length,options).toBe(0);
    assert.equal((await readEntity(ownerClient,successfulId)).payload.content.markdown,successfulBody);
    assert.deepEqual(positionOf(await readEntity(ownerClient,successfulId)),{x:40,y:40});
    await expect(successArticle.getByText(successfulBody,{exact:true})).toBeVisible(options);
    await page.screenshot({path:join(evidence,"offline-size-pending.png"),animations:"disabled"});

    stage="offline restart restores immutable pending size and body";
    page=await restartEditor(true);editor.page=page;attachTrace(page);await openOfflineBoard(page);
    const restoredArticle=await articleFor(page,successfulId,successfulTitle,successfulBody);
    rows=await readJournal(page);assert.deepEqual(rows,[successRow]);
    await expect(restoredArticle.getByText("Draft size: 480, 240",{exact:true})).toBeVisible(options);
    await expect(restoredArticle.getByText("Pending sync",{exact:true})).toBeVisible(options);
    await expect(restoredArticle.getByText(successfulBody,{exact:true})).toBeVisible(options);
    await expect(restoredArticle.getByText("Downloaded size: "+sizeOf(successfulBaseline).width+", "+sizeOf(successfulBaseline).height,{exact:true})).toBeVisible(options);
    assert.deepEqual(trace,[]);
    await page.screenshot({path:join(evidence,"offline-size-restored.png"),animations:"disabled"});

    stage="reconnect and replay one format request";
    disconnected=false;await setOffline(page,false);
    await expect.poll(()=>trace.filter(entry=>entry.payload.entity_id===successfulId&&entry.status!==undefined),options).toHaveLength(1);
    const applied=trace.find(entry=>entry.payload.entity_id===successfulId&&entry.status!==undefined);
    assert.equal(applied.status,200);
    assert.deepEqual(applied.payload,{board_id:board,entity_id:successfulId,expected_version:1,request_id:successRow.requestId,patch:{size:{width:480,height:240}}});
    await expect.poll(async()=>journalRow(await readJournal(page),successfulId),options).toBeUndefined();
    const saved=await readEntity(ownerClient,successfulId);
    assertBodyAndSize(saved,successfulBaseline,{width:480,height:240});
    assert.equal(saved.updatedBy,editor.identity.accountId,"Independent Owner MCP identifies the authenticated editor");
    assert.equal(trace.filter(entry=>entry.payload.entity_id===successfulId).length,1);assertNoOtherPrivateMutations();
    await page.screenshot({path:join(evidence,"offline-size-synced.png"),animations:"disabled"});

    stage="refresh downloaded historical snapshot before conflict resize";
    await navigateStyled(page,boardUrl);
    const refreshed=page.waitForResponse(response=>response.url().includes("/patchboard-private/api/canvas?board_id="+board)&&response.request().method()==="GET");
    await page.getByRole("button",{name:"Refresh offline copy",exact:true}).click();assert.equal((await refreshed).status(),200);
    await expect(page.getByRole("button",{name:"Refresh offline copy",exact:true})).toBeEnabled(options);
    await expect(page.getByText("Available offline",{exact:true})).toBeVisible(options);
    await navigateStyled(page,origin+"/offline");

    stage="save conflicting size offline, owner changes canonical size";
    disconnected=true;await setOffline(page,true);
    page=await restartEditor(true);editor.page=page;attachTrace(page);await openOfflineBoard(page);
    const conflictArticle=await articleFor(page,conflictId,conflictTitle,conflictBody);
    await expect(conflictArticle.getByText("Downloaded size: "+sizeOf(conflictBaseline).width+", "+sizeOf(conflictBaseline).height,{exact:true})).toBeVisible(options);
    await assertSizeDraft(conflictArticle,520,260);
    rows=await readJournal(page);assert.equal(rows.length,1);conflictPendingRow=rows[0];
    assert.equal(conflictPendingRow.entityId,conflictId);assert.equal(conflictPendingRow.expectedVersion,1);
    assert.deepEqual(conflictPendingRow.patch,{size:{width:520,height:260}});assert.equal(conflictPendingRow.state,"pending");
    page=await restartEditor(true);editor.page=page;attachTrace(page);await openOfflineBoard(page);
    const pendingArticle=await articleFor(page,conflictId,conflictTitle,conflictBody);
    assert.deepEqual(await readJournal(page),[conflictPendingRow]);
    await expect(pendingArticle.getByText("Draft size: 520, 260",{exact:true})).toBeVisible(options);
    assert.equal(trace.filter(entry=>entry.payload.entity_id===conflictId).length,0);
    const remoteBefore=await readEntity(ownerClient,conflictId);assert.deepEqual(remoteBefore,conflictBaseline);
    const ownerFormat={expected_version:1,request_id:randomUUID(),patch:{size:{width:600,height:300}}};
    await call(ownerClient,"format_canvas_entity",{entity_id:conflictId,...ownerFormat});
    const remote=await readEntity(ownerClient,conflictId);
    assertBodyAndSize(remote,conflictBaseline,{width:600,height:300});
    assert.equal(remote.updatedBy,owner.identity.accountId);

    stage="reconnect marks immutable conflicting size for attention";
    disconnected=false;await setOffline(page,false);
    await expect.poll(()=>trace.filter(entry=>entry.payload.entity_id===conflictId&&entry.status!==undefined),options).toHaveLength(1);
    const rejected=trace.find(entry=>entry.payload.entity_id===conflictId&&entry.status!==undefined);
    assert.equal(rejected.status,409);
    assert.deepEqual(rejected.payload,{board_id:board,entity_id:conflictId,expected_version:1,request_id:conflictPendingRow.requestId,patch:{size:{width:520,height:260}}});
    await expect.poll(async()=>journalRow(await readJournal(page),conflictId)?.state,options).toBe("conflict");
    await navigateStyled(page,origin+"/offline/"+board);
    const recovered=await articleFor(page,conflictId,conflictTitle,conflictBody);
    await expect(recovered.getByText("Draft needs attention",{exact:true})).toBeVisible(options);
    await expect(recovered.getByText("Draft size: 520, 260",{exact:true})).toBeVisible(options);
    await expect(recovered.getByText("Downloaded size: "+sizeOf(conflictBaseline).width+", "+sizeOf(conflictBaseline).height,{exact:true})).toBeVisible(options);
    await expect(recovered.getByText(conflictBody,{exact:true})).toBeVisible(options);
    conflictRow=journalRow(await readJournal(page),conflictId);
    assert.ok(conflictRow);assert.equal(conflictRow.requestId,conflictPendingRow.requestId);
    assert.equal(conflictRow.expectedVersion,conflictPendingRow.expectedVersion);assert.deepEqual(conflictRow.patch,conflictPendingRow.patch);
    assert.equal(conflictRow.state,"conflict");
    const remoteAfter=await readEntity(ownerClient,conflictId);assert.deepEqual(remoteAfter,remote);
    assert.equal(remoteAfter.version,2);assert.equal(remoteAfter.payload.content.markdown,conflictBody);
    assert.deepEqual(sizeOf(remoteAfter),{width:600,height:300});
    const conflictCount=trace.filter(entry=>entry.payload.entity_id===conflictId).length;
    assert.equal(conflictCount,1);assertNoOtherPrivateMutations();
    await page.screenshot({path:join(evidence,"offline-size-conflict.png"),animations:"disabled"});
    await navigateStyled(page,origin+"/offline/"+board);
    const reloaded=await articleFor(page,conflictId,conflictTitle,conflictBody);
    await expect(reloaded.getByText("Draft needs attention",{exact:true})).toBeVisible(options);
    await expect(reloaded.getByText("Draft size: 520, 260",{exact:true})).toBeVisible(options);
    assert.deepEqual(await readJournal(page),[conflictRow]);
    assert.equal(trace.filter(entry=>entry.payload.entity_id===conflictId).length,1,"Conflict reload must not rebase or retry");
    assert.deepEqual(await readEntity(ownerClient,conflictId),remote);
    await page.screenshot({path:join(evidence,"offline-size-conflict-reloaded.png"),animations:"disabled"});

    stage="refresh downloaded copy and save a new size before downgrade";
    await navigateStyled(page,boardUrl);
    const refreshDenied=page.waitForResponse(response=>response.url().includes("/patchboard-private/api/canvas?board_id="+board)&&response.request().method()==="GET");
    await page.getByRole("button",{name:"Refresh offline copy",exact:true}).click();assert.equal((await refreshDenied).status(),200);
    await expect(page.getByRole("button",{name:"Refresh offline copy",exact:true})).toBeEnabled(options);
    await navigateStyled(page,origin+"/offline");
    disconnected=true;await setOffline(page,true);
    page=await restartEditor(true);editor.page=page;attachTrace(page);await openOfflineBoard(page);
    const deniedArticle=await articleFor(page,deniedId,deniedTitle,deniedBody);
    await assertSizeDraft(deniedArticle,560,280);
    deniedPending=journalRow(await readJournal(page),deniedId);
    assert.ok(deniedPending);assert.equal(deniedPending.state,"pending");assert.equal(deniedPending.expectedVersion,deniedBaseline.version);
    assert.deepEqual(deniedPending.patch,{size:{width:560,height:280}});
    assert.deepEqual(await readEntity(ownerClient,deniedId),deniedBaseline);
    const members=await api(owner.page,"members?board_id="+board);assert.equal(members.status,200);
    const member=members.body.members.find(row=>row.id===editor.identity.accountId);assert.ok(member);assert.equal(member.role,"editor");assert.ok(Number.isInteger(member.role_version));
    const changed=await api(owner.page,"members/role",{board_id:board,user_id:member.id,role:"viewer",expected_version:member.role_version,request_id:randomUUID()});
    assert.equal(changed.status,200);assert.equal(changed.body.assigned_role,"viewer");
    page=await restartEditor(true);editor.page=page;attachTrace(page);await openOfflineBoard(page);
    const deniedRestored=await articleFor(page,deniedId,deniedTitle,deniedBody);
    await expect(deniedRestored.getByText("Draft size: 560, 280",{exact:true})).toBeVisible(options);
    assert.deepEqual(journalRow(await readJournal(page),deniedId),deniedPending);
    assert.equal(trace.filter(entry=>entry.payload.entity_id===deniedId).length,0);
    stage="downgraded Viewer reconnect retains size with zero format requests";
    disconnected=false;await setOffline(page,false);
    await expect.poll(()=>role(page),options).toBe("viewer");
    await expect.poll(async()=>journalRow(await readJournal(page),deniedId)?.state,options).toBe("conflict");
    await navigateStyled(page,origin+"/offline/"+board);
    const deniedRecovered=await articleFor(page,deniedId,deniedTitle,deniedBody);
    await expect(deniedRecovered.getByText("Draft needs attention",{exact:true})).toBeVisible(options);
    await expect(deniedRecovered.getByText("Draft size: 560, 280",{exact:true})).toBeVisible(options);
    await expect(deniedRecovered.getByRole("button",{name:"Resize offline note",exact:true})).toHaveCount(0,options);
    deniedRow=journalRow(await readJournal(page),deniedId);assert.ok(deniedRow);
    assert.equal(deniedRow.requestId,deniedPending.requestId);assert.equal(deniedRow.expectedVersion,deniedPending.expectedVersion);assert.deepEqual(deniedRow.patch,deniedPending.patch);
    await navigateStyled(page,origin+"/offline/"+board);
    const deniedReloaded=await articleFor(page,deniedId,deniedTitle,deniedBody);
    await expect(deniedReloaded.getByText("Draft size: 560, 280",{exact:true})).toBeVisible(options);
    assert.deepEqual(journalRow(await readJournal(page),deniedId),deniedRow);
    assert.equal(trace.filter(entry=>entry.payload.entity_id===deniedId).length,0);
    assert.deepEqual(await readEntity(ownerClient,deniedId),deniedBaseline);
    await page.screenshot({path:join(evidence,"offline-size-downgrade-recovered.png"),animations:"disabled"});
    await save("offline-size-downgrade-result",{passed:true,deniedId,requestId:deniedRow.requestId,state:deniedRow.state,formatWrites:0,version:deniedBaseline.version,canonicalSize:sizeOf(deniedBaseline),draftSize:deniedRow.patch.size});
    assert.deepEqual(offlineWrites,[]);assertNoOtherPrivateMutations();
    const result={boardId:board,successfulId,conflictId,successVersionBefore:1,successVersionAfter:saved.version,
      successRequestId:successRow.requestId,successFormatCount:trace.filter(entry=>entry.payload.entity_id===successfulId).length,
      conflictRequestId:conflictRow.requestId,conflictState:conflictRow.state,remoteConflictVersion:remote.version,
      viewerNoResizeControl:true,offlineRestart:true,noPrivateWritesOffline:true,noWritesOpeningNote:true,
      successSizePreservedBodyAndPosition:true,conflictingSizeRecoverable:true,noRebaseOrRetry:true,downgradedViewerZeroFormatWrites:true,deniedDraftRecoverable:true};
    await save("offline-size-result",result);
    console.log("OFFLINE_SIZE_PASS",JSON.stringify(result));
    return result;
  }catch(cause){error=cause;throw cause;}
  finally{
    for(const client of clients)await client.close().catch(()=>{});
    for(const target of [editor.page,viewer.page]){
      await target.context().setOffline(false).catch(()=>{});
      const cdp=target===editor.page?editor.offlineCdp:networkSessions.get(target);
      if(cdp)await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1}).catch(()=>{});
    }
    await save("offline-size-trace",{stage,boardId:board,successfulId,conflictId,successfulBaseline,conflictBaseline,successRow,conflictPendingRow,conflictRow,deniedId,deniedBaseline,deniedPending,deniedRow,requests:trace,offlineWrites,unexpectedWrites,error:error?.message??null});
  }
}
