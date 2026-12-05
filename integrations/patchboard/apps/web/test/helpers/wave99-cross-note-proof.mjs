import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

// Real offline UI, durable browser journal, actual Jazz receipts. No provider.
export async function offlineCrossNoteProof({owner,competitor,browser,board,boardTitle,origin,api,save,evidence,restartOwner}){
  const [noteId,secondId]=[randomUUID(),randomUUID()].sort((a,b)=>a.localeCompare(b));
  const order="body-first",opt={timeout:30000},originalTitle="Wave99 original "+order,originalBody="Wave99 original body";
  const secondTitle="Wave99 independent B",secondBody="Wave99 B saved body",secondPatch={content_markdown:secondBody};
  const movePatch={position:{x:140,y:160}},textPatch={content_markdown:"Wave99 saved body"};
  const sizePatch={size:{width:480,height:240}},boardUrl=origin+"/boards/"+board;
  const paths=["/patchboard-private/api/canvas/patch","/patchboard-private/api/canvas/format"];
  const endpoint=/\/patchboard-private\/api\/canvas\/(?:patch|format)$/;
  const trace=[],offlineWrites=[],unexpectedWrites=[];
  let page=owner.page,observer,offline=false,measuring=false,routeError;
  const attach=target=>target.on("request",request=>{
    const url=new URL(request.url());
    if(url.origin!==origin||request.method()!=="POST")return;
    if(offline&&url.pathname.startsWith("/patchboard-private/api/"))offlineWrites.push(url.pathname);
    if(!measuring)return;
    if(paths.includes(url.pathname))trace.push({path:url.pathname,input:request.postDataJSON(),account:request.headers()["x-expected-account-id"]});
    else if(url.pathname.startsWith("/patchboard-private/api/canvas")&&url.pathname!=="/patchboard-private/api/canvas/presence")unexpectedWrites.push(url.pathname);
  });
  const journal=(target,entityId=noteId)=>target.evaluate(async({boardId,accountId,noteId})=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result)});
    try{
      return await new Promise((resolve,reject)=>{
        const req=db.transaction("jazz_note_outbox","readonly").objectStore("jazz_note_outbox").index("by-account-board").getAll(IDBKeyRange.only(JSON.stringify([accountId,boardId])));
        req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result.filter(row=>row.entityId===noteId).sort((a,b)=>a.expectedVersion-b.expectedVersion));
      });
    }finally{db.close()}
  },{boardId:board,accountId:owner.identity.accountId,noteId:entityId});
  const read=async(target,entityId=noteId)=>{
    const response=await api(target,"canvas?board_id="+board);assert.equal(response.status,200);
    const row=response.body.entities.find(item=>item.id===entityId);assert.ok(row);return row;
  };
  const expected=(row,patch)=>({...row,version:row.version+1,updatedBy:owner.identity.accountId,payload:{...row.payload,version:row.version+1,
    ...("content_markdown" in patch?{content:{...row.payload.content,markdown:patch.content_markdown}}:"size" in patch?{properties:{...row.payload.properties,nodeSize:{type:"size",size:patch.size}}}:
      {properties:{...row.payload.properties,nodePosition:{type:"position",position:patch.position}}})}});
  const sent=row=>({path:paths["content_markdown" in row.patch?0:1],
    input:{board_id:board,entity_id:row.entityId,expected_version:row.expectedVersion,request_id:row.requestId,
      ...("content_markdown" in row.patch?{field_patch:row.patch}:{patch:row.patch})},account:owner.identity.accountId});
  const setOffline=async(value)=>{
    let cdp=owner.offlineCdp;
    if(!cdp){cdp=await page.context().newCDPSession(page);await cdp.send("Network.enable");owner.offlineCdp=cdp}
    await page.context().setOffline(value);
    await cdp.send("Network.emulateNetworkConditions",{offline:value,latency:0,downloadThroughput:value?0:-1,uploadThroughput:value?0:-1});
    await expect.poll(()=>page.evaluate(()=>navigator.onLine),opt).toBe(!value);
  };
  const openOffline=async()=>{
    await page.goto(origin+"/offline",{waitUntil:"domcontentloaded"});
    await expect.poll(()=>page.evaluate(()=>navigator.onLine),opt).toBe(false);
    assert.equal(await page.evaluate(async()=>{try{await fetch("/patchboard-private/api/me",{cache:"no-store"});return false}catch{return true}}),true);
    await page.getByRole("link",{name:boardTitle,exact:true}).click();
    await expect(page).toHaveURL(origin+"/offline/"+board,opt);
  };
  const openArticle=async(entityId=noteId,title=originalTitle)=>{
    const article=page.locator('article[data-entity-id="'+entityId+'"]');
    await expect(article).toBeVisible(opt);
    await article.getByRole("button",{name:"Open note "+title,exact:true}).click();
    return article;
  };
  const saveText=async(article,body=textPatch.content_markdown)=>{
    await article.getByRole("button",{name:"Edit offline Markdown",exact:true}).click();
    await article.getByRole("textbox",{name:"Offline Markdown draft",exact:true}).fill(body);
    await article.getByRole("button",{name:"Save offline draft",exact:true}).click();
    await expect(article.getByRole("textbox",{name:"Offline Markdown draft",exact:true})).toHaveCount(0,opt);
  };
  const saveMove=async article=>{
    await article.getByRole("button",{name:"Move offline note",exact:true}).click();
    await article.getByRole("spinbutton",{name:"Offline X",exact:true}).fill(String(movePatch.position.x));
    await article.getByRole("spinbutton",{name:"Offline Y",exact:true}).fill(String(movePatch.position.y));
    await article.getByRole("button",{name:"Save offline position",exact:true}).click();
    await expect(article.getByRole("spinbutton",{name:"Offline X",exact:true})).toHaveCount(0,opt);
  };
  const saveSize=async article=>{
    await article.getByRole("button",{name:"Resize offline note",exact:true}).click();
    await article.getByRole("spinbutton",{name:"Offline width",exact:true}).fill(String(sizePatch.size.width));
    await article.getByRole("spinbutton",{name:"Offline height",exact:true}).fill(String(sizePatch.size.height));
    await article.getByRole("button",{name:"Save offline size",exact:true}).click();
    await expect(article.getByRole("spinbutton",{name:"Offline width",exact:true})).toHaveCount(0,opt);
  };
  const verifyReceipt=(row,receipt,replayed)=>{
    assert.equal(receipt.replayed,replayed);assert.ok(receipt.receiptId);
    if("content_markdown" in row.patch){assert.equal(receipt.id,row.entityId);assert.equal(receipt.previousVersion,row.expectedVersion);assert.equal(receipt.version,row.expectedVersion+1);assert.ok(receipt.eventId);}
    else assert.deepEqual(receipt.entities,[{id:noteId,version:row.expectedVersion+1,updatedBy:owner.identity.accountId}]);
  };
  try{
    await navigateStyled(page,boardUrl);
    const created=await api(page,"canvas/create",{board_id:board,kind:"node",payload:{id:noteId,graphUid:board,type:"note",version:1,
      label:{markdown:originalTitle,color:"#abcdef"},content:{markdown:originalBody},style:{type:"sheet"},
      properties:{nodePosition:{type:"position",position:{x:40,y:40}},nodeSize:{type:"size",size:{width:320,height:180}}}}});
    assert.equal(created.status,201,JSON.stringify(created));
    const original=await read(page);assert.equal(original.version,1);
    const createdB=await api(page,"canvas/create",{board_id:board,kind:"node",payload:{...original.payload,id:secondId,version:1,
      label:{markdown:secondTitle,color:"#abcdef"},content:{markdown:"Wave99 original B"},
      properties:{...original.payload.properties,nodePosition:{type:"position",position:{x:500,y:40}}}}});
    assert.equal(createdB.status,201,JSON.stringify(createdB));
    const originalB=await read(page,secondId);assert.equal(originalB.version,1);
    assert.notEqual(competitor.identity.accountId,owner.identity.accountId);
    const invite=await api(page,"invite",{board_id:board,role:"editor"});assert.equal(invite.status,201);
    const token=new URL(invite.body.invite_url).searchParams.get("invite");assert.ok(token);
    const joined=await api(competitor.page,"join",{board_id:board,token});assert.equal(joined.status,200);
    await navigateStyled(competitor.page,boardUrl);
    const peer=await api(competitor.page,"canvas?board_id="+board);assert.equal(peer.body.role,"member");
    observer=await browser.newContext({ignoreHTTPSErrors:true,serviceWorkers:"block"});
    await observer.addCookies(await owner.context.cookies(origin));
    const online=await observer.newPage();await online.goto(boardUrl);
    assert.equal((await api(online,"me")).body.accountId,owner.identity.accountId);
    await page.getByRole("button",{name:"Download for offline use",exact:true}).click();
    await expect(page.getByText("Available offline",{exact:true})).toBeVisible(opt);
    await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller),opt).toBe(true);
    await navigateStyled(page,origin+"/offline");
    measuring=true;offline=true;attach(page);
    await setOffline(true);await openOffline();
    const article=await openArticle();
    assert.deepEqual(await journal(page),[]);
    await saveText(article);
    const articleB=await openArticle(secondId,secondTitle);
    await saveText(articleB,secondBody);
    await openArticle(noteId,originalTitle);
    await saveMove(article);await saveSize(article);
    await expect.poll(()=>journal(page).then(rows=>rows.length),opt).toBe(3);
    const rows=await journal(page);
    const bRows=await journal(page,secondId);assert.equal(bRows.length,1);const bRow=bRows[0];
    assert.deepEqual(bRow.patch,secondPatch);assert.equal(bRow.expectedVersion,1);
    assert.deepEqual(rows.map(row=>row.patch),[textPatch,movePatch,sizePatch]);
    assert.deepEqual(rows.map(row=>row.expectedVersion),[1,2,3]);
    assert.equal(rows[1].mixedAfter,rows[0].requestId);assert.equal(rows[2].mixedAfter,rows[1].requestId);assert.equal(rows[2].mixedThird,true);assert.equal(rows[2].mixedSize,true);assert.equal(rows[0].boundBody,true);assert.equal(rows[1].boundPosition,true);assert.equal(rows[2].boundSize,true);assert.equal(rows[0].mixedAfter,undefined);
    assert.equal(new Set(rows.map(row=>row.requestId)).size,3);
    for(const row of rows){assert.equal(row.subjectId,owner.identity.id);assert.equal(row.accountId,owner.identity.accountId);assert.equal(row.state,"pending")}
    await expect(article.getByRole("button",{name:"Resize offline note",exact:true})).toHaveCount(0);
    await expect(article.getByRole("button",{name:"Move offline note",exact:true})).toHaveCount(0);
    assert.deepEqual(await read(online),original);assert.deepEqual(await read(online,secondId),originalB);assert.deepEqual(trace,[]);
    await page.screenshot({path:join(evidence,"wave99-cross-note-before-conflict.png")});
    page=await restartOwner(true);attach(page);await openOffline();
    assert.deepEqual(await journal(page),rows);assert.deepEqual(await journal(page,secondId),[bRow]);
    const restored=await openArticle();
    await expect(restored.getByText(textPatch.content_markdown,{exact:true})).toBeVisible(opt);
    await expect(restored.getByText("Draft position: 140, 160",{exact:true})).toBeVisible(opt);
    await expect(restored.getByText("Draft size: 480, 240",{exact:true})).toBeVisible(opt);

    let bodyReceipt,moveReceipt,competing,conflictStatus,bReceipt,syncedB;
    const competingTitle="Wave99 competing independent title";
    await page.route(endpoint,async route=>{
      try{
        const request=route.request(),actual={path:new URL(request.url()).pathname,input:request.postDataJSON(),account:request.headers()["x-expected-account-id"]};
        if(actual.input.entity_id===secondId){
          assert.equal(conflictStatus,409);assert.equal(bReceipt,undefined);assert.deepEqual(actual,sent(bRow));
          assert.deepEqual(await journal(page,secondId),[bRow]);
          const response=await route.fetch();assert.equal(response.status(),200);
          bReceipt=await response.json();verifyReceipt(bRow,bReceipt,false);
          syncedB=await read(online,secondId);assert.deepEqual(syncedB,expected(originalB,secondPatch));
          await route.fulfill({response});
        }else if(!bodyReceipt){
          assert.deepEqual(actual,sent(rows[0]));
          const response=await route.fetch();assert.equal(response.status(),200);
          bodyReceipt=await response.json();verifyReceipt(rows[0],bodyReceipt,false);
          assert.deepEqual(await read(online),expected(original,textPatch));
          await route.fulfill({response});
        }else if(!moveReceipt){
          assert.deepEqual(actual,sent(rows[1]));
          assert.deepEqual(await journal(page),rows.slice(1));
          const response=await route.fetch();assert.equal(response.status(),200);
          moveReceipt=await response.json();verifyReceipt(rows[1],moveReceipt,false);
          assert.deepEqual(await read(online),expected(expected(original,textPatch),movePatch));
          const edit=await api(competitor.page,"canvas/patch",{board_id:board,entity_id:noteId,expected_version:3,request_id:randomUUID(),field_patch:{label_markdown:competingTitle}});
          assert.equal(edit.status,200,JSON.stringify(edit));assert.equal(edit.body.version,4);
          competing=await read(online);
          assert.deepEqual(competing,{...expected(expected(original,textPatch),movePatch),version:4,updatedBy:competitor.identity.accountId,payload:{...expected(expected(original,textPatch),movePatch).payload,version:4,label:{...expected(expected(original,textPatch),movePatch).payload.label,markdown:competingTitle}}});
          await route.fulfill({response});
        }else{
          assert.equal(conflictStatus,undefined);
          assert.deepEqual(actual,sent(rows[2]));assert.deepEqual(await journal(page),[rows[2]]);
          const response=await route.fetch();conflictStatus=response.status();assert.equal(conflictStatus,409);
          await route.fulfill({response});
        }
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    offline=false;await setOffline(false);
    await expect.poll(()=>!!bReceipt||!!routeError,opt).toBe(true);
    assert.equal(routeError,undefined);
    const suffix=[{...rows[2],state:"conflict",mixedStale:true}];
    await expect.poll(()=>journal(page),opt).toEqual(suffix);
    await expect.poll(()=>journal(page,secondId),opt).toEqual([]);
    assert.deepEqual(await read(online),competing);assert.deepEqual(await read(online,secondId),syncedB);
    assert.deepEqual(trace,[...rows.map(sent),sent(bRow)]);
    page=await restartOwner(false);owner.offlineCdp=undefined;attach(page);
    await navigateStyled(page,origin+"/offline/"+board);
    assert.deepEqual(await journal(page),suffix);assert.deepEqual(await journal(page,secondId),[]);
    assert.deepEqual(await read(online,secondId),syncedB);assert.deepEqual(trace,[...rows.map(sent),sent(bRow)]);
    await expect(page.locator('article[data-conflict-entity-id="'+secondId+'"]')).toHaveCount(0,opt);
    const conflict=page.locator('article[data-conflict-entity-id="'+noteId+'"]');
    await expect(conflict).toHaveCount(1,opt);
    await conflict.getByRole("button",{name:"Review conflict",exact:true}).click();
    const review=conflict.getByRole("region",{name:"Review conflict",exact:true});
    await expect(review.getByText("Pending operations: 1",{exact:true})).toBeVisible(opt);
    await expect(review.getByRole("region",{name:"Current Jazz version 4",exact:true}).getByText(competingTitle,{exact:true})).toBeVisible(opt);
    await expect(review.getByRole("region",{name:"Current Jazz version 4",exact:true}).getByText("Size: 320, 180",{exact:true})).toBeVisible(opt);
    await expect(review.getByRole("region",{name:"Proposed draft",exact:true}).getByText(competingTitle,{exact:true})).toBeVisible(opt);
    await expect(review.getByRole("region",{name:"Proposed draft",exact:true}).getByText("Size: 480, 240",{exact:true})).toBeVisible(opt);
    await expect(review.getByRole("button",{name:"Apply draft",exact:true})).toBeEnabled(opt);
    await page.screenshot({path:join(evidence,"wave99-cross-note-review.png")});
    await review.getByRole("button",{name:"Cancel",exact:true}).click();
    assert.deepEqual(await journal(page),suffix);assert.deepEqual(await read(online),competing);
    await conflict.getByRole("button",{name:"Review conflict",exact:true}).click();
    await expect(review.getByRole("button",{name:"Apply draft",exact:true})).toBeEnabled(opt);
    let replacement,lost;
    await page.route(endpoint,async route=>{
      try{
        assert.equal(replacement,undefined);
        const pending=await journal(page);assert.equal(pending.length,1);
        replacement=pending[0];
        assert.equal(replacement.state,"pending");assert.equal(replacement.expectedVersion,4);
        assert.equal(replacement.reviewedFrom,rows[2].requestId);assert.equal(replacement.mixedAfter,rows[1].requestId);assert.equal(replacement.mixedThird,true);
        assert.equal(replacement.boundSize,true);assert.equal(replacement.mixedSize,true);assert.equal(replacement.mixedStale,undefined);
        assert.deepEqual(replacement.patch,sizePatch);
        assert.ok(!rows.some(row=>row.requestId===replacement.requestId));
        const request=route.request();
        assert.deepEqual({path:new URL(request.url()).pathname,input:request.postDataJSON(),account:request.headers()["x-expected-account-id"]},sent(replacement));
        const response=await route.fetch();assert.equal(response.status(),200);
        lost=await response.json();verifyReceipt(replacement,lost,false);
        await route.abort("failed");
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    await review.getByRole("button",{name:"Apply draft",exact:true}).click();
    await expect.poll(()=>!!lost||!!routeError,opt).toBe(true);assert.equal(routeError,undefined);
    assert.deepEqual(await journal(page),[replacement]);
    const committed=await read(online);assert.deepEqual(committed,expected(competing,sizePatch));assert.equal(committed.version,5);
    assert.deepEqual(committed.payload.properties.nodeSize.size,sizePatch.size);
    assert.deepEqual(committed.payload.properties.nodePosition.position,movePatch.position);
    page=await restartOwner(false);owner.offlineCdp=undefined;attach(page);
    let replayed;
    await page.route(endpoint,async route=>{
      try{
        assert.equal(replayed,undefined);
        const request=route.request();
        assert.deepEqual({path:new URL(request.url()).pathname,input:request.postDataJSON(),account:request.headers()["x-expected-account-id"]},sent(replacement));
        assert.deepEqual(await journal(page),[replacement]);
        const response=await route.fetch();assert.equal(response.status(),200);
        replayed=await response.json();verifyReceipt(replacement,replayed,true);
        assert.deepEqual(replayed,{...lost,replayed:true});
        await route.fulfill({response});
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    await navigateStyled(page,origin+"/offline/"+board);
    await expect.poll(()=>!!replayed||!!routeError,opt).toBe(true);assert.equal(routeError,undefined);
    await expect.poll(()=>journal(page),opt).toEqual([]);
    assert.deepEqual(await read(online),committed);
    assert.deepEqual(await read(competitor.page),committed);
    assert.deepEqual(trace,[...rows.map(sent),sent(bRow),sent(replacement),sent(replacement)]);
    assert.deepEqual(await journal(page,secondId),[]);
    assert.deepEqual(await read(online,secondId),syncedB);
    assert.deepEqual(await read(competitor.page,secondId),syncedB);
    assert.deepEqual(offlineWrites,[]);assert.deepEqual(unexpectedWrites,[]);
    const result={board,noteId,versions:[1,2,3,4,5],sameNote:true,independentCompetingEditor:true,competingTitlePreserved:committed.payload.label.markdown===competingTitle,
      originalBodyReceipt:bodyReceipt,originalMoveReceipt:moveReceipt,originalConflict:conflictStatus,replacementId:replacement.requestId,originalRequestIds:rows.map(row=>row.requestId),onlyRemainingOperation:true,
      exactReplay:true,queueEmpty:true,cancelPreserved:true,profileRestarts:3,trace,lost,replayed,secondId,secondVersion:syncedB.version,secondBody:syncedB.payload.content.markdown,secondReceipt:bReceipt,secondWrites:trace.filter(r=>r.input.entity_id===secondId).length,secondSyncedBeforeRecovery:true,secondUnchangedAfterRecovery:true};
    assert.equal(result.secondWrites,1);assert.equal(result.secondVersion,2);assert.equal(result.competingTitlePreserved,true);assert.equal(committed.payload.content.markdown,textPatch.content_markdown);
    await save("wave99-cross-note-apply-result",result);
    console.log("WAVE99_CROSS_NOTE_PASS",JSON.stringify({noteId,version:5,onlyRemainingOperation:true,competingTitlePreserved:true,exactReplay:true,queueEmpty:true,secondVersion:2,secondWrites:1}));
  }finally{await observer?.close().catch(()=>{})}
}
