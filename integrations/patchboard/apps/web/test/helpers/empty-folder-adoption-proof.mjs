import { localBoardCardAction } from "./local-board-card-actions.mjs";
import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

/** Actual local UI creation, committed response lost, profile restart and
 * exact initial replay. No synthetic child or mutation is needed. */
export async function emptyFolderAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner}){
  let a=owner.page,reader,release,first,receipt;
  const dir=origin+"/boards",title="Empty folder adoption rehearsal",opt={timeout:30000};
  const list=()=>a.getByRole("list",{name:"On this device"});
  const card=()=>list().getByRole("button",{name:title,exact:true});
  const readLocal=(store,id)=>a.evaluate(async({store,id})=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{return await new Promise((resolve,reject)=>{const s=db.transaction(store,"readonly").objectStore(store);const r=store==="oplog"?s.getAll(IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER])):s.get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
    finally{db.close()}
  },{store,id});
  const promote=async()=>{await card().hover();await localBoardCardAction(card(),/^(Enable|Resume) sync$/).click()};
  const endpoint="**/patchboard-private/api/boards/adopt";
  try{
    await navigateStyled(a,dir);
    await list().getByText("New Board",{exact:true}).click();
    await expect(a).toHaveURL(/\/local\/.+/,opt);
    const localUrl=a.url(),id=new URL(localUrl).pathname.split("/")[2];
    await a.getByRole("button",{name:"More actions",exact:true}).click();
    await a.getByRole("menuitem",{name:/^Sub-board/}).click();
    await a.mouse.move(580,310);await a.mouse.down();await a.mouse.move(850,580,{steps:10});await a.mouse.up();
    const folderFromOplog=async()=>((await readLocal("oplog",id))??[]).flatMap(row=>row.batch.ops??[]).find(op=>op.type==="node.add"&&op.node.type==="folder")?.node?.id??null;
    await expect.poll(folderFromOplog,opt).not.toBeNull();
    const folderId=await folderFromOplog();assert.ok(folderId);
    await navigateStyled(a,localUrl+"?root_id="+folderId);
    await expect(a).toHaveURL(u=>u.searchParams.get("root_id")===folderId,opt);
    await navigateStyled(a,dir);
    await list().getByRole("heading",{name:"Untitled board",exact:true}).dispatchEvent("dblclick");
    await list().getByRole("textbox").fill(title);await list().getByRole("textbox").press("Enter");
    await expect(card()).toBeVisible(opt);
    const gate=new Promise(resolve=>{release=resolve});
    await a.route(endpoint,async route=>{
      first=route.request().postDataJSON();const response=await route.fetch();
      receipt={status:response.status(),body:await response.json()};
      await gate;await route.abort("failed").catch(()=>{});
    });
    await promote();await expect.poll(()=>receipt?.status,opt).toBe(200);
    assert.equal(first.boardId,id);assert.equal(first.entities.length,1);assert.equal(receipt.body.entityCount,1);
    const original=first.entities[0];assert.equal(original.kind,"node");assert.equal(original.payload.id,folderId);assert.equal(original.payload.style.type,"folder");assert.equal(original.payload.parentId??null,null);
    assert.equal((await readLocal("boards",id)).kind,"local-only");
    assert.deepEqual((await readLocal("sync_meta",id)).jazzAdoption.initial,first);
    release();await expect(a.getByRole("alert")).toBeVisible(opt);
    a=await restartOwner();await navigateStyled(a,dir);
    assert.equal((await api(a,"me")).body.signedIn,true);
    assert.equal((await readLocal("boards",id)).kind,"local-only");
    await expect(card()).toBeVisible(opt);await card().hover();
    await expect(localBoardCardAction(card(),"Resume sync")).toBeVisible(opt);
    const replayRequests=[],tailRequests=[];let replayReceipt;
    const replayHandler=async route=>{replayRequests.push(route.request().postDataJSON());const response=await route.fetch();assert.equal(response.status(),200);replayReceipt=await response.json();await route.fulfill({response})};
    const tailHandler=async route=>{tailRequests.push(route.request().postDataJSON());await route.continue()};
    await a.route(endpoint,replayHandler);await a.route("**/patchboard-private/api/boards/adopt/reconcile",tailHandler);
    await promote();await expect(a).toHaveURL(dir+"/"+id,opt);
    assert.deepEqual(replayRequests,[first]);assert.deepEqual(replayReceipt,{...receipt.body,replayed:true});
    // If a sequence-only tail is necessary, it must contain the same single
    // immutable folder; no structural change or synthetic note is permitted.
    for(const tail of tailRequests){
      assert.deepEqual(tail.initial,first);assert.equal(tail.entities.length,1);
      assert.deepEqual({...tail.entities[0].payload,version:1},{...original.payload,version:1});
      assert.equal(tail.previous.length,1);assert.equal(tail.previous[0].version,1);
    }
    await a.unroute(endpoint,replayHandler);await a.unroute("**/patchboard-private/api/boards/adopt/reconcile",tailHandler);
    const meta=await readLocal("boards",id);assert.equal(meta.kind,"synced");assert.equal(meta.jazzAdoptedAccountId,owner.identity.accountId);
    const issued=await api(a,"invite",{board_id:id,role:"viewer"});assert.equal(issued.status,201);
    const joined=await api(viewer.page,"join",{board_id:id,token:new URL(issued.body.invite_url).searchParams.get("invite")});assert.equal(joined.status,200);
    reader=await connect(await authorize(viewer,id,"board:read","Empty folder independent reader"));
    const inventory=()=>reader.callTool({name:"list_canvas_entities",arguments:{board_id:id,limit:500}}).then(success);
    const actual=(await inventory()).entities;assert.equal(actual.length,1);
    assert.equal(actual[0].id,folderId);assert.equal(actual[0].version,1);assert.deepEqual(actual[0].payload,{...original.payload,version:1});
    await navigateStyled(viewer.page,dir+"/"+id+"?root_id="+folderId);
    await expect(viewer.page.locator("[data-canvas-host]")).toBeVisible(opt);
    await viewer.page.reload({waitUntil:"load"});await expect(viewer.page.locator("[data-canvas-host]")).toBeVisible(opt);
    await expect(viewer.page).toHaveURL(u=>u.searchParams.get("root_id")===folderId,opt);
    assert.deepEqual((await inventory()).entities,actual);
    assert.equal((await api(a,"boards")).body.boards.filter(row=>row.board_id===id).length,1);
    await navigateStyled(a,dir);
    await expect(list().getByText(title,{exact:true})).toHaveCount(0,opt);
    await expect(a.getByRole("list",{name:"Your boards"}).getByText(title,{exact:true})).toHaveCount(1,opt);
    await navigateStyled(a,localUrl);await expect(a).toHaveURL(dir+"/"+id,opt);
    await save("empty-folder-adoption-result",{boardId:id,folderId,folderVersion:1,childCount:0,originalId:true,oneBoard:true,initialResponseLost:true,exactInitialReplay:true,profileRestart:true,independentMcp:true,viewerReload:true,sequenceOnlyTails:tailRequests.length,oldRouteRedirect:true});
    console.log("EMPTY_FOLDER_ADOPTION_PASS",id,folderId);
  }finally{release?.();await reader?.close();}
}
