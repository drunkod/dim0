import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function folderAccessRecoveryProof({owner,grantor,viewer,board,boardTitle,origin,api,authorize,connect,success,save,evidence,restartOwner}){
  const opt={timeout:30000},boardUrl=origin+"/boards/"+board,offlineUrl=origin+"/offline/"+board;
  const outer=randomUUID(),folder=randomUUID(),destination=randomUUID(),noteId=randomUUID(),sibling=randomUUID();
  const outerTitle="Wave106 outer",folderTitle="Wave106 source folder",destinationTitle="Wave106 destination",title="Wave106 folder child";
  const bodyPatch={content_markdown:"Wave106 saved nested body"},movePatch={position:{x:140,y:160}},sizePatch={size:{width:480,height:240}};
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
  const verifySize=(row,result,replayed)=>{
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
    await expect(a.getByText("Draft size: 480, 240",{exact:true})).toBeVisible(opt);
    await expect(a.getByText(bodyPatch.content_markdown,{exact:true})).toBeVisible(opt);
    await expect(a.getByText("Draft position: 140, 160",{exact:true})).toBeVisible(opt);
    await expect(a.getByText("First saved draft: Edit offline Markdown",{exact:true})).toBeVisible(opt);
    await expect(a.getByText("Second saved draft: Move offline note",{exact:true})).toBeVisible(opt);
    await expect(a.getByText("Saved draft 3: Resize offline note",{exact:true})).toBeVisible(opt);
    await expect(a.getByRole("button",{name:"Edit offline Markdown",exact:true})).toHaveCount(0,opt);
    await expect(a.getByRole("button",{name:"Move offline note",exact:true})).toHaveCount(0,opt);
    await expect(a.getByRole("button",{name:"Resize offline note",exact:true})).toHaveCount(0,opt);
  };
  const createFolder=async(id,title,parent_id)=>{
    const r=await api(grantor.page,"canvas/create-folder",{board_id:board,id,title,x:20,y:90,...(parent_id?{parent_id}:{})});
    assert.equal(r.status,201);assert.equal(r.body.id,id);
  };
  try{
    await navigateStyled(grantor.page,boardUrl);
    await createFolder(outer,outerTitle);await createFolder(folder,folderTitle,outer);await createFolder(destination,destinationTitle);
    for(const [index,id] of [noteId,sibling].entries()){
      const r=await api(grantor.page,"canvas/create",{board_id:board,kind:"node",payload:{id,graphUid:board,type:"note",version:1,parentId:folder,
        label:{markdown:index?"Wave106 untouched sibling":title,color:"#abcdef"},content:{markdown:"Wave106 body "+index},style:{type:"sheet"},
        properties:{nodePosition:{type:"position",position:{x:40+index*400,y:40}},nodeSize:{type:"size",size:{width:320,height:180}}}}});
      assert.equal(r.status,201,JSON.stringify(r));assert.equal(r.body.payload.parentId,folder);
    }
    const original=await inventory(grantor.page);assert.equal(original.length,5);assert.ok(original.every(r=>r.version===1));
    const note=original.find(r=>r.id===noteId);assert.ok(note);
    assert.equal(new Set([owner.identity.accountId,grantor.identity.accountId,viewer.identity.accountId]).size,3);
    const invite=async(peer,role)=>{
      const issued=await api(grantor.page,"invite",{board_id:board,role});assert.equal(issued.status,201);
      const token=new URL(issued.body.invite_url).searchParams.get("invite");assert.ok(token);
      const joined=await api(peer.page,"join",{board_id:board,token});assert.equal(joined.status,200);
    };
    await invite(owner,"editor");await invite(viewer,"viewer");
    await navigateStyled(page,boardUrl);
    assert.equal((await api(page,"canvas?board_id="+board)).body.role,"member");
    reader=await connect(await authorize(viewer,board,"board:read","Wave106 independent folder triple Viewer"));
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
    await a.getByRole("spinbutton",{name:"Offline X",exact:true}).fill("140");
    await a.getByRole("spinbutton",{name:"Offline Y",exact:true}).fill("160");
    await a.getByRole("button",{name:"Save offline position",exact:true}).click();
    await expect(a.getByText("Draft position: 140, 160",{exact:true})).toBeVisible(opt);
    await a.getByRole("button",{name:"Resize offline note",exact:true}).click();
    await a.getByRole("spinbutton",{name:"Offline width",exact:true}).fill("480");
    await a.getByRole("spinbutton",{name:"Offline height",exact:true}).fill("240");
    await a.getByRole("button",{name:"Save offline size",exact:true}).click();
    await expect.poll(()=>journal(page).then(rows=>rows.length),opt).toBe(3);
    const rows=await journal(page);
    assert.deepEqual(rows.map(r=>r.patch),[bodyPatch,movePatch,sizePatch]);assert.deepEqual(rows.map(r=>r.expectedVersion),[1,2,3]);
    for(const row of rows){assert.equal(row.entityId,noteId);assert.equal(row.geometryParentId,folder);assert.equal(row.subjectId,owner.identity.id);assert.equal(row.state,"pending")}
    assert.equal(new Set(rows.map(r=>r.requestId)).size,3);
    assert.deepEqual(rows.map(r=>r.mixedAfter),[undefined,rows[0].requestId,rows[1].requestId]);
    assert.deepEqual(rows.map(r=>r.mixedSize),[undefined,undefined,true]);
    assert.deepEqual(rows.map(r=>r.mixedThird),[undefined,undefined,true]);
    assert.deepEqual(rows.map(r=>r.boundBody),[true,undefined,undefined]);
    await page.getByRole("link",{name:"Board root",exact:true}).click();await expect(page).toHaveURL(offlineUrl,opt);await openFolder();await draftsVisible();
    assert.deepEqual(await journal(page),rows);await assertInventory(original);
    page=await restartOwner(true);attach(page);await openOffline();
    assert.deepEqual(await journal(page),rows);await draftsVisible();
    await page.screenshot({path:join(evidence,"diagnostics","wave106-folder-pair-drafts.png"),animations:"disabled"});
    let bodyReceipt,firstAckDropped=false,removed=false,authorizedSnapshot,deniedReadCount=0;
    const bodyCommitted={...note,version:2,updatedBy:owner.identity.accountId,payload:{...note.payload,version:2,content:{...note.payload.content,markdown:bodyPatch.content_markdown}}};
    const bodyRows=original.map(r=>r.id===noteId?bodyCommitted:r);
    const moveCommitted={...bodyCommitted,version:3,payload:{...bodyCommitted.payload,version:3,properties:{...bodyCommitted.payload.properties,nodePosition:{type:"position",position:movePatch.position}}}};
    const committed={...moveCommitted,version:4,payload:{...moveCommitted.payload,version:4,properties:{...moveCommitted.payload.properties,nodeSize:{type:"size",size:sizePatch.size}}}};
    const final=original.map(r=>r.id===noteId?committed:r);
    const replica=target=>target.evaluate(async({subjectId,accountId,boardId})=>{
      const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result)});
      try{return await new Promise((resolve,reject)=>{
        const req=db.transaction("jazz_board_replicas","readonly").objectStore("jazz_board_replicas").get(JSON.stringify([subjectId,accountId,boardId]));
        req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result??null);
      })}finally{db.close()}
    },{subjectId:owner.identity.id,accountId:owner.identity.accountId,boardId:board});
    assert.ok(await replica(page));
    await page.route(endpoint,async route=>{
      try{
        assert.equal(bodyReceipt,undefined);
        assert.deepEqual(actual(route.request()),sent(rows[0]));assert.deepEqual(await journal(page),rows);
        const response=await route.fetch();assert.equal(response.status(),200);
        bodyReceipt=await response.json();verifyBody(rows[0],bodyReceipt,bodyCommitted,false);
        await assertInventory(bodyRows);
        await route.abort("failed");firstAckDropped=true;
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    offline=false;await setOffline(false);
    await expect.poll(()=>firstAckDropped||!!routeError,opt).toBe(true);assert.equal(routeError,undefined);
    assert.deepEqual(await journal(page),rows);assert.deepEqual(trace,[sent(rows[0])]);
    await assertInventory(bodyRows);
    await page.unroute(endpoint);
    // Force the actual race: reader receives the previously authorized board
    // snapshot, but the next replay access verification is denied. No
    // synthetic response or local-storage writes; remove membership through
    // the real owner endpoint after fetching the first successful GET.
    await page.addInitScript(()=>{
      window.__wave106AccessLost=[];
      window.addEventListener("dim0:offline-replica-access-lost",event=>window.__wave106AccessLost.push(event.detail));
    });
    const readEndpoint=/\/patchboard-private\/api\/canvas\?/;
    await page.route(readEndpoint,async route=>{
      const request=route.request(),url=new URL(request.url());
      if(request.method()!=="GET"||url.searchParams.get("board_id")!==board){await route.continue();return}
      try{
        const response=await route.fetch();
        if(!authorizedSnapshot){
          assert.equal(response.status(),200);authorizedSnapshot=await response.json();
          assert.equal(authorizedSnapshot.role,"member");
          assert.deepEqual(authorizedSnapshot.entities.sort((a,b)=>a.id.localeCompare(b.id)),bodyRows);
          const removal=await api(grantor.page,"members/remove",{board_id:board,user_id:owner.identity.accountId});
          assert.equal(removal.status,200);removed=true;
        }else{
          assert.equal(response.status(),403);deniedReadCount++;
        }
        await route.fulfill({response});
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    const inaccessible=async()=>{
      await expect(page.getByText("This board is not available offline.",{exact:true})).toBeVisible(opt);
      await expect(page.getByRole("heading",{name:boardTitle,exact:true})).toHaveCount(0,opt);
      await expect(page.locator("article[data-entity-id]")).toHaveCount(0,opt);
      await expect(page.getByText("Wave106 body 0",{exact:true})).toHaveCount(0,opt);
      await expect(page.getByText("Wave106 body 1",{exact:true})).toHaveCount(0,opt);
      await expect(page.getByRole("button",{name:"Open note "+title,exact:true})).toHaveCount(0,opt);
      await expect(page.getByRole("button",{name:"Apply draft",exact:true})).toHaveCount(0,opt);
      const recovery=page.getByRole("region",{name:"Recoverable offline drafts",exact:true});
      await expect(recovery).toBeVisible(opt);
      await expect(recovery.getByText(bodyPatch.content_markdown,{exact:true})).toBeVisible(opt);
      await expect(recovery.getByText("Draft position: 140, 160",{exact:true})).toBeVisible(opt);
      await expect(recovery.getByText("Draft size: 480, 240",{exact:true})).toBeVisible(opt);
      assert.deepEqual(await journal(page),rows);
      assert.equal(await replica(page),null);
    };
    await navigateStyled(page,offlineUrl+"?root_id="+folder);
    await inaccessible();
    assert.equal(routeError,undefined);assert.equal(removed,true);assert.ok(deniedReadCount>=1);
    const invalidation=[{subjectId:owner.identity.id,accountId:owner.identity.accountId,boardId:board}];
    assert.deepEqual(await page.evaluate(()=>window.__wave106AccessLost),invalidation);
    assert.deepEqual(trace,[sent(rows[0])]);await assertInventory(bodyRows);
    await page.screenshot({path:join(evidence,"diagnostics","wave106-mounted-revocation.png"),animations:"disabled"});
    page=await restartOwner(true);offline=true;attach(page);
    await page.goto(origin+"/offline",{waitUntil:"domcontentloaded"});
    await expect.poll(()=>page.evaluate(()=>navigator.onLine),opt).toBe(false);
    await expect(page.getByText("No downloaded boards for this account.",{exact:true})).toBeVisible(opt);
    await expect(page.getByRole("link",{name:boardTitle,exact:true})).toHaveCount(0,opt);
    await page.goto(offlineUrl+"?root_id="+folder,{waitUntil:"domcontentloaded"});await inaccessible();
    await page.screenshot({path:join(evidence,"diagnostics","wave106-denied-offline-restart.png"),animations:"disabled"});
    page=await restartOwner(false);offline=false;owner.offlineCdp=undefined;attach(page);
    await navigateStyled(page,offlineUrl+"?root_id="+folder);await inaccessible();
    assert.equal((await api(page,"canvas?board_id="+board)).status,403);
    const me=await api(page,"me");assert.equal(me.status,200);assert.equal(me.body.id,owner.identity.id);assert.equal(me.body.accountId,owner.identity.accountId);
    assert.deepEqual(trace,[sent(rows[0])]);await assertInventory(bodyRows);
    const deniedIntervalWrites=trace.length-1;
    await page.screenshot({path:join(evidence,"diagnostics","wave106-denied-online-restart.png"),animations:"disabled"});
    // Re-invite the exact same authenticated account, no new local profile.
    // Install capture before joining so no replay request is missed.
    const replays=[];
    await page.route(endpoint,async route=>{
      try{
        const i=replays.length,row=rows[i];assert.ok(row);
        assert.deepEqual(actual(route.request()),sent(row));assert.deepEqual(await journal(page),rows.slice(i));
        const response=await route.fetch();assert.equal(response.status(),200);
        const value=await response.json();
        if(i===0){verifyBody(row,value,bodyCommitted,true);assert.deepEqual(value,{...bodyReceipt,replayed:true});await assertInventory(bodyRows)}
        else{verifySize(row,value,false);await assertInventory(i===1?original.map(r=>r.id===noteId?moveCommitted:r):final)}
        replays.push(value);await route.fulfill({response});
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    await invite(owner,"editor");
    assert.equal((await api(page,"canvas?board_id="+board)).body.role,"member");
    await navigateStyled(page,offlineUrl+"?root_id="+folder);
    await expect.poll(()=>replays.length===3||!!routeError,opt).toBe(true);assert.equal(routeError,undefined);
    await expect.poll(()=>journal(page),opt).toEqual([]);
    assert.equal(await replica(page),null);
    await assertInventory(final);
    assert.deepEqual(trace,[sent(rows[0]),...rows.map(sent)]);
    assert.deepEqual(offlineWrites,[]);assert.deepEqual(unexpectedWrites,[]);
    await navigateStyled(viewer.page,boardUrl+"?root_id="+folder);
    await expect(viewer.page.getByRole("navigation",{name:"Breadcrumb",exact:true})).toContainText(folderTitle,opt);
    await expect(viewer.page.getByText(bodyPatch.content_markdown,{exact:true})).toBeVisible(opt);
    await viewer.page.reload({waitUntil:"load"});
    await expect(viewer.page.getByRole("navigation",{name:"Breadcrumb",exact:true})).toContainText(folderTitle,opt);
    await expect(viewer.page.getByText(bodyPatch.content_markdown,{exact:true})).toBeVisible(opt);await assertInventory(final);
    await save("diagnostics/wave106-access-recovery-result",{boardId:board,folder,noteId,sibling,rows,trace,bodyReceipt,replays,original,final,authorizedSnapshotBeforeRemoval:true,
      removed,deniedReadCount,invalidation,deniedIntervalWrites,offlineWrites,unexpectedWrites,profileRestarts:3,
      cacheRemoved:true,cachedContentHidden:true,applyUnavailable:true,sameAccountReinvited:true,exactReplay:true,queueEmpty:true,
      independentViewer:true,readOnlyMcp:true,unchangedSiblingAndFolders:true,version:4,canonicalParent:committed.payload.parentId,
      canonicalPosition:committed.payload.properties.nodePosition.position,canonicalSize:committed.payload.properties.nodeSize.size});
    console.log("WAVE106_ACCESS_RECOVERY_PASS",JSON.stringify({version:4,deniedIntervalWrites,exactReplay:true,cacheRemoved:true,sameAccountReinvited:true,queueEmpty:true}));
  }finally{await reader?.close().catch(()=>{})}
}
