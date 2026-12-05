import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

// Real offline download, IndexedDB, receipt API and fresh persistent Helium
// profiles. A same-account observer reads only this disposable board.
export async function offlineOrderedSequenceProof({owner,browser,board,origin,api,save,evidence,restartOwner,conflict,keepCurrent=false,accountSwitch=false,downgradeOwner=null,geometryPending=false}){
  const options={timeout:30000},boardUrl=origin+"/boards/"+board;
  const noteId=randomUUID(),originalTitle="Wave89 original title",originalBody="Wave89 original body";
  const firstPatch={label_markdown:"Wave89 first saved title",content_markdown:"Wave89 first saved body"};
  const secondPatch={label_markdown:"Wave89 second saved title",content_markdown:"Wave89 second saved body"};
  const thirdPatch={label_markdown:"Wave89 final saved title"};
  const finalPatch={...secondPatch,...thirdPatch};
  const boardTitle=downgradeOwner?"Wave90 three-save Viewer downgrade":geometryPending?"Wave90 pending text and stale geometry":accountSwitch?"Wave90 account switch rehearsal":keepCurrent?"Wave90 three-save Keep current":conflict?"Wave89 three-save conflict rehearsal":"Wave89 three-save replay rehearsal";
  const evidencePrefix=downgradeOwner?"wave90-viewer-downgrade":geometryPending?"wave90-pending-geometry":accountSwitch?"wave90-account-switch":keepCurrent?"wave90-keep":conflict?"wave89-conflict":"wave89-replay";
  const competingPatch={label_markdown:"Wave89 competing Jazz title",content_markdown:"Wave89 competing Jazz body"};
  const path="/patchboard-private/api/canvas/patch",endpoint="**"+path;
  let page=owner.page,observer,geometryPage,geometryArticle,disconnected=false,measuring=false,stage="seed disposable notes",routeError;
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
  const readJournal=(target,accountId=owner.identity.accountId)=>target.evaluate(async({boardId,accountId,ids})=>{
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
      return rows.sort((a,b)=>a.expectedVersion-b.expectedVersion);
    }finally{db.close();}
  },{boardId:board,accountId,ids:[noteId]});
  const openOfflineBoard=async target=>{
    await target.goto(origin+"/offline",{waitUntil:"domcontentloaded"});
    await expect.poll(()=>target.evaluate(()=>navigator.onLine),options).toBe(false);
    assert.equal(await target.evaluate(async()=>{try{await fetch("/patchboard-private/api/me",{cache:"no-store"});return false}catch{return true}}),true);
    await expect(target.getByRole("link",{name:boardTitle,exact:true})).toBeVisible(options);
    await target.getByRole("link",{name:boardTitle,exact:true}).click();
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
    const created=await api(downgradeOwner?.page??page,"canvas/create",{board_id:board,kind:"node",payload:{id:noteId,graphUid:board,type:"note",version:1,
      label:{markdown:originalTitle,color:"#abcdef"},content:{markdown:originalBody},style:{type:"sheet"},
      properties:{nodePosition:{type:"position",position:{x:40,y:40}},nodeSize:{type:"size",size:{width:320,height:180}}}}});
    assert.equal(created.status,201,JSON.stringify(created));
    const original=await read(page,noteId);assert.equal(original.version,1);
    observer=await browser.newContext({ignoreHTTPSErrors:true,serviceWorkers:"block"});
    await observer.addCookies(await (downgradeOwner??owner).context.cookies(origin));
    const online=await observer.newPage();await online.goto(boardUrl);
    assert.equal((await api(online,"me")).body.accountId,(downgradeOwner??owner).identity.accountId);
    await page.getByRole("button",{name:"Download for offline use",exact:true}).click();
    await expect(page.getByText("Available offline",{exact:true})).toBeVisible(options);
    await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller),options).toBe(true);
    await navigateStyled(page,origin+"/offline");
    await expect(page.getByRole("link",{name:boardTitle,exact:true})).toBeVisible(options);
    stage="first offline pair and cancel second edit";
    measuring=true;disconnected=true;attach(page);
    await setOffline(page,true);await openOfflineBoard(page);
    const article=await articleFor(page,noteId,originalTitle,originalBody);
    assert.deepEqual(await readJournal(page),[]);
    if(geometryPending){
      stage="open eligible geometry editor in a second offline tab before the text queue exists";
      geometryPage=await page.context().newPage();attach(geometryPage);
      await setOffline(geometryPage,true);await openOfflineBoard(geometryPage);
      geometryArticle=await articleFor(geometryPage,noteId,originalTitle,originalBody);
      await expect(geometryArticle.getByRole("button",{name:"Move offline note",exact:true})).toBeEnabled(options);
      await geometryArticle.getByRole("button",{name:"Move offline note",exact:true}).click();
      await geometryArticle.getByRole("spinbutton",{name:"Offline X",exact:true}).fill("95");
      await expect(geometryArticle.getByRole("button",{name:"Save offline position",exact:true})).toBeEnabled(options);
    }
    await openEditor(article,originalTitle,originalBody);await savePair(article,firstPatch);
    let rows=await readJournal(page);assert.equal(rows.length,1);
    const first=rows[0];assert.equal(first.expectedVersion,1);assert.deepEqual(first.patch,firstPatch);
    assert.equal(first.subjectId,owner.identity.id);assert.equal(first.accountId,owner.identity.accountId);
    await openEditor(article,firstPatch.label_markdown,firstPatch.content_markdown);
    await fill(article,{label_markdown:"Cancelled draft title",content_markdown:"Cancelled draft body"});
    await article.getByRole("button",{name:"Cancel",exact:true}).click();
    assert.deepEqual(await readJournal(page),[first]);
    await expect(article.getByText(firstPatch.label_markdown,{exact:true})).toBeVisible(options);
    stage="save second full pair and third title-only successor";
    await openEditor(article,firstPatch.label_markdown,firstPatch.content_markdown);
    await savePair(article,secondPatch);
    rows=await readJournal(page);
    assert.equal(rows.length,2);assert.deepEqual(rows[0],first);
    const second=rows[1];assert.equal(second.expectedVersion,2);assert.deepEqual(second.patch,secondPatch);
    await article.getByRole("button",{name:"Rename",exact:true}).click();
    await expect(article.getByRole("textbox",{name:"Rename",exact:true})).toHaveValue(secondPatch.label_markdown);
    await article.getByRole("textbox",{name:"Rename",exact:true}).fill(thirdPatch.label_markdown);
    await article.getByRole("button",{name:"Save offline draft",exact:true}).click();
    await expect(article.getByText(thirdPatch.label_markdown,{exact:true})).toBeVisible(options);
    await expect(article.getByText(secondPatch.content_markdown,{exact:true})).toBeVisible(options);
    rows=await readJournal(page);
    assert.equal(rows.length,3);assert.deepEqual(rows.slice(0,2),[first,second]);
    const third=rows[2];assert.equal(third.expectedVersion,3);assert.deepEqual(third.patch,thirdPatch);
    assert.equal(new Set(rows.map(row=>row.id)).size,3);
    assert.equal(new Set(rows.map(row=>row.requestId)).size,3);
    for(const row of rows){assert.equal(row.state,"pending");assert.equal(row.subjectId,owner.identity.id);assert.equal(row.accountId,owner.identity.accountId);assert.equal(row.boardId,board);assert.equal(row.entityId,noteId)}
    await expect(article.getByRole("button",{name:"Edit title and body",exact:true})).toBeEnabled(options);
    await expect(article.getByRole("button",{name:"Rename",exact:true})).toBeEnabled(options);
    assert.deepEqual(await read(online,noteId),original);
    if(geometryPending){
      stage="reject stale geometry save while three exact text drafts are pending";
      await expect(article.getByRole("button",{name:"Move offline note",exact:true})).toHaveCount(0);
      await expect(article.getByRole("button",{name:"Resize offline note",exact:true})).toHaveCount(0);
      const staleSave=geometryArticle.getByRole("button",{name:"Save offline position",exact:true});
      await expect(staleSave).toBeEnabled(options);
      await staleSave.click();
      await expect(geometryArticle.getByText("Could not save offline position. The original position is unchanged.",{exact:true})).toBeVisible(options);
      await expect(geometryArticle.getByRole("spinbutton",{name:"Offline X",exact:true})).toHaveValue("95");
      assert.deepEqual(await readJournal(page),rows);
      assert.deepEqual(await readJournal(geometryPage),rows);
      assert.deepEqual(await read(online,noteId),original);
      assert.deepEqual(trace,[]);assert.deepEqual(offlineWrites,[]);assert.deepEqual(unexpectedWrites,[]);
      await geometryPage.screenshot({path:join(evidence,"wave90-pending-geometry-rejected.png")});
      await save("wave90-pending-geometry-result",{noteId,requestIds:rows.map(row=>row.requestId),pendingCount:rows.length,
        staleMoveRejected:true,attemptedX:95,originalPosition:original.payload.properties.nodePosition.position,version:original.version,
        geometryWrites:0,queuePreserved:true,unsavedErrorVisible:true});
      await geometryPage.close();geometryPage=undefined;
    }
    await page.screenshot({path:join(evidence,evidencePrefix+"-three-saves-pending.png")});
    stage="cold offline restart preserves all three immutable rows";
    page=await restartOwner(true);attach(page);await openOfflineBoard(page);
    const journal=readJournal;
    assert.deepEqual(await journal(page),rows);
    const opened=await articleFor(page,noteId,originalTitle,originalBody);
    await expect(opened.getByText(thirdPatch.label_markdown,{exact:true})).toBeVisible(options);
    await expect(opened.getByText(secondPatch.content_markdown,{exact:true})).toBeVisible(options);
    assert.deepEqual(trace,[]);assert.deepEqual(offlineWrites,[]);
    if(downgradeOwner){
      stage="independent owner downgrades disconnected editor to Viewer";
      assert.notEqual(downgradeOwner.identity.accountId,owner.identity.accountId);
      const members=await api(downgradeOwner.page,"members?board_id="+board);assert.equal(members.status,200);
      const member=members.body.members.find(row=>row.id===owner.identity.accountId);assert.ok(member);
      assert.equal(member.role,"editor");assert.ok(Number.isInteger(member.role_version));
      const changed=await api(downgradeOwner.page,"members/role",{board_id:board,user_id:member.id,role:"viewer",expected_version:member.role_version,request_id:randomUUID()});
      assert.equal(changed.status,200);assert.equal(changed.body.assigned_role,"viewer");
      assert.deepEqual(await read(online,noteId),original);
      stage="downgraded Viewer reconnects without dispatching any draft";
      disconnected=false;await setOffline(page,false);
      await expect.poll(async()=>{const result=await api(page,"canvas?board_id="+board);assert.equal(result.status,200);return result.body.role},options).toBe("viewer");
      const deniedRows=rows.map(row=>({...row,state:"conflict"}));
      await expect.poll(()=>journal(page),options).toEqual(deniedRows);
      assert.deepEqual(trace,[]);assert.deepEqual(unexpectedWrites,[]);assert.deepEqual(offlineWrites,[]);
      assert.deepEqual(await read(online,noteId),original);
      stage="Viewer sees all retained drafts read-only after cold online restart";
      page=await restartOwner(false);owner.offlineCdp=undefined;attach(page);
      await navigateStyled(page,origin+"/offline/"+board);
      const recovered=page.locator('[aria-label="Recoverable offline drafts"]');
      await expect(recovered).toBeVisible(options);
      await expect(recovered.getByText(firstPatch.label_markdown,{exact:true})).toBeVisible(options);
      await expect(recovered.getByText(firstPatch.content_markdown,{exact:true})).toBeVisible(options);
      await expect(recovered.getByText(secondPatch.label_markdown,{exact:true})).toBeVisible(options);
      await expect(recovered.getByText(secondPatch.content_markdown,{exact:true})).toBeVisible(options);
      await expect(recovered.getByText(thirdPatch.label_markdown,{exact:true})).toBeVisible(options);
      await expect(recovered.getByText("Draft needs attention",{exact:true})).toHaveCount(3,options);
      const deniedArticle=await articleFor(page,noteId,originalTitle,originalBody);
      await expect(deniedArticle.getByRole("button",{name:"Edit title and body",exact:true})).toHaveCount(0);
      await expect(deniedArticle.getByRole("button",{name:"Move offline note",exact:true})).toHaveCount(0);
      await expect(deniedArticle.getByRole("button",{name:"Resize offline note",exact:true})).toHaveCount(0);
      assert.deepEqual(await journal(page),deniedRows);
      assert.deepEqual(await read(online,noteId),original);
      assert.deepEqual(trace,[]);assert.deepEqual(unexpectedWrites,[]);assert.deepEqual(offlineWrites,[]);
      await page.screenshot({path:join(evidence,"wave90-viewer-downgrade-retained.png")});
      await save("wave90-viewer-downgrade-result",{board,noteId,ownerAccountId:downgradeOwner.identity.accountId,
        editorAccountId:owner.identity.accountId,requestIds:rows.map(row=>row.requestId),states:deniedRows.map(row=>row.state),
        canonicalVersion:original.version,viewerMutations:0,immutableRowsRetained:true,profileRestarts:2,externalMcp:false});
      return;
    }
    if(accountSwitch){
      stage="leave the offline reader before reconnecting with pending drafts";
      assert.ok(owner.credential,"disposable owner passkey is required");
      await page.goto("about:blank");
      page=await restartOwner(false);owner.offlineCdp=undefined;
      disconnected=false;attach(page);
      await navigateStyled(page,origin+"/boards");
      assert.equal((await api(page,"me")).body.accountId,owner.identity.accountId);
      assert.deepEqual(await journal(page),rows);
      assert.deepEqual(trace,[]);
      stage="sign out and create an independent account in the same profile";
      await page.getByRole("button",{name:"Sign out",exact:true}).click();
      await expect(page).toHaveURL(origin+"/signin",options);
      await navigateStyled(page,origin+"/signup");
      await page.getByRole("button",{name:"Create account with passkey",exact:true}).click();
      await expect(page).toHaveURL(origin+"/boards",options);
      const replacement=(await api(page,"me")).body;
      assert.ok(replacement.signedIn);
      assert.notEqual(replacement.accountId,owner.identity.accountId);
      assert.notEqual(replacement.id,owner.identity.id);
      stage="replacement account cannot read or replay owner drafts";
      await navigateStyled(page,origin+"/offline");
      await expect(page.getByText("No downloaded boards for this account.",{exact:true})).toBeVisible(options);
      await navigateStyled(page,origin+"/offline/"+board);
      const unavailable=page.getByText("This board is not available offline.",{exact:true});
      await expect(unavailable).toBeVisible(options);
      const isolated=async()=>{
        await expect(page.locator('article[data-entity-id="'+noteId+'"]')).toHaveCount(0);
        await expect(page.getByText(thirdPatch.label_markdown,{exact:true})).toHaveCount(0);
        await expect(page.getByText(secondPatch.content_markdown,{exact:true})).toHaveCount(0);
        assert.deepEqual(await journal(page),rows);
        assert.deepEqual(await journal(page,replacement.accountId),[]);
        assert.deepEqual(trace,[]);assert.deepEqual(unexpectedWrites,[]);
      };
      await isolated();
      disconnected=true;await setOffline(page,true);
      await page.goto(origin+"/offline/"+board,{waitUntil:"domcontentloaded"});
      await expect(unavailable).toBeVisible(options);
      await isolated();
      disconnected=false;await setOffline(page,false);
      await expect(unavailable).toBeVisible(options);
      await isolated();
      await page.screenshot({path:join(evidence,evidencePrefix+"-replacement-isolated.png")});
      stage="sign out replacement and restore the original disposable owner";
      await navigateStyled(page,origin+"/boards");
      await page.getByRole("button",{name:"Sign out",exact:true}).click();
      await expect(page).toHaveURL(origin+"/signin",options);
      page=await restartOwner(false,owner.credential);owner.offlineCdp=undefined;attach(page);
      await navigateStyled(page,origin+"/signin");
      await page.getByRole("button",{name:"Sign in with passkey",exact:true}).click();
      await expect(page).toHaveURL(origin+"/boards",options);
      const returned=(await api(page,"me")).body;
      assert.equal(returned.accountId,owner.identity.accountId);
      assert.equal(returned.id,owner.identity.id);
      assert.deepEqual(await journal(page),rows);
      assert.deepEqual(await read(page,noteId),original);
      assert.deepEqual(trace,[]);
      stage="returned owner sees all three drafts offline";
      disconnected=true;await setOffline(page,true);await openOfflineBoard(page);
      const restored=await articleFor(page,noteId,originalTitle,originalBody);
      await expect(restored.getByText(thirdPatch.label_markdown,{exact:true})).toBeVisible(options);
      await expect(restored.getByText(secondPatch.content_markdown,{exact:true})).toBeVisible(options);
      assert.deepEqual(await journal(page),rows);
      await page.screenshot({path:join(evidence,evidencePrefix+"-owner-restored.png")});
      stage="only returned owner replays three original requests in order";
      const receipts=[];
      await page.route(endpoint,async route=>{
        try{
          const index=receipts.length;
          assert.ok(index<rows.length);
          assert.deepEqual(route.request().postDataJSON(),inputs(rows[index]));
          assert.equal(route.request().headers()["x-expected-account-id"],owner.identity.accountId);
          assert.deepEqual(await journal(page),rows.slice(index));
          const response=await route.fetch();assert.equal(response.status(),200);
          const receipt=await response.json();
          assert.equal(receipt.replayed,false);
          assert.equal(receipt.previousVersion,index+1);assert.equal(receipt.version,index+2);
          assert.ok(receipts.every(prior=>prior.receiptId!==receipt.receiptId&&prior.eventId!==receipt.eventId));
          receipts.push(receipt);await route.fulfill({response});
        }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
      });
      disconnected=false;await setOffline(page,false);
      await expect.poll(()=>receipts.length===3||!!routeError,options).toBe(true);
      assert.equal(routeError,undefined);
      await expect.poll(()=>journal(page),options).toEqual([]);
      const final=await read(page,noteId);
      assert.deepEqual(final,expected(expected(expected(original,firstPatch),secondPatch),finalPatch));
      assert.equal(final.version,4);
      assert.deepEqual(trace.map(row=>row.input),rows.map(inputs));
      assert.ok(trace.every(row=>row.account===owner.identity.accountId));
      assert.deepEqual(offlineWrites,[]);assert.deepEqual(unexpectedWrites,[]);
      await save("wave90-account-switch-result",{board,noteId,ownerAccountId:owner.identity.accountId,replacementAccountId:replacement.accountId,
        immutableRequestIds:rows.map(row=>row.requestId),replacementWrites:0,ownerDraftsRestored:true,versions:receipts.map(row=>row.version),
        finalVersion:final.version,trace,offlineWrites,unexpectedWrites,profileRestarts:3,externalMcp:false});
      return;
    }
    if(!conflict){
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
      assert.deepEqual(trace.map(row=>row.input),[firstInput]);
      await page.screenshot({path:join(evidence,evidencePrefix+"-first-ack-lost.png")});
      stage="cold online restart, exact first receipt then second and third in order";
      page=await restartOwner(false);attach(page);
      const receipts=[],replayTrace=[];
      await page.route(endpoint,async route=>{
        try{
          const input=route.request().postDataJSON(),index=replayTrace.length;
          assert.ok(index<rows.length);replayTrace.push(input);
          assert.deepEqual(input,inputs(rows[index]));
          assert.deepEqual(await journal(page),rows.slice(index));
          const response=await route.fetch();assert.equal(response.status(),200);
          const body=await response.json();
          if(index===0)assert.deepEqual(body,{...lost,replayed:true});
          else{
            assert.equal(body.replayed,false);assert.equal(body.previousVersion,index+1);assert.equal(body.version,index+2);
            assert.ok(receipts.every(prior=>prior.receiptId!==body.receiptId&&prior.eventId!==body.eventId));
          }
          receipts.push(body);await route.fulfill({response});
        }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
      });
      await navigateStyled(page,origin+"/offline/"+board);
      await expect.poll(()=>receipts.length===3||!!routeError,options).toBe(true);assert.equal(routeError,undefined);
      await expect.poll(()=>journal(page),options).toEqual([]);
      const final=await read(online,noteId),expectedSecond=expected(committedFirst,secondPatch);
      assert.deepEqual(final,expected(expectedSecond,finalPatch));assert.equal(final.version,4);
      assert.deepEqual(trace.map(row=>row.input),[firstInput,...rows.map(inputs)]);
      assert.ok(trace.every(row=>row.account===owner.identity.accountId));
      assert.deepEqual(offlineWrites,[]);assert.deepEqual(unexpectedWrites,[]);
      assert.equal(receipts[1].payload.content.markdown,secondPatch.content_markdown);
      assert.equal(receipts[2].payload.content.markdown,secondPatch.content_markdown);
      await save("wave89-ordered-replay-canonical-proof",{first,second,third,committedFirst,final,lostReceipt:lost,receipts,trace,offlineWrites,unexpectedWrites});
      stage="visible final canonical Sheet title/body";
      await navigateStyled(page,boardUrl);
      await expect(page.getByText(finalPatch.content_markdown,{exact:true})).toBeVisible(options);
      await expect(page.getByRole("button",{name:finalPatch.label_markdown,exact:true})).toBeVisible(options);
      await page.screenshot({path:join(evidence,evidencePrefix+"-resolved.png")});
      await save("wave89-ordered-replay-result",{board,noteId,first,second,third,original,committedFirst,final,lostReceipt:lost,replayedReceipt:receipts[0],receipts,
        trace,replayTrace,offlineWrites,unexpectedWrites,profileRestarts:2,cancelPreserved:true,exactReplay:true,
        versions:receipts.map(row=>row.version),sameOwnerObserver:true,externalMcp:false});
      return;
    }
    stage="independent same-owner tab commits competing canonical edit";
    const remote=await api(online,"canvas/patch",{board_id:board,entity_id:noteId,expected_version:1,request_id:randomUUID(),field_patch:competingPatch});
    assert.equal(remote.status,200);
    const canonical=await read(online,noteId);assert.deepEqual(canonical,expected(original,competingPatch));
    assert.equal(canonical.version,2);
    stage="real stale first request conflicts; successor must never dispatch";
    let denied;
    await page.route(endpoint,async route=>{
      try{
        const input=route.request().postDataJSON();assert.deepEqual(input,inputs(first));
        assert.equal(denied,undefined);
        const response=await route.fetch();assert.equal(response.status(),409);
        denied={status:response.status(),input};await route.fulfill({response});
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    disconnected=false;await setOffline(page,false);
    await expect.poll(()=>!!denied||!!routeError,options).toBe(true);assert.equal(routeError,undefined);
    const originalConflicts=[{...first,state:"conflict"},second,third];
    await expect.poll(()=>journal(page),options).toEqual(originalConflicts);
    assert.deepEqual(trace.map(row=>row.input),[inputs(first)]);
    assert.deepEqual(await read(online,noteId),canonical);
    await page.unroute(endpoint);
    const reviewPanel=()=>page.locator('article[data-conflict-entity-id="'+noteId+'"]');
    const review=async()=>{
      await reviewPanel().getByRole("button",{name:"Review conflict",exact:true}).click();
      const panel=reviewPanel().getByRole("region",{name:"Review conflict",exact:true});
      const current=panel.getByRole("region",{name:"Current Jazz version 2",exact:true});
      const proposed=panel.getByRole("region",{name:"Proposed draft",exact:true});
      const one=panel.getByRole("region",{name:"First saved draft",exact:true});
      const two=panel.getByRole("region",{name:"Second saved draft",exact:true});
      const three=panel.getByRole("region",{name:"Saved draft 3",exact:true});
      await expect(current.getByText(competingPatch.label_markdown,{exact:true})).toBeVisible(options);
      await expect(current.getByText(competingPatch.content_markdown,{exact:true})).toBeVisible(options);
      await expect(one.getByText(firstPatch.label_markdown,{exact:true})).toBeVisible(options);
      await expect(one.getByText(firstPatch.content_markdown,{exact:true})).toBeVisible(options);
      await expect(two.getByText(secondPatch.label_markdown,{exact:true})).toBeVisible(options);
      await expect(two.getByText(secondPatch.content_markdown,{exact:true})).toBeVisible(options);
      await expect(three.getByText(thirdPatch.label_markdown,{exact:true})).toBeVisible(options);
      await expect(three.getByText("Body unchanged by this save.",{exact:true})).toBeVisible(options);
      await expect(proposed.getByText(finalPatch.label_markdown,{exact:true})).toBeVisible(options);
      await expect(proposed.getByText(finalPatch.content_markdown,{exact:true})).toBeVisible(options);
      await expect(panel.getByRole("button",{name:"Apply draft",exact:true})).toBeEnabled(options);
      return panel;
    };
    stage="explicit review cancel leaves both originals unchanged";
    let panel=await review();
    await page.screenshot({path:join(evidence,keepCurrent?"wave90-keep-review.png":"wave89-sequence-review.png")});
    await panel.getByRole("button",{name:"Cancel",exact:true}).click();
    await expect(panel).toHaveCount(0,options);
    assert.deepEqual(await journal(page),originalConflicts);
    assert.deepEqual(trace.map(row=>row.input),[inputs(first)]);
    assert.deepEqual(await read(online,noteId),canonical);
    stage="cold restart and fresh review of both retained drafts";
    page=await restartOwner(false);attach(page);
    await navigateStyled(page,origin+"/offline/"+board);
    assert.deepEqual(await journal(page),originalConflicts);
    panel=await review();
    assert.deepEqual(trace.map(row=>row.input),[inputs(first)]);
    if (keepCurrent) {
      stage="keep canonical values after reviewing three saved drafts";
      await panel.getByRole("button",{name:"Keep current",exact:true}).click();
      await expect.poll(()=>journal(page),options).toEqual([]);
      page=await restartOwner(false);
      attach(page);
      await navigateStyled(page,origin+"/offline/"+board);
      assert.deepEqual(await journal(page),[]);
      assert.deepEqual(await read(online,noteId),canonical);
      assert.deepEqual(trace.map(row=>row.input),[inputs(first)]);
      assert.deepEqual(offlineWrites,[]);
      assert.deepEqual(unexpectedWrites,[]);
      await save("wave90-keep-current",{noteId,version:canonical.version,discarded:originalConflicts.map(row=>row.requestId),writesAfterReview:0});
      return;
    }
    stage="explicit apply pair composition, lose actual replacement receipt";
    let lost,firstInput;
    await page.route(endpoint,async route=>{
      try{
        const input=route.request().postDataJSON();
        assert.equal(lost,undefined);firstInput=input;
        assert.equal(input.board_id,board);assert.equal(input.entity_id,noteId);assert.equal(input.expected_version,2);
        assert.ok(rows.every(row=>row.requestId!==input.request_id));
        assert.deepEqual(input.field_patch,finalPatch);
        const local=await journal(page);assert.equal(local.length,1);
        assert.equal(local[0].requestId,input.request_id);assert.equal(local[0].reviewedFrom,first.requestId);
        assert.equal(local[0].expectedVersion,2);assert.deepEqual(local[0].patch,finalPatch);
        const response=await route.fetch();assert.equal(response.status(),200);
        lost=await response.json();assert.equal(lost.replayed,false);assert.equal(lost.previousVersion,2);assert.equal(lost.version,3);
        await route.abort("failed");
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    await panel.getByRole("button",{name:"Apply draft",exact:true}).click();
    await expect.poll(()=>!!lost||!!routeError,options).toBe(true);assert.equal(routeError,undefined);
    const pending=await journal(page);assert.equal(pending.length,1);
    const replacement=pending[0];assert.equal(replacement.state,"pending");assert.equal(replacement.expectedVersion,2);
    assert.equal(replacement.subjectId,owner.identity.id);assert.equal(replacement.accountId,owner.identity.accountId);
    assert.equal(replacement.requestId,firstInput.request_id);assert.equal(replacement.reviewedFrom,first.requestId);
    assert.deepEqual(replacement.patch,finalPatch);
    const committed=await read(online,noteId);assert.deepEqual(committed,expected(canonical,finalPatch));assert.equal(committed.version,3);
    assert.deepEqual(trace.map(row=>row.input),[inputs(first),firstInput]);
    await page.screenshot({path:join(evidence,"wave89-sequence-replacement-pending.png")});
    stage="third cold restart recovers exact replacement receipt";
    page=await restartOwner(false);attach(page);
    let replay,replayedInput;
    await page.route(endpoint,async route=>{
      try{
        const input=route.request().postDataJSON();replayedInput=input;
        assert.deepEqual(input,firstInput);assert.deepEqual(await journal(page),[replacement]);
        const response=await route.fetch();assert.equal(response.status(),200);
        replay=await response.json();assert.deepEqual(replay,{...lost,replayed:true});
        await route.fulfill({response});
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    await navigateStyled(page,origin+"/offline/"+board);
    await expect.poll(()=>!!replay||!!routeError,options).toBe(true);assert.equal(routeError,undefined);
    await expect.poll(()=>journal(page),options).toEqual([]);
    await expect(reviewPanel()).toHaveCount(0,options);
    assert.deepEqual(await read(online,noteId),committed);
    assert.deepEqual(trace.map(row=>row.input),[inputs(first),firstInput,firstInput]);
    assert.ok(trace.every(row=>row.account===owner.identity.accountId));
    assert.ok(trace.every(row=>row.input.request_id!==second.requestId&&row.input.request_id!==third.requestId));
    assert.deepEqual(offlineWrites,[]);assert.deepEqual(unexpectedWrites,[]);
    await save("wave89-ordered-conflict-canonical-proof",{first,second,third,originalConflicts,canonical,replacement,committed,lost,replay,trace,offlineWrites,unexpectedWrites});
    stage="visible final canonical Sheet title/body";
    await navigateStyled(page,boardUrl);
    await expect(page.getByText(finalPatch.content_markdown,{exact:true})).toBeVisible(options);
    await expect(page.getByRole("button",{name:finalPatch.label_markdown,exact:true})).toBeVisible(options);
    await page.screenshot({path:join(evidence,"wave89-sequence-resolved.png")});
    await save("wave89-ordered-conflict-result",{board,noteId,first,second,third,originalConflicts,original,canonical,replacement,committed,
      lostReceipt:lost,replayedReceipt:replay,firstInput,replayedInput,denied,trace,offlineWrites,unexpectedWrites,profileRestarts:3,
      cancelPreserved:true,exactReplay:true,secondOriginalDispatched:false,thirdOriginalDispatched:false,versionIncrement:1,reviewedVersion:2,sameOwnerObserver:true,externalMcp:false});
  }catch(error){
    await save(evidencePrefix+"-failure",{stage,trace,offlineWrites,unexpectedWrites,routeError}).catch(()=>{});
    throw error;
  }finally{await geometryPage?.close().catch(()=>{});await page?.unroute(endpoint).catch(()=>{});await observer?.close().catch(()=>{})}
}
