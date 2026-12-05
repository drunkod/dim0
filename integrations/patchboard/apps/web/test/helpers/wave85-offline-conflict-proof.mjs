import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

// Real offline download, IndexedDB, receipt API and fresh persistent Helium
// profiles. A same-account observer reads only this disposable board.
export async function offlineConflictResolutionProof({owner,browser,board,origin,api,save,evidence,restartOwner}){
  const options={timeout:30000},boardUrl=origin+"/boards/"+board;
  const [successfulId,conflictId]=[randomUUID(),randomUUID()].sort();
  const successfulTitle="Wave85 offline title original",conflictTitle="Wave85 stale title original";
  const successfulBody="Wave85 original body stays",conflictBody="Wave85 concurrent body stays";
  const renamed="Wave85 saved offline title",localConflict="Wave85 recoverable local title",remoteTitle="Wave85 newer canonical title";
  const renamedBody="Wave85 saved offline body",localConflictBody="Wave85 recoverable local body",remoteBody="Wave85 newer canonical body";
  const path="/patchboard-private/api/canvas/patch",endpoint="**"+path;
  let page=owner.page,observer,disconnected=false,measuring=false,stage="seed disposable notes",routeError;
  const trace=[],offlineWrites=[],unexpectedWrites=[];
  const attach=target=>{
    target.on("request",request=>{
      const url=new URL(request.url());
      if(url.origin!==origin||request.method()!=="POST")return;
      if(disconnected&&url.pathname.startsWith("/patchboard-private/api/"))offlineWrites.push(url.pathname);
      if(!measuring)return;
      if(url.pathname===path){trace.push({input:request.postDataJSON(),account:request.headers()["x-expected-account-id"]})}
      else if(url.pathname.startsWith("/patchboard-private/api/canvas")&&url.pathname!=="/patchboard-private/api/canvas/presence")unexpectedWrites.push(url.pathname);
    });
  };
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
  },{boardId:board,accountId:owner.identity.accountId,ids:[successfulId,conflictId]});
  const openOfflineBoard=async target=>{
    await target.goto(origin+"/offline",{waitUntil:"domcontentloaded"});
    await expect.poll(()=>target.evaluate(()=>navigator.onLine),options).toBe(false);
    assert.equal(await target.evaluate(async()=>{try{await fetch("/patchboard-private/api/me",{cache:"no-store"});return false}catch{return true}}),true);
    await expect(target.getByRole("link",{name:/Wave85 conflict resolution rehearsal/})).toBeVisible(options);
    await target.getByRole("link",{name:/Wave85 conflict resolution rehearsal/}).click();
    await expect(target).toHaveURL(origin+"/offline/"+board,options);
  };
  const articleFor=async(target,id,title,body)=>{
    const article=target.locator('article[data-entity-id="'+id+'"]');
    await expect(article).toBeVisible(options);
    await article.getByRole("button",{name:"Open note "+title,exact:true}).click();
    await expect(article.getByText(body,{exact:true})).toBeVisible(options);
    return article;
  };
  const networkSessions=new WeakMap();
  const setOffline=async(target,offline)=>{
    let cdp=target===owner.page?owner.offlineCdp:networkSessions.get(target);
    if(!cdp){
      cdp=await target.context().newCDPSession(target);
      await cdp.send("Network.enable");networkSessions.set(target,cdp);
      if(target===owner.page)owner.offlineCdp=cdp;

    }
    await target.context().setOffline(offline);
    await cdp.send("Network.emulateNetworkConditions",{offline,latency:0,downloadThroughput:offline?0:-1,uploadThroughput:offline?0:-1});
    await expect.poll(()=>target.evaluate(()=>navigator.onLine),options).toBe(!offline);
  };
  const read=async(target,id)=>{
    const result=await api(target,"canvas?board_id="+board);assert.equal(result.status,200);
    const row=result.body.entities.find(item=>item.id===id);assert.ok(row);return row;
  };
  const expected=(row,title,body)=>({...row,version:row.version+1,updatedBy:owner.identity.accountId,payload:{...row.payload,version:row.version+1,label:{...row.payload.label,markdown:title},content:{...row.payload.content,markdown:body}}});
  const saveRename=async(article,title,body)=>{
    await article.getByRole("button",{name:"Edit title and body",exact:true}).click();
    await article.getByRole("textbox",{name:"Rename",exact:true}).fill(title);
    await article.getByRole("textbox",{name:"Offline Markdown draft",exact:true}).fill(body);
    await article.getByRole("button",{name:"Save offline draft",exact:true}).click();
    await expect(article.getByText(title,{exact:true})).toBeVisible(options);
    await expect(article.getByText(body,{exact:true})).toBeVisible(options);
    await expect(article.getByText("Pending sync",{exact:true})).toBeVisible(options);
    await expect(article.getByRole("textbox",{name:"Rename",exact:true})).toHaveCount(0);
    await expect(article.getByRole("textbox",{name:"Offline Markdown draft",exact:true})).toHaveCount(0);
  };
  try{
    await navigateStyled(page,boardUrl);
    for(const [id,title,body,x] of [[successfulId,successfulTitle,successfulBody,40],[conflictId,conflictTitle,conflictBody,400]]){
      const response=await api(page,"canvas/create",{board_id:board,kind:"node",payload:{id,graphUid:board,type:"note",version:1,label:{markdown:title},content:{markdown:body},style:{type:"rectangle"},properties:{nodePosition:{type:"position",position:{x,y:40}},nodeSize:{type:"size",size:{width:320,height:180}}}}});
      assert.equal(response.status,201,JSON.stringify(response));
    }
    const original=await read(page,successfulId),conflictOriginal=await read(page,conflictId);
    assert.equal(original.version,1);assert.equal(conflictOriginal.version,1);
    // Duplicate only this disposable same-owner session into a separate
    // ephemeral context; no invitations, new memberships or OAuth grants.
    observer=await browser.newContext({ignoreHTTPSErrors:true,serviceWorkers:"block"});
    await observer.addCookies(await owner.context.cookies(origin));
    const online=await observer.newPage();await online.goto(boardUrl);
    assert.equal((await api(online,"me")).body.accountId,owner.identity.accountId);
    await page.getByRole("button",{name:"Download for offline use",exact:true}).click();
    await expect(page.getByText("Available offline",{exact:true})).toBeVisible(options);
    await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller),options).toBe(true);
    await navigateStyled(page,origin+"/offline");
    await expect(page.getByRole("link",{name:"Wave85 conflict resolution rehearsal",exact:true})).toBeVisible(options);
    stage="save and cancel title drafts offline";
    measuring=true;disconnected=true;attach(page);
    await setOffline(page,true);await openOfflineBoard(page);
    const article=await articleFor(page,successfulId,successfulTitle,successfulBody);
    assert.deepEqual(await readJournal(page),[]);
    await article.getByRole("button",{name:"Edit title and body",exact:true}).click();
    await expect(article.getByRole("textbox",{name:"Rename",exact:true})).toHaveValue(successfulTitle);
    await expect(article.getByRole("textbox",{name:"Offline Markdown draft",exact:true})).toHaveValue(successfulBody);
    await expect(article.getByRole("button",{name:"Save offline draft",exact:true})).toBeDisabled();
    await article.getByRole("textbox",{name:"Rename",exact:true}).fill("Cancelled Wave85 draft");
    await article.getByRole("textbox",{name:"Offline Markdown draft",exact:true}).fill("Cancelled Wave85 body");
    await article.getByRole("button",{name:"Cancel",exact:true}).click();
    assert.deepEqual(await readJournal(page),[]);
    await saveRename(article,renamed,renamedBody);
    const other=await articleFor(page,conflictId,conflictTitle,conflictBody);
    await saveRename(other,localConflict,localConflictBody);
    const rows=await readJournal(page);assert.equal(rows.length,2);
    const successRow=rows.find(row=>row.entityId===successfulId),conflictRow=rows.find(row=>row.entityId===conflictId);
    for(const [row,title,body] of [[successRow,renamed,renamedBody],[conflictRow,localConflict,localConflictBody]]){
      assert.equal(row.accountId,owner.identity.accountId);assert.equal(row.subjectId,owner.identity.id);
      assert.equal(row.boardId,board);assert.equal(row.expectedVersion,1);assert.equal(row.state,"pending");assert.ok(row.requestId);
      assert.deepEqual(row.patch,{label_markdown:title,content_markdown:body});
    }
    assert.deepEqual(await read(online,successfulId),original);
    assert.deepEqual(await read(online,conflictId),conflictOriginal);
    await page.screenshot({path:join(evidence,"wave85-offline-conflict-pending.png")});
    stage="cold offline restart";
    page=await restartOwner(true);attach(page);await openOfflineBoard(page);
    assert.deepEqual(await readJournal(page),rows);
    for(const [noteId,title,body,draftTitle,draftBody] of [[successfulId,successfulTitle,successfulBody,renamed,renamedBody],[conflictId,conflictTitle,conflictBody,localConflict,localConflictBody]]){
      const collapsed=page.locator('article[data-entity-id="'+noteId+'"]');
      await expect(collapsed.getByText(draftTitle,{exact:true})).toBeVisible(options);
      await expect(collapsed.getByText(draftBody,{exact:true})).toBeVisible(options);
      const expanded=await articleFor(page,noteId,title,body);
      await expect(expanded.getByText(draftTitle,{exact:true})).toBeVisible(options);
      await expect(expanded.getByText(draftBody,{exact:true})).toBeVisible(options);
    }
    assert.deepEqual(trace,[]);assert.deepEqual(offlineWrites,[]);
    stage="create two canonical conflicts before reconnect";
    const remoteApplyTitle="Wave85 canonical apply title",remoteApplyBody="Wave85 canonical apply body";
    for(const [id,title,body] of [[successfulId,remoteApplyTitle,remoteApplyBody],[conflictId,remoteTitle,remoteBody]]){
      const remote=await api(online,"canvas/patch",{board_id:board,entity_id:id,expected_version:1,request_id:randomUUID(),field_patch:{label_markdown:title,content_markdown:body}});
      assert.equal(remote.status,200);
    }
    const beforeApply=await read(online,successfulId),conflictCanonical=await read(online,conflictId);
    assert.deepEqual(beforeApply,expected(original,remoteApplyTitle,remoteApplyBody));
    assert.deepEqual(conflictCanonical,expected(conflictOriginal,remoteTitle,remoteBody));
    disconnected=false;await setOffline(page,false);
    await expect.poll(async()=>{try{return (await api(page,"me")).body.accountId===owner.identity.accountId}catch{return false}},options).toBe(true);
    const oldConflicts=rows.map(row=>({...row,state:"conflict"}));
    await expect.poll(()=>readJournal(page),options).toEqual(oldConflicts);
    const reviewPanel=id=>page.locator('article[data-conflict-entity-id="'+id+'"]');
    const review=async(id,draftTitle,draftBody,currentTitle,currentBody)=>{
      const panel=reviewPanel(id);
      await panel.getByRole("button",{name:"Review conflict",exact:true}).click();
      const region=panel.getByRole("region",{name:"Review conflict",exact:true});
      await expect(region.getByRole("heading",{name:"Current Jazz version 2",exact:true})).toBeVisible(options);
      for(const value of [draftTitle,draftBody,currentTitle,currentBody])await expect(region.getByText(value,{exact:true})).toBeVisible(options);
      return region;
    };
    assert.equal(trace.length,2);
    for(const row of rows){
      const sent=trace.find(item=>item.input.entity_id===row.entityId);
      assert.deepEqual(sent.input,{board_id:board,entity_id:row.entityId,expected_version:1,request_id:row.requestId,field_patch:row.patch});
      assert.equal(sent.account,owner.identity.accountId);
    }
    stage="review cancel preserves exact old conflicts";
    let panel=await review(successfulId,renamed,renamedBody,remoteApplyTitle,remoteApplyBody);
    await page.screenshot({path:join(evidence,"wave85-offline-conflict-review.png")});
    await panel.getByRole("button",{name:"Cancel",exact:true}).click();
    await expect(panel).toHaveCount(0,options);
    assert.deepEqual(await readJournal(page),oldConflicts);assert.equal(trace.length,2);
    stage="keep canonical values, no mutation";
    panel=await review(conflictId,localConflict,localConflictBody,remoteTitle,remoteBody);
    await panel.getByRole("button",{name:"Keep current",exact:true}).click();
    const oldApply={...successRow,state:"conflict"};
    await expect.poll(()=>readJournal(page),options).toEqual([oldApply]);
    await expect(reviewPanel(conflictId)).toHaveCount(0,options);
    assert.deepEqual(await read(online,conflictId),conflictCanonical);assert.equal(trace.length,2);
    stage="explicit apply with fresh request, lose actual committed acknowledgement";
    panel=await review(successfulId,renamed,renamedBody,remoteApplyTitle,remoteApplyBody);
    let lost,firstInput;
    await page.route(endpoint,async route=>{
      try{
        const input=route.request().postDataJSON();
        assert.equal(input.entity_id,successfulId);assert.equal(input.expected_version,2);
        assert.notEqual(input.request_id,successRow.requestId);assert.deepEqual(input.field_patch,successRow.patch);
        assert.equal(lost,undefined);firstInput=input;
        const response=await route.fetch();assert.equal(response.status(),200);
        lost=await response.json();assert.equal(lost.replayed,false);
        await route.abort("failed");
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    await panel.getByRole("button",{name:"Apply draft",exact:true}).click();
    await expect.poll(()=>!!lost||!!routeError,options).toBe(true);assert.equal(routeError,undefined);
    const pending=await readJournal(page);assert.equal(pending.length,1);
    const replacement=pending[0];
    assert.equal(replacement.entityId,successfulId);assert.equal(replacement.state,"pending");
    assert.equal(replacement.expectedVersion,2);assert.equal(replacement.requestId,firstInput.request_id);
    assert.equal(replacement.reviewedFrom,successRow.requestId);assert.equal(replacement.subjectId,owner.identity.id);
    assert.notEqual(replacement.id,successRow.id);assert.deepEqual(replacement.patch,successRow.patch);
    const committed=await read(online,successfulId);assert.deepEqual(committed,expected(beforeApply,renamed,renamedBody));
    assert.equal(committed.version,3);assert.equal(trace.length,3);
    await page.screenshot({path:join(evidence,"wave85-offline-conflict-pending-replacement.png")});
    stage="cold restart and exact reviewed receipt retry";
    page=await restartOwner(false);attach(page);
    let replay,replayedInput;
    await page.route(endpoint,async route=>{
      try{
        const input=route.request().postDataJSON(),response=await route.fetch();
        assert.equal(input.entity_id,successfulId);assert.equal(response.status(),200);
        replayedInput=input;replay=await response.json();await route.fulfill({response});
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    await navigateStyled(page,origin+"/offline/"+board);
    await expect.poll(()=>!!replay||!!routeError,options).toBe(true);assert.equal(routeError,undefined);
    assert.deepEqual(replayedInput,firstInput);assert.deepEqual(replay,{...lost,replayed:true});
    await expect.poll(()=>readJournal(page),options).toEqual([]);
    await expect(reviewPanel(successfulId)).toHaveCount(0,options);
    assert.deepEqual(await read(online,successfulId),committed);
    assert.deepEqual(await read(online,conflictId),conflictCanonical);
    const applyTrace=trace.filter(row=>row.input.entity_id===successfulId),keepTrace=trace.filter(row=>row.input.entity_id===conflictId);
    assert.equal(applyTrace.length,3);assert.equal(keepTrace.length,1);
    assert.deepEqual(applyTrace.slice(1).map(row=>row.input),[firstInput,firstInput]);
    assert.ok(trace.every(row=>row.account===owner.identity.accountId));
    assert.deepEqual(unexpectedWrites,[]);assert.deepEqual(offlineWrites,[]);
    await page.screenshot({path:join(evidence,"wave85-offline-conflict-resolved.png")});
    await save("wave85-offline-conflict-result",{board,successfulId,conflictId,oldConflicts,replacement,beforeApply,committed,conflictCanonical,
      receipt:replay,firstInput,replayedInput,trace,offlineWrites,unexpectedWrites,cancelPreserved:true,keepCurrentZeroMutation:true,exactReplay:true,
      reviewedVersion:2,versionIncrement:1,profileRestarts:2,sameOwnerObserver:true,externalMcp:false});
  }catch(error){
    await save("wave85-offline-conflict-failure",{stage,trace,offlineWrites,unexpectedWrites,routeError}).catch(()=>{});
    throw error;
  }finally{await observer?.close().catch(()=>{})}
}
