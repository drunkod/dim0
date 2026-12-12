import { localBoardCardAction } from "./local-board-card-actions.mjs";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function localBoardAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner,nestedFolder=false,moveFolder=false,twoChildren=false,threeChildren=false}) {
  const opt={timeout:30000},title=threeChildren?"Three-child adoption rehearsal":twoChildren?"Two-child adoption rehearsal":moveFolder?"Two-folder move adoption rehearsal":nestedFolder?"Nested two-tab adoption rehearsal":"Two-tab adoption rehearsal",initialBody="Initial local note",editedBody=moveFolder?initialBody:"Saved by second local tab";
  const multipleChildren=twoChildren||threeChildren;
  assert.ok(!multipleChildren||nestedFolder&&!moveFolder);
  assert.ok(!(twoChildren&&threeChildren));
  const secondBody="Second local note stays",thirdBody="Third local note stays";
  let secondNoteId=null,thirdNoteId=null;
  let a=owner.page,b,releaseCommit;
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
    const control=multipleChildren?controls.filter({has:page.getByText(previous??"Empty sheet",{exact:true})}):controls;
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
      await save("local-adoption-edit-"+tab,{tab,noteId,beforeEscape,afterEscape,rendered:true,exactNoteEdit:true,oplogHasExpectedText:JSON.stringify(oplog).includes(body)});
    }catch(error){
      const current=await inspect().catch(()=>null);
      const oplog=await readLocal(page,id,"oplog").catch(()=>null);
      await save("local-adoption-edit-failure",{tab,beforeEscape,afterEscape,current,oplogHasExpectedText:oplog!==null&&JSON.stringify(oplog).includes(body)});
      console.error("LOCAL_ADOPTION_EDIT_FAILURE",tab,JSON.stringify({beforeEscape,afterEscape,current,oplogHasExpectedText:oplog!==null&&JSON.stringify(oplog).includes(body)}));
      throw error;
    }
  };
  await navigateStyled(a,dir);
  await list(a).getByText("New Board",{exact:true}).click();
  await expect(a).toHaveURL(/\/local\/.+/,opt);
  const localUrl=a.url(),id=new URL(localUrl).pathname.split("/")[2];
  let folderId=null,targetFolderId=null,editUrl=localUrl;
  if(nestedFolder){
    await a.getByRole("button",{name:"More actions",exact:true}).click();
    await a.getByRole("menuitem",{name:/^Sub-board/}).click();
    await a.mouse.move(580,310);await a.mouse.down();await a.mouse.move(850,580,{steps:10});await a.mouse.up();
    const folderFromOplog=async()=>((await readLocal(a,id,"oplog"))??[]).flatMap(row=>row.batch.ops??[]).find(op=>op.type==="node.add"&&op.node.type==="folder")?.node?.id??null;
    await expect.poll(folderFromOplog,opt).not.toBeNull();
    folderId=await folderFromOplog();assert.ok(folderId);
    if(moveFolder){
      // Creation retains the current tool/selection. Put it away, then
      // reload the actual root so the second drag starts in a fresh scope.
      await a.keyboard.press("Escape");await a.keyboard.press("Escape");
      await navigateStyled(a,localUrl);
      await expect.poll(folderFromOplog,opt).toBe(folderId);
      await a.getByRole("button",{name:"More actions",exact:true}).click();
      await a.getByRole("menuitem",{name:/^Sub-board/}).click();
      await expect(a.getByRole("menu")).toHaveCount(0,opt);
      // The More menu animates over the right-hand drag origin. Start on
      // the blank left side, clear of the previous folder and menu chrome.
      await a.mouse.move(270,310);
      const pointerTarget=await a.evaluate(()=>{const el=document.elementFromPoint(270,310);return {tag:el?.tagName,className:typeof el?.className==="string"?el.className:"",menu:!!el?.closest("[role=menu]")}});
      assert.equal(pointerTarget.menu,false);await save("second-folder-pointer-target",pointerTarget);
      await a.mouse.down();await a.mouse.move(520,580,{steps:10});await a.mouse.up();
      const secondFolder=async()=>((await readLocal(a,id,"oplog"))??[]).flatMap(row=>row.batch.ops??[]).find(op=>op.type==="node.add"&&op.node.type==="folder"&&op.node.id!==folderId)?.node?.id??null;
      await expect.poll(secondFolder,opt).not.toBeNull();targetFolderId=await secondFolder();assert.notEqual(folderId,targetFolderId);
    }
    editUrl=localUrl+"?root_id="+folderId;await navigateStyled(a,editUrl);
    await expect(a).toHaveURL(url=>url.searchParams.get("root_id")===folderId,opt);
  }
  await expect(a.getByRole("button",{name:"Note",exact:true})).toBeVisible(opt);
  await a.getByRole("button",{name:"Note",exact:true}).click();
  await a.mouse.move(580,310);await a.mouse.down();await a.mouse.move(920,540,{steps:10});await a.mouse.up();
  const newNoteId=async()=>((await readLocal(a,id,"oplog"))??[]).flatMap(row=>row.batch.ops??[]).find(op=>op.type==="node.add"&&op.node.type==="sheet")?.node?.id??null;
  await expect.poll(newNoteId,opt).not.toBeNull();
  const createdNoteId=await newNoteId();
  await edit(a,initialBody,createdNoteId);
  await expect.poll(async()=>JSON.stringify(await readLocal(a,id,"oplog")),opt).toContain(initialBody);
  if(multipleChildren){
    await a.keyboard.press("Escape");await navigateStyled(a,editUrl);
    await expect(a.getByText(initialBody,{exact:true})).toBeVisible(opt);
    await a.getByRole("button",{name:"Note",exact:true}).click();
    await a.mouse.move(220,310);await a.mouse.down();await a.mouse.move(500,540,{steps:10});await a.mouse.up();
    const secondId=async()=>((await readLocal(a,id,"oplog"))??[]).flatMap(row=>row.batch.ops??[]).find(op=>op.type==="node.add"&&op.node.type==="sheet"&&op.node.id!==createdNoteId)?.node?.id??null;
    await expect.poll(secondId,opt).not.toBeNull();secondNoteId=await secondId();
    assert.notEqual(secondNoteId,createdNoteId);
    await edit(a,secondBody,secondNoteId);
    await expect(a.getByText(initialBody,{exact:true})).toBeVisible(opt);
    if(threeChildren){
      await a.keyboard.press("Escape");await navigateStyled(a,editUrl);
      await expect(a.getByText(secondBody,{exact:true})).toBeVisible(opt);
      await a.getByRole("button",{name:"Note",exact:true}).click();
      await a.mouse.move(1000,310);await a.mouse.down();await a.mouse.move(1320,540,{steps:10});await a.mouse.up();
      const thirdId=async()=>((await readLocal(a,id,"oplog"))??[]).flatMap(row=>row.batch.ops??[]).find(op=>op.type==="node.add"&&op.node.type==="sheet"&&![createdNoteId,secondNoteId].includes(op.node.id))?.node?.id??null;
      await expect.poll(thirdId,opt).not.toBeNull();thirdNoteId=await thirdId();
      await edit(a,thirdBody,thirdNoteId);
      await expect(a.getByText(initialBody,{exact:true})).toBeVisible(opt);
      await expect(a.getByText(secondBody,{exact:true})).toBeVisible(opt);
    }
  }
  await navigateStyled(a,dir);
  await list(a).getByRole("heading",{name:"Untitled board",exact:true}).dispatchEvent("dblclick");
  await list(a).getByRole("textbox").fill(title);await list(a).getByRole("textbox").press("Enter");
  await expect(list(a).getByText(title,{exact:true})).toBeVisible(opt);
  const card=()=>list(a).getByRole("button",{name:title,exact:true});
  const promote=async()=>{await card().hover();await localBoardCardAction(card(),/^(Enable|Resume) sync$/).click()};
  let first,receipt;
  const gate=new Promise(resolve=>{releaseCommit=resolve});
  const endpoint="**/patchboard-private/api/boards/adopt";
  await a.route(endpoint,async route=>{
    first=route.request().postDataJSON();const response=await route.fetch();
    receipt={status:response.status(),body:await response.json()};
    await gate;await route.abort("failed").catch(()=>{});
  });
  let mcp;
  try{
    await promote();
    await expect.poll(()=>receipt?.status,opt).toBe(200);
    assert.equal(first.boardId,id);assert.equal(first.entities.length,threeChildren?4:twoChildren||moveFolder?3:nestedFolder?2:1);
    const initialNote=first.entities.find(row=>row.payload.content?.markdown===initialBody);
    assert.ok(initialNote);
    const noteId=initialNote.payload.id;
    assert.equal(noteId,createdNoteId);
    const initialFolder=nestedFolder?first.entities.find(row=>row.payload.id===folderId):null;
    const targetFolder=moveFolder?first.entities.find(row=>row.payload.id===targetFolderId):null;
    const initialSecond=multipleChildren?first.entities.find(row=>row.payload.id===secondNoteId):null;
    const initialThird=threeChildren?first.entities.find(row=>row.payload.id===thirdNoteId):null;
    if(threeChildren){assert.ok(initialThird);assert.equal(initialThird.payload.parentId,folderId);assert.equal(initialThird.payload.content.markdown,thirdBody);}
    if(multipleChildren){assert.ok(initialSecond);assert.equal(initialSecond.payload.parentId,folderId);assert.equal(initialSecond.payload.content.markdown,secondBody);}
    if(moveFolder)assert.equal(targetFolder?.payload.style.type,"folder");
    if(nestedFolder){assert.ok(initialFolder);assert.equal(initialFolder.payload.style.type,"folder");assert.equal(initialNote.payload.parentId,folderId);}
    assert.equal(receipt.body.boardId,id);
    assert.equal((await readLocal(a,id,"boards")).kind,"local-only");
    const journal=await readLocal(a,id,"sync_meta");
    assert.equal(journal.jazzAdoption.initial.requestId,first.requestId);
    b=await owner.context.newPage();
    await navigateStyled(b,editUrl);
    await expect(b.getByText(initialBody,{exact:true})).toBeVisible(opt);
    if(multipleChildren)await expect(b.getByText(secondBody,{exact:true})).toBeVisible(opt);
    if(threeChildren)await expect(b.getByText(thirdBody,{exact:true})).toBeVisible(opt);
    if(moveFolder){
      // A test-only persisted structural operation, not a claimed UI move
      // gesture. Use the actual local oplog envelope and shared writer lock;
      // the application must reload and materialize it before promotion.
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
              if(nodes.size!==3||current?.data?.parentId!==folderId||nodes.get(folderId)?.type!=="folder"||nodes.get(targetFolderId)?.type!=="folder")throw Error("Unexpected local fixture shape");
              const seq=Math.max(snapshot?.seq??0,...log.result.map(row=>row.seq));
              if(seq!==capturedSeq)throw Error("Unacknowledged extra edits in fixture");
              const data={...current.data,parentId:targetFolderId};
              const batch={id:crypto.randomUUID(),clientId:crypto.randomUUID(),ts:Date.now(),origin:"history",ops:[{type:"node.update",id:noteId,patch:{data},prev:{data:current.data}}]};
              tx.objectStore("oplog").put({boardId:id,seq:seq+1,batch});result={seq:seq+1,batchId:batch.id};
            }catch(error){reason=error;tx.abort()}
          };
          meta.onsuccess=ready;snap.onsuccess=ready;log.onsuccess=ready;
        })}finally{db.close()}
      }),{id,noteId,folderId,targetFolderId,capturedSeq:first.capturedSeq});
      assert.equal(committed.seq,first.capturedSeq+1);
      await navigateStyled(b,localUrl+"?root_id="+targetFolderId);
      await expect(b.getByText(initialBody,{exact:true})).toBeVisible(opt);
      await navigateStyled(b,editUrl);
      await expect(b.getByText(initialBody,{exact:true})).toHaveCount(0,opt);
      await save("local-adoption-structural-operation",{...committed,noteId,folderId,targetFolderId,actualUiMove:false,localReloaded:true});
    }else{
      await edit(b,editedBody,noteId,initialBody);
      await expect.poll(async()=>JSON.stringify(await readLocal(b,id,"oplog")),opt).toContain(editedBody);
    }
    assert.ok((await readLocal(b,id,"oplog")).some(row=>row.seq>first.capturedSeq));
    await b.close();b=undefined;
    // Lose the response after the real server commit and restart the entire profile.
    releaseCommit();await expect(a.getByRole("alert")).toBeVisible(opt);
    a=await restartOwner();
    await navigateStyled(a,dir);assert.equal((await api(a,"me")).body.signedIn,true);
    await expect(card()).toBeVisible(opt);
    assert.equal((await readLocal(a,id,"boards")).kind,"local-only");
    await card().hover();
    await expect(localBoardCardAction(card(),"Resume sync")).toBeVisible(opt);
    await expect(localBoardCardAction(card(),"Delete board")).toBeDisabled(opt);
    const requests=[],tails=[];let lostTail,lostTailReceipt,replayedTailReceipt;
    await a.route(endpoint,async route=>{requests.push(route.request().postDataJSON());await route.continue()});
    await a.route("**/patchboard-private/api/boards/adopt/reconcile",async route=>{
      const request=route.request().postDataJSON();
      if(!lostTail){lostTail=request;const response=await route.fetch();assert.equal(response.status(),200);lostTailReceipt=await response.json();assert.equal(lostTailReceipt.replayed,false);await route.abort("failed").catch(()=>{});return}
      tails.push(request);await route.continue()
    });
    await promote();await expect(a.getByRole("alert")).toBeVisible(opt);
    assert.deepEqual(requests,[first]);assert.equal(lostTail.initial.requestId,first.requestId);
    assert.equal(lostTail.entities.find(row=>row.payload.id===noteId).payload.content.markdown,editedBody);
    assert.deepEqual((await readLocal(a,id,"sync_meta")).jazzAdoption.pending.command,lostTail);
    assert.equal((await readLocal(a,id,"boards")).kind,"local-only");
    if(nestedFolder){assert.deepEqual(lostTail.entities.find(row=>row.payload.id===folderId),initialFolder);assert.equal(lostTail.entities.find(row=>row.payload.id===noteId).payload.parentId,moveFolder?targetFolderId:folderId);}
    if(moveFolder){assert.deepEqual(lostTail.entities.find(row=>row.payload.id===targetFolderId),targetFolder);assert.deepEqual(lostTail.entities.find(row=>row.payload.id===noteId).payload,{...initialNote.payload,parentId:targetFolderId});}
    if(multipleChildren)assert.deepEqual(lostTail.entities.find(row=>row.payload.id===secondNoteId),initialSecond);
    if(threeChildren)assert.deepEqual(lostTail.entities.find(row=>row.payload.id===thirdNoteId),initialThird);
    const committedTail=await api(a,"canvas?board_id="+id);assert.equal(committedTail.status,200);
    assert.equal(committedTail.body.entities.find(e=>e.id===noteId).version,2);
    if(multipleChildren)assert.equal(committedTail.body.entities.find(e=>e.id===secondNoteId).version,1);
    if(threeChildren)assert.equal(committedTail.body.entities.find(e=>e.id===thirdNoteId).version,1);
    a=await restartOwner();
    await navigateStyled(a,dir);assert.equal((await api(a,"me")).body.signedIn,true);
    await expect(card()).toBeVisible(opt);
    const replayed=[];
    await a.route(endpoint,async route=>{replayed.push(route.request().postDataJSON());await route.continue()});
    await a.route("**/patchboard-private/api/boards/adopt/reconcile",async route=>{tails.push(route.request().postDataJSON());const response=await route.fetch();assert.equal(response.status(),200);replayedTailReceipt=await response.json();await route.fulfill({response})});
    await promote();await expect(a).toHaveURL(dir+"/"+id,opt);
    assert.deepEqual(replayed,[first]);assert.equal(tails.length,1);
    assert.deepEqual(tails[0],lostTail);
    assert.equal(replayedTailReceipt.replayed,true);assert.equal(replayedTailReceipt.receiptId,lostTailReceipt.receiptId);assert.equal(replayedTailReceipt.snapshotHash,lostTailReceipt.snapshotHash);
    assert.equal(tails[0].initial.requestId,first.requestId);
    assert.equal(tails[0].entities.find(row=>row.payload.id===noteId).payload.content.markdown,editedBody);
    const meta=await readLocal(a,id,"boards");
    assert.equal(meta.kind,"synced");assert.equal(meta.jazzAdoptedAccountId,owner.identity.accountId);
    if(nestedFolder)await navigateStyled(a,dir+"/"+id+"?root_id="+(moveFolder?targetFolderId:folderId));
    await expect(a.getByText(editedBody,{exact:true})).toBeVisible(opt);
    if(multipleChildren)await expect(a.getByText(secondBody,{exact:true})).toBeVisible(opt);
    if(threeChildren)await expect(a.getByText(thirdBody,{exact:true})).toBeVisible(opt);
    const issued=await api(a,"invite",{board_id:id,role:"viewer"});assert.equal(issued.status,201);
    const token=new URL(issued.body.invite_url).searchParams.get("invite");assert.ok(token);
    const joined=await api(viewer.page,"join",{board_id:id,token});assert.equal(joined.status,200);
    mcp=await connect(await authorize(viewer,id,"board:read","Adopted board independent QA"));
    const entity=success(await mcp.callTool({name:"get_canvas_entity",arguments:{board_id:id,entity_id:noteId}}));
    assert.equal(entity.payload.content.markdown,editedBody);assert.equal(entity.version,2);
    if(nestedFolder){
      const read=entity_id=>mcp.callTool({name:"get_canvas_entity",arguments:{board_id:id,entity_id}}).then(success);
      const parent=await read(folderId);
      assert.equal(entity.payload.parentId,moveFolder?targetFolderId:folderId);
      if(moveFolder){const target=await read(targetFolderId);assert.deepEqual(target.payload,{...targetFolder.payload,version:1});assert.equal(target.version,1);}
      assert.deepEqual(parent.payload,{...initialFolder.payload,version:1});assert.equal(parent.version,1);
      const inventory=success(await mcp.callTool({name:"list_canvas_entities",arguments:{board_id:id,limit:500}})).entities;
      assert.deepEqual(inventory.map(row=>row.id).sort(),(threeChildren?[folderId,noteId,secondNoteId,thirdNoteId]:twoChildren?[folderId,noteId,secondNoteId]:moveFolder?[folderId,targetFolderId,noteId]:[folderId,noteId]).sort());
      await navigateStyled(viewer.page,dir+"/"+id+"?root_id="+(moveFolder?targetFolderId:folderId));
      await expect(viewer.page.getByText(editedBody,{exact:true})).toBeVisible(opt);
      await viewer.page.reload({waitUntil:"load"});
      await expect(viewer.page.getByText(editedBody,{exact:true})).toBeVisible(opt);
      assert.deepEqual(await read(noteId),entity);assert.deepEqual(await read(folderId),parent);
      if(multipleChildren){
        const second=await read(secondNoteId);assert.equal(second.version,1);assert.deepEqual(second.payload,{...initialSecond.payload,version:1});
        await expect(viewer.page.getByText(secondBody,{exact:true})).toBeVisible(opt);
        if(threeChildren){
          const third=await read(thirdNoteId);assert.equal(third.version,1);assert.deepEqual(third.payload,{...initialThird.payload,version:1});
          await expect(viewer.page.getByText(thirdBody,{exact:true})).toBeVisible(opt);
          await save("three-child-adoption-result",{boardId:id,folderId,noteId,secondNoteId,thirdNoteId,version:entity.version,secondVersion:second.version,thirdVersion:third.version,parentVersion:parent.version,oneBoard:true,threeChildren:true,originalIds:true,originalParent:true,independentMcp:true,independentViewerReload:true,secondTabEdit:true,twoRestarts:true,exactTailReplay:true});
        }else await save("two-child-adoption-result",{boardId:id,folderId,noteId,secondNoteId,version:entity.version,secondVersion:second.version,parentVersion:parent.version,oneBoard:true,twoChildren:true,originalIds:true,originalParent:true,independentMcp:true,independentViewerReload:true,secondTabEdit:true,twoRestarts:true,exactTailReplay:true});
      }else if(moveFolder){
        assert.deepEqual(entity.payload,{...initialNote.payload,parentId:targetFolderId,version:2});
        await navigateStyled(viewer.page,dir+"/"+id+"?root_id="+folderId);await expect(viewer.page.getByText(initialBody,{exact:true})).toHaveCount(0,opt);
        assert.deepEqual(await read(noteId),entity);
        await save("two-folder-adoption-result",{boardId:id,folderId,targetFolderId,noteId,version:entity.version,parentVersion:parent.version,oneBoard:true,oneNote:true,originalIds:true,oneFinalParent:true,independentMcp:true,independentViewerReload:true,secondTabDurableOp:true,actualUiMove:false,twoRestarts:true,exactTailReplay:true});
      }else await save("nested-folder-adoption-result",{boardId:id,folderId,noteId,version:entity.version,parentVersion:parent.version,
        originalHierarchy:true,oneCommittedEdit:true,independentMcp:true,independentViewerReload:true,secondTabEdit:true,twoRestarts:true,exactTailReplay:true});
    }
    const directory=(await api(a,"boards")).body.boards;
    assert.equal(directory.filter(row=>row.board_id===id).length,1);
    await navigateStyled(a,dir);
    await expect(list(a).getByText(title,{exact:true})).toHaveCount(0,opt);
    await expect(a.getByRole("list",{name:"Your boards"}).getByText(title,{exact:true})).toHaveCount(1,opt);
    await navigateStyled(a,localUrl);await expect(a).toHaveURL(dir+"/"+id,opt);
    // Deletion can redirect either page. The authenticated context request
    // shares cookies with its page but does not depend on a live JS document.
    const contextApi=async(context,path,data)=>{
      const response=await context.request.fetch(origin+"/patchboard-private/api/"+path,{
        method:data===undefined?"GET":"POST",headers:{"cache-control":"no-cache",...(data===undefined?{}:{"content-type":"application/json",origin})},
        ...(data===undefined?{}:{data})});
      try{return {status:response.status(),body:await response.json()}}
      finally{await response.dispose()}
    };
    const deletion=await contextApi(a.context(),"boards/delete",{board_id:id,request_id:randomUUID()});
    assert.equal(deletion.status,200);assert.equal(deletion.body.deleted,true);
    const delayed=await contextApi(a.context(),"boards/adopt",first);
    assert.equal(delayed.status,409,JSON.stringify(delayed.body));
    assert.equal(delayed.body.error,"ADOPTION_REQUEST_CONFLICT");
    const rejectedTail=await contextApi(a.context(),"boards/adopt/reconcile",tails[0]);
    assert.equal(rejectedTail.status,403,JSON.stringify(rejectedTail.body));
    assert.notEqual(rejectedTail.body.error,"ORIGIN_MISMATCH");
    assert.equal((await contextApi(a.context(),"canvas?board_id="+id)).status,403);
    assert.equal((await contextApi(viewer.page.context(),"canvas?board_id="+id)).status,403);
    for(const context of [a.context(),viewer.page.context()]){
      const directory=await contextApi(context,"boards");assert.equal(directory.status,200);
      assert.ok(!directory.body.boards.some(row=>row.board_id===id));
    }
    const denied=await mcp.callTool({name:"get_canvas_entity",arguments:{board_id:id,entity_id:entity.id}}).catch(()=>({isError:true}));
    assert.equal(denied.isError,true);
    await save("local-adoption-result",{boardId:id,requestReplay:true,tailResponseLostAndReplayed:true,secondTabEdit:true,processRestart:true,originalEntityId:entity.id,entityVersion:entity.version,oneBoard:true,oldRouteRedirect:true,deletedBoardCannotBeReadopted:true,deletedBoardReadDenied:true});
    console.log(threeChildren?"THREE_CHILD_ADOPTION_PASS":twoChildren?"TWO_CHILD_ADOPTION_PASS":moveFolder?"TWO_FOLDER_ADOPTION_PASS":nestedFolder?"NESTED_FOLDER_ADOPTION_PASS":"LOCAL_ADOPTION_PASS",id,entity.version);
  }finally{releaseCommit?.();await b?.close();await mcp?.close()}
}
