import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {createNestedLinkedFolder} from "./wave136-nested-linked-entry.mjs";
import {verifyNestedLinkedViewer} from "./wave136-nested-linked-viewer.mjs";

export async function wave136NestedLinkedAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner}){
  let page=owner.page,boardId,outer,folder,root,leaf,third,link,secondLink,anchors,peer,routeError,initial,initialBytes,initialReceipt,tail,tailBytes,tailReceipt,verified;
  const dir=origin+"/boards",opt={timeout:30000},title="Wave136 local nested linked two-note reconciliation";
  const initialEndpoint="**/patchboard-private/api/boards/adopt",tailEndpoint=initialEndpoint+"/reconcile",verifyEndpoint=initialEndpoint+"/verify-capture";
  const originalBody="Wave136 existing local leaf",editedBody="Wave136 leaf saved while acknowledgement held";
  const rootBody="Wave136 original first note",editedRootBody="Wave136 first note saved while acknowledgement held",thirdBody="Wave136 third unchanged note";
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
  const pageUrl=()=>origin+"/local/"+boardId+"/sheets/"+leaf+"?root_id="+folder;
  const syncedLeaf=()=>origin+"/boards/"+boardId+"/sheets/"+leaf+"?root_id="+folder;
  const syncedLayer=()=>origin+"/boards/"+boardId+"?root_id="+folder;
  const promote=async resume=>{
    await expect(page).toHaveURL(pageUrl(),opt);
    await expect(editor(page)).toHaveAttribute("contenteditable","true",opt);
    const button=page.getByRole("button",{name:resume?"Resume sync":"Enable sync",exact:true});
    await expect(button).toBeVisible(opt);await button.click();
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
    ({outer,folder,root,leaf,third,link,secondLink,anchors}=await createNestedLinkedFolder({page,origin,boardId,editor,ops,typeBody,rootBody,originalBody,thirdBody,opt}));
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
    await promote(false);
    await expect.poll(()=>!!initialReceipt||!!routeError,opt).toBe(true);if(routeError)throw routeError;
    assert.equal(initial.boardId,boardId);assert.equal(initial.actorId,owner.identity.accountId);
    assert.equal(initial.entities.length,7);assert.equal(initialReceipt.entityCount,7);assert.equal(initialReceipt.replayed,false);
    assert.equal(initial.documents,undefined);assert.equal(initial.images,undefined);
    const initialFolder=initial.entities.find(r=>r.payload.id===folder),initialRoot=initial.entities.find(r=>r.payload.id===root),initialLink=initial.entities.find(r=>r.payload.id===link),initialLeaf=initial.entities.find(r=>r.payload.id===leaf);
    const initialOuter=initial.entities.find(r=>r.payload.id===outer);
    assert.equal(initialOuter.kind,"node");assert.equal(initialOuter.payload.style.type,"folder");assert.equal(initialOuter.payload.parentId??null,null);
    assert.equal(initialFolder.kind,"node");assert.equal(initialFolder.payload.style.type,"folder");assert.equal(initialFolder.payload.parentId,outer);
    const initialThird=initial.entities.find(r=>r.payload.id===third),initialSecond=initial.entities.find(r=>r.payload.id===secondLink);
    for(const row of [initialRoot,initialLink,initialLeaf,initialThird,initialSecond])assert.equal(row.payload.parentId,folder);
    assert.equal(initialThird.payload.content.markdown,thirdBody);
    assert.equal(initialRoot.payload.content.markdown,rootBody);
    assert.equal(initialLeaf.payload.content.markdown,originalBody);
    assert.equal(initialLink.kind,"link");assert.equal(initialLink.payload.source,root);assert.equal(initialLink.payload.target,leaf);
    assert.equal(initialSecond.kind,"link");assert.equal(initialSecond.payload.source,leaf);assert.equal(initialSecond.payload.target,third);
    for(const anchor of anchors){
      const payload=initial.entities.find(row=>row.payload.id===anchor.id).payload;
      assert.deepEqual(payload.properties.startPoint,{type:"position",position:anchor.source.localOffset,isLocalOffset:true});
      assert.deepEqual(payload.properties.endPoint,{type:"position",position:anchor.target.localOffset,isLocalOffset:true});
    }
    const original=await canonical();assert.deepEqual(original.map(r=>r.version),[1,1,1,1,1,1,1]);
    for(const row of [initialOuter,initialFolder,initialRoot,initialLink,initialLeaf,initialThird,initialSecond])assert.deepEqual(original.find(r=>r.id===row.payload.id).payload,{...row.payload,version:1});
    assert.equal((await api(viewer.page,"canvas?board_id="+boardId)).status,403);
    // Edit two existing notes from a second same-profile local tab while
    // the initial committed acknowledgement is deliberately withheld.
    peer=await owner.context.newPage();await navigateStyled(peer,pageUrl());await peer.bringToFront();
    await expect(editor(peer)).toContainText(originalBody,opt);
    await typeBody(peer,editedBody);
    await expect.poll(async()=>(await ops(peer)).some(op=>op.type==="node.update"&&op.id===leaf&&op.patch?.content===editedBody),opt).toBe(true);
    await navigateStyled(peer,origin+"/local/"+boardId+"/sheets/"+root+"?root_id="+folder);
    await expect(editor(peer)).toContainText(rootBody,opt);
    await typeBody(peer,editedRootBody);
    await expect.poll(async()=>(await ops(peer)).some(op=>op.type==="node.update"&&op.id===root&&op.patch?.content===editedRootBody),opt).toBe(true);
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
      assert.equal(tail.entities.length,7);
      assert.deepEqual(tail.entities.find(r=>r.payload.id===outer),initialOuter);
      assert.deepEqual(tail.entities.find(r=>r.payload.id===folder),initialFolder);
      const rootAfter=tail.entities.find(r=>r.payload.id===root);
      assert.deepEqual({...rootAfter,payload:{...rootAfter.payload,version:initialRoot.payload.version,content:initialRoot.payload.content}},initialRoot);
      assert.equal(rootAfter.payload.content.markdown,editedRootBody);
      assert.deepEqual(tail.entities.find(r=>r.payload.id===link),initialLink);
      assert.deepEqual(tail.entities.find(r=>r.payload.id===third),initialThird);
      assert.deepEqual(tail.entities.find(r=>r.payload.id===secondLink),initialSecond);
      const leafAfter=tail.entities.find(r=>r.payload.id===leaf);
      assert.deepEqual({...leafAfter,payload:{...leafAfter.payload,version:initialLeaf.payload.version,content:initialLeaf.payload.content}},initialLeaf);
      assert.equal(leafAfter.payload.content.markdown,editedBody);
      const response=await route.fetch();assert.equal(response.status(),200);tailReceipt=await response.json();assert.equal(tailReceipt.replayed,false);
      await route.abort("failed");
    }));
    await promote(true);
    await expect.poll(()=>!!tailReceipt||!!routeError,opt).toBe(true);if(routeError)throw routeError;
    await expect(page.locator('[data-sonner-toast][data-type="error"]').filter({hasText:/fetch|sync/i}).first()).toBeVisible(opt);
    const pending=await localRows();assert.equal(pending.meta.kind,"local-only");assert.deepEqual(pending.sync.jazzAdoption.pending.command,tail);
    const committed=await canonical(),originalLeaf=original.find(r=>r.id===leaf);
    for(const id of [outer,folder,link,third,secondLink])assert.deepEqual(committed.find(r=>r.id===id),original.find(r=>r.id===id));
    assert.deepEqual(committed.find(r=>r.id===leaf),{...originalLeaf,version:2,payload:{...originalLeaf.payload,version:2,content:{...originalLeaf.payload.content,markdown:editedBody}}});
    const originalRoot=original.find(r=>r.id===root);
    assert.deepEqual(committed.find(r=>r.id===root),{...originalRoot,version:2,payload:{...originalRoot.payload,version:2,content:{...originalRoot.payload.content,markdown:editedRootBody}}});
    await restartOwner();page=owner.page;await navigateStyled(page,origin+"/local/"+boardId+"/sheets/"+root+"?root_id="+folder);
    await expect(editor(page)).toContainText(editedRootBody,opt);
    await navigateStyled(page,pageUrl());await expect(editor(page)).toContainText(editedBody,opt);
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
    await promote(true);
    await expect(page).toHaveURL(syncedLeaf(),opt);if(routeError)throw routeError;
    await expect(editor(page)).toContainText(editedBody,opt);
    await expect(editor(page)).toHaveAttribute("contenteditable","true",opt);
    await page.getByRole("button",{name:"Close",exact:true}).click();
    await expect(page).toHaveURL(syncedLayer(),opt);
    await expect(page.getByText(editedRootBody,{exact:true})).toBeVisible(opt);
    await expect(page.getByText(editedBody,{exact:true})).toBeVisible(opt);
    await expect(page.getByText(thirdBody,{exact:true})).toBeVisible(opt);
    assert.equal(initialReplays,2);assert.equal(tailReplays,1);assert.equal(verifyCount,1);
    const final=await localRows();assert.equal(final.meta.kind,"synced");assert.equal(final.meta.jazzAdoptedAccountId,owner.identity.accountId);
    assert.deepEqual(await canonical(),committed);
    assert.equal((await api(page,"boards")).body.boards.filter(row=>row.board_id===boardId).length,1);
    const viewerProof=await verifyNestedLinkedViewer({owner,viewer,origin,boardId,outer,folder,root,link,leaf,third,secondLink,committed,editedBody,rootBody:editedRootBody,thirdBody,editor,canonical,api,authorize,connect,success,opt});
    await navigateStyled(page,dir);await expect(list().getByRole("button",{name:title,exact:true})).toHaveCount(0,opt);
    await save("wave136-nested-linked-adoption-result",{boardId,outer,folder,root,link,leaf,third,secondLink,initial,initialReceipt,tail,tailReceipt,verified,original,committed,initialRequests:3,tailRequests:2,exactInitialBytes:true,exactTailBytes:true,coldRestarts:2,restoredOriginalBoard:true,restoredOriginalFolder:true,restoredActiveChild:true,...viewerProof});
    console.log("WAVE136_NESTED_LINKED_HELIUM_PASS",JSON.stringify({boardId,outer,outerVersion:1,folder,folderVersion:1,secondEditedNote:root,connector:link,secondConnector:secondLink,thirdNote:third,editedNote:leaf,secondEditedVersion:2,connectorVersion:1,secondConnectorVersion:1,thirdVersion:1,editedVersion:2,initialRequests:3,tailRequests:2,verifyRequests:1,exactReplay:true,originalBoardRestored:true,originalFolderRestored:true,independentViewerReload:true}));
  }finally{releaseInitial();if(peer)await peer.close().catch(()=>{})}
}
