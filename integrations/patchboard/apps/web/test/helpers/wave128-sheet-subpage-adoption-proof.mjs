import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function wave128SheetSubpageAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner}){
  let page=owner.page,boardId,root,leaf,peer,reader,routeError,initial,initialBytes,initialReceipt,tail,tailBytes,tailReceipt,verified;
  const dir=origin+"/boards",opt={timeout:30000},title="Wave128 local Sheet subpage";
  const initialEndpoint="**/patchboard-private/api/boards/adopt",tailEndpoint=initialEndpoint+"/reconcile",verifyEndpoint=initialEndpoint+"/verify-capture";
  const originalBody="Wave128 existing local leaf",editedBody="Wave128 leaf saved while acknowledgement held";
  const rootBody="Wave128 immutable root Sheet";
  const list=()=>page.getByRole("list",{name:"On this device"});
  const card=()=>list().getByRole("button",{name:title,exact:true});
  const editor=p=>p.locator(".tiptap-editor:not(.sheet-inline-tiptap) .tiptap");
  const guard=fn=>async route=>{try{await fn(route)}catch(error){routeError=error;await route.abort().catch(()=>{})}};
  const localRows=(p=page)=>p.evaluate(async boardId=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{
      const tx=db.transaction(["boards","snapshots","oplog","sync_meta"],"readonly");
      const get=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
      const [meta,snapshot,oplog,sync]=await Promise.all([get(tx.objectStore("boards").get(boardId)),get(tx.objectStore("snapshots").get(boardId)),get(tx.objectStore("oplog").getAll(IDBKeyRange.bound([boardId,0],[boardId,Number.MAX_SAFE_INTEGER]))),get(tx.objectStore("sync_meta").get(boardId))]);
      return {meta,snapshot,oplog,sync};
    }finally{db.close()}
  },boardId);
  const ops=async(p=page)=>(await localRows(p)).oplog.flatMap(row=>row.batch.ops??[]);
  const canonical=async(p=page)=>{
    const result=await api(p,"canvas?board_id="+boardId);assert.equal(result.status,200);
    return result.body.entities.sort((a,b)=>a.id.localeCompare(b.id));
  };
  const pageUrl=()=>origin+"/local/"+boardId+"/sheets/"+leaf;
  const syncedRoot=()=>dir+"/"+boardId+"/sheets/"+root;
  const syncedLeaf=()=>dir+"/"+boardId+"/sheets/"+leaf;
  const promoteFromLeaf=async resume=>{
    await expect(page).toHaveURL(pageUrl(),opt);
    await expect(editor(page)).toHaveAttribute("contenteditable","true",opt);
    const promote=page.getByRole("button",{name:resume?"Resume sync":"Enable sync",exact:true});
    await expect(promote).toBeVisible(opt);
    await promote.click();
    await expect(page).toHaveURL(dir,opt);
  };
  const typeBody=async(p,body)=>{
    const edit=editor(p);await expect(edit).toHaveAttribute("contenteditable","true",opt);
    await edit.fill(body);await expect(edit).toContainText(body,opt);
  };
  const watchInitial=()=>page.route(initialEndpoint,guard(async route=>{
    assert.equal(route.request().postData(),initialBytes);
    const response=await route.fetch();assert.equal(response.status(),200);
    assert.deepEqual(await response.json(),{...initialReceipt,replayed:true});
    initialReplays++;
    await route.fulfill({response});
  }));
  let initialReplays=0,tailReplays=0,verifyCount=0,releaseInitial;
  const gate=new Promise(resolve=>{releaseInitial=resolve});
  try{
    await navigateStyled(page,dir);await list().getByText("New Board",{exact:true}).click();
    await expect(page).toHaveURL(/\/local\/.+/,opt);boardId=new URL(page.url()).pathname.split("/")[2];
    await page.getByRole("button",{name:"Note",exact:true}).click();
    await page.mouse.move(350,250);await page.mouse.down();await page.mouse.move(720,520,{steps:10});await page.mouse.up();
    const findRoot=async()=>(await ops()).find(op=>op.type==="node.add"&&op.node.type==="sheet")?.node.id??null;
    await expect.poll(findRoot,opt).not.toBeNull();root=await findRoot();
    const localRoot=origin+"/local/"+boardId+"/sheets/"+root;
    await navigateStyled(page,localRoot);
    await typeBody(page,rootBody);
    await expect.poll(async()=>(await ops()).some(op=>op.type==="node.update"&&op.id===root&&op.patch?.content===rootBody),opt).toBe(true);
    const edit=editor(page);await edit.click();await edit.press("End");await edit.press("Enter");await edit.pressSequentially("/subpage");
    await page.getByRole("button",{name:"Sub-page",exact:true}).click();
    await expect.poll(()=>new URL(page.url()).pathname.split("/sheets/")[1],opt).not.toBe(root);
    leaf=new URL(page.url()).pathname.split("/sheets/")[1];assert.ok(leaf&&leaf!==root);
    await expect.poll(async()=>(await ops()).some(op=>op.type==="node.add"&&op.node.id===leaf&&op.node.data?.parentId===root),opt).toBe(true);
    await typeBody(page,originalBody);
    await expect.poll(async()=>(await ops()).some(op=>op.type==="node.update"&&op.id===leaf&&op.patch?.content===originalBody),opt).toBe(true);
    await navigateStyled(page,localRoot);await expect(editor(page).locator(".subpage-card")).toHaveCount(1,opt);
    await editor(page).locator(".subpage-card").click();await expect(page).toHaveURL(pageUrl(),opt);await expect(editor(page)).toContainText(originalBody,opt);
    // Name the actual local card, then reopen the real subpage. No IDB writes
    // are used by this browser proof.
    await navigateStyled(page,dir);
    const meta=(await localRows()).meta;assert.equal(meta.kind,"local-only");
    if(meta.title!==title){
      await list().getByRole("heading",{name:meta.title,exact:true}).dispatchEvent("dblclick");
      await list().getByRole("textbox").fill(title);await list().getByRole("textbox").press("Enter");
    }
    await expect(card()).toBeVisible(opt);
    assert.equal((await api(page,"boards")).body.boards.some(row=>row.board_id===boardId),false);
    assert.equal((await api(viewer.page,"canvas?board_id="+boardId)).status,403);
    await navigateStyled(page,pageUrl());await expect(editor(page)).toContainText(originalBody,opt);
    await page.route(initialEndpoint,guard(async route=>{
      assert.equal(initial,undefined);
      initialBytes=route.request().postData();initial=route.request().postDataJSON();
      const response=await route.fetch();assert.equal(response.status(),200);initialReceipt=await response.json();
      await gate;await route.abort("failed").catch(()=>{});
    }));
    await promoteFromLeaf(false);
    await expect.poll(()=>!!initialReceipt||!!routeError,opt).toBe(true);if(routeError)throw routeError;
    assert.equal(initial.boardId,boardId);assert.equal(initial.actorId,owner.identity.accountId);
    assert.equal(initial.entities.length,2);assert.equal(initialReceipt.entityCount,2);assert.equal(initialReceipt.replayed,false);
    assert.equal(initial.documents,undefined);assert.equal(initial.images,undefined);
    const initialRoot=initial.entities.find(r=>r.payload.id===root),initialLeaf=initial.entities.find(r=>r.payload.id===leaf);
    assert.ok(initialRoot.payload.content.markdown.includes(leaf));assert.equal(initialRoot.payload.sheetParentId,undefined);
    assert.equal(initialLeaf.payload.sheetParentId,root);assert.ok(!Object.hasOwn(initialLeaf.payload,"parentId"));
    assert.equal(initialLeaf.payload.content.markdown,originalBody);
    const original=await canonical();assert.deepEqual(original.map(r=>r.version),[1,1]);
    assert.deepEqual(original.find(r=>r.id===root).payload,{...initialRoot.payload,version:1});
    assert.deepEqual(original.find(r=>r.id===leaf).payload,{...initialLeaf.payload,version:1});
    assert.equal((await api(viewer.page,"canvas?board_id="+boardId)).status,403);
    // Edit only the existing leaf from a second same-profile local tab while
    // the initial committed acknowledgement is deliberately withheld.
    peer=await owner.context.newPage();await navigateStyled(peer,pageUrl());await peer.bringToFront();
    await expect(editor(peer)).toContainText(originalBody,opt);
    await typeBody(peer,editedBody);
    await expect.poll(async()=>(await ops(peer)).some(op=>op.type==="node.update"&&op.id===leaf&&op.patch?.content===editedBody),opt).toBe(true);
    await peer.close();peer=undefined;await page.bringToFront();
    assert.deepEqual(await canonical(),original);
    releaseInitial();
    await expect.poll(async()=>{if(routeError)throw routeError;return (await localRows()).meta.kind},opt).toBe("local-only");
    await expect(page.locator('[data-sonner-toast][data-type="error"]').filter({hasText:/fetch|sync/i}).first()).toBeVisible(opt);
    const frozen=await localRows();assert.deepEqual(frozen.sync.jazzAdoption.initial,initial);
    await restartOwner();page=owner.page;await navigateStyled(page,pageUrl());
    await expect(editor(page)).toContainText(editedBody,opt);
    assert.deepEqual((await localRows()).sync,frozen.sync);
    await watchInitial();
    await page.route(tailEndpoint,guard(async route=>{
      assert.equal(tail,undefined);
      tailBytes=route.request().postData();tail=route.request().postDataJSON();
      assert.deepEqual(tail.initial,initial);
      assert.equal(tail.previousCapturedSeq,initial.capturedSeq);
      assert.equal(tail.entities.length,2);
      assert.deepEqual(tail.entities.find(r=>r.payload.id===root),initialRoot);
      const leafAfter=tail.entities.find(r=>r.payload.id===leaf);
      assert.deepEqual({...leafAfter,payload:{...leafAfter.payload,version:initialLeaf.payload.version,content:initialLeaf.payload.content}},initialLeaf);
      assert.equal(leafAfter.payload.content.markdown,editedBody);
      const response=await route.fetch();assert.equal(response.status(),200);tailReceipt=await response.json();assert.equal(tailReceipt.replayed,false);
      await route.abort("failed");
    }));
    await promoteFromLeaf(true);
    await expect.poll(()=>!!tailReceipt||!!routeError,opt).toBe(true);if(routeError)throw routeError;
    await expect(page.locator('[data-sonner-toast][data-type="error"]').filter({hasText:/fetch|sync/i}).first()).toBeVisible(opt);
    const pending=await localRows();assert.equal(pending.meta.kind,"local-only");assert.deepEqual(pending.sync.jazzAdoption.pending.command,tail);
    const committed=await canonical(),originalLeaf=original.find(r=>r.id===leaf);
    assert.deepEqual(committed.find(r=>r.id===root),original.find(r=>r.id===root));
    assert.deepEqual(committed.find(r=>r.id===leaf),{...originalLeaf,version:2,payload:{...originalLeaf.payload,version:2,content:{...originalLeaf.payload.content,markdown:editedBody}}});
    await restartOwner();page=owner.page;await navigateStyled(page,pageUrl());await expect(editor(page)).toContainText(editedBody,opt);
    assert.deepEqual((await localRows()).sync,pending.sync);
    await watchInitial();
    await page.route(tailEndpoint,guard(async route=>{
      assert.equal(route.request().postData(),tailBytes);
      const response=await route.fetch();assert.equal(response.status(),200);
      assert.deepEqual(await response.json(),{...tailReceipt,replayed:true});tailReplays++;
      await route.fulfill({response});
    }));
    await page.route(verifyEndpoint,guard(async route=>{
      const req=route.request();assert.equal(req.postData(),initialBytes);
      assert.equal(await req.headerValue("x-adoption-captured-seq"),String(tail.capturedSeq));
      assert.equal(await req.headerValue("x-adoption-snapshot-hash"),tailReceipt.snapshotHash);
      const response=await route.fetch();assert.equal(response.status(),200);
      verified=await response.json();assert.deepEqual(verified,{boardId,verified:true,documentCount:0});verifyCount++;
      await route.fulfill({response});
    }));
    await promoteFromLeaf(true);
    await expect(page).toHaveURL(syncedLeaf(),opt);if(routeError)throw routeError;
    await expect(editor(page)).toContainText(editedBody,opt);
    assert.equal(initialReplays,2);assert.equal(tailReplays,1);assert.equal(verifyCount,1);
    const final=await localRows();assert.equal(final.meta.kind,"synced");assert.equal(final.meta.jazzAdoptedAccountId,owner.identity.accountId);
    assert.deepEqual(await canonical(),committed);
    assert.equal((await api(page,"boards")).body.boards.filter(row=>row.board_id===boardId).length,1);
    assert.equal((await api(viewer.page,"canvas?board_id="+boardId)).status,403);
    const invite=await api(page,"invite",{board_id:boardId,role:"viewer"});assert.equal(invite.status,201);
    assert.equal((await api(viewer.page,"join",{board_id:boardId,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
    assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
    reader=await connect(await authorize(viewer,boardId,"board:read","Wave128 independent Sheet adoption reader"));
    const names=(await reader.listTools()).tools.map(t=>t.name);assert.ok(!names.includes("patch_canvas_entity"));
    const listed=success(await reader.callTool({name:"list_canvas_entities",arguments:{board_id:boardId,limit:500}}));
    assert.deepEqual(listed.entities.sort((a,b)=>a.id.localeCompare(b.id)),committed);
    for(const row of committed)assert.deepEqual(success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:boardId,entity_id:row.id}})),row);
    assert.deepEqual(await canonical(viewer.page),committed);
    await navigateStyled(viewer.page,syncedRoot());await expect(editor(viewer.page).locator(".subpage-card")).toHaveCount(1,opt);
    await editor(viewer.page).locator(".subpage-card").click();
    await expect(viewer.page).toHaveURL(syncedLeaf(),opt);await expect(editor(viewer.page)).toContainText(editedBody,opt);
    await expect(editor(viewer.page)).toHaveAttribute("contenteditable","false",opt);
    await viewer.page.reload({waitUntil:"load"});await expect(editor(viewer.page)).toContainText(editedBody,opt);
    await expect(editor(viewer.page)).toHaveAttribute("contenteditable","false",opt);
    await navigateStyled(page,dir);await expect(list().getByRole("button",{name:title,exact:true})).toHaveCount(0,opt);
    await save("wave128-sheet-subpage-adoption-result",{boardId,root,leaf,initial,initialReceipt,tail,tailReceipt,verified,original,committed,initialRequests:3,tailRequests:2,exactInitialBytes:true,exactTailBytes:true,coldRestarts:2,restoredActiveSubpage:true,independentViewerReload:true});
    console.log("WAVE128_SHEET_SUBPAGE_HELIUM_PASS",JSON.stringify({boardId,root,leaf,rootVersion:1,leafVersion:2,initialRequests:3,tailRequests:2,exactReplay:true,activeSubpageRestored:true,independentViewerReload:true}));
  }finally{releaseInitial();if(peer)await peer.close().catch(()=>{});if(reader)await reader.close()}
}
