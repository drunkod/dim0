import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {createSiblingSheetLeaves,assertSiblingLeafRestored} from "./wave130-sibling-sheet-entry.mjs";
import {verifySiblingSheetViewer} from "./wave130-sibling-sheet-viewer.mjs";

export async function wave130SiblingSheetAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner}){
  let page=owner.page,boardId,root,middle,leaf,peer,routeError,initial,initialBytes,initialReceipt,tail,tailBytes,tailReceipt,verified;
  const dir=origin+"/boards",opt={timeout:30000},title="Wave130 local sibling Sheets";
  const initialEndpoint="**/patchboard-private/api/boards/adopt",tailEndpoint=initialEndpoint+"/reconcile",verifyEndpoint=initialEndpoint+"/verify-capture";
  const originalBody="Wave130 existing local leaf",editedBody="Wave130 leaf saved while acknowledgement held";
  const rootBody="Wave130 immutable root Sheet",middleBody="Wave130 untouched sibling body";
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
  const createBoard=async()=>{
    await navigateStyled(page,dir);await list().getByText("New Board",{exact:true}).click();
    await expect(page).toHaveURL(/\/local\/.+/,opt);boardId=new URL(page.url()).pathname.split("/")[2];
    await page.getByRole("button",{name:"Note",exact:true}).click();
    await page.mouse.move(350,250);await page.mouse.down();await page.mouse.move(720,520,{steps:10});await page.mouse.up();
    const findRoot=async()=>(await ops()).find(op=>op.type==="node.add"&&op.node.type==="sheet")?.node.id??null;
    await expect.poll(findRoot,opt).not.toBeNull();root=await findRoot();
    ({middle,leaf}=await createSiblingSheetLeaves({page,origin,boardId,root,editor,ops,typeBody,rootBody,middleBody,originalBody,opt}));
  };
  let initialReplays=0,tailReplays=0,verifyCount=0,releaseInitial;
  const gate=new Promise(resolve=>{releaseInitial=resolve});
  try{
    await createBoard();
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
    assert.equal(initial.entities.length,3);assert.equal(initialReceipt.entityCount,3);assert.equal(initialReceipt.replayed,false);
    assert.equal(initial.documents,undefined);assert.equal(initial.images,undefined);
    const initialRoot=initial.entities.find(r=>r.payload.id===root),initialMiddle=initial.entities.find(r=>r.payload.id===middle),initialLeaf=initial.entities.find(r=>r.payload.id===leaf);
    assert.ok(initialRoot.payload.content.markdown.includes(middle));assert.equal(initialRoot.payload.sheetParentId,undefined);
    assert.ok(initialRoot.payload.content.markdown.includes(leaf));assert.equal(initialMiddle.payload.sheetParentId,root);
    assert.equal(initialMiddle.payload.content.markdown,middleBody);
    assert.equal(initialLeaf.payload.sheetParentId,root);
    for(const row of [initialMiddle,initialLeaf])assert.ok(!Object.hasOwn(row.payload,"parentId"));
    assert.equal(initialLeaf.payload.content.markdown,originalBody);
    const original=await canonical();assert.deepEqual(original.map(r=>r.version),[1,1,1]);
    assert.deepEqual(original.find(r=>r.id===root).payload,{...initialRoot.payload,version:1});
    assert.deepEqual(original.find(r=>r.id===middle).payload,{...initialMiddle.payload,version:1});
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
      assert.equal(tail.entities.length,3);
      assert.deepEqual(tail.entities.find(r=>r.payload.id===root),initialRoot);
      assert.deepEqual(tail.entities.find(r=>r.payload.id===middle),initialMiddle);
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
    for(const id of [root,middle])assert.deepEqual(committed.find(r=>r.id===id),original.find(r=>r.id===id));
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
    await assertSiblingLeafRestored({page,origin,boardId,leaf,editor,editedBody,opt});if(routeError)throw routeError;
    assert.equal(initialReplays,2);assert.equal(tailReplays,1);assert.equal(verifyCount,1);
    const final=await localRows();assert.equal(final.meta.kind,"synced");assert.equal(final.meta.jazzAdoptedAccountId,owner.identity.accountId);
    assert.deepEqual(await canonical(),committed);
    assert.equal((await api(page,"boards")).body.boards.filter(row=>row.board_id===boardId).length,1);
    const viewerProof=await verifySiblingSheetViewer({owner,viewer,origin,boardId,root,middle,leaf,committed,editedBody,middleBody,rootBody,editor,canonical,api,authorize,connect,success,opt});
    await navigateStyled(page,dir);await expect(list().getByRole("button",{name:title,exact:true})).toHaveCount(0,opt);
    const primary={boardId,root,middle,leaf,initial,initialReceipt,tail,tailReceipt,verified,original,committed,initialRequests:3,tailRequests:2,exactInitialBytes:true,exactTailBytes:true,coldRestarts:2,restoredActiveSubpage:true,...viewerProof};
    // In the same installed process and build, verify the opposite active
    // sibling also restores its own route. This no-tail companion is not a
    // duplicate lost-ack journey.
    await page.unroute(initialEndpoint);await page.unroute(tailEndpoint);await page.unroute(verifyEndpoint);
    await createBoard();
    assert.notEqual(boardId,primary.boardId);
    await navigateStyled(page,origin+"/local/"+boardId+"/sheets/"+middle);
    await expect(editor(page)).toContainText(middleBody,opt);
    let otherInitial,otherReceipt,otherVerified,otherBytes;
    await page.route(initialEndpoint,guard(async route=>{
      assert.equal(otherInitial,undefined);otherBytes=route.request().postData();otherInitial=route.request().postDataJSON();
      const response=await route.fetch();assert.equal(response.status(),200);
      otherReceipt=await response.json();assert.equal(otherReceipt.replayed,false);
      await route.fulfill({response});
    }));
    await page.route(verifyEndpoint,guard(async route=>{
      assert.equal(otherVerified,undefined);assert.equal(route.request().postData(),otherBytes);
      assert.equal(await route.request().headerValue("x-adoption-captured-seq"),null);
      assert.equal(await route.request().headerValue("x-adoption-snapshot-hash"),null);
      const response=await route.fetch();assert.equal(response.status(),200);otherVerified=await response.json();await route.fulfill({response});
    }));
    await page.getByRole("button",{name:"Enable sync",exact:true}).click();
    await assertSiblingLeafRestored({page,origin,boardId,leaf:middle,editor,editedBody:middleBody,opt});
    if(routeError)throw routeError;
    assert.equal(otherInitial.boardId,boardId);assert.equal(otherInitial.entities.length,3);
    assert.deepEqual(otherReceipt,{boardId,adopted:true,replayed:false,capturedSeq:otherInitial.capturedSeq,entityCount:3});
    assert.deepEqual(otherVerified,{boardId,verified:true,documentCount:0});
    const unchanged=await canonical();
    assert.deepEqual(unchanged.map(r=>r.version),[1,1,1]);
    for(const id of [root,middle,leaf])assert.deepEqual(unchanged.find(r=>r.id===id).payload,{...otherInitial.entities.find(r=>r.payload.id===id).payload,version:1});
    for(const id of [middle,leaf])assert.equal(unchanged.find(r=>r.id===id).payload.sheetParentId,root);
    assert.equal((await localRows()).meta.kind,"synced");
    const companion={boardId,root,middle,leaf,activeSibling:middle,initial:otherInitial,initialReceipt:otherReceipt,verified:otherVerified,canonical:unchanged,restoredActiveSubpage:true};
    await save("wave130-sibling-sheet-adoption-result",{...primary,companion,bothSiblingRoutesRestored:true});
    console.log("WAVE130_SIBLING_SHEET_HELIUM_PASS",JSON.stringify({boardId:primary.boardId,root:primary.root,untouchedSibling:primary.middle,editedSibling:primary.leaf,rootVersion:1,untouchedVersion:1,editedVersion:2,initialRequests:4,tailRequests:2,verifyRequests:2,exactReplay:true,bothSiblingRoutesRestored:true,independentViewerReload:true}));
  }finally{releaseInitial();if(peer)await peer.close().catch(()=>{})}
}
