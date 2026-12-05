import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

// Real offline download, IndexedDB, receipt API and fresh persistent Helium
// profiles. A same-account observer reads only this disposable board.
export async function offlineTitleProof({owner,browser,board,origin,api,save,evidence,restartOwner}){
  const options={timeout:30000},boardUrl=origin+"/boards/"+board;
  const [successfulId,conflictId]=[randomUUID(),randomUUID()].sort();
  const successfulTitle="Wave83 offline title original",conflictTitle="Wave83 stale title original";
  const successfulBody="Wave83 original body stays",conflictBody="Wave83 concurrent body stays";
  const renamed="Wave83 saved offline title",localConflict="Wave83 recoverable local title",remoteTitle="Wave83 newer canonical title";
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
  const expected=(row,title)=>({...row,version:row.version+1,updatedBy:owner.identity.accountId,payload:{...row.payload,version:row.version+1,label:{...row.payload.label,markdown:title}}});
  const saveRename=async(article,title)=>{
    await article.getByRole("button",{name:"Rename",exact:true}).click();
    await article.getByRole("textbox",{name:"Rename",exact:true}).fill(title);
    await article.getByRole("button",{name:"Save offline draft",exact:true}).click();
    await expect(article.getByText(title,{exact:true})).toBeVisible(options);
    await expect(article.getByText("Pending sync",{exact:true})).toBeVisible(options);
    await expect(article.getByRole("textbox",{name:"Rename",exact:true})).toHaveCount(0);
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
    await expect(page.getByRole("link",{name:"Persistent catalog rehearsal",exact:true})).toBeVisible(options);
    stage="save and cancel title drafts offline";
    measuring=true;disconnected=true;attach(page);
    await setOffline(page,true);await openOfflineBoard(page);
    const article=await articleFor(page,successfulId,successfulTitle,successfulBody);
    assert.deepEqual(await readJournal(page),[]);
    await article.getByRole("button",{name:"Rename",exact:true}).click();
    await expect(article.getByRole("textbox",{name:"Rename",exact:true})).toHaveValue(successfulTitle);
    await expect(article.getByRole("button",{name:"Save offline draft",exact:true})).toBeDisabled();
    await article.getByRole("textbox",{name:"Rename",exact:true}).fill("Cancelled Wave83 draft");
    await article.getByRole("button",{name:"Cancel",exact:true}).click();
    assert.deepEqual(await readJournal(page),[]);
    await saveRename(article,renamed);
    const other=await articleFor(page,conflictId,conflictTitle,conflictBody);
    await saveRename(other,localConflict);
    const rows=await readJournal(page);assert.equal(rows.length,2);
    const successRow=rows.find(row=>row.entityId===successfulId),conflictRow=rows.find(row=>row.entityId===conflictId);
    for(const [row,title] of [[successRow,renamed],[conflictRow,localConflict]]){
      assert.equal(row.accountId,owner.identity.accountId);assert.equal(row.subjectId,owner.identity.id);
      assert.equal(row.boardId,board);assert.equal(row.expectedVersion,1);assert.equal(row.state,"pending");assert.ok(row.requestId);
      assert.deepEqual(row.patch,{label_markdown:title});
    }
    assert.deepEqual(await read(online,successfulId),original);
    assert.deepEqual(await read(online,conflictId),conflictOriginal);
    await page.screenshot({path:join(evidence,"wave83-offline-title-pending.png")});
    stage="cold offline restart";
    page=await restartOwner(true);attach(page);await openOfflineBoard(page);
    assert.deepEqual(await readJournal(page),rows);
    await articleFor(page,successfulId,successfulTitle,successfulBody);
    await expect(page.locator('article[data-entity-id="'+successfulId+'"]').getByText(renamed,{exact:true})).toBeVisible(options);
    await articleFor(page,conflictId,conflictTitle,conflictBody);
    await expect(page.locator('article[data-entity-id="'+conflictId+'"]').getByText(localConflict,{exact:true})).toBeVisible(options);
    assert.deepEqual(trace,[]);assert.deepEqual(offlineWrites,[]);
    const remote=await api(online,"canvas/patch",{board_id:board,entity_id:conflictId,expected_version:1,request_id:randomUUID(),field_patch:{label_markdown:remoteTitle}});
    assert.equal(remote.status,200);
    const conflictCanonical=await read(online,conflictId);
    assert.deepEqual(conflictCanonical,expected(conflictOriginal,remoteTitle));
    stage="commit successful rename and lose acknowledgement";
    let lost,firstInput;
    await page.route(endpoint,async route=>{
      try{
        const input=route.request().postDataJSON();
        if(input.entity_id!==successfulId){await route.continue();return}
        assert.equal(lost,undefined);firstInput=input;
        const response=await route.fetch();assert.equal(response.status(),200);
        lost=await response.json();assert.equal(lost.replayed,false);
        await route.abort("failed");
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    disconnected=false;await setOffline(page,false);
    // Verify actual same-origin connectivity, not only the navigator flag.
    await expect.poll(async()=>{try{return (await api(page,"me")).body.accountId===owner.identity.accountId}catch{return false}},options).toBe(true);
    await expect.poll(()=>!!lost||!!routeError,options).toBe(true);
    assert.equal(routeError,undefined);
    assert.deepEqual(firstInput,{board_id:board,entity_id:successfulId,expected_version:1,request_id:successRow.requestId,field_patch:successRow.patch});
    assert.deepEqual((await readJournal(page)).find(row=>row.entityId===successfulId),successRow);
    const committed=await read(online,successfulId);assert.deepEqual(committed,expected(original,renamed));
    stage="restart and exact receipt replay";
    page=await restartOwner(false);attach(page);
    let replay,rejected,replayedInput;
    await page.route(endpoint,async route=>{
      try{
        const input=route.request().postDataJSON(),response=await route.fetch();
        if(input.entity_id===successfulId){assert.equal(response.status(),200);replayedInput=input;replay=await response.json()}
        if(input.entity_id===conflictId){assert.equal(response.status(),409);rejected=input}
        await route.fulfill({response});
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    await navigateStyled(page,origin+"/offline/"+board);
    await expect.poll(()=>!!replay||!!routeError,options).toBe(true);assert.equal(routeError,undefined);
    assert.deepEqual(replayedInput,firstInput);assert.deepEqual(replay,{...lost,replayed:true});
    await expect.poll(async()=> (await readJournal(page)).find(row=>row.entityId===successfulId),options).toBeUndefined();
    await expect.poll(async()=> (await readJournal(page)).find(row=>row.entityId===conflictId)?.state,options).toBe("conflict");
    const finalRows=await readJournal(page);assert.deepEqual(finalRows,[{...conflictRow,state:"conflict"}]);
    assert.deepEqual(await read(online,successfulId),committed);
    assert.deepEqual(await read(online,conflictId),conflictCanonical);
    const successTrace=trace.filter(row=>row.input.entity_id===successfulId);
    assert.equal(successTrace.length,2);assert.ok(successTrace.every(row=>row.account===owner.identity.accountId));
    assert.deepEqual(successTrace.map(row=>row.input),[firstInput,firstInput]);
    const conflictTrace=trace.filter(row=>row.input.entity_id===conflictId);
    assert.equal(conflictTrace.length,1);assert.deepEqual(conflictTrace[0].input,{board_id:board,entity_id:conflictId,expected_version:1,request_id:conflictRow.requestId,field_patch:conflictRow.patch});
    assert.equal(conflictTrace[0].account,owner.identity.accountId);
    assert.deepEqual(unexpectedWrites,[]);assert.deepEqual(offlineWrites,[]);
    await expect(page.locator('article[data-entity-id="'+conflictId+'"]').getByText(localConflict,{exact:true})).toBeVisible(options);
    await page.screenshot({path:join(evidence,"wave83-offline-title-conflict.png")});
    await save("wave83-offline-title-result",{board,successfulId,conflictId,successRow,conflictRow:finalRows[0],committed,conflictCanonical,receipt:replay,firstInput,replayedInput,rejected:rejected??conflictTrace[0].input,trace,offlineWrites,unexpectedWrites,cancelledNoDraft:true,exactReplay:true,profileRestarts:2,sameOwnerObserver:true,externalMcp:false});
  }catch(error){
    await save("wave83-offline-title-failure",{stage,trace,offlineWrites,unexpectedWrites,routeError}).catch(()=>{});
    throw error;
  }finally{await observer?.close().catch(()=>{})}
}
