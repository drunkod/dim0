import { localBoardCardAction } from "./local-board-card-actions.mjs";
import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {join} from "node:path";
import {navigateStyled} from "./styled-navigation.mjs";

// A disposable owner and its local tabs only. No invitations or MCP grants.
export async function fourChildAdoptionProof({owner,origin,api,save,evidence,restartOwner}){
  const opt={timeout:30000},title="Wave83 four-child adoption";
  const bodies=Array.from({length:4},(_,i)=>"Wave83 child "+(i+1)+" original body");
  const changed=bodies.map((body,i)=>i===0||i===3?body+" edited during promotion":body);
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
      await save("wave83-adoption-edit-"+noteId+"-"+tab,{tab,noteId,beforeEscape,afterEscape,rendered:true,exactNoteEdit:true,oplogHasExpectedText:JSON.stringify(oplog).includes(body)});
    }catch(error){
      const current=await inspect().catch(()=>null);
      const oplog=await readLocal(page,id,"oplog").catch(()=>null);
      await save("wave83-adoption-edit-failure",{tab,beforeEscape,afterEscape,current,oplogHasExpectedText:oplog!==null&&JSON.stringify(oplog).includes(body)});
      console.error("LOCAL_ADOPTION_EDIT_FAILURE",tab,JSON.stringify({beforeEscape,afterEscape,current,oplogHasExpectedText:oplog!==null&&JSON.stringify(oplog).includes(body)}));
      throw error;
    }
  };
  await navigateStyled(a,dir);
  await list(a).getByText("New Board",{exact:true}).click();
  await expect(a).toHaveURL(/\/local\/.+/,opt);
  const localUrl=a.url(),id=new URL(localUrl).pathname.split("/")[2];
  const ops=async page=>((await readLocal(page,id,"oplog"))??[]).flatMap(row=>row.batch.ops??[]);
  await a.getByRole("button",{name:"More actions",exact:true}).click();
  await a.getByRole("menuitem",{name:/^Sub-board/}).click();
  await a.mouse.move(580,310);await a.mouse.down();await a.mouse.move(850,580,{steps:10});await a.mouse.up();
  const getFolder=async()=> (await ops(a)).find(op=>op.type==="node.add"&&op.node.type==="folder")?.node.id??null;
  await expect.poll(getFolder,opt).not.toBeNull();
  const folderId=await getFolder();assert.ok(folderId);
  const editUrl=localUrl+"?root_id="+folderId;
  const ids=[];
  const positions=[[580,310,920,540],[220,310,500,540],[1000,310,1320,540],[580,620,920,800]];
  for(let i=0;i<4;i++){
    await navigateStyled(a,editUrl);
    await expect(a).toHaveURL(url=>url.searchParams.get("root_id")===folderId,opt);
    await a.getByRole("button",{name:"Note",exact:true}).click();
    const [x,y,x2,y2]=positions[i];
    await a.mouse.move(x,y);await a.mouse.down();await a.mouse.move(x2,y2,{steps:10});await a.mouse.up();
    const getId=async()=> (await ops(a)).find(op=>op.type==="node.add"&&op.node.type==="sheet"&&!ids.includes(op.node.id))?.node.id??null;
    await expect.poll(getId,opt).not.toBeNull();
    const noteId=await getId();assert.ok(noteId);ids.push(noteId);
    await edit(a,bodies[i],noteId);
    await a.keyboard.press("Escape");
  }
  assert.equal(new Set([folderId,...ids]).size,5);
  for(const body of bodies)await expect(a.getByText(body,{exact:true})).toBeVisible(opt);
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
  const checkRows=(rows,versions,expectedBodies)=>{
    assert.deepEqual(sorted(rows.map(row=>row.id)),sorted([folderId,...ids]));
    assert.equal(rows.find(row=>row.id===folderId).version,1);
    ids.forEach((noteId,i)=>{const row=rows.find(row=>row.id===noteId);assert.equal(row.payload.parentId,folderId);assert.equal(row.version,versions[i]);assert.equal(row.payload.content.markdown,expectedBodies[i])});
  };
  await a.route(endpoint,async route=>{
    try{first=route.request().postDataJSON();const response=await route.fetch();receipt={status:response.status(),body:await response.json()};await gate;await route.abort("failed")}
    catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
  });
  try{
    await promote();await expect.poll(()=>receipt?.status,opt).toBe(200);
    assert.equal(first.boardId,id);assert.equal(first.entities.length,5);assert.equal(receipt.body.boardId,id);
    assert.deepEqual(sorted(first.entities.map(row=>row.payload.id)),sorted([folderId,...ids]));
    ids.forEach((noteId,i)=>{const row=first.entities.find(r=>r.payload.id===noteId);assert.equal(row.payload.parentId,folderId);assert.equal(row.payload.content.markdown,bodies[i])});
    assert.equal((await readLocal(a,id,"boards")).kind,"local-only");
    assert.deepEqual((await readLocal(a,id,"sync_meta")).jazzAdoption.initial,first);
    checkRows(await canonical(a),[1,1,1,1],bodies);
    b=await owner.context.newPage();await navigateStyled(b,editUrl);
    await edit(b,changed[0],ids[0],bodies[0]);await edit(b,changed[3],ids[3],bodies[3]);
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
    for(const noteId of [folderId,...ids]){
      const old=first.entities.find(row=>row.payload.id===noteId),next=lostTail.entities.find(row=>row.payload.id===noteId);
      assert.deepEqual(next,ids[0]===noteId||ids[3]===noteId?{...old,payload:{...old.payload,content:{...old.payload.content,markdown:changed[ids.indexOf(noteId)]}}}:old);
    }
    checkRows(await canonical(a),[2,1,1,2],changed);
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
    const rows=await canonical(a);checkRows(rows,[2,1,1,2],changed);
    await navigateStyled(a,origin+"/boards/"+id+"?root_id="+folderId);
    for(const body of changed)await expect(a.getByText(body,{exact:true})).toBeVisible(opt);
    await a.screenshot({path:join(evidence,"wave83-four-child-synced.png"),animations:"disabled"});
    observer=await owner.context.newPage();
    await navigateStyled(observer,origin+"/boards/"+id+"?root_id="+folderId);
    for(const body of changed)await expect(observer.getByText(body,{exact:true})).toBeVisible(opt);
    assert.deepEqual(await canonical(observer),rows);
    await navigateStyled(a,dir);
    await expect(list(a).getByText(title,{exact:true})).toHaveCount(0,opt);
    await expect(a.getByText(title,{exact:true})).toHaveCount(1,opt);
    await save("wave83-four-child-adoption-result",{boardId:id,folderId,noteIds:ids,versions:ids.map(noteId=>rows.find(r=>r.id===noteId).version),parentVersion:1,bodies:changed,initial:first,tail:lostTail,receipt:replayedReceipt,profileRestarts:2,exactReplay:true,oneBoard:true,sameOwnerSecondTab:true,externalMcp:false});
  }finally{releaseCommit?.();await b?.close().catch(()=>{});await observer?.close().catch(()=>{})}
}
