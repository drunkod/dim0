import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function folderBodyMoveProof({owner,editor,viewer,board,boardTitle,origin,api,authorize,connect,success,save,evidence,restartOwner}){
  const opt={timeout:30000},boardUrl=origin+"/boards/"+board,offlineUrl=origin+"/offline/"+board;
  const outer=randomUUID(),folder=randomUUID(),destination=randomUUID(),noteId=randomUUID(),sibling=randomUUID();
  const outerTitle="Wave103 outer",folderTitle="Wave103 source folder",destinationTitle="Wave103 destination",title="Wave103 folder child";
  const bodyPatch={content_markdown:"Wave103 saved nested body"},movePatch={position:{x:140,y:160}},competingTitle="Wave103 independent title";
  const paths=["/patchboard-private/api/canvas/patch","/patchboard-private/api/canvas/format"];
  const endpoint=/\/patchboard-private\/api\/canvas\/(?:patch|format)$/;
  let page=owner.page,reader,routeError,offline=false,measuring=false;
  const trace=[],offlineWrites=[],unexpectedWrites=[];
  const attach=target=>target.on("request",r=>{
    const u=new URL(r.url());if(u.origin!==origin||r.method()!=="POST")return;
    if(offline&&u.pathname.startsWith("/patchboard-private/api/"))offlineWrites.push(u.pathname);
    if(!measuring)return;
    if(paths.includes(u.pathname))trace.push({path:u.pathname,input:r.postDataJSON(),account:r.headers()["x-expected-account-id"]});
    else if(u.pathname.startsWith("/patchboard-private/api/canvas")&&u.pathname!=="/patchboard-private/api/canvas/presence")unexpectedWrites.push(u.pathname);
  });
  const journal=target=>target.evaluate(async({boardId,accountId})=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result)});
    try{return await new Promise((resolve,reject)=>{
      const req=db.transaction("jazz_note_outbox","readonly").objectStore("jazz_note_outbox").index("by-account-board").getAll(IDBKeyRange.only(JSON.stringify([accountId,boardId])));
      req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result.sort((a,b)=>a.entityId.localeCompare(b.entityId)||a.expectedVersion-b.expectedVersion));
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
  const sent=row=>({path:paths["content_markdown" in row.patch?0:1],input:{board_id:board,entity_id:row.entityId,expected_version:row.expectedVersion,request_id:row.requestId,
    ...("content_markdown" in row.patch?{field_patch:row.patch}:{patch:row.patch})},account:owner.identity.accountId});
  const actual=request=>({path:new URL(request.url()).pathname,input:request.postDataJSON(),account:request.headers()["x-expected-account-id"]});
  const hashId=(...parts)=>{
    const bytes=createHash("sha256").update(parts.join("\0")).digest().subarray(0,16);
    bytes[6]=(bytes[6]&15)|0x50;bytes[8]=(bytes[8]&63)|0x80;const h=bytes.toString("hex");
    return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-");
  };
  const verifyBody=(row,result,canonical,replayed)=>{
    const receiptId=hashId("dim0:canvas-patch:receipt:v1",row.boardId,row.accountId,row.requestId);
    assert.deepEqual(result,{...canonical,receiptId,eventId:hashId("dim0:canvas-patch:event:v1",receiptId),previousVersion:row.expectedVersion,replayed});
  };
  const verifyMove=(row,result,replayed)=>{
    const receiptId=hashId("dim0:canvas-batch:receipt:v1",row.boardId,row.accountId,row.requestId);
    assert.deepEqual(result,{receiptId,replayed,entities:[{id:row.entityId,version:row.expectedVersion+1,updatedBy:row.accountId}]});
  };
  const setOffline=async(value)=>{
    let cdp=owner.offlineCdp;
    if(!cdp){cdp=await page.context().newCDPSession(page);await cdp.send("Network.enable");owner.offlineCdp=cdp}
    await page.context().setOffline(value);
    await cdp.send("Network.emulateNetworkConditions",{offline:value,latency:0,downloadThroughput:value?0:-1,uploadThroughput:value?0:-1});
    await expect.poll(()=>page.evaluate(()=>navigator.onLine),opt).toBe(!value);
  };
  const openFolder=async()=>{
    await page.getByRole("link",{name:"Open folder "+outerTitle,exact:true}).click();
    await expect(page).toHaveURL(u=>u.searchParams.get("root_id")===outer,opt);
    await page.getByRole("link",{name:"Open folder "+folderTitle,exact:true}).click();
    await expect(page).toHaveURL(u=>u.searchParams.get("root_id")===folder,opt);
    await expect(page.getByRole("heading",{name:folderTitle,exact:true})).toBeVisible(opt);
  };
  const openOffline=async()=>{
    await page.goto(origin+"/offline",{waitUntil:"domcontentloaded"});
    await expect.poll(()=>page.evaluate(()=>navigator.onLine),opt).toBe(false);
    assert.equal(await page.evaluate(async()=>{try{await fetch("/patchboard-private/api/me",{cache:"no-store"});return false}catch{return true}}),true);
    await page.getByRole("link",{name:boardTitle,exact:true}).click();
    await expect(page).toHaveURL(offlineUrl,opt);await openFolder();
  };
  const article=async()=>{
    const a=page.locator('article[data-entity-id="'+noteId+'"]');
    await expect(a).toBeVisible(opt);
    const b=a.getByRole("button",{name:"Open note "+title,exact:true});
    if(await b.getAttribute("aria-expanded")!=="true")await b.click();
    return a;
  };
  const draftsVisible=async()=>{
    const a=await article();
    await expect(a.getByText("Draft position: 140, 160",{exact:true})).toBeVisible(opt);
    await expect(a.getByText(bodyPatch.content_markdown,{exact:true})).toBeVisible(opt);
    await expect(a.getByText("First saved draft: Edit offline Markdown",{exact:true})).toBeVisible(opt);
    await expect(a.getByText("Second saved draft: Move offline note",{exact:true})).toBeVisible(opt);
    await expect(a.getByRole("button",{name:"Edit offline Markdown",exact:true})).toHaveCount(0,opt);
    await expect(a.getByRole("button",{name:"Move offline note",exact:true})).toHaveCount(0,opt);
    await expect(a.getByRole("button",{name:"Resize offline note",exact:true})).toHaveCount(0,opt);
  };
  const createFolder=async(id,title,parent_id)=>{
    const r=await api(page,"canvas/create-folder",{board_id:board,id,title,x:20,y:90,...(parent_id?{parent_id}:{})});
    assert.equal(r.status,201);assert.equal(r.body.id,id);
  };
  try{
    await navigateStyled(page,boardUrl);
    await createFolder(outer,outerTitle);await createFolder(folder,folderTitle,outer);await createFolder(destination,destinationTitle);
    for(const [index,id] of [noteId,sibling].entries()){
      const r=await api(page,"canvas/create",{board_id:board,kind:"node",payload:{id,graphUid:board,type:"note",version:1,parentId:folder,
        label:{markdown:index?"Wave103 untouched sibling":title,color:"#abcdef"},content:{markdown:"Wave103 body "+index},style:{type:"sheet"},
        properties:{nodePosition:{type:"position",position:{x:40+index*400,y:40}},nodeSize:{type:"size",size:{width:320,height:180}}}}});
      assert.equal(r.status,201,JSON.stringify(r));assert.equal(r.body.payload.parentId,folder);
    }
    const original=await inventory(page);assert.equal(original.length,5);assert.ok(original.every(r=>r.version===1));
    const note=original.find(r=>r.id===noteId);assert.ok(note);
    assert.equal(new Set([owner.identity.accountId,editor.identity.accountId,viewer.identity.accountId]).size,3);
    for(const [peer,role] of [[editor,"editor"],[viewer,"viewer"]]){
      const invite=await api(page,"invite",{board_id:board,role});assert.equal(invite.status,201);
      const token=new URL(invite.body.invite_url).searchParams.get("invite");assert.ok(token);
      const joined=await api(peer.page,"join",{board_id:board,token});assert.equal(joined.status,200);
    }
    reader=await connect(await authorize(viewer,board,"board:read","Wave103 independent folder body-move Viewer"));
    const names=(await reader.listTools()).tools.map(t=>t.name);
    assert.ok(names.includes("get_canvas_entity")&&names.includes("list_canvas_entities"));assert.ok(!names.includes("format_canvas_entity")&&!names.includes("move_canvas_entities"));
    await assertInventory(original);
    await page.getByRole("button",{name:"Download for offline use",exact:true}).click();
    await expect(page.getByText("Available offline",{exact:true})).toBeVisible(opt);
    await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller),opt).toBe(true);
    await navigateStyled(page,origin+"/offline");
    measuring=true;offline=true;attach(page);
    await setOffline(true);await openOffline();
    const a=await article();
    await a.getByRole("button",{name:"Edit offline Markdown",exact:true}).click();
    await a.getByRole("textbox",{name:"Offline Markdown draft",exact:true}).fill(bodyPatch.content_markdown);
    await a.getByRole("button",{name:"Save offline draft",exact:true}).click();
    await expect(a.getByText(bodyPatch.content_markdown,{exact:true})).toBeVisible(opt);
    await a.getByRole("button",{name:"Move offline note",exact:true}).click();
    await a.getByRole("spinbutton",{name:"Offline X",exact:true}).fill("140");await a.getByRole("spinbutton",{name:"Offline Y",exact:true}).fill("160");
    await a.getByRole("button",{name:"Save offline position",exact:true}).click();
    await expect(a.getByText("Draft position: 140, 160",{exact:true})).toBeVisible(opt);
    await expect.poll(()=>journal(page).then(rows=>rows.length),opt).toBe(2);
    const rows=await journal(page);
    assert.deepEqual(rows.map(r=>r.patch),[bodyPatch,movePatch]);assert.deepEqual(rows.map(r=>r.expectedVersion),[1,2]);
    for(const row of rows){assert.equal(row.entityId,noteId);assert.equal(row.geometryParentId,folder);assert.equal(row.subjectId,owner.identity.id);assert.equal(row.state,"pending")}
    assert.notEqual(rows[0].requestId,rows[1].requestId);assert.equal(rows[1].mixedAfter,rows[0].requestId);assert.equal(rows[1].mixedSize,undefined);assert.equal(rows[0].boundBody,true);
    await page.getByRole("link",{name:"Board root",exact:true}).click();await expect(page).toHaveURL(offlineUrl,opt);await openFolder();await draftsVisible();
    assert.deepEqual(await journal(page),rows);await assertInventory(original);
    page=await restartOwner(true);attach(page);await openOffline();
    assert.deepEqual(await journal(page),rows);await draftsVisible();
    await page.screenshot({path:join(evidence,"diagnostics","wave103-folder-pair-drafts.png"),animations:"disabled"});
    let firstReceipt,competing,firstAckDropped=false,conflictStatus,firstReplay;
    const bodyCommitted={...note,version:2,updatedBy:owner.identity.accountId,payload:{...note.payload,version:2,content:{...note.payload.content,markdown:bodyPatch.content_markdown}}};
    await page.route(endpoint,async route=>{
      try{
        assert.equal(firstReceipt,undefined);assert.deepEqual(actual(route.request()),sent(rows[0]));
        const response=await route.fetch();assert.equal(response.status(),200);
        firstReceipt=await response.json();verifyBody(rows[0],firstReceipt,bodyCommitted,false);
        await assertInventory(original.map(r=>r.id===noteId?bodyCommitted:r));
        const edit=await api(editor.page,"canvas/patch",{board_id:board,entity_id:noteId,expected_version:2,request_id:randomUUID(),field_patch:{label_markdown:competingTitle}});
        assert.equal(edit.status,200,JSON.stringify(edit));assert.equal(edit.body.version,3);
        competing=(await inventory(editor.page)).find(r=>r.id===noteId);
        assert.deepEqual(competing,{...bodyCommitted,version:3,updatedBy:editor.identity.accountId,payload:{...bodyCommitted.payload,version:3,label:{...bodyCommitted.payload.label,markdown:competingTitle}}});
        await route.abort("failed");firstAckDropped=true;
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    offline=false;await setOffline(false);
    await expect.poll(()=>firstAckDropped||!!routeError,opt).toBe(true);assert.equal(routeError,undefined);
    assert.deepEqual(await journal(page),rows);assert.deepEqual(trace,[sent(rows[0])]);
    const peerRows=original.map(r=>r.id===noteId?competing:r);await assertInventory(peerRows);
    page=await restartOwner(false);owner.offlineCdp=undefined;attach(page);
    await page.route(endpoint,async route=>{
      try{
        if(!firstReplay){
          assert.deepEqual(actual(route.request()),sent(rows[0]));assert.deepEqual(await journal(page),rows);
          const response=await route.fetch();assert.equal(response.status(),200);
          firstReplay=await response.json();verifyBody(rows[0],firstReplay,bodyCommitted,true);
          assert.deepEqual(firstReplay,{...firstReceipt,replayed:true});
          await route.fulfill({response});
        }else{
          assert.equal(conflictStatus,undefined);
          assert.deepEqual(actual(route.request()),sent(rows[1]));assert.deepEqual(await journal(page),[rows[1]]);
          const response=await route.fetch();conflictStatus=response.status();assert.equal(conflictStatus,409);
          await route.fulfill({response});
        }
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    await navigateStyled(page,offlineUrl+"?root_id="+folder);
    await expect.poll(()=>conflictStatus!==undefined||!!routeError,opt).toBe(true);assert.equal(routeError,undefined);
    const suffix=[{...rows[1],state:"conflict",geometryStale:true,mixedStale:true}];
    await expect.poll(()=>journal(page),opt).toEqual(suffix);
    await assertInventory(peerRows);assert.deepEqual(trace,[sent(rows[0]),...rows.map(sent)]);
    page=await restartOwner(false);owner.offlineCdp=undefined;attach(page);
    await navigateStyled(page,offlineUrl+"?root_id="+folder);
    assert.deepEqual(await journal(page),suffix);
    const conflict=page.locator('article[data-conflict-entity-id="'+noteId+'"]');
    await expect(conflict).toHaveCount(1,opt);
    const review=conflict.getByRole("region",{name:"Review conflict",exact:true});
    const openReview=async()=>{
      await conflict.getByRole("button",{name:"Review conflict",exact:true}).click();
      await expect(review.getByText("Pending operations: 1",{exact:true})).toBeVisible(opt);
      const proposed=review.getByRole("region",{name:"Proposed draft",exact:true}),current=review.getByRole("region",{name:"Current Jazz version 3",exact:true});
      await expect(proposed.getByText(competingTitle,{exact:true})).toBeVisible(opt);
      await expect(current.getByText(competingTitle,{exact:true})).toBeVisible(opt);
      await expect(proposed.getByText(bodyPatch.content_markdown,{exact:true})).toBeVisible(opt);
      await expect(current.getByText(bodyPatch.content_markdown,{exact:true})).toBeVisible(opt);
      await expect(proposed.getByText("Position: 140, 160",{exact:true})).toBeVisible(opt);
      await expect(current.getByText("Position: 40, 40",{exact:true})).toBeVisible(opt);
      await expect(review.getByRole("button",{name:"Apply draft",exact:true})).toBeEnabled(opt);
    };
    await openReview();await page.screenshot({path:join(evidence,"diagnostics","wave103-folder-body-move-review.png"),animations:"disabled"});
    await review.getByRole("button",{name:"Cancel",exact:true}).click();assert.deepEqual(await journal(page),suffix);await assertInventory(peerRows);
    await openReview();
    let replacement,lost,lostDropped=false,replayed;
    await page.route(endpoint,async route=>{
      try{
        assert.equal(replacement,undefined);
        const pending=await journal(page);assert.equal(pending.length,1);replacement=pending[0];
        assert.equal(replacement.state,"pending");assert.equal(replacement.expectedVersion,3);
        assert.equal(replacement.reviewedFrom,rows[1].requestId);assert.equal(replacement.mixedAfter,rows[0].requestId);
        assert.equal(replacement.geometryParentId,folder);assert.equal(replacement.mixedSize,undefined);
        assert.equal(replacement.mixedStale,undefined);assert.equal(replacement.geometryStale,undefined);
        assert.deepEqual(replacement.patch,movePatch);assert.ok(!rows.some(row=>row.requestId===replacement.requestId));
        assert.deepEqual(actual(route.request()),sent(replacement));
        const response=await route.fetch();assert.equal(response.status(),200);
        lost=await response.json();verifyMove(replacement,lost,false);
        await route.abort("failed");lostDropped=true;
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    await review.getByRole("button",{name:"Apply draft",exact:true}).click();
    await expect.poll(()=>lostDropped||!!routeError,opt).toBe(true);assert.equal(routeError,undefined);
    assert.deepEqual(await journal(page),[replacement]);
    const committed={...competing,version:4,updatedBy:owner.identity.accountId,payload:{...competing.payload,version:4,properties:{...competing.payload.properties,nodePosition:{type:"position",position:movePatch.position}}}};
    const final=original.map(r=>r.id===noteId?committed:r);await assertInventory(final);
    page=await restartOwner(false);owner.offlineCdp=undefined;attach(page);
    await page.route(endpoint,async route=>{
      try{
        assert.equal(replayed,undefined);assert.deepEqual(actual(route.request()),sent(replacement));assert.deepEqual(await journal(page),[replacement]);
        const response=await route.fetch();assert.equal(response.status(),200);
        replayed=await response.json();verifyMove(replacement,replayed,true);assert.deepEqual(replayed,{...lost,replayed:true});
        await route.fulfill({response});
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    await navigateStyled(page,offlineUrl+"?root_id="+folder);
    await expect.poll(()=>!!replayed||!!routeError,opt).toBe(true);assert.equal(routeError,undefined);
    await expect.poll(()=>journal(page),opt).toEqual([]);await assertInventory(final);
    await navigateStyled(viewer.page,boardUrl+"?root_id="+folder);
    await expect(viewer.page.getByRole("navigation",{name:"Breadcrumb",exact:true})).toContainText(folderTitle,opt);
    await expect(viewer.page.getByText(bodyPatch.content_markdown,{exact:true})).toBeVisible(opt);
    await viewer.page.reload({waitUntil:"load"});
    await expect(viewer.page.getByRole("navigation",{name:"Breadcrumb",exact:true})).toContainText(folderTitle,opt);
    await expect(viewer.page.getByText(bodyPatch.content_markdown,{exact:true})).toBeVisible(opt);
    await assertInventory(final);
    assert.deepEqual(trace,[sent(rows[0]),...rows.map(sent),sent(replacement),sent(replacement)]);
    assert.deepEqual(offlineWrites,[]);assert.deepEqual(unexpectedWrites,[]);
    await save("diagnostics/wave103-folder-body-move-result",{boardId:board,folder,noteId,sibling,rows,trace,firstReceipt,firstReplay,conflictStatus,suffix,replacement,lost,replayed,
      canonicalPosition:committed.payload.properties.nodePosition.position,canonicalParent:committed.payload.parentId,canonicalBody:committed.payload.content.markdown,
      canonicalTitle:committed.payload.label.markdown,versions:[1,2,3,4],cancelPreserved:true,onlyRemainingOperation:true,exactReplay:true,queueEmpty:true,profileRestarts:4,
      independentViewer:true,independentEditor:true,readOnlyMcp:true,unchangedSiblingAndFolders:true});
    console.log("WAVE103_FOLDER_BODY_MOVE_PASS",JSON.stringify({version:4,sameParent:true,competingTitlePreserved:true,bodyPreserved:true,exactReplay:true,queueEmpty:true}));
  }finally{await reader?.close().catch(()=>{})}
}
