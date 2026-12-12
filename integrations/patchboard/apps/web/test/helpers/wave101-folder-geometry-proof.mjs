import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function folderGeometryProof({owner,viewer,board,boardTitle,origin,api,authorize,connect,success,save,evidence,restartOwner}){
  const opt={timeout:30000},boardUrl=origin+"/boards/"+board,offlineUrl=origin+"/offline/"+board;
  const outer=randomUUID(),folder=randomUUID(),moveId=randomUUID(),sizeId=randomUUID(),sibling=randomUUID();
  const outerTitle="Wave101 outer folder",folderTitle="Wave101 nested folder",moveTitle="Wave101 moved child",sizeTitle="Wave101 resized child",siblingTitle="Wave101 untouched sibling";
  const movePatch={position:{x:140,y:160}},sizePatch={size:{width:480,height:240}};
  const patches=new Map([[moveId,movePatch],[sizeId,sizePatch]]),titles=new Map([[moveId,moveTitle],[sizeId,sizeTitle],[sibling,siblingTitle]]);
  const endpoint="**/patchboard-private/api/canvas/format";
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
  const expected=(row,patch)=>({...row,version:row.version+1,updatedBy:owner.identity.accountId,payload:{...row.payload,version:row.version+1,
    properties:{...row.payload.properties,...("position" in patch?{nodePosition:{type:"position",position:patch.position}}:{nodeSize:{type:"size",size:patch.size}})}}});
  const sent=row=>({input:{board_id:board,entity_id:row.entityId,expected_version:row.expectedVersion,request_id:row.requestId,patch:row.patch},account:owner.identity.accountId});
  const verifyReceipt=(row,r,replayed)=>{
    assert.equal(r.replayed,replayed);assert.ok(r.receiptId);
    assert.deepEqual(r.entities,[{id:row.entityId,version:row.expectedVersion+1,updatedBy:owner.identity.accountId}]);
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
  const article=async id=>{
    const a=page.locator('article[data-entity-id="'+id+'"]');
    await expect(a).toBeVisible(opt);
    const b=a.getByRole("button",{name:"Open note "+titles.get(id),exact:true});
    if(await b.getAttribute("aria-expanded")!=="true")await b.click();
    return a;
  };
  const draftsVisible=async()=>{
    const a=await article(moveId);await expect(a.getByText("Draft position: 140, 160",{exact:true})).toBeVisible(opt);
    const b=await article(sizeId);await expect(b.getByText("Draft size: 480, 240",{exact:true})).toBeVisible(opt);
  };
  const createFolder=async(id,title,parent_id)=>{
    const r=await api(page,"canvas/create-folder",{board_id:board,id,title,x:20,y:90,...(parent_id?{parent_id}:{})});
    assert.equal(r.status,201);assert.equal(r.body.id,id);assert.equal(r.body.version,1);
  };
  try{
    await navigateStyled(page,boardUrl);
    await createFolder(outer,outerTitle);await createFolder(folder,folderTitle,outer);
    for(const [index,id] of [moveId,sizeId,sibling].entries()){
      const r=await api(page,"canvas/create",{board_id:board,kind:"node",payload:{id,graphUid:board,type:"note",version:1,parentId:folder,
        label:{markdown:titles.get(id),color:"#abcdef"},content:{markdown:"Wave101 body "+index},style:{type:"sheet"},
        properties:{nodePosition:{type:"position",position:{x:40+index*400,y:40}},nodeSize:{type:"size",size:{width:320,height:180}}}}});
      assert.equal(r.status,201,JSON.stringify(r));assert.equal(r.body.payload.parentId,folder);
    }
    const original=await inventory(page);assert.equal(original.length,5);
    assert.ok(original.every(r=>r.version===1));
    assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
    const invite=await api(page,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
    const token=new URL(invite.body.invite_url).searchParams.get("invite");assert.ok(token);
    const joined=await api(viewer.page,"join",{board_id:board,token});assert.equal(joined.status,200);
    assert.equal((await api(viewer.page,"canvas?board_id="+board)).body.role,"viewer");
    reader=await connect(await authorize(viewer,board,"board:read","Wave101 independent folder geometry Viewer"));
    const names=(await reader.listTools()).tools.map(t=>t.name);
    assert.ok(names.includes("get_canvas_entity")&&names.includes("list_canvas_entities"));assert.ok(!names.includes("format_canvas_entity"));
    await assertInventory(original);
    await page.getByRole("button",{name:"Download for offline use",exact:true}).click();
    await expect(page.getByText("Available offline",{exact:true})).toBeVisible(opt);
    await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller),opt).toBe(true);
    await navigateStyled(page,origin+"/offline");
    measuring=true;offline=true;attach(page);
    await setOffline(true);await openOffline();
    assert.deepEqual(await journal(page),[]);
    const siblingToggle=page.getByRole("button",{name:"Open note "+siblingTitle,exact:true});
    const parentLink=page.getByRole("link",{name:"Parent folder",exact:true});
    const a=await article(moveId);
    await a.getByRole("button",{name:"Move offline note",exact:true}).click();
    const x=a.getByRole("spinbutton",{name:"Offline X",exact:true});
    await x.fill("");
    await expect(siblingToggle).toBeDisabled(opt);
    await expect(parentLink).toHaveAttribute("aria-disabled","true",opt);
    await a.getByRole("button",{name:"Cancel",exact:true}).click();
    await expect(siblingToggle).toBeEnabled(opt);
    assert.deepEqual(await journal(page),[]);
    await a.getByRole("button",{name:"Move offline note",exact:true}).click();
    await expect(x).toHaveValue("40",opt);
    await a.getByRole("spinbutton",{name:"Offline X",exact:true}).fill("140");await a.getByRole("spinbutton",{name:"Offline Y",exact:true}).fill("160");
    await expect(siblingToggle).toBeDisabled(opt);
    await a.getByRole("button",{name:"Save offline position",exact:true}).click();
    await expect(a.getByText("Draft position: 140, 160",{exact:true})).toBeVisible(opt);
    await page.getByRole("link",{name:"Board root",exact:true}).click();await expect(page).toHaveURL(offlineUrl,opt);await openFolder();
    const b=await article(sizeId);
    await b.getByRole("button",{name:"Resize offline note",exact:true}).click();
    await b.getByRole("spinbutton",{name:"Offline width",exact:true}).fill("480");await b.getByRole("spinbutton",{name:"Offline height",exact:true}).fill("240");
    await expect(siblingToggle).toBeDisabled(opt);
    await expect(parentLink).toHaveAttribute("aria-disabled","true",opt);
    await b.getByRole("button",{name:"Save offline size",exact:true}).click();
    await expect(siblingToggle).toBeEnabled(opt);
    await expect(b.getByText("Draft size: 480, 240",{exact:true})).toBeVisible(opt);
    await expect.poll(()=>journal(page).then(rows=>rows.length),opt).toBe(2);
    const rows=await journal(page);
    for(const row of rows){assert.equal(row.geometryParentId,folder);assert.equal(row.expectedVersion,1);assert.equal(row.subjectId,owner.identity.id);assert.equal(row.state,"pending");assert.deepEqual(row.patch,patches.get(row.entityId))}
    assert.equal(new Set(rows.map(r=>r.requestId)).size,2);assert.deepEqual(trace,[]);
    await assertInventory(original);
    await page.getByRole("link",{name:"Parent folder",exact:true}).click();await expect(page).toHaveURL(u=>u.searchParams.get("root_id")===outer,opt);
    page=await restartOwner(true);attach(page);await openOffline();
    assert.deepEqual(await journal(page),rows);await draftsVisible();
    await page.screenshot({path:join(evidence,"diagnostics","wave101-folder-drafts.png"),animations:"disabled"});
    let lost;
    await page.route(endpoint,async route=>{
      try{
        assert.equal(lost,undefined);
        const request=route.request(),actual={input:request.postDataJSON(),account:request.headers()["x-expected-account-id"]};
        assert.deepEqual(actual,sent(rows[0]));
        const response=await route.fetch();assert.equal(response.status(),200);
        lost=await response.json();verifyReceipt(rows[0],lost,false);
        await route.abort("failed");
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    offline=false;await setOffline(false);
    await expect.poll(()=>!!lost||!!routeError,opt).toBe(true);assert.equal(routeError,undefined);
    assert.deepEqual(await journal(page),rows);
    const firstCommit=original.map(r=>r.id===rows[0].entityId?expected(r,rows[0].patch):r);
    await assertInventory(firstCommit);
    page=await restartOwner(false);owner.offlineCdp=undefined;attach(page);
    const receipts=[];
    await page.route(endpoint,async route=>{
      try{
        const row=rows[receipts.length];assert.ok(row);
        const request=route.request();assert.deepEqual({input:request.postDataJSON(),account:request.headers()["x-expected-account-id"]},sent(row));
        const response=await route.fetch();assert.equal(response.status(),200);
        const result=await response.json();verifyReceipt(row,result,receipts.length===0);
        if(!receipts.length)assert.deepEqual(result,{...lost,replayed:true});
        receipts.push(result);await route.fulfill({response});
      }catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    await navigateStyled(page,offlineUrl+"?root_id="+folder);
    await expect.poll(()=>receipts.length===2||!!routeError,opt).toBe(true);assert.equal(routeError,undefined);
    await expect.poll(()=>journal(page),opt).toEqual([]);
    const final=original.map(row=>patches.has(row.id)?expected(row,patches.get(row.id)):row);
    assert.deepEqual(await inventory(page),final);await assertInventory(final);
    await navigateStyled(viewer.page,boardUrl+"?root_id="+folder);
    await expect(viewer.page.getByRole("navigation",{name:"Breadcrumb",exact:true})).toContainText(folderTitle,opt);
    await viewer.page.reload({waitUntil:"load"});
    await expect(viewer.page.getByRole("navigation",{name:"Breadcrumb",exact:true})).toContainText(folderTitle,opt);
    await assertInventory(final);
    assert.deepEqual(trace,[sent(rows[0]),sent(rows[0]),sent(rows[1])]);
    assert.deepEqual(offlineWrites,[]);assert.deepEqual(unexpectedWrites,[]);
    await save("diagnostics/wave101-folder-geometry-result",{boardId:board,outer,folder,moveId,sizeId,sibling,rows,trace,lost,receipts,
      versions:[2,2,1],sameParent:true,allFiveOriginalIds:true,unchangedSiblingAndFolders:true,profileRestarts:2,actualFolderNavigation:true,independentViewer:true,readOnlyMcp:true,queueEmpty:true,exactReplay:true});
    console.log("WAVE101_FOLDER_GEOMETRY_PASS",JSON.stringify({moveVersion:2,sizeVersion:2,siblingVersion:1,sameParent:true,exactReplay:true}));
  }finally{await reader?.close().catch(()=>{})}
}
