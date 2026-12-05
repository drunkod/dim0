import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

// Real offline download, IndexedDB, receipt API and fresh persistent Helium
// profiles. A same-account observer reads only this disposable board.
export async function offlineTitleChainProof({owner,browser,board,origin,api,save,evidence,restartOwner}){
  const options={timeout:30000},boardUrl=origin+"/boards/"+board;
  const noteId=randomUUID(),originalTitle="Wave87 original title",originalBody="Wave87 original body";
  const firstPatch={label_markdown:"Wave87 first saved title",content_markdown:"Wave87 first saved body"};
  const secondPatch={label_markdown:"Wave87 second saved title",content_markdown:"Wave87 second saved body"};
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
  },{boardId:board,accountId:owner.identity.accountId,ids:[noteId]});
  const openOfflineBoard=async target=>{
    await target.goto(origin+"/offline",{waitUntil:"domcontentloaded"});
    await expect.poll(()=>target.evaluate(()=>navigator.onLine),options).toBe(false);
    assert.equal(await target.evaluate(async()=>{try{await fetch("/patchboard-private/api/me",{cache:"no-store"});return false}catch{return true}}),true);
    await expect(target.getByRole("link",{name:/Wave87 two offline saves rehearsal/})).toBeVisible(options);
    await target.getByRole("link",{name:/Wave87 two offline saves rehearsal/}).click();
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

  const expected=(row,patch)=>({...row,version:row.version+1,updatedBy:owner.identity.accountId,payload:{...row.payload,version:row.version+1,
    label:{...row.payload.label,markdown:patch.label_markdown},content:{...row.payload.content,markdown:patch.content_markdown}}});
  const inputs=entry=>({board_id:board,entity_id:noteId,expected_version:entry.expectedVersion,request_id:entry.requestId,field_patch:entry.patch});
  const openEditor=async(article,title,body)=>{
    await article.getByRole("button",{name:"Edit title and body",exact:true}).click();
    await expect(article.getByRole("textbox",{name:"Rename",exact:true})).toHaveValue(title);
    await expect(article.getByRole("textbox",{name:"Offline Markdown draft",exact:true})).toHaveValue(body);
    await expect(article.getByRole("button",{name:"Save offline draft",exact:true})).toBeDisabled();
  };
  const fill=async(article,patch)=>{
    await article.getByRole("textbox",{name:"Rename",exact:true}).fill(patch.label_markdown);
    await article.getByRole("textbox",{name:"Offline Markdown draft",exact:true}).fill(patch.content_markdown);
  };
  const savePair=async(article,patch)=>{
    await fill(article,patch);
    await article.getByRole("button",{name:"Save offline draft",exact:true}).click();
    await expect(article.getByText(patch.label_markdown,{exact:true})).toBeVisible(options);
    await expect(article.getByText(patch.content_markdown,{exact:true})).toBeVisible(options);
    await expect(article.getByText("Pending sync",{exact:true})).toBeVisible(options);
    await expect(article.getByRole("textbox",{name:"Rename",exact:true})).toHaveCount(0);
  };
  try{
    await navigateStyled(page,boardUrl);
    const created=await api(page,"canvas/create",{board_id:board,kind:"node",payload:{id:noteId,graphUid:board,type:"note",version:1,
      label:{markdown:originalTitle,color:"#abcdef"},content:{markdown:originalBody},style:{type:"sheet"},
      properties:{nodePosition:{type:"position",position:{x:40,y:40}},nodeSize:{type:"size",size:{width:320,height:180}}}}});
    assert.equal(created.status,201,JSON.stringify(created));
    const original=await read(page,noteId);assert.equal(original.version,1);
    observer=await browser.newContext({ignoreHTTPSErrors:true,serviceWorkers:"block"});
    await observer.addCookies(await owner.context.cookies(origin));
    const online=await observer.newPage();await online.goto(boardUrl);
    assert.equal((await api(online,"me")).body.accountId,owner.identity.accountId);
    await page.getByRole("button",{name:"Download for offline use",exact:true}).click();
    await expect(page.getByText("Available offline",{exact:true})).toBeVisible(options);
    await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller),options).toBe(true);
    await navigateStyled(page,origin+"/offline");
    await expect(page.getByRole("link",{name:"Wave87 two offline saves rehearsal",exact:true})).toBeVisible(options);
    stage="first offline pair and cancel second edit";
    measuring=true;disconnected=true;attach(page);
    await setOffline(page,true);await openOfflineBoard(page);
    const article=await articleFor(page,noteId,originalTitle,originalBody);
    assert.deepEqual(await readJournal(page),[]);
    await openEditor(article,originalTitle,originalBody);await savePair(article,firstPatch);
    let rows=await readJournal(page);assert.equal(rows.length,1);
    const first=rows[0];assert.equal(first.expectedVersion,1);assert.deepEqual(first.patch,firstPatch);
    assert.equal(first.subjectId,owner.identity.id);assert.equal(first.accountId,owner.identity.accountId);
    await openEditor(article,firstPatch.label_markdown,firstPatch.content_markdown);
    await fill(article,{label_markdown:"Cancelled draft title",content_markdown:"Cancelled draft body"});
    await article.getByRole("button",{name:"Cancel",exact:true}).click();
    assert.deepEqual(await readJournal(page),[first]);
    await expect(article.getByText(firstPatch.label_markdown,{exact:true})).toBeVisible(options);
    stage="save second pair against exact displayed predecessor";
    await openEditor(article,firstPatch.label_markdown,firstPatch.content_markdown);
    await savePair(article,secondPatch);
    rows=await readJournal(page);rows.sort((a,b)=>a.expectedVersion-b.expectedVersion);
    assert.equal(rows.length,2);assert.deepEqual(rows[0],first);
    const second=rows[1];assert.equal(second.expectedVersion,2);assert.deepEqual(second.patch,secondPatch);
    assert.notEqual(second.id,first.id);assert.notEqual(second.requestId,first.requestId);
    for(const row of rows){assert.equal(row.state,"pending");assert.equal(row.subjectId,owner.identity.id);assert.equal(row.accountId,owner.identity.accountId);assert.equal(row.boardId,board);assert.equal(row.entityId,noteId)}
    // Wave89 extends the limit; the original two saved requests remain exact,
    // and a third explicit save is now available.
    await expect(article.getByRole("button",{name:"Edit title and body",exact:true})).toBeEnabled(options);
    await expect(article.getByRole("button",{name:"Rename",exact:true})).toBeEnabled(options);
    assert.deepEqual(await read(online,noteId),original);
    await page.screenshot({path:join(evidence,"wave87-two-saves-pending.png")});
    stage="cold offline restart preserves both immutable rows";
    page=await restartOwner(true);attach(page);await openOfflineBoard(page);
    const journal=async target=>(await readJournal(target)).sort((a,b)=>a.expectedVersion-b.expectedVersion);
    assert.deepEqual(await journal(page),rows);
    const opened=await articleFor(page,noteId,originalTitle,originalBody);
    await expect(opened.getByText(secondPatch.label_markdown,{exact:true})).toBeVisible(options);
    await expect(opened.getByText(secondPatch.content_markdown,{exact:true})).toBeVisible(options);
    assert.deepEqual(trace,[]);assert.deepEqual(offlineWrites,[]);
    stage="reconnect and lose actual first committed acknowledgement";
    let lost,firstInput;
    await page.route(endpoint,async route=>{
      try{
        const input=route.request().postDataJSON();assert.deepEqual(input,inputs(first));
        assert.equal(lost,undefined);firstInput=input;
        const response=await route.fetch();assert.equal(response.status(),200);
        lost=await response.json();assert.equal(lost.replayed,false);assert.equal(lost.version,2);assert.equal(lost.previousVersion,1);
        assert.equal(lost.payload.label.markdown,firstPatch.label_markdown);assert.equal(lost.payload.content.markdown,firstPatch.content_markdown);
        await route.abort("failed");
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    disconnected=false;await setOffline(page,false);
    await expect.poll(()=>!!lost||!!routeError,options).toBe(true);assert.equal(routeError,undefined);
    assert.deepEqual(await journal(page),rows);
    const committedFirst=await read(online,noteId);assert.deepEqual(committedFirst,expected(original,firstPatch));
    assert.deepEqual(trace.map(x=>x.input),[firstInput]);
    await page.screenshot({path:join(evidence,"wave87-first-ack-lost.png")});
    stage="cold online restart, replay first exact receipt then submit second";
    page=await restartOwner(false);attach(page);
    let replay,secondReceipt;const replayTrace=[];
    await page.route(endpoint,async route=>{
      try{
        const input=route.request().postDataJSON();
        replayTrace.push(input);
        if(replayTrace.length===1){assert.deepEqual(input,firstInput);assert.deepEqual(await journal(page),rows)}
        else if(replayTrace.length===2){assert.deepEqual(input,inputs(second));assert.deepEqual(await journal(page),[second]);assert.ok(replay)}
        else throw Error("Unexpected additional patch");
        const response=await route.fetch();assert.equal(response.status(),200);
        const body=await response.json();
        if(replayTrace.length===1){replay=body;assert.deepEqual(replay,{...lost,replayed:true})}
        else {secondReceipt=body;assert.equal(body.replayed,false);assert.equal(body.previousVersion,2);assert.equal(body.version,3);assert.notEqual(body.receiptId,lost.receiptId);assert.notEqual(body.eventId,lost.eventId)}
        await route.fulfill({response});
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    await navigateStyled(page,origin+"/offline/"+board);
    await expect.poll(()=>!!secondReceipt||!!routeError,options).toBe(true);assert.equal(routeError,undefined);
    await expect.poll(()=>journal(page),options).toEqual([]);
    const final=await read(online,noteId);assert.deepEqual(final,expected(committedFirst,secondPatch));
    assert.equal(final.version,3);assert.equal(trace.length,3);
    assert.deepEqual(trace.map(x=>x.input),[firstInput,firstInput,inputs(second)]);
    assert.ok(trace.every(x=>x.account===owner.identity.accountId));
    assert.deepEqual(unexpectedWrites,[]);assert.deepEqual(offlineWrites,[]);
    await save("wave87-title-chain-canonical-proof",{first,second,committedFirst,final,lostReceipt:lost,replayedReceipt:replay,secondReceipt,
      trace,replayTrace,offlineWrites,unexpectedWrites,firstAcknowledgedBeforeSecond:true});
    stage="final native Sheet rendering";
    await navigateStyled(page,boardUrl);
    // A built-in rectangle is canvas-painted, not a DOM body/caption.
    // Use the supported ordinary Sheet fixture for real visible readback.
    await expect(page.getByText(secondPatch.content_markdown,{exact:true})).toBeVisible(options);
    await expect(page.getByRole("button",{name:secondPatch.label_markdown,exact:true})).toBeVisible(options);
    await page.screenshot({path:join(evidence,"wave87-two-saves-synced.png")});
    await save("wave87-offline-title-chain-result",{board,noteId,original,first,second,committedFirst,final,lostReceipt:lost,replayedReceipt:replay,secondReceipt,
      trace,replayTrace,offlineWrites,unexpectedWrites,profileRestarts:2,cancelPreserved:true,exactFirstReplay:true,firstAcknowledgedBeforeSecond:true,
      distinctRequests:true,versions:[committedFirst.version,final.version],sameOwnerObserver:true,externalMcp:false});
  }catch(error){
    await save("wave87-offline-title-chain-failure",{stage,trace,offlineWrites,unexpectedWrites,routeError}).catch(()=>{});
    throw error;
  }finally{await observer?.close().catch(()=>{})}
}
