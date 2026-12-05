import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function folderPairProof({owner,editor,viewer,board,boardTitle,origin,api,authorize,connect,success,save,evidence,restartOwner}){
  const opt={timeout:30000},boardUrl=origin+"/boards/"+board,offlineUrl=origin+"/offline/"+board;
  const outer=randomUUID(),folder=randomUUID(),destination=randomUUID(),noteId=randomUUID(),sibling=randomUUID();
  const outerTitle="Wave102 outer",folderTitle="Wave102 source folder",destinationTitle="Wave102 destination",title="Wave102 folder child";
  const sizePatch={size:{width:480,height:240}},movePatch={position:{x:140,y:160}},endpoint="**/patchboard-private/api/canvas/format";
  let page=owner.page,reader,routeError,offline=false,measuring=false;
  const trace=[],offlineWrites=[],unexpectedWrites=[];
  const attach=target=>target.on("request",r=>{
    const u=new URL(r.url());if(u.origin!==origin||r.method()!=="POST")return;
    if(offline&&u.pathname.startsWith("/patchboard-private/api/"))offlineWrites.push(u.pathname);
    if(!measuring)return;
    if(u.pathname==="/patchboard-private/api/canvas/format")trace.push({input:r.postDataJSON(),account:r.headers()["x-expected-account-id"]});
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
  const sent=row=>({input:{board_id:board,entity_id:row.entityId,expected_version:row.expectedVersion,request_id:row.requestId,patch:row.patch},account:owner.identity.accountId});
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
    await expect(a.getByText("Draft size: 480, 240",{exact:true})).toBeVisible(opt);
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
        label:{markdown:index?"Wave102 untouched sibling":title,color:"#abcdef"},content:{markdown:"Wave102 body "+index},style:{type:"sheet"},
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
    reader=await connect(await authorize(viewer,board,"board:read","Wave102 independent folder reparent Viewer"));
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
    await a.getByRole("button",{name:"Resize offline note",exact:true}).click();
    await a.getByRole("spinbutton",{name:"Offline width",exact:true}).fill("480");await a.getByRole("spinbutton",{name:"Offline height",exact:true}).fill("240");
    await a.getByRole("button",{name:"Save offline size",exact:true}).click();
    await expect(a.getByText("Draft size: 480, 240",{exact:true})).toBeVisible(opt);
    await a.getByRole("button",{name:"Move offline note",exact:true}).click();
    await a.getByRole("spinbutton",{name:"Offline X",exact:true}).fill("140");await a.getByRole("spinbutton",{name:"Offline Y",exact:true}).fill("160");
    await a.getByRole("button",{name:"Save offline position",exact:true}).click();
    await expect(a.getByText("Draft position: 140, 160",{exact:true})).toBeVisible(opt);
    await expect.poll(()=>journal(page).then(rows=>rows.length),opt).toBe(2);
    const rows=await journal(page);
    assert.deepEqual(rows.map(r=>r.patch),[sizePatch,movePatch]);assert.deepEqual(rows.map(r=>r.expectedVersion),[1,2]);
    for(const row of rows){assert.equal(row.entityId,noteId);assert.equal(row.geometryParentId,folder);assert.equal(row.subjectId,owner.identity.id);assert.equal(row.state,"pending")}
    assert.notEqual(rows[0].requestId,rows[1].requestId);assert.equal(rows[1].mixedAfter,rows[0].requestId);assert.equal(rows[1].mixedSize,true);
    await page.getByRole("link",{name:"Board root",exact:true}).click();await expect(page).toHaveURL(offlineUrl,opt);await openFolder();await draftsVisible();
    assert.deepEqual(await journal(page),rows);await assertInventory(original);
    page=await restartOwner(true);attach(page);await openOffline();
    assert.deepEqual(await journal(page),rows);await draftsVisible();
    await page.screenshot({path:join(evidence,"diagnostics","wave102-folder-pair-drafts.png"),animations:"disabled"});
    let firstReceipt,competing,conflictStatus;
    const sized={...note,version:2,updatedBy:owner.identity.accountId,payload:{...note.payload,version:2,properties:{...note.payload.properties,nodeSize:{type:"size",size:sizePatch.size}}}};
    await page.route(endpoint,async route=>{
      try{
        const request=route.request(),actual={input:request.postDataJSON(),account:request.headers()["x-expected-account-id"]};
        if(!firstReceipt){
          assert.deepEqual(actual,sent(rows[0]));
          const response=await route.fetch();assert.equal(response.status(),200);
          firstReceipt=await response.json();assert.equal(firstReceipt.replayed,false);
          assert.deepEqual(firstReceipt.entities,[{id:noteId,version:2,updatedBy:owner.identity.accountId}]);
          await assertInventory(original.map(r=>r.id===noteId?sized:r));
          const moved=await api(editor.page,"canvas/move",{board_id:board,entities:[{entity_id:noteId,expected_version:2}],parent_id:destination,request_id:randomUUID()});
          assert.equal(moved.status,200,JSON.stringify(moved));assert.equal(moved.body.replayed,false);
          competing=(await inventory(editor.page)).find(r=>r.id===noteId);
          assert.deepEqual(competing,{...sized,version:3,updatedBy:editor.identity.accountId,payload:{...sized.payload,version:3,parentId:destination}});
          await route.fulfill({response});
        }else{
          assert.equal(conflictStatus,undefined);
          assert.deepEqual(actual,sent(rows[1]));assert.deepEqual(await journal(page),[rows[1]]);
          const response=await route.fetch();conflictStatus=response.status();assert.equal(conflictStatus,409);
          await route.fulfill({response});
        }
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    offline=false;await setOffline(false);
    await expect.poll(()=>conflictStatus!==undefined||!!routeError,opt).toBe(true);assert.equal(routeError,undefined);
    const suffix=[{...rows[1],state:"conflict",geometryStale:true,mixedStale:true}];
    await expect.poll(()=>journal(page),opt).toEqual(suffix);
    const final=original.map(r=>r.id===noteId?competing:r);
    await assertInventory(final);assert.deepEqual(trace,rows.map(sent));
    page=await restartOwner(false);owner.offlineCdp=undefined;attach(page);
    await navigateStyled(page,offlineUrl+"?root_id="+folder);
    assert.deepEqual(await journal(page),suffix);
    const conflict=page.locator('article[data-conflict-entity-id="'+noteId+'"]');
    await expect(conflict).toHaveCount(1,opt);
    const review=conflict.getByRole("region",{name:"Review conflict",exact:true});
    const openReview=async()=>{
      await conflict.getByRole("button",{name:"Review conflict",exact:true}).click();
      await expect(review.getByText("Pending operations: 1",{exact:true})).toBeVisible(opt);
      await expect(review.getByText("Folder changed. Apply is unavailable.",{exact:true})).toBeVisible(opt);
      await expect(review.getByRole("region",{name:"Proposed draft",exact:true}).getByText("Position: 140, 160",{exact:true})).toBeVisible(opt);
      await expect(review.getByRole("region",{name:"Current Jazz version 3",exact:true}).getByText("Position: 40, 40",{exact:true})).toBeVisible(opt);
      await expect(review.getByRole("button",{name:"Apply draft",exact:true})).toBeDisabled(opt);
    };
    await openReview();await page.screenshot({path:join(evidence,"diagnostics","wave102-folder-reparent-review.png"),animations:"disabled"});
    await review.getByRole("button",{name:"Cancel",exact:true}).click();assert.deepEqual(await journal(page),suffix);await assertInventory(final);
    await openReview();await review.getByRole("button",{name:"Keep current",exact:true}).click();
    await expect.poll(()=>journal(page),opt).toEqual([]);await assertInventory(final);
    await navigateStyled(viewer.page,boardUrl+"?root_id="+destination);
    await expect(viewer.page.getByRole("navigation",{name:"Breadcrumb",exact:true})).toContainText(destinationTitle,opt);
    await viewer.page.reload({waitUntil:"load"});
    await expect(viewer.page.getByRole("navigation",{name:"Breadcrumb",exact:true})).toContainText(destinationTitle,opt);await assertInventory(final);
    assert.deepEqual(trace,rows.map(sent));assert.deepEqual(offlineWrites,[]);assert.deepEqual(unexpectedWrites,[]);
    await save("diagnostics/wave102-folder-reparent-result",{boardId:board,folder,destination,noteId,sibling,rows,trace,firstReceipt,conflictStatus,suffix,
      originalPosition:note.payload.properties.nodePosition.position,canonicalPosition:competing.payload.properties.nodePosition.position,
      canonicalSize:competing.payload.properties.nodeSize.size,canonicalParent:competing.payload.parentId,versions:[1,2,3],cancelPreserved:true,applyDisabled:true,keepClearedOnlySuffix:true,profileRestarts:2,independentViewer:true,independentEditor:true,readOnlyMcp:true,unchangedSiblingAndFolders:true});
    console.log("WAVE102_FOLDER_REPARENT_PASS",JSON.stringify({version:3,applyDisabled:true,originalPosition:true,committedSize:true,queueEmpty:true}));
  }finally{await reader?.close().catch(()=>{})}
}
