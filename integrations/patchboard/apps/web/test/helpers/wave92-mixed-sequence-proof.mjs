import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

/** Exercise two durable saves with a lost ACK; optionally kill an isolated author while the ACK is held. */
export async function offlineMixedSequenceProof({owner,browser,board,boardTitle,origin,api,save,evidence,restartOwner,order,crash}){
  const opt={timeout:30000},noteId=randomUUID(),originalTitle="Wave92 original "+order,originalBody="Wave92 original body";
  const textPatch={label_markdown:"Wave92 saved "+order,content_markdown:"Wave92 saved body"};
  const movePatch={position:{x:140,y:160}},boardUrl=origin+"/boards/"+board;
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
  const journal=target=>target.evaluate(async({boardId,accountId,noteId,wholeBoard})=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result)});
    try{
      return await new Promise((resolve,reject)=>{
        const req=db.transaction("jazz_note_outbox","readonly").objectStore("jazz_note_outbox").index("by-account-board").getAll(IDBKeyRange.only(JSON.stringify([accountId,boardId])));
        req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve((wholeBoard?req.result:req.result.filter(row=>row.entityId===noteId)).sort((a,b)=>a.expectedVersion-b.expectedVersion));
      });
    }finally{db.close()}
  },{boardId:board,accountId:owner.identity.accountId,noteId,wholeBoard:!!crash});
  const read=async target=>{
    const response=await api(target,"canvas?board_id="+board);assert.equal(response.status,200);
    const row=response.body.entities.find(item=>item.id===noteId);assert.ok(row);return row;
  };
  const expected=(row,patch)=>({...row,version:row.version+1,updatedBy:owner.identity.accountId,payload:{...row.payload,version:row.version+1,
    ...("position" in patch?{properties:{...row.payload.properties,nodePosition:{type:"position",position:patch.position}}}:
      {label:{...row.payload.label,markdown:patch.label_markdown},content:{...row.payload.content,markdown:patch.content_markdown}})}});
  const sent=row=>({path:paths["position" in row.patch?1:0],
    input:{board_id:board,entity_id:noteId,expected_version:row.expectedVersion,request_id:row.requestId,
      ...("position" in row.patch?{patch:row.patch}:{field_patch:row.patch})},account:owner.identity.accountId});
  const setOffline=async(value)=>{
    let cdp=owner.offlineCdp;
    if(!cdp){cdp=await page.context().newCDPSession(page);await cdp.send("Network.enable");owner.offlineCdp=cdp}
    await page.context().setOffline(value);
    await cdp.send("Network.emulateNetworkConditions",{offline:value,latency:0,downloadThroughput:value?0:-1,uploadThroughput:value?0:-1});
    await expect.poll(()=>page.evaluate(()=>navigator.onLine),opt).toBe(!value);
  };
  const openOffline=async()=>{
    const response=await page.goto(origin+"/offline",{waitUntil:"domcontentloaded"});
    if(crash)assert.equal(response.fromServiceWorker(),true);
    await expect.poll(()=>page.evaluate(()=>navigator.onLine),opt).toBe(false);
    assert.equal(await page.evaluate(async()=>{try{await fetch("/patchboard-private/api/me",{cache:"no-store"});return false}catch{return true}}),true);
    await page.getByRole("link",{name:boardTitle,exact:true}).click();
    await expect(page).toHaveURL(origin+"/offline/"+board,opt);
  };
  const openArticle=async()=>{
    const article=page.locator('article[data-entity-id="'+noteId+'"]');
    await expect(article).toBeVisible(opt);
    await article.getByRole("button",{name:"Open note "+originalTitle,exact:true}).click();
    return article;
  };
  const saveText=async article=>{
    await article.getByRole("button",{name:"Edit title and body",exact:true}).click();
    await article.getByRole("textbox",{name:"Rename",exact:true}).fill(textPatch.label_markdown);
    await article.getByRole("textbox",{name:"Offline Markdown draft",exact:true}).fill(textPatch.content_markdown);
    await article.getByRole("button",{name:"Save offline draft",exact:true}).click();
    await expect(article.getByRole("textbox",{name:"Rename",exact:true})).toHaveCount(0,opt);
  };
  const saveMove=async article=>{
    await article.getByRole("button",{name:"Move offline note",exact:true}).click();
    await article.getByRole("spinbutton",{name:"Offline X",exact:true}).fill(String(movePatch.position.x));
    await article.getByRole("spinbutton",{name:"Offline Y",exact:true}).fill(String(movePatch.position.y));
    await article.getByRole("button",{name:"Save offline position",exact:true}).click();
    await expect(article.getByRole("spinbutton",{name:"Offline X",exact:true})).toHaveCount(0,opt);
  };
  const verifyReceipt=(row,receipt,replayed)=>{
    assert.equal(receipt.replayed,replayed);assert.ok(receipt.receiptId);
    if("position" in row.patch)assert.deepEqual(receipt.entities,[{id:noteId,version:row.expectedVersion+1,updatedBy:owner.identity.accountId}]);
    else{assert.equal(receipt.id,noteId);assert.equal(receipt.version,row.expectedVersion+1);assert.equal(receipt.previousVersion,row.expectedVersion);assert.ok(receipt.eventId)}
  };
  try{
    if(!crash)await navigateStyled(page,boardUrl);
    const created=await api(page,"canvas/create",{board_id:board,kind:"node",payload:{id:noteId,graphUid:board,type:"note",version:1,
      label:{markdown:originalTitle,color:"#abcdef"},content:{markdown:originalBody},style:{type:"sheet"},
      properties:{nodePosition:{type:"position",position:{x:40,y:40}},nodeSize:{type:"size",size:{width:320,height:180}}}}});
    assert.equal(created.status,201,JSON.stringify(created));
    const original=await read(page);assert.equal(original.version,1);
    if(crash){
      assert.equal(order,"text-first");
      assert.equal(original.payload.parentId??null,null);assert.equal(original.payload.sheetParentId??null,null);
    }
    let online=crash?.observer;
    if(!crash){
      observer=await browser.newContext({ignoreHTTPSErrors:true,serviceWorkers:"block"});
      await observer.addCookies(await owner.context.cookies(origin));
      online=await observer.newPage();await online.goto(boardUrl);
      assert.equal((await api(online,"me")).body.accountId,owner.identity.accountId);
    }
    await page.getByRole("button",{name:"Download for offline use",exact:true}).click();
    await expect(page.getByText("Available offline",{exact:true})).toBeVisible(opt);
    await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller),opt).toBe(true);
    await navigateStyled(page,origin+"/offline");
    // Flush sign-in and the PWA download *before* editing in the crash case.
    if(crash)page=await restartOwner(true);
    measuring=true;offline=true;attach(page);
    await setOffline(true);await openOffline();
    const article=await openArticle();
    assert.deepEqual(await journal(page),[]);
    if(order==="text-first"){await saveText(article);await saveMove(article)}
    else{await saveMove(article);await saveText(article)}
    await expect.poll(()=>journal(page).then(rows=>rows.length),opt).toBe(2);
    const rows=await journal(page);
    assert.deepEqual(rows.map(row=>row.patch),order==="text-first"?[textPatch,movePatch]:[movePatch,textPatch]);
    assert.deepEqual(rows.map(row=>row.expectedVersion),[1,2]);
    assert.equal(rows[1].mixedAfter,rows[0].requestId);assert.equal(rows[0].mixedAfter,undefined);
    assert.equal(new Set(rows.map(row=>row.requestId)).size,2);
    for(const row of rows){assert.equal(row.subjectId,owner.identity.id);assert.equal(row.accountId,owner.identity.accountId);assert.equal(row.state,"pending")}
    await expect(article.getByRole("button",{name:"Move offline note",exact:true})).toHaveCount(0);
    await expect(article.getByRole("button",{name:"Edit title and body",exact:true})).toHaveCount(0);
    assert.deepEqual(await read(online),original);assert.deepEqual(trace,[]);
    await page.screenshot({path:join(evidence,"wave92-"+order+"-pending.png")});
    if(!crash){
      page=await restartOwner(true);attach(page);await openOffline();
      assert.deepEqual(await journal(page),rows);
      const restored=await openArticle();
      await expect(restored.getByText(textPatch.label_markdown,{exact:true})).toBeVisible(opt);
      await expect(restored.getByText(textPatch.content_markdown,{exact:true})).toBeVisible(opt);
      await expect(restored.getByText("Draft position: 140, 160",{exact:true})).toBeVisible(opt);
    }
    let lost,headBytes,settled=false;
    await page.route(endpoint,async route=>{
      try{
        const request=route.request(),actual={path:new URL(request.url()).pathname,input:request.postDataJSON(),account:request.headers()["x-expected-account-id"]};
        assert.deepEqual(actual,sent(rows[0]));assert.equal(lost,undefined);
        if(crash){
          headBytes=request.postDataBuffer();assert.ok(headBytes?.length);
          page.on("response",r=>{if(r.request()===request)settled=true});
          page.on("requestfailed",r=>{if(r===request)settled=true});
        }
        const response=await route.fetch(crash?{maxRedirects:0,maxRetries:0}:{});assert.equal(response.status(),200);
        lost=await response.json();verifyReceipt(rows[0],lost,false);
        // Keep the response pending in Chromium; do not fulfill or abort it.
        if(crash)await new Promise(resolve=>page.once("close",resolve));
        else await route.abort("failed");
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    offline=false;await setOffline(false);
    await expect.poll(()=>!!lost||!!routeError,opt).toBe(true);assert.equal(routeError,undefined);
    assert.deepEqual(await journal(page),rows);
    assert.deepEqual(await read(online),expected(original,rows[0].patch));
    assert.deepEqual(trace,[sent(rows[0])]);
    if(crash){
      assert.deepEqual(lost.payload,expected(original,textPatch).payload);
      assert.equal(lost.updatedBy,owner.identity.accountId);
      await crash.kill(()=>{assert.equal(settled,false);assert.deepEqual(trace,[sent(rows[0])])});
    }
    page=await restartOwner(false);owner.offlineCdp=undefined;attach(page);
    const receipts=[];
    await page.route(endpoint,async route=>{
      try{
        const i=receipts.length,request=route.request();assert.ok(i<2);
        assert.deepEqual({path:new URL(request.url()).pathname,input:request.postDataJSON(),account:request.headers()["x-expected-account-id"]},sent(rows[i]));
        if(crash&&i===0)assert.deepEqual(request.postDataBuffer(),headBytes);
        assert.deepEqual(await journal(page),rows.slice(i));
        const response=await route.fetch(crash?{maxRedirects:0,maxRetries:0}:{});assert.equal(response.status(),200);
        const receipt=await response.json();verifyReceipt(rows[i],receipt,i===0);
        if(i===0)assert.deepEqual(receipt,{...lost,replayed:true});
        receipts.push(receipt);await route.fulfill({response});
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    await navigateStyled(page,origin+"/offline/"+board);
    await expect.poll(()=>receipts.length===2||!!routeError,opt).toBe(true);assert.equal(routeError,undefined);
    await expect.poll(()=>journal(page),opt).toEqual([]);
    const final=await read(online);assert.deepEqual(final,expected(expected(original,rows[0].patch),rows[1].patch));assert.equal(final.version,3);
    assert.notEqual(receipts[0].receiptId,receipts[1].receiptId);
    assert.deepEqual(trace,[sent(rows[0]),...rows.map(sent)]);
    assert.deepEqual(offlineWrites,[]);assert.deepEqual(unexpectedWrites,[]);
    if(crash){
      assert.deepEqual(await read(page),final);
      const identity=await api(page,"me");assert.equal(identity.status,200);
      assert.equal(identity.body.id,owner.identity.id);assert.equal(identity.body.accountId,owner.identity.accountId);
      return {noteId,rows,receipts,headBytes,final};
    }
    await save("wave92-mixed-"+order+"-result",{order,board,noteId,immutableRequestIds:rows.map(row=>row.requestId),versions:[1,2,3],rows,original,final,lost,receipts,trace,offlineWrites,unexpectedWrites,profileRestarts:2,externalMcp:false});
    console.log("WAVE92_MIXED_SEQUENCE_PASS",JSON.stringify({order,noteId,version:3,exactReplay:true,queueEmpty:true}));
  }finally{await observer?.close().catch(()=>{})}
}
