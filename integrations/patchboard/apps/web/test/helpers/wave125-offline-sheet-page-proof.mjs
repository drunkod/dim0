import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function wave125OfflineSheetPageProof({owner,peer,viewer,board,boardTitle,origin,api,authorize,connect,success,save,restartOwner}){
  const opt={timeout:30000},boardUrl=origin+"/boards/"+board,offlineUrl=origin+"/offline/"+board;
  const parent=randomUUID(),pageId=randomUUID(),parentTitle="Wave125 downloaded Sheet",pageTitle="Wave125 existing page";
  const originalBody="Wave125 original page body",body="Wave125 durable offline page body";
  const parentBody="Wave125 parent unchanged\n\n:::page "+pageId+"\n"+pageTitle+"\n:::";
  const endpoint="**/patchboard-private/api/canvas/patch";
  let page=owner.page,reader,offline=false,measuring=false,routeError,committedReceipt,recovery,staleReceipt;
  const writes=[],offlineWrites=[],unexpectedWrites=[];
  const attach=target=>target.on("request",r=>{
    const u=new URL(r.url());if(u.origin!==origin||r.method()!=="POST")return;
    if(offline&&u.pathname.startsWith("/patchboard-private/api/"))offlineWrites.push(u.pathname);
    if(!measuring)return;
    if(u.pathname==="/patchboard-private/api/canvas/patch")writes.push({bytes:r.postData(),input:r.postDataJSON(),account:r.headers()["x-expected-account-id"]});
    else if(u.pathname.startsWith("/patchboard-private/api/canvas/")&&u.pathname!=="/patchboard-private/api/canvas/presence")unexpectedWrites.push(u.pathname);
  });
  const journal=target=>target.evaluate(async({boardId,accountId})=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result)});
    try{return await new Promise((resolve,reject)=>{
      const req=db.transaction("jazz_note_outbox","readonly").objectStore("jazz_note_outbox").index("by-account-board").getAll(IDBKeyRange.only(JSON.stringify([accountId,boardId])));
      req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result);
    })}finally{db.close()}
  },{boardId:board,accountId:owner.identity.accountId});
  const inventory=async target=>{const r=await api(target,"canvas?board_id="+board);assert.equal(r.status,200);return r.body.entities.sort((a,b)=>a.id.localeCompare(b.id))};
  const get=async id=>success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}));
  const assertInventory=async expected=>{
    assert.deepEqual(await inventory(viewer.page),expected);
    const listed=success(await reader.callTool({name:"list_canvas_entities",arguments:{board_id:board,limit:500}}));
    assert.deepEqual(listed.entities.sort((a,b)=>a.id.localeCompare(b.id)),expected);
    for(const row of expected)assert.deepEqual(await get(row.id),row);
  };
  const setOffline=async value=>{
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
    await expect(page).toHaveURL(offlineUrl,opt);
    await expect(page.locator('article[data-entity-id="'+pageId+'"]')).toHaveCount(0,opt);
    await page.getByRole("link",{name:"Open Sheet pages "+parentTitle,exact:true}).click();
    await expect(page).toHaveURL(u=>u.pathname==="/offline/"+board&&u.searchParams.get("root_id")===parent,opt);
    await expect(page.getByRole("heading",{name:parentTitle,exact:true})).toBeVisible(opt);
  };
  const article=async()=>{
    const a=page.locator('article[data-entity-id="'+pageId+'"]');
    await expect(a).toBeVisible(opt);const b=a.getByRole("button",{name:"Open note "+pageTitle,exact:true});
    if(await b.getAttribute("aria-expanded")!=="true")await b.click();
    return a;
  };
  const assertNoOtherEdits=async a=>{
    for(const name of ["Rename","Edit title and body","Move offline note","Resize offline note"])await expect(a.getByRole("button",{name,exact:true})).toHaveCount(0,opt);
  };
  const hashId=(...parts)=>{
    const bytes=createHash("sha256").update(parts.join("\0")).digest().subarray(0,16);bytes[6]=(bytes[6]&15)|0x50;bytes[8]=(bytes[8]&63)|0x80;
    const h=bytes.toString("hex");return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-");
  };
  try{
    await navigateStyled(page,boardUrl);
    const root=await api(page,"canvas/write-note",{board_id:board,id:parent,title:parentTitle,markdown:parentBody,note_type:"sheet",x:40,y:40});
    assert.equal(root.status,201,JSON.stringify(root));
    const child=await api(page,"canvas/create-sheet-child",{board_id:board,id:pageId,sheet_parent_id:parent,title:pageTitle,markdown:originalBody,request_id:randomUUID()});
    assert.equal(child.status,200,JSON.stringify(child));assert.equal(child.body.entities[0].sheetParentId,parent);
    const original=await inventory(page);assert.equal(original.length,2);
    const before=original.find(row=>row.id===pageId),rootBefore=original.find(row=>row.id===parent);
    assert.equal(before.version,1);assert.equal(before.payload.sheetParentId,parent);assert.ok(!Object.hasOwn(before.payload,"parentId"));
    assert.equal(rootBefore.payload.content.markdown,parentBody);
    assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
    const invite=await api(page,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
    const token=new URL(invite.body.invite_url).searchParams.get("invite");assert.ok(token);
    assert.equal((await api(viewer.page,"join",{board_id:board,token})).status,200);
    const editInvite=await api(page,"invite",{board_id:board,role:"editor"});assert.equal(editInvite.status,201);
    const editToken=new URL(editInvite.body.invite_url).searchParams.get("invite");assert.ok(editToken);
    assert.equal((await api(peer.page,"join",{board_id:board,token:editToken})).status,200);
    assert.equal(new Set([owner.identity.accountId,peer.identity.accountId,viewer.identity.accountId]).size,3);
    reader=await connect(await authorize(viewer,board,"board:read","Wave125 independent Sheet page Viewer"));
    const names=(await reader.listTools()).tools.map(t=>t.name);
    assert.ok(names.includes("get_canvas_entity")&&names.includes("list_canvas_entities"));
    assert.ok(!names.includes("patch_canvas_entity")&&!names.includes("create_sheet_child"));
    await assertInventory(original);
    await page.getByRole("button",{name:"Download for offline use",exact:true}).click();
    await expect(page.getByText("Available offline",{exact:true})).toBeVisible(opt);
    await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller),opt).toBe(true);
    await navigateStyled(page,origin+"/offline");
    measuring=true;offline=true;attach(page);
    await setOffline(true);await openOffline();
    const a=await article();await expect(a.getByText(originalBody,{exact:true})).toBeVisible(opt);await assertNoOtherEdits(a);
    await a.getByRole("button",{name:"Edit offline Markdown",exact:true}).click();
    await a.getByRole("textbox",{name:"Offline Markdown draft",exact:true}).fill(body);
    await a.getByRole("button",{name:"Save offline draft",exact:true}).click();
    await expect.poll(()=>journal(page).then(rows=>rows.length),opt).toBe(1);
    const [row]=await journal(page);
    assert.deepEqual(row.patch,{content_markdown:body});assert.equal(row.expectedVersion,1);
    assert.equal(row.entityId,pageId);assert.equal(row.sheetParentId,parent);assert.equal(row.subjectId,owner.identity.id);
    assert.equal(row.accountId,owner.identity.accountId);assert.equal(row.boardId,board);assert.equal(row.state,"pending");assert.equal(row.boundBody,true);
    assert.equal(row.geometryParentId,undefined);assert.equal(row.mixedAfter,undefined);assert.equal(row.reviewedFrom,undefined);
    await expect(a.getByText(body,{exact:true})).toBeVisible(opt);await expect(a.getByText("Pending sync",{exact:true})).toBeVisible(opt);
    await expect(a.getByRole("button",{name:"Edit offline Markdown",exact:true})).toHaveCount(0,opt);
    await assertInventory(original);
    page=await restartOwner(true);attach(page);await openOffline();
    assert.deepEqual(await journal(page),[row]);const restored=await article();
    await expect(restored.getByText(body,{exact:true})).toBeVisible(opt);
    await expect(restored.getByText("Pending sync",{exact:true})).toBeVisible(opt);await assertNoOtherEdits(restored);
    await expect(restored.getByRole("button",{name:"Edit offline Markdown",exact:true})).toHaveCount(0,opt);
    await assertInventory(original);
    const competingBody="Wave125 independent editor body";
    const competingResponse=await api(peer.page,"canvas/patch",{board_id:board,entity_id:pageId,expected_version:1,request_id:randomUUID(),field_patch:{content_markdown:competingBody}});
    assert.equal(competingResponse.status,200);assert.equal(competingResponse.body.version,2);
    const competing={...before,version:2,updatedBy:peer.identity.accountId,payload:{...before.payload,version:2,content:{...before.payload.content,markdown:competingBody}}};
    const competingRows=original.map(r=>r.id===pageId?competing:r);
    await assertInventory(competingRows);
    const request={board_id:board,entity_id:pageId,expected_version:1,request_id:row.requestId,field_patch:row.patch};
    await page.route(endpoint,async route=>{
      try{
        assert.equal(staleReceipt,undefined);assert.deepEqual(route.request().postDataJSON(),request);
        assert.equal(route.request().headers()["x-expected-account-id"],owner.identity.accountId);
        assert.deepEqual(await journal(page),[row]);
        const response=await route.fetch();assert.equal(response.status(),409);
        staleReceipt=await response.json();assert.deepEqual(staleReceipt,{error:"Canvas version conflict"});
        await assertInventory(competingRows);await route.fulfill({response});
      }catch(error){routeError=error;await route.abort().catch(()=>{})}
    });
    offline=false;await setOffline(false);
    await expect.poll(async()=>{if(routeError)throw routeError;return (await journal(page))[0]?.state},opt).toBe("conflict");
    const conflict={...row,state:"conflict",sheetStale:true};
    assert.deepEqual(await journal(page),[conflict]);assert.equal(writes.length,1);assert.deepEqual(writes[0].input,request);
    await page.unroute(endpoint);
    await assertInventory(competingRows);
    // Cold offline reopen again: the exact rejected request and explicit
    // confirmation control must survive the second browser restart.
    offline=true;await setOffline(true);
    page=await restartOwner(true);attach(page);await openOffline();
    assert.deepEqual(await journal(page),[conflict]);
    const conflictCard=page.locator('article[data-conflict-entity-id="'+pageId+'"]');
    await expect(conflictCard).toHaveCount(1,opt);
    await expect(conflictCard.getByText(body,{exact:true})).toBeVisible(opt);
    await expect(conflictCard.getByRole("button",{name:"Review conflict",exact:true})).toBeDisabled(opt);
    offline=false;await setOffline(false);
    await expect(conflictCard.getByRole("button",{name:"Review conflict",exact:true})).toBeEnabled(opt);
    assert.deepEqual(await journal(page),[conflict]);assert.equal(writes.length,1);
    await conflictCard.getByRole("button",{name:"Review conflict",exact:true}).click();
    const review=conflictCard.getByRole("region",{name:"Review conflict",exact:true});
    await expect(review.getByRole("region",{name:"Current Jazz version 2",exact:true}).getByText(competingBody,{exact:true})).toBeVisible(opt);
    await expect(review.getByRole("region",{name:"Proposed draft",exact:true}).getByText(body,{exact:true})).toBeVisible(opt);
    await expect(review.getByRole("button",{name:"Apply draft",exact:true})).toBeEnabled(opt);
    await review.getByRole("button",{name:"Cancel",exact:true}).click();
    assert.deepEqual(await journal(page),[conflict]);assert.equal(writes.length,1);await assertInventory(competingRows);
    await conflictCard.getByRole("button",{name:"Review conflict",exact:true}).click();
    await expect(review.getByRole("button",{name:"Apply draft",exact:true})).toBeEnabled(opt);
    const committed={...competing,version:3,updatedBy:owner.identity.accountId,payload:{...competing.payload,version:3,content:{...competing.payload.content,markdown:body}}};
    const expected=original.map(r=>r.id===pageId?committed:r);
    await page.route(endpoint,async route=>{
      try{
        assert.equal(committedReceipt,undefined);
        const pending=await journal(page);assert.equal(pending.length,1);recovery=pending[0];
        assert.equal(recovery.state,"pending");assert.equal(recovery.expectedVersion,2);
        assert.equal(recovery.sheetParentId,parent);assert.equal(recovery.boundBody,true);assert.equal(recovery.sheetStale,undefined);
        assert.equal(recovery.reviewedFrom,row.requestId);assert.notEqual(recovery.requestId,row.requestId);
        assert.equal(recovery.accountId,row.accountId);assert.equal(recovery.subjectId,row.subjectId);assert.equal(recovery.entityId,pageId);assert.equal(recovery.boardId,board);
        assert.deepEqual(recovery.patch,row.patch);
        assert.deepEqual(route.request().postDataJSON(),{...request,expected_version:2,request_id:recovery.requestId});
        assert.equal(route.request().headers()["x-expected-account-id"],owner.identity.accountId);
        const response=await route.fetch();assert.equal(response.status(),200);
        committedReceipt=await response.json();
        const receiptId=hashId("dim0:canvas-patch:receipt:v1",board,recovery.accountId,recovery.requestId);
        assert.deepEqual(committedReceipt,{...committed,receiptId,eventId:hashId("dim0:canvas-patch:event:v1",receiptId),previousVersion:2,replayed:false});
        await assertInventory(expected);await route.fulfill({response});
      }catch(error){routeError=error;await route.abort().catch(()=>{})}
    });
    await review.getByRole("button",{name:"Apply draft",exact:true}).click();
    await expect.poll(async()=>{if(routeError)throw routeError;return (await journal(page)).length},opt).toBe(0);
    assert.ok(committedReceipt);assert.equal(writes.length,2);
    assert.deepEqual(writes[1].input,{...request,expected_version:2,request_id:recovery.requestId});
    assert.deepEqual(offlineWrites,[]);assert.deepEqual(unexpectedWrites,[]);
    await page.unroute(endpoint);measuring=false;
    assert.deepEqual(await inventory(page),expected);await assertInventory(expected);assert.deepEqual(await get(parent),rootBefore);
    await navigateStyled(viewer.page,boardUrl+"/sheets/"+pageId);
    const editor=viewer.page.locator(".tiptap-editor:not(.sheet-inline-tiptap) .tiptap");
    await expect(editor).toContainText(body,opt);await expect(editor).toHaveAttribute("contenteditable","false",opt);
    await viewer.page.reload({waitUntil:"load"});await expect(editor).toContainText(body,opt);
    await assertInventory(expected);
    const proof={board,parent,pageId,original,competing:competingRows,committed:expected,row,conflict,recovery,request,receipt:committedReceipt,coldRestart:true,conflictRestart:true,offlineWrites,unexpectedWrites,patchCount:writes.length,recoveryWrites:1,cancelPreserved:true,independentViewerReload:true};
    await save("wave125-offline-sheet-page-result",proof);
    console.log("WAVE125_OFFLINE_SHEET_PAGE_PASS",JSON.stringify({pageId,parent,version:3,patchCount:2,recoveryWrites:1,coldRestart:true,conflictRestart:true,independentViewerReload:true}));
    return proof;
  }finally{if(reader)await reader.close();if(offline)await setOffline(false).catch(()=>{});await page.bringToFront().catch(()=>{})}
}
