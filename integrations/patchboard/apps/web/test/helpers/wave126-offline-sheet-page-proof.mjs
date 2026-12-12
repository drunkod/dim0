import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function wave126OfflineSheetPageProof({owner,viewer,board,boardTitle,origin,api,authorize,connect,success,save,restartOwner,lostAck=false}){
  const opt={timeout:30000},boardUrl=origin+"/boards/"+board,offlineUrl=origin+"/offline/"+board;
  const parent=randomUUID(),mid=randomUUID(),pageId=randomUUID(),parentTitle="Wave126 downloaded Sheet",midTitle="Wave126 existing subpage",pageTitle="Wave126 existing nested leaf";
  const originalBody="Wave126 original page body",body="Wave126 durable offline page body";
  const parentBody="Wave126 parent unchanged\n\n:::page "+mid+"\n"+midTitle+"\n:::";
  const midBody="Wave126 subpage unchanged\n\n:::page "+pageId+"\n"+pageTitle+"\n:::";
  const endpoint="**/patchboard-private/api/canvas/patch";
  let page=owner.page,reader,offline=false,measuring=false,routeError,committedReceipt,replayReceipt,mcpReplay;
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
    await expect(page.locator('article[data-entity-id="'+pageId+'"]')).toHaveCount(0,opt);
    await page.getByRole("link",{name:"Open Sheet pages "+midTitle,exact:true}).click();
    await expect(page).toHaveURL(u=>u.pathname==="/offline/"+board&&u.searchParams.get("root_id")===mid,opt);
    await expect(page.getByRole("heading",{name:midTitle,exact:true})).toBeVisible(opt);
    const parentLink=page.getByRole("link",{name:"Parent Sheet",exact:true});
    await expect(parentLink).toHaveCount(1,opt);
    assert.ok((await parentLink.getAttribute("href")).includes("root_id="+parent));
    await parentLink.click();await expect(page.getByRole("heading",{name:parentTitle,exact:true})).toBeVisible(opt);
    await page.getByRole("link",{name:"Open Sheet pages "+midTitle,exact:true}).click();
    await expect(page.getByRole("heading",{name:midTitle,exact:true})).toBeVisible(opt);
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
    const intermediate=await api(page,"canvas/create-sheet-child",{board_id:board,id:mid,sheet_parent_id:parent,title:midTitle,markdown:midBody,request_id:randomUUID()});
    assert.equal(intermediate.status,200,JSON.stringify(intermediate));assert.equal(intermediate.body.entities[0].sheetParentId,parent);
    const child=await api(page,"canvas/create-sheet-child",{board_id:board,id:pageId,sheet_parent_id:mid,title:pageTitle,markdown:originalBody,request_id:randomUUID()});
    assert.equal(child.status,200,JSON.stringify(child));assert.equal(child.body.entities[0].sheetParentId,mid);
    const original=await inventory(page);assert.equal(original.length,3);
    const before=original.find(row=>row.id===pageId),rootBefore=original.find(row=>row.id===parent),midBefore=original.find(row=>row.id===mid);
    assert.equal(before.version,1);assert.equal(before.payload.sheetParentId,mid);assert.equal(midBefore.payload.sheetParentId,parent);assert.equal(midBefore.payload.content.markdown,midBody);assert.equal(midBefore.version,1);assert.equal(rootBefore.version,1);assert.ok(!Object.hasOwn(before.payload,"parentId"));
    assert.equal(rootBefore.payload.content.markdown,parentBody);
    assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
    const invite=await api(page,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
    const token=new URL(invite.body.invite_url).searchParams.get("invite");assert.ok(token);
    assert.equal((await api(viewer.page,"join",{board_id:board,token})).status,200);
    reader=await connect(await authorize(viewer,board,"board:read","Wave126 independent Sheet page Viewer"));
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
    // A parent transition or article collapse must not silently discard the
    // editor. Cancel unlocks both without creating a durable operation.
    const up=page.getByRole("link",{name:"Parent Sheet",exact:true});
    const toggle=a.getByRole("button",{name:"Open note "+pageTitle,exact:true});
    const input=a.getByRole("textbox",{name:"Offline Markdown draft",exact:true});
    await a.getByRole("button",{name:"Edit offline Markdown",exact:true}).click();
    await input.fill("Transient unsaved text");
    await expect(up).toHaveAttribute("aria-disabled","true",opt);
    assert.equal(await up.getAttribute("href"),null);
    await expect(toggle).toBeDisabled(opt);
    await expect(input).toHaveValue("Transient unsaved text",opt);
    assert.deepEqual(await journal(page),[]);
    await a.getByRole("button",{name:"Cancel",exact:true}).click();
    await expect(toggle).toBeEnabled(opt);
    await expect(up).toHaveAttribute("href",new RegExp("root_id="+parent),opt);
    assert.deepEqual(await journal(page),[]);
    await a.getByRole("button",{name:"Edit offline Markdown",exact:true}).click();
    await expect(input).toHaveValue(originalBody,opt);
    await a.getByRole("textbox",{name:"Offline Markdown draft",exact:true}).fill(body);
    await a.getByRole("button",{name:"Save offline draft",exact:true}).click();
    await expect.poll(()=>journal(page).then(rows=>rows.length),opt).toBe(1);
    await expect(up).toHaveAttribute("href",new RegExp("root_id="+parent),opt);
    const [row]=await journal(page);
    assert.deepEqual(row.patch,{content_markdown:body});assert.equal(row.expectedVersion,1);
    assert.equal(row.entityId,pageId);assert.equal(row.sheetParentId,mid);assert.deepEqual(row.sheetAncestry,[{id:mid,version:1},{id:parent,version:1}]);assert.equal(row.subjectId,owner.identity.id);
    assert.equal(row.sheetAncestryGuard,true);assert.equal(row.accountId,owner.identity.accountId);assert.equal(row.boardId,board);assert.equal(row.state,"pending");assert.equal(row.boundBody,true);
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
    const committed={...before,version:2,updatedBy:owner.identity.accountId,payload:{...before.payload,version:2,content:{...before.payload.content,markdown:body}}};
    const expected=original.map(r=>r.id===pageId?committed:r);
    const request={board_id:board,entity_id:pageId,expected_version:1,request_id:row.requestId,field_patch:row.patch,sheet_ancestry:row.sheetAncestry};
    await page.route(endpoint,async route=>{
      try{
        assert.equal(committedReceipt,undefined);assert.deepEqual(route.request().postDataJSON(),request);
        assert.equal(route.request().headers()["x-expected-account-id"],owner.identity.accountId);
        assert.deepEqual(await journal(page),[row]);
        const response=await route.fetch();assert.equal(response.status(),200);
        committedReceipt=await response.json();
        const receiptId=hashId("dim0:canvas-patch:receipt:v1",board,row.accountId,row.requestId);
        assert.deepEqual(committedReceipt,{...committed,receiptId,eventId:hashId("dim0:canvas-patch:event:v1",receiptId),previousVersion:1,replayed:false});
        await assertInventory(expected);if(lostAck)await route.abort("failed");else await route.fulfill({response});
      }catch(error){routeError=error;await route.abort().catch(()=>{})}
    });
    offline=false;await setOffline(false);
    if(lostAck){
      await expect.poll(()=>{if(routeError)throw routeError;return !!committedReceipt},opt).toBe(true);
      await assertInventory(expected);
      assert.deepEqual(await journal(page),[row]);assert.equal(writes.length,1);
      offline=true;await setOffline(true);
      await page.unroute(endpoint);
      page=await restartOwner(true);attach(page);await openOffline();
      assert.deepEqual(await journal(page),[row]);
      await expect((await article()).getByText(body,{exact:true})).toBeVisible(opt);
      await page.route(endpoint,async route=>{
        try{
          assert.equal(replayReceipt,undefined);assert.equal(route.request().postData(),writes[0].bytes);
          assert.deepEqual(route.request().postDataJSON(),request);assert.deepEqual(await journal(page),[row]);
          assert.equal(route.request().headers()["x-expected-account-id"],owner.identity.accountId);
          const response=await route.fetch();assert.equal(response.status(),200);
          replayReceipt=await response.json();assert.deepEqual(replayReceipt,{...committedReceipt,replayed:true});
          await assertInventory(expected);await route.fulfill({response});
        }catch(error){routeError=error;await route.abort().catch(()=>{})}
      });
      offline=false;await setOffline(false);
    }
    await expect.poll(async()=>{if(routeError)throw routeError;return (await journal(page)).length},opt).toBe(0);
    assert.ok(committedReceipt);assert.equal(writes.length,lostAck?2:1);assert.deepEqual(writes[0].input,request);
    if(lostAck){
      assert.ok(replayReceipt);assert.equal(writes[0].bytes,writes[1].bytes);
      assert.deepEqual(writes[1].input,request);
    }
    assert.deepEqual(offlineWrites,[]);assert.deepEqual(unexpectedWrites,[]);
    await page.unroute(endpoint);measuring=false;
    if(lostAck){
      const writer=await connect(await authorize(owner,board,"board:read board:write","Wave127 exact guarded MCP receipt replay"));
      try{
        const result=await writer.callTool({name:"patch_canvas_entity",arguments:request});
        mcpReplay=success(result);assert.deepEqual(mcpReplay,{...committedReceipt,replayed:true});
        await assertInventory(expected);
      }finally{await writer.close()}
    }
    assert.deepEqual(await inventory(page),expected);await assertInventory(expected);assert.deepEqual(await get(parent),rootBefore);assert.deepEqual(await get(mid),midBefore);
    await navigateStyled(viewer.page,boardUrl+"/sheets/"+pageId);
    const editor=viewer.page.locator(".tiptap-editor:not(.sheet-inline-tiptap) .tiptap");
    await expect(editor).toContainText(body,opt);await expect(editor).toHaveAttribute("contenteditable","false",opt);
    await viewer.page.reload({waitUntil:"load"});await expect(editor).toContainText(body,opt);
    await assertInventory(expected);
    const proof={board,parent,mid,pageId,ancestry:row.sheetAncestry,original,committed:expected,row,request,receipt:committedReceipt,coldRestart:true,offlineWrites,unexpectedWrites,patchCount:writes.length,independentViewerReload:true,...(lostAck?{lostAck:true,secondColdRestart:true,exactReplayBytes:true,replayReceipt,mcpReplay,committedWrites:1}: {})};
    await save(lostAck?"wave127-atomic-sheet-result":"wave126-offline-sheet-page-result",proof);
    console.log(lostAck?"WAVE127_ATOMIC_SHEET_HELIUM_PASS":"WAVE126_OFFLINE_SHEET_PAGE_PASS",JSON.stringify({pageId,parent,mid,version:2,patchCount:writes.length,committedWrites:1,coldRestart:true,independentViewerReload:true,exactReplay:lostAck}));
    return proof;
  }finally{if(reader)await reader.close();if(offline)await setOffline(false).catch(()=>{});await page.bringToFront().catch(()=>{})}
}
