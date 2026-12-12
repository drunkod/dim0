import { localBoardCardAction } from "./local-board-card-actions.mjs";
import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {join} from "node:path";
import {navigateStyled} from "./styled-navigation.mjs";

// A disposable owner and its local tabs only. No invitations or MCP grants.
export async function nestedFolderTitleAdoptionProof({owner,origin,api,save,evidence,restartOwner}){
  const opt={timeout:30000},title="Wave86 nested-title adoption";
  const bodies=Array.from({length:2},(_,i)=>"Wave86 child "+(i+1)+" original body");
  const changed=[bodies[0],bodies[1]+" edited during promotion"];
  const titles=["Wave86 original outer title","Wave86 original inner title"];
  const renamed=titles.map(value=>value+" renamed during promotion");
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
      await save("wave86-adoption-edit-"+noteId+"-"+tab,{tab,noteId,beforeEscape,afterEscape,rendered:true,exactNoteEdit:true,oplogHasExpectedText:JSON.stringify(oplog).includes(body)});
    }catch(error){
      const current=await inspect().catch(()=>null);
      const oplog=await readLocal(page,id,"oplog").catch(()=>null);
      await save("wave86-adoption-edit-failure",{tab,beforeEscape,afterEscape,current,oplogHasExpectedText:oplog!==null&&JSON.stringify(oplog).includes(body)});
      console.error("LOCAL_ADOPTION_EDIT_FAILURE",tab,JSON.stringify({beforeEscape,afterEscape,current,oplogHasExpectedText:oplog!==null&&JSON.stringify(oplog).includes(body)}));
      throw error;
    }
  };
  await navigateStyled(a,dir);
  await list(a).getByText("New Board",{exact:true}).click();
  await expect(a).toHaveURL(/\/local\/.+/,opt);
  const localUrl=a.url(),id=new URL(localUrl).pathname.split("/")[2];
  const ops=async page=>((await readLocal(page,id,"oplog"))??[]).flatMap(row=>row.batch.ops??[]);
  const rename=async(page,noteId,previous,next,body)=>{
    await page.bringToFront();
    // NodeTitleCaption is a sibling of the Sheet body in its stable wrapper.
    // The local folder breadcrumb may also be named Untitled; scope the
    // gesture to the exact sheet whose body and durable note ID we prove.
    const sheet=page.getByTitle("Double-click to edit",{exact:true}).filter({has:page.getByText(body,{exact:true})});
    await expect(sheet).toHaveCount(1,opt);
    const wrapper=sheet.locator("..");
    const caption=wrapper.getByRole("button",{name:previous,exact:true});
    await expect(caption).toHaveCount(1,opt);await expect(caption).toBeVisible(opt);
    await caption.click();
    const input=wrapper.locator('input[placeholder="Untitled"]');
    await expect(input).toHaveCount(1,opt);await expect(input).toBeFocused(opt);
    await input.fill(next);await input.press("Enter");
    await expect(wrapper.getByRole("button",{name:next,exact:true})).toBeVisible(opt);
    await expect.poll(async()=> (await ops(page)).some(op=>op.type==="node.update"&&op.id===noteId&&op.patch?.data?.label?.markdown===next),opt).toBe(true);
    await save("wave86-rename-"+noteId+"-"+(page===a?"A":"B"),{noteId,previous,next,exactOplogEdit:true});
  };
  const folderIds=[],ids=[];
  for(const [x,y,x2,y2] of [[580,310,850,580],[270,310,520,580]]){
    await navigateStyled(a,folderIds.length?localUrl+"?root_id="+folderIds[0]:localUrl);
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
  for(let i=0;i<2;i++){
    await navigateStyled(a,editUrls[i]);
    await expect(a).toHaveURL(url=>url.searchParams.get("root_id")===folderIds[i],opt);
    await a.getByRole("button",{name:"Note",exact:true}).click();
    await a.mouse.move(580,310);await a.mouse.down();await a.mouse.move(920,540,{steps:10});await a.mouse.up();
    const getId=async()=> (await ops(a)).find(op=>op.type==="node.add"&&op.node.type==="sheet"&&!ids.includes(op.node.id))?.node.id??null;
    await expect.poll(getId,opt).not.toBeNull();
    const noteId=await getId();assert.ok(noteId);ids.push(noteId);
    await edit(a,bodies[i],noteId);
    await a.keyboard.press("Escape");
    await rename(a,noteId,"Untitled",titles[i],bodies[i]);
    await a.keyboard.press("Escape");
  }
  assert.equal(new Set([...folderIds,...ids]).size,4);
  for(let i=0;i<2;i++){
    await navigateStyled(a,editUrls[i]);await expect(a.getByText(bodies[i],{exact:true})).toBeVisible(opt);
    await expect(a.getByRole("button",{name:titles[i],exact:true})).toBeVisible(opt);
  }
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
  const checkRows=(rows,versions,expectedBodies,expectedTitles)=>{
    assert.deepEqual(sorted(rows.map(row=>row.id)),sorted([...folderIds,...ids]));
    for(const folderId of folderIds)assert.equal(rows.find(row=>row.id===folderId).version,1);
    assert.deepEqual(folderIds.map(folderId=>rows.find(row=>row.id===folderId).payload.parentId??null),[null,folderIds[0]]);
    ids.forEach((noteId,i)=>{const row=rows.find(row=>row.id===noteId);assert.equal(row.payload.parentId,folderIds[i]);assert.equal(row.version,versions[i]);assert.equal(row.payload.content.markdown,expectedBodies[i]);assert.equal(row.payload.label.markdown,expectedTitles[i])});
  };
  await a.route(endpoint,async route=>{
    try{first=route.request().postDataJSON();const response=await route.fetch();receipt={status:response.status(),body:await response.json()};await gate;await route.abort("failed")}
    catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
  });
  try{
    await promote();await expect.poll(()=>receipt?.status,opt).toBe(200);
    assert.equal(first.boardId,id);assert.equal(first.entities.length,4);assert.equal(receipt.body.boardId,id);
    assert.deepEqual(sorted(first.entities.map(row=>row.payload.id)),sorted([...folderIds,...ids]));
    assert.deepEqual(folderIds.map(folderId=>first.entities.find(row=>row.payload.id===folderId).payload.parentId??null),[null,folderIds[0]]);
    ids.forEach((noteId,i)=>{const row=first.entities.find(r=>r.payload.id===noteId);assert.equal(row.payload.parentId,folderIds[i]);assert.equal(row.payload.content.markdown,bodies[i]);assert.equal(row.payload.label.markdown,titles[i])});
    assert.equal((await readLocal(a,id,"boards")).kind,"local-only");
    assert.deepEqual((await readLocal(a,id,"sync_meta")).jazzAdoption.initial,first);
    checkRows(await canonical(a),[1,1],bodies,titles);
    b=await owner.context.newPage();
    for(let i=0;i<2;i++){
      await navigateStyled(b,editUrls[i]);
      await rename(b,ids[i],titles[i],renamed[i],bodies[i]);
      if(i===1)await edit(b,changed[i],ids[i],bodies[i]);
    }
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
      assert.deepEqual(next,ids.includes(noteId)?{...old,payload:{...old.payload,label:{...old.payload.label,markdown:renamed[ids.indexOf(noteId)]},content:{...old.payload.content,markdown:changed[ids.indexOf(noteId)]}}}:old);
    }
    checkRows(await canonical(a),[2,2],changed,renamed);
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
    const rows=await canonical(a);checkRows(rows,[2,2],changed,renamed);
    observer=await owner.context.newPage();
    // Reopen both canonical folder layers, in parent-before-child order.
    await navigateStyled(observer,origin+"/boards/"+id);
    for(let i=0;i<2;i++){
      const syncedUrl=origin+"/boards/"+id+"?root_id="+folderIds[i];
      await navigateStyled(a,syncedUrl);
      await expect(a.getByText(changed[i],{exact:true})).toBeVisible(opt);
      await expect(a.getByRole("button",{name:renamed[i],exact:true})).toBeVisible(opt);
      await a.screenshot({path:join(evidence,"wave86-nested-title-"+i+"-synced.png"),animations:"disabled"});
      await navigateStyled(observer,syncedUrl);
      await expect(observer.getByText(changed[i],{exact:true})).toBeVisible(opt);
      await expect(observer.getByRole("button",{name:renamed[i],exact:true})).toBeVisible(opt);
    }
    assert.deepEqual(await canonical(observer),rows);
    await navigateStyled(a,dir);
    await expect(list(a).getByText(title,{exact:true})).toHaveCount(0,opt);
    await expect(a.getByText(title,{exact:true})).toHaveCount(1,opt);
    await save("wave86-nested-title-adoption-result",{boardId:id,folderIds,noteIds:ids,versions:ids.map(noteId=>rows.find(r=>r.id===noteId).version),parentVersions:folderIds.map(folderId=>rows.find(r=>r.id===folderId).version),folderParents:folderIds.map(folderId=>rows.find(r=>r.id===folderId).payload.parentId??null),parents:ids.map(noteId=>rows.find(r=>r.id===noteId).payload.parentId),bodies:changed,titles:renamed,originalTitles:titles,titleOnlyOuter:true,pairedInner:true,initial:first,tail:lostTail,receipt:replayedReceipt,profileRestarts:2,exactReplay:true,oneBoard:true,sameOwnerSecondTab:true,externalMcp:false});
  }finally{releaseCommit?.();await b?.close().catch(()=>{});await observer?.close().catch(()=>{})}
}
