import { localBoardCardAction } from "./local-board-card-actions.mjs";
import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {join} from "node:path";
import {navigateStyled} from "./styled-navigation.mjs";

// A disposable owner and its local tabs only. No invitations or MCP grants.
export async function siblingFolderMoveAdoptionProof({owner,origin,api,save,evidence,restartOwner}){
  const opt={timeout:30000},title="Wave87 sibling-move adoption";
  const bodies=["Wave87 moving note body","Wave87 source sibling body","Wave87 destination sibling body"];
  let a=owner.page,b,observer,releaseCommit;
  const dir=origin+"/boards";
  const list=page=>page.getByRole("list",{name:"On this device"});
  const readLocal=(page,id,store)=>page.evaluate(async({id,store})=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{return await new Promise((resolve,reject)=>{const s=db.transaction(store,"readonly").objectStore(store);const r=store==="oplog"?s.getAll(IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER])):s.get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
    finally{db.close()}
  },{id,store});
  const edit=async(page,body,noteId,previous)=>{
    const tab=page===a?"A":"B";
    // Local Sheet wrappers do not expose a stable DOM node-id attribute.
    // The fixture contains one editable Sheet; prove its ID using the oplog.
    const controls=page.getByTitle("Double-click to edit",{exact:true});
    const control=controls.filter({has:page.getByText(previous??"Empty sheet",{exact:true})});
    const inspect=()=>page.evaluate(({expected,noteId})=>({
      focused:document.hasFocus(),
      editorCount:document.querySelectorAll(".ProseMirror[contenteditable=true]").length,
      editorHasExpectedText:Array.from(document.querySelectorAll(".ProseMirror[contenteditable=true]")).some(e=>e.textContent===expected),
      activeEditor:document.activeElement?.matches(".ProseMirror[contenteditable=true]")??false,
      bodyHasExpectedText:document.body.innerText.includes(expected),
      targetNoteId:noteId,
      editors:Array.from(document.querySelectorAll(".ProseMirror[contenteditable=true]")).map(e=>({
        nodeId:e.closest("[data-node-id]")?.getAttribute("data-node-id")??null,
        text:e.textContent,innerText:e.innerText,focused:document.activeElement===e,
      })),
    }),{expected:body,noteId});
    let beforeEscape,afterEscape;
    try{
      await page.bringToFront();
      await expect(control).toHaveCount(1,opt);
      await expect(control.getByText(previous??"Empty sheet",{exact:true})).toBeVisible(opt);
      await control.dblclick();
      const editor=page.locator(".ProseMirror[contenteditable=true]");
      await expect(page.locator(".ProseMirror[contenteditable=true]")).toHaveCount(1,opt);
      await expect(editor).toBeVisible(opt);
      await editor.click();
      await expect(editor).toBeFocused(opt);
      // Match the explicit replacement gesture used by the mixed-adoption proof.
      // Avoid fill racing the editor's initial click-position caret selection.
      await editor.press("ControlOrMeta+a");
      await editor.press("Backspace");
      await editor.fill(body);
      console.log("LOCAL_ADOPTION_EDIT_AFTER_FILL",tab,JSON.stringify(await inspect()));
      await expect(editor).toHaveText(body,opt);
      beforeEscape=await inspect();
      await editor.press("Escape");
      afterEscape=await inspect();
      await expect(controls.getByText(body,{exact:true})).toBeVisible(opt);
      const exactEdit=async()=>((await readLocal(page,id,"oplog"))??[]).some(row=>row.batch.ops?.some(op=>op.type==="node.update"&&op.id===noteId&&op.patch?.content===body));
      await expect.poll(exactEdit,opt).toBe(true);
      const oplog=await readLocal(page,id,"oplog");
      await save("wave87-adoption-edit-"+noteId+"-"+tab,{tab,noteId,beforeEscape,afterEscape,rendered:true,exactNoteEdit:true,oplogHasExpectedText:JSON.stringify(oplog).includes(body)});
    }catch(error){
      const current=await inspect().catch(()=>null);
      const oplog=await readLocal(page,id,"oplog").catch(()=>null);
      await save("wave87-adoption-edit-failure",{tab,beforeEscape,afterEscape,current,oplogHasExpectedText:oplog!==null&&JSON.stringify(oplog).includes(body)});
      console.error("LOCAL_ADOPTION_EDIT_FAILURE",tab,JSON.stringify({beforeEscape,afterEscape,current,oplogHasExpectedText:oplog!==null&&JSON.stringify(oplog).includes(body)}));
      throw error;
    }
  };
  await navigateStyled(a,dir);
  await list(a).getByText("New Board",{exact:true}).click();
  await expect(a).toHaveURL(/\/local\/.+/,opt);
  const localUrl=a.url(),id=new URL(localUrl).pathname.split("/")[2];
  const ops=async page=>((await readLocal(page,id,"oplog"))??[]).flatMap(row=>row.batch.ops??[]);
  const folderIds=[],ids=[];
  for(const [x,y,x2,y2] of [[580,310,850,580],[270,310,520,580]]){
    await navigateStyled(a,localUrl);
    await a.getByRole("button",{name:"More actions",exact:true}).click();
    await a.getByRole("menuitem",{name:/^Sub-board/}).click();
    await expect(a.getByRole("menu")).toHaveCount(0,opt);
    await a.mouse.move(x,y);await a.mouse.down();await a.mouse.move(x2,y2,{steps:10});await a.mouse.up();
    const getFolder=async()=> (await ops(a)).find(op=>op.type==="node.add"&&op.node.type==="folder"&&!folderIds.includes(op.node.id))?.node.id??null;
    await expect.poll(getFolder,opt).not.toBeNull();
    folderIds.push(await getFolder());
    await a.keyboard.press("Escape");await a.keyboard.press("Escape");
  }
  const editUrls=folderIds.map(folderId=>localUrl+"?root_id="+folderId);
  const originalParents=[folderIds[0],folderIds[0],folderIds[1]];
  const finalParents=[folderIds[1],folderIds[0],folderIds[1]];
  for(let i=0;i<3;i++){
    await navigateStyled(a,localUrl+"?root_id="+originalParents[i]);
    await expect(a).toHaveURL(url=>url.searchParams.get("root_id")===originalParents[i],opt);
    await a.getByRole("button",{name:"Note",exact:true}).click();
    const [x,y,x2,y2]=i!==0?[260,310,520,540]:[580,310,920,540];
    await a.mouse.move(x,y);await a.mouse.down();await a.mouse.move(x2,y2,{steps:10});await a.mouse.up();
    const getId=async()=> (await ops(a)).find(op=>op.type==="node.add"&&op.node.type==="sheet"&&!ids.includes(op.node.id))?.node.id??null;
    await expect.poll(getId,opt).not.toBeNull();
    const noteId=await getId();assert.ok(noteId);ids.push(noteId);
    await edit(a,bodies[i],noteId);
    await a.keyboard.press("Escape");
  }
  assert.equal(new Set([...folderIds,...ids]).size,5);
  const checkLayer=async(page,base,folder,parents)=>{
    await navigateStyled(page,base+"?root_id="+folder);
    for(let i=0;i<3;i++){
      const locator=page.getByText(bodies[i],{exact:true});
      if(parents[i]===folder)await expect(locator).toBeVisible(opt);
      else await expect(locator).toHaveCount(0,opt);
    }
  };
  for(const folder of folderIds)await checkLayer(a,localUrl,folder,originalParents);
  await navigateStyled(a,dir);
  await list(a).getByRole("heading",{name:"Untitled board",exact:true}).dispatchEvent("dblclick");
  await list(a).getByRole("textbox").fill(title);await list(a).getByRole("textbox").press("Enter");
  await expect(list(a).getByText(title,{exact:true})).toBeVisible(opt);
  const card=()=>list(a).getByRole("button",{name:title,exact:true});
  const promote=async()=>{await card().hover();await localBoardCardAction(card(),/^(Enable|Resume) sync$/).click()};
  const endpoint="**/patchboard-private/api/boards/adopt",tailEndpoint=endpoint+"/reconcile";
  let first,receipt,lostTail,lostReceipt,replayedReceipt,routeError;
  const gate=new Promise(resolve=>{releaseCommit=resolve});
  const sorted=xs=>[...xs].sort();
  const canonical=async page=>{const r=await api(page,"canvas?board_id="+id);assert.equal(r.status,200);return r.body.entities};
  const checkRows=(rows,versions,parents)=>{
    assert.deepEqual(sorted(rows.map(row=>row.id)),sorted([...folderIds,...ids]));
    for(const folderId of folderIds)assert.equal(rows.find(row=>row.id===folderId).version,1);
    assert.deepEqual(folderIds.map(folderId=>rows.find(row=>row.id===folderId).payload.parentId??null),[null,null]);
    ids.forEach((noteId,i)=>{const row=rows.find(row=>row.id===noteId);assert.equal(row.payload.parentId,parents[i]);assert.equal(row.version,versions[i]);assert.equal(row.payload.content.markdown,bodies[i])});
  };
  await a.route(endpoint,async route=>{
    try{first=route.request().postDataJSON();const response=await route.fetch();receipt={status:response.status(),body:await response.json()};await gate;await route.abort("failed")}
    catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
  });
  try{
    await promote();await expect.poll(()=>receipt?.status,opt).toBe(200);
    assert.equal(first.boardId,id);assert.equal(first.entities.length,5);assert.equal(receipt.body.boardId,id);
    assert.deepEqual(sorted(first.entities.map(row=>row.payload.id)),sorted([...folderIds,...ids]));
    assert.deepEqual(folderIds.map(folderId=>first.entities.find(row=>row.payload.id===folderId).payload.parentId??null),[null,null]);
    ids.forEach((noteId,i)=>{const row=first.entities.find(r=>r.payload.id===noteId);assert.equal(row.payload.parentId,originalParents[i]);assert.equal(row.payload.content.markdown,bodies[i])});
    assert.equal((await readLocal(a,id,"boards")).kind,"local-only");
    assert.deepEqual((await readLocal(a,id,"sync_meta")).jazzAdoption.initial,first);
    const initialCanonical=await canonical(a);checkRows(initialCanonical,[1,1,1],originalParents);
    b=await owner.context.newPage();
    // Same authorized test-only local structural operation used by the
    // earlier two-folder proof. No UI move control is asserted or emulated.
    await navigateStyled(b,dir);
      const committed=await b.evaluate(({id,noteId,folderId,targetFolderId,capturedSeq})=>navigator.locks.request("dim0-local-board:"+id,{mode:"shared"},async()=>{
        const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
        try{return await new Promise((resolve,reject)=>{
          const tx=db.transaction(["boards","snapshots","oplog"],"readwrite"),meta=tx.objectStore("boards").get(id),snap=tx.objectStore("snapshots").get(id),
            log=tx.objectStore("oplog").getAll(IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER]));
          let result,reason;
          tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(reason??tx.error);
          const ready=()=>{
            if([meta,snap,log].some(req=>req.readyState!=="done"))return;
            try{
              if(meta.result.kind!=="local-only"||meta.result.jazzAdoptedAccountId)throw Error("Not a writable disposable local board");
              const snapshot=snap.result,tail=log.result.filter(row=>row.seq>(snapshot?.seq??0));
              const nodes=new Map((snapshot?.content?.nodes??[]).map(node=>[node.id,node]));
              for(const row of tail)for(const op of row.batch.ops??[]){
                if(op.type==="node.add")nodes.set(op.node.id,op.node);
                if(op.type==="node.remove")nodes.delete(op.id??op.node.id);
                if(op.type==="node.update"){const prev=nodes.get(op.id);if(prev)nodes.set(op.id,{...prev,...op.patch,data:{...prev.data,...op.patch.data}})}
              }
              const current=nodes.get(noteId);
              if(nodes.size!==5||current?.data?.parentId!==folderId||nodes.get(folderId)?.type!=="folder"||nodes.get(targetFolderId)?.type!=="folder")throw Error("Unexpected local fixture shape");
              const seq=Math.max(snapshot?.seq??0,...log.result.map(row=>row.seq));
              if(seq!==capturedSeq)throw Error("Unacknowledged extra edits in fixture");
              const data={...current.data,parentId:targetFolderId};
              const batch={id:crypto.randomUUID(),clientId:crypto.randomUUID(),ts:Date.now(),origin:"history",ops:[{type:"node.update",id:noteId,patch:{data},prev:{data:current.data}}]};
              tx.objectStore("oplog").put({boardId:id,seq:seq+1,batch});result={seq:seq+1,batchId:batch.id};
            }catch(error){reason=error;tx.abort()}
          };
          meta.onsuccess=ready;snap.onsuccess=ready;log.onsuccess=ready;
        })}finally{db.close()}
      }),{id,noteId:ids[0],folderId:folderIds[0],targetFolderId:folderIds[1],capturedSeq:first.capturedSeq});
      assert.equal(committed.seq,first.capturedSeq+1);
    for(const folder of folderIds)await checkLayer(b,localUrl,folder,finalParents);
    await save("wave87-local-parent-operation",{...committed,noteId:ids[0],source:folderIds[0],destination:folderIds[1],actualUiMove:false,localReloaded:true});
    assert.ok((await readLocal(b,id,"oplog")).some(row=>row.seq>first.capturedSeq));
    await b.close();b=undefined;releaseCommit();
    await expect(a.getByRole("alert")).toBeVisible(opt);
    assert.equal(routeError,undefined);
    a=await restartOwner();await navigateStyled(a,dir);
    assert.equal((await api(a,"me")).body.signedIn,true);
    assert.equal((await readLocal(a,id,"boards")).kind,"local-only");
    assert.deepEqual((await readLocal(a,id,"sync_meta")).jazzAdoption.initial,first);
    await expect(card()).toBeVisible(opt);await card().hover();
    await expect(localBoardCardAction(card(),"Resume sync")).toBeVisible(opt);
    const initialReplay=[];
    await a.route(endpoint,async route=>{initialReplay.push(route.request().postDataJSON());await route.continue()});
    await a.route(tailEndpoint,async route=>{
      try{assert.equal(lostTail,undefined);lostTail=route.request().postDataJSON();const response=await route.fetch();assert.equal(response.status(),200);lostReceipt=await response.json();assert.equal(lostReceipt.replayed,false);await route.abort("failed")}
      catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    await promote();await expect(a.getByRole("alert")).toBeVisible(opt);
    assert.equal(routeError,undefined);assert.deepEqual(initialReplay,[first]);
    assert.ok(lostReceipt);assert.deepEqual(lostTail.initial,first);
    const pending=await readLocal(a,id,"sync_meta");
    assert.deepEqual(pending.jazzAdoption.pending.command,lostTail);
    assert.equal((await readLocal(a,id,"boards")).kind,"local-only");
    for(const noteId of [...folderIds,...ids]){
      const old=first.entities.find(row=>row.payload.id===noteId),next=lostTail.entities.find(row=>row.payload.id===noteId);
      assert.deepEqual(next,noteId===ids[0]?{...old,payload:{...old.payload,parentId:folderIds[1]}}:old);
    }
    const committedRows=await canonical(a);checkRows(committedRows,[2,1,1],finalParents);
    for(const row of initialCanonical)assert.deepEqual(committedRows.find(next=>next.id===row.id),row.id===ids[0]?{...row,version:2,updatedBy:owner.identity.accountId,payload:{...row.payload,version:2,parentId:folderIds[1]}}:row);
    a=await restartOwner();await navigateStyled(a,dir);
    assert.deepEqual(await readLocal(a,id,"sync_meta"),pending);
    assert.equal((await readLocal(a,id,"boards")).kind,"local-only");
    const finalInitial=[],finalTails=[];
    await a.route(endpoint,async route=>{finalInitial.push(route.request().postDataJSON());await route.continue()});
    await a.route(tailEndpoint,async route=>{
      try{finalTails.push(route.request().postDataJSON());const response=await route.fetch();assert.equal(response.status(),200);replayedReceipt=await response.json();await route.fulfill({response})}
      catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
    });
    await promote();await expect(a).toHaveURL(origin+"/boards/"+id,opt);
    assert.equal(routeError,undefined);assert.deepEqual(finalInitial,[first]);assert.deepEqual(finalTails,[lostTail]);
    assert.deepEqual(replayedReceipt,{...lostReceipt,replayed:true});
    const registry=await readLocal(a,id,"boards");assert.equal(registry.kind,"synced");
    assert.equal(registry.jazzAdoptedAccountId,owner.identity.accountId);
    const rows=await canonical(a);assert.deepEqual(rows,committedRows);checkRows(rows,[2,1,1],finalParents);
    observer=await owner.context.newPage();
    await navigateStyled(observer,origin+"/boards/"+id);
    for(let i=0;i<2;i++){
      await checkLayer(a,origin+"/boards/"+id,folderIds[i],finalParents);
      await a.screenshot({path:join(evidence,"wave87-sibling-move-"+i+"-synced.png"),animations:"disabled"});
      await checkLayer(observer,origin+"/boards/"+id,folderIds[i],finalParents);
    }
    assert.deepEqual(await canonical(observer),rows);
    await navigateStyled(a,dir);
    await expect(list(a).getByText(title,{exact:true})).toHaveCount(0,opt);
    await expect(a.getByText(title,{exact:true})).toHaveCount(1,opt);
    await save("wave87-sibling-move-adoption-result",{boardId:id,folderIds,noteIds:ids,versions:ids.map(noteId=>rows.find(r=>r.id===noteId).version),parentVersions:folderIds.map(folderId=>rows.find(r=>r.id===folderId).version),folderParents:[null,null],originalParents,parents:finalParents,bodies,initial:first,tail:lostTail,receipt:replayedReceipt,profileRestarts:2,exactReplay:true,oneBoard:true,sameOwnerSecondTab:true,actualUiMove:false,externalMcp:false});
  }finally{releaseCommit?.();await b?.close().catch(()=>{});await observer?.close().catch(()=>{})}
}
