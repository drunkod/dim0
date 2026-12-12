import { localBoardCardAction } from "./local-board-card-actions.mjs";
import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {join} from "node:path";
import {navigateStyled} from "./styled-navigation.mjs";
import {saveMovedBody} from "./wave99-adoption-body.mjs";
import {readMovedBodyAdoption} from "./wave99-adoption-reader.mjs";
import {saveMovedCaption} from "./wave104-adoption-caption.mjs";

// The original owner-only journey remains available; optional independent Viewer uses a disposable read-only grant.
export async function multiRootManualMoveAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,evidence,restartOwner,twoMoves=false,threeMoves=false,movedBody=false,twoMovedBodies=false,movedCaptions=false}){
  const opt={timeout:30000},title=movedCaptions?"Wave104 three-child caption and body adoption":twoMovedBodies?"Wave102 three-child move and two body adoption":movedBody?"Wave99 three-child move and body adoption":threeMoves?"Wave97 three-child move adoption":twoMoves?"Wave93 two-child move adoption":"Wave89 manual-move adoption";
  assert.ok(!movedBody||threeMoves&&viewer);assert.ok(!twoMovedBodies||movedBody);assert.ok(!movedCaptions||movedBody&&!twoMovedBodies);
  const captionIndices=movedCaptions?[0,3]:[],captions=[null,null,null,null],captionOperations=[];
  const bodyIndices=twoMovedBodies?[0,3]:movedBody?[0]:[];
  const bodies=["Wave89 moving note body","Wave89 source sibling body","Wave89 untouched B sibling body","Wave89 destination C sibling body"];
  let a=owner.page,b,observer,releaseCommit,mcp;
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
      await save("wave89-adoption-edit-"+noteId+"-"+tab,{tab,noteId,beforeEscape,afterEscape,rendered:true,exactNoteEdit:true,oplogHasExpectedText:JSON.stringify(oplog).includes(body)});
    }catch(error){
      const current=await inspect().catch(()=>null);
      const oplog=await readLocal(page,id,"oplog").catch(()=>null);
      await save("wave89-adoption-edit-failure",{tab,beforeEscape,afterEscape,current,oplogHasExpectedText:oplog!==null&&JSON.stringify(oplog).includes(body)});
      console.error("LOCAL_ADOPTION_EDIT_FAILURE",tab,JSON.stringify({beforeEscape,afterEscape,current,oplogHasExpectedText:oplog!==null&&JSON.stringify(oplog).includes(body)}));
      throw error;
    }
  };
  await navigateStyled(a,dir);
  await list(a).getByText("New Board",{exact:true}).click();
  await expect(a).toHaveURL(/\/local\/.+/,opt);
  const localUrl=a.url(),id=new URL(localUrl).pathname.split("/")[2];
  const privacy=[];
  const deniedBeforeJoin=async stage=>{
    if(!viewer)return;
    const directory=await api(viewer.page,"boards");
    assert.equal(directory.status,200);
    assert.ok(!directory.body.boards.some(row=>row.board_id===id));
    const canvas=await api(viewer.page,"canvas?board_id="+id);
    assert.equal(canvas.status,403);
    privacy.push({stage,directoryAbsent:true,canvasStatus:canvas.status});
  };
  if(viewer){
    assert.notEqual(owner.identity.id,viewer.identity.id);
    assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
    assert.notEqual(owner.context,viewer.context);
    assert.ok(authorize&&connect&&success);
    await deniedBeforeJoin("device-local");
  }
  const ops=async page=>((await readLocal(page,id,"oplog"))??[]).flatMap(row=>row.batch.ops??[]);
  const folderIds=[],ids=[];
  for(const [x,y,x2,y2] of [[580,310,850,580],[270,310,520,580],[930,310,1190,580]]){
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
  const originalParents=[folderIds[0],folderIds[0],folderIds[1],folderIds[2]];
  const finalParents=[folderIds[2],folderIds[0],twoMoves||threeMoves?folderIds[0]:folderIds[1],threeMoves?folderIds[1]:folderIds[2]];
  const movedIndices=threeMoves?[0,2,3]:twoMoves?[0,2]:[0],finalVersions=ids=>ids.map((_,i)=>movedIndices.includes(i)?2:1);
  for(let i=0;i<bodies.length;i++){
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
    if(captionIndices.includes(i)){
      const renamed=await saveMovedCaption({page:a,noteId,body:bodies[i],previous:"Untitled",next:"Wave104 original caption "+i,readOps:()=>readLocal(a,id,"oplog")});
      captions[i]=renamed.caption;
      await a.keyboard.press("Escape");
    }
  }
  assert.equal(new Set([...folderIds,...ids]).size,7);
  const checkLayer=async(page,base,folder,parents)=>{
    await navigateStyled(page,base+"?root_id="+folder);
    for(let i=0;i<bodies.length;i++){
      const locator=page.getByText(bodies[i],{exact:true});
      if(parents[i]===folder){
        await expect(locator).toBeVisible(opt);
        if(captions[i]){
          const wrapper=page.locator("div.pointer-events-none.relative.h-full.w-full.select-none").filter({has:locator}).filter({has:page.getByRole("button",{name:captions[i],exact:true})});
          await expect(wrapper).toHaveCount(1,opt);
          await expect(wrapper.getByRole("button",{name:captions[i],exact:true})).toBeVisible(opt);
        }
      }else await expect(locator).toHaveCount(0,opt);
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
    assert.deepEqual(folderIds.map(folderId=>rows.find(row=>row.id===folderId).payload.parentId??null),[null,null,null]);
    ids.forEach((noteId,i)=>{const row=rows.find(row=>row.id===noteId);assert.equal(row.payload.parentId,parents[i]);assert.equal(row.version,versions[i]);assert.equal(row.payload.content.markdown,bodies[i]);if(captions[i])assert.equal(row.payload.label?.markdown,captions[i])});
  };
  await a.route(endpoint,async route=>{
    try{first=route.request().postDataJSON();const response=await route.fetch();receipt={status:response.status(),body:await response.json()};await gate;await route.abort("failed")}
    catch(error){routeError=String(error);await route.abort("failed").catch(()=>{})}
  });
  try{
    await promote();await expect.poll(()=>receipt?.status,opt).toBe(200);
    assert.equal(first.boardId,id);assert.equal(first.entities.length,7);assert.equal(receipt.body.boardId,id);
    assert.deepEqual(sorted(first.entities.map(row=>row.payload.id)),sorted([...folderIds,...ids]));
    assert.deepEqual(folderIds.map(folderId=>first.entities.find(row=>row.payload.id===folderId).payload.parentId??null),[null,null,null]);
    ids.forEach((noteId,i)=>{const row=first.entities.find(r=>r.payload.id===noteId);assert.equal(row.payload.parentId,originalParents[i]);assert.equal(row.payload.content.markdown,bodies[i]);if(captions[i])assert.equal(row.payload.label?.markdown,captions[i])});
    assert.equal((await readLocal(a,id,"boards")).kind,"local-only");
    assert.deepEqual((await readLocal(a,id,"sync_meta")).jazzAdoption.initial,first);
    const initialCanonical=await canonical(a);checkRows(initialCanonical,[1,1,1,1],originalParents);
    await deniedBeforeJoin("initial-commit-ack-held");
    b=await owner.context.newPage();
    // Actual visible selection, right-click menu and explicit dialog.
    // The test may read durable IDB rows but must not write them.
    await b.bringToFront();
    await navigateStyled(b,editUrls[0]);
    const moving=b.getByTitle("Double-click to edit",{exact:true}).filter({has:b.getByText(bodies[0],{exact:true})});
    await expect(moving).toBeVisible(opt);
    const openMove=async(index=0,sourceIndex=0)=>{
      const target=b.getByTitle("Double-click to edit",{exact:true}).filter({has:b.getByText(bodies[index],{exact:true})});
      await expect(target).toBeVisible(opt);
      await target.dblclick();
      const editor=b.locator(".ProseMirror[contenteditable=true]");
      await expect(editor).toBeVisible(opt);
      await editor.press("Escape");
      await expect(target).toBeVisible(opt);
      await target.click({button:"right"});
      await b.getByRole("menuitem",{name:"Move to folder",exact:true}).click();
      const dialog=b.getByRole("dialog",{name:"Move to folder",exact:true});
      await expect(dialog).toBeVisible(opt);
      const selector=dialog.getByRole("combobox",{name:"Destination folder",exact:true});
      await expect(selector).toBeVisible(opt);
      const choices=await selector.locator("option").evaluateAll(options=>options.map(option=>({id:option.value,label:option.textContent?.trim()})).filter(option=>option.id));
      assert.deepEqual(choices.map(option=>option.id).sort(),folderIds.filter((_,i)=>i!==sourceIndex).sort());
      assert.ok(choices.every(option=>option.label.includes(option.id)));
      await expect(selector).toHaveValue("");
      await expect(dialog.getByRole("button",{name:"Move note",exact:true})).toBeDisabled(opt);
      return dialog;
    };
    const beforeMove=await readLocal(b,id,"oplog"),beforeJournal=await readLocal(b,id,"sync_meta");
    let dialog=await openMove();
    await dialog.getByRole("combobox",{name:"Destination folder",exact:true}).selectOption(folderIds[1]);
    await expect(dialog.getByRole("button",{name:"Move note",exact:true})).toBeEnabled(opt);
    await b.screenshot({path:join(evidence,"wave89-move-confirmation.png"),animations:"disabled"});
    await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
    await expect(dialog).toHaveCount(0,opt);
    assert.deepEqual(await readLocal(b,id,"oplog"),beforeMove);
    assert.deepEqual(await readLocal(b,id,"sync_meta"),beforeJournal);
    await expect(moving).toBeVisible(opt);
    dialog=await openMove();
    await dialog.getByRole("combobox",{name:"Destination folder",exact:true}).selectOption(folderIds[2]);
    await expect(dialog.getByRole("combobox",{name:"Destination folder",exact:true})).toHaveValue(folderIds[2]);
    await b.screenshot({path:join(evidence,"wave89-selected-c.png"),animations:"disabled"});
    await dialog.getByRole("button",{name:"Move note",exact:true}).click();
    await expect(b).toHaveURL(url=>url.searchParams.get("root_id")===folderIds[2],opt);
    await expect(b.getByText(bodies[0],{exact:true})).toBeVisible(opt);
    if(twoMoves||threeMoves){
      await navigateStyled(b,editUrls[1]);
      dialog=await openMove(2,1);
      await dialog.getByRole("combobox",{name:"Destination folder",exact:true}).selectOption(folderIds[0]);
      await expect(dialog.getByRole("button",{name:"Move note",exact:true})).toBeEnabled(opt);
      await dialog.getByRole("button",{name:"Move note",exact:true}).click();
      await expect(b).toHaveURL(url=>url.searchParams.get("root_id")===folderIds[0],opt);
      await expect(b.getByText(bodies[2],{exact:true})).toBeVisible(opt);
    }
    if(threeMoves){
      await navigateStyled(b,editUrls[2]);
      dialog=await openMove(3,2);
      await dialog.getByRole("combobox",{name:"Destination folder",exact:true}).selectOption(folderIds[1]);
      await expect(dialog.getByRole("button",{name:"Move note",exact:true})).toBeEnabled(opt);
      await dialog.getByRole("button",{name:"Move note",exact:true}).click();
      await expect(b).toHaveURL(url=>url.searchParams.get("root_id")===folderIds[1],opt);
      await expect(b.getByText(bodies[3],{exact:true})).toBeVisible(opt);
    }
    const bodyOperations=[];
    for(const index of bodyIndices){
      const changed=await saveMovedBody({page:b,url:localUrl+"?root_id="+finalParents[index],noteId:ids[index],previous:bodies[index],edit,readOps:()=>readLocal(b,id,"oplog"),
        ...(twoMovedBodies?{body:"Wave102 moved child "+index+" edited body"}:{})});
      bodies[index]=changed.body;bodyOperations.push(changed.operation);
    }
    for(const index of captionIndices){
      await navigateStyled(b,localUrl+"?root_id="+finalParents[index]);
      const changed=await saveMovedCaption({page:b,noteId:ids[index],body:bodies[index],previous:captions[index],next:"Wave104 revised caption "+index,readOps:()=>readLocal(b,id,"oplog")});
      captions[index]=changed.caption;captionOperations.push(changed.operation);
    }
    const bodyOperation=bodyOperations[0];
    const afterMove=await readLocal(b,id,"oplog");
    assert.deepEqual(afterMove.filter(row=>row.seq<=first.capturedSeq),beforeMove);
    const appended=afterMove.filter(row=>row.seq>first.capturedSeq);
    assert.equal(appended.length,movedIndices.length+bodyIndices.length+captionIndices.length);if(movedBody)assert.deepEqual(appended.slice(movedIndices.length),[...bodyOperations,...captionOperations]);const committed=appended[0],operation=committed.batch.ops[0];
    for(const [index,noteIndex] of movedIndices.entries()){
      const op=appended[index];
      assert.equal(op.seq,first.capturedSeq+index+1);assert.equal(op.batch.ops.length,1);
      const change=op.batch.ops[0];
      assert.equal(change.type,"node.update");assert.equal(change.id,ids[noteIndex]);
      assert.deepEqual(Object.keys(change.patch),["data"]);
      assert.equal(change.prev.data.parentId,originalParents[noteIndex]);
      assert.deepEqual(change.patch.data,{...change.prev.data,parentId:finalParents[noteIndex]});
    }
    assert.deepEqual(await readLocal(b,id,"sync_meta"),beforeJournal);
    for(const folder of folderIds)await checkLayer(b,localUrl,folder,finalParents);
    await save(movedCaptions?"wave104-local-move-caption-operations":twoMovedBodies?"wave102-local-move-two-body-operations":movedBody?"wave99-local-move-body-operations":threeMoves?"wave97-local-parent-operations":twoMoves?"wave93-local-parent-operations":"wave89-local-parent-operation",{seq:committed.seq,batchId:committed.batch.id,noteId:ids[0],source:folderIds[0],destination:folderIds[2],operation,operations:appended,bodyOperation:bodyOperation??null,...(twoMovedBodies?{bodyOperations}:{}),...(movedCaptions?{captionOperations,captions}:{}),actualUiMove:true,cancelPreserved:true,localReloaded:true});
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
    if(twoMovedBodies)assert.equal(lostTail.capturedSeq,first.capturedSeq+5);
    if(movedCaptions)assert.equal(lostTail.capturedSeq,first.capturedSeq+6);
    const pending=await readLocal(a,id,"sync_meta");
    assert.deepEqual(pending.jazzAdoption.pending.command,lostTail);
    assert.equal((await readLocal(a,id,"boards")).kind,"local-only");
    for(const noteId of [...folderIds,...ids]){
      const old=first.entities.find(row=>row.payload.id===noteId),next=lostTail.entities.find(row=>row.payload.id===noteId);
      const index=ids.indexOf(noteId);
      assert.deepEqual(next,movedIndices.includes(index)?{...old,payload:{...old.payload,parentId:finalParents[index],...(bodyIndices.includes(index)?{content:{...old.payload.content,markdown:bodies[index]}}:{}),...(captionIndices.includes(index)?{label:{...old.payload.label,markdown:captions[index]}}:{})}}:old);
    }
    const committedRows=await canonical(a);checkRows(committedRows,finalVersions(ids),finalParents);
    for(const row of initialCanonical){const index=ids.indexOf(row.id);assert.deepEqual(committedRows.find(next=>next.id===row.id),movedIndices.includes(index)?{...row,version:2,updatedBy:owner.identity.accountId,payload:{...row.payload,version:2,parentId:finalParents[index],...(bodyIndices.includes(index)?{content:{...row.payload.content,markdown:bodies[index]}}:{}),...(captionIndices.includes(index)?{label:{...row.payload.label,markdown:captions[index]}}:{})}}:row);}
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
    const rows=await canonical(a);assert.deepEqual(rows,committedRows);checkRows(rows,finalVersions(ids),finalParents);
    observer=await owner.context.newPage();
    await navigateStyled(observer,origin+"/boards/"+id);
    for(let i=0;i<folderIds.length;i++){
      await checkLayer(a,origin+"/boards/"+id,folderIds[i],finalParents);
      await a.screenshot({path:join(evidence,"wave89-manual-move-"+i+"-synced.png"),animations:"disabled"});
      await checkLayer(observer,origin+"/boards/"+id,folderIds[i],finalParents);
    }
    assert.deepEqual(await canonical(observer),rows);
    let independent;
    if(movedBody){
      independent=await readMovedBodyAdoption({a,owner,viewer,id,origin,api,authorize,connect,success,rows,folderIds,finalParents,bodies,checkLayer,canonical,deniedBeforeJoin,privacy,evidence,opt,...(movedCaptions?{captions,noteIds:ids,initialRows:initialCanonical,captionIndices}: {})});
    }else if(viewer){
      await deniedBeforeJoin("final-replayed");
      const issued=await api(a,"invite",{board_id:id,role:"viewer"});
      assert.equal(issued.status,201);
      const token=new URL(issued.body.invite_url).searchParams.get("invite");
      assert.ok(token);
      const joined=await api(viewer.page,"join",{board_id:id,token});
      assert.equal(joined.status,200);
      const sortRows=items=>[...items].sort((x,y)=>x.id.localeCompare(y.id));
      const readViewer=async()=>{
        const response=await api(viewer.page,"canvas?board_id="+id);
        assert.equal(response.status,200);
        assert.equal(response.body.role,"viewer");
        assert.deepEqual(sortRows(response.body.entities),sortRows(rows));
      };
      await readViewer();
      mcp=await connect(await authorize(viewer,id,"board:read","Wave91 independent adoption Viewer"));
      const tools=(await mcp.listTools()).tools.map(tool=>tool.name);
      assert.ok(tools.includes("list_canvas_entities")&&tools.includes("get_canvas_entity"));
      assert.ok(!tools.includes("move_canvas_entities")&&!tools.includes("call-api-write"));
      const readMcp=async()=>{
        const inventory=success(await mcp.callTool({name:"list_canvas_entities",arguments:{board_id:id,limit:500}}));
        assert.equal(inventory.board_id,id);
        assert.equal(inventory.next_offset,null);
        assert.deepEqual(sortRows(inventory.entities),sortRows(rows));
        for(const row of rows){
          const entity=success(await mcp.callTool({name:"get_canvas_entity",arguments:{board_id:id,entity_id:row.id}}));
          assert.deepEqual(entity,row);
        }
      };
      await readMcp();
      for(let i=0;i<folderIds.length;i++){
        await checkLayer(viewer.page,origin+"/boards/"+id,folderIds[i],finalParents);
        await viewer.page.screenshot({path:join(evidence,"wave91-independent-viewer-"+i+".png"),animations:"disabled"});
        await viewer.page.reload({waitUntil:"load"});
        for(let j=0;j<bodies.length;j++){
          const locator=viewer.page.getByText(bodies[j],{exact:true});
          if(finalParents[j]===folderIds[i])await expect(locator).toBeVisible(opt);
          else await expect(locator).toHaveCount(0,opt);
        }
      }
      await readViewer();
      await readMcp();
      assert.deepEqual(sortRows(await canonical(a)),sortRows(rows));
      independent={independentViewer:true,independentViewerReload:true,independentMcp:true,viewerRole:"viewer",readOnlyGrant:true,privacy,verifiedEntityIds:sortRows(rows).map(row=>row.id),ownerAccountId:owner.identity.accountId,viewerAccountId:viewer.identity.accountId};
    }
    await navigateStyled(a,dir);
    await expect(list(a).getByText(title,{exact:true})).toHaveCount(0,opt);
    await expect(a.getByText(title,{exact:true})).toHaveCount(1,opt);
    await save(movedCaptions?"wave104-moved-captions-adoption-result":twoMovedBodies?"wave102-move-two-body-adoption-result":movedBody?"wave99-move-body-adoption-result":threeMoves?"wave97-three-child-adoption-result":twoMoves?"wave93-two-child-adoption-result":viewer?"wave91-independent-adoption-result":"wave89-manual-move-adoption-result",{boardId:id,folderIds,noteIds:ids,versions:ids.map(noteId=>rows.find(r=>r.id===noteId).version),parentVersions:folderIds.map(folderId=>rows.find(r=>r.id===folderId).version),folderParents:[null,null,null],originalParents,parents:finalParents,bodies,initial:first,tail:lostTail,receipt:replayedReceipt,profileRestarts:2,exactReplay:true,oneBoard:true,sameOwnerSecondTab:true,actualUiMove:true,movedBody,bodyOperation:bodyOperation??null,...(twoMovedBodies?{twoMovedBodies,bodyOperations}:{}),...(movedCaptions?{movedCaptions,captions,captionOperations,initialCanonical,canonicalRows:rows}:{}),cancelPreserved:true,externalMcp:!!viewer,...(independent??{})});
    if(movedCaptions)console.log("WAVE104_MOVED_CAPTIONS_PASS",JSON.stringify({boardId:id,versions:finalVersions(ids),oneTail:true,exactReplay:true,independentViewer:true,captions:captionIndices.map(i=>captions[i])}));
    else if(twoMovedBodies)console.log("WAVE102_TWO_MOVED_BODIES_PASS",JSON.stringify({boardId:id,versions:finalVersions(ids),oneTail:true,exactReplay:true,independentViewer:true,editedBodies:bodyIndices.map(i=>bodies[i])}));
    else if(movedBody)console.log("WAVE99_MOVE_BODY_ADOPTION_PASS",JSON.stringify({boardId:id,versions:finalVersions(ids),oneTail:true,exactReplay:true,independentViewer:true,movedBody:bodies[0]}));
    else if(threeMoves)console.log("WAVE97_THREE_CHILD_ADOPTION_PASS",JSON.stringify({boardId:id,versions:finalVersions(ids),oneTail:true,exactReplay:true,independentViewer:!!viewer,independentMcp:!!viewer}));
    if(twoMoves)console.log("WAVE93_TWO_CHILD_ADOPTION_PASS",JSON.stringify({boardId:id,versions:finalVersions(ids),oneTail:true,exactReplay:true,independentViewer:!!viewer,independentMcp:!!viewer}));
  }finally{releaseCommit?.();await b?.close().catch(()=>{});await observer?.close().catch(()=>{});await mcp?.close().catch(()=>{})}
}
