import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function localBoardAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner}) {
  const opt={timeout:30000},title="Two-tab adoption rehearsal",initialBody="Initial local note",editedBody="Saved by second local tab";
  let a=owner.page,b,releaseCommit;
  const dir=origin+"/boards";
  const list=page=>page.getByRole("list",{name:"On this device"});
  const readLocal=(page,id,store)=>page.evaluate(async({id,store})=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{return await new Promise((resolve,reject)=>{const s=db.transaction(store,"readonly").objectStore(store);const r=store==="oplog"?s.getAll(IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER])):s.get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
    finally{db.close()}
  },{id,store});
  const edit=async(page,body)=>{
    const tab=page===a?"A":"B";
    const inspect=()=>page.evaluate(expected=>({
      focused:document.hasFocus(),
      editorCount:document.querySelectorAll(".ProseMirror[contenteditable=true]").length,
      editorHasExpectedText:Array.from(document.querySelectorAll(".ProseMirror[contenteditable=true]")).some(e=>e.textContent===expected),
      activeEditor:document.activeElement?.matches(".ProseMirror[contenteditable=true]")??false,
      bodyHasExpectedText:document.body.innerText.includes(expected),
    }),body);
    let beforeEscape,afterEscape;
    try{
      await page.getByTitle("Double-click to edit",{exact:true}).dblclick();
      const editor=page.locator(".ProseMirror[contenteditable=true]");
      await editor.fill(body);
      await expect(editor).toHaveText(body,opt);
      beforeEscape=await inspect();
      await editor.press("Escape");
      afterEscape=await inspect();
      await expect(page.getByText(body,{exact:true})).toBeVisible(opt);
      const oplog=await readLocal(page,id,"oplog");
      await save("local-adoption-edit-"+tab,{tab,beforeEscape,afterEscape,rendered:true,oplogHasExpectedText:JSON.stringify(oplog).includes(body)});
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
  await expect(a.getByRole("button",{name:"Note",exact:true})).toBeVisible(opt);
  await a.getByRole("button",{name:"Note",exact:true}).click();
  await a.mouse.move(580,310);await a.mouse.down();await a.mouse.move(920,540,{steps:10});await a.mouse.up();
  await edit(a,initialBody);
  await expect.poll(async()=>JSON.stringify(await readLocal(a,id,"oplog")),opt).toContain(initialBody);
  await navigateStyled(a,dir);
  await list(a).getByRole("heading",{name:"Untitled board",exact:true}).dispatchEvent("dblclick");
  await list(a).getByRole("textbox").fill(title);await list(a).getByRole("textbox").press("Enter");
  await expect(list(a).getByText(title,{exact:true})).toBeVisible(opt);
  const card=()=>list(a).getByRole("button",{name:title,exact:true});
  const promote=async()=>{await card().hover();await card().getByRole("button",{name:/^(Enable|Resume) sync$/}).click()};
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
    assert.equal(first.boardId,id);assert.equal(first.entities.length,1);assert.equal(first.entities[0].payload.content.markdown,initialBody);
    assert.equal(receipt.body.boardId,id);
    assert.equal((await readLocal(a,id,"boards")).kind,"local-only");
    const journal=await readLocal(a,id,"sync_meta");
    assert.equal(journal.jazzAdoption.initial.requestId,first.requestId);
    b=await owner.context.newPage();
    await navigateStyled(b,localUrl);
    await expect(b.getByText(initialBody,{exact:true})).toBeVisible(opt);
    await edit(b,editedBody);
    await expect.poll(async()=>JSON.stringify(await readLocal(b,id,"oplog")),opt).toContain(editedBody);
    assert.ok((await readLocal(b,id,"oplog")).some(row=>row.seq>first.capturedSeq));
    await b.close();b=undefined;
    // Lose the response after the real server commit and restart the entire profile.
    releaseCommit();await expect(a.getByRole("alert")).toBeVisible(opt);
    a=await restartOwner();
    await navigateStyled(a,dir);assert.equal((await api(a,"me")).body.signedIn,true);
    await expect(card()).toBeVisible(opt);
    assert.equal((await readLocal(a,id,"boards")).kind,"local-only");
    await card().hover();
    await expect(card().getByRole("button",{name:"Resume sync",exact:true})).toBeVisible(opt);
    await expect(card().getByRole("button",{name:"Delete board",exact:true})).toBeDisabled(opt);
    const requests=[],tails=[];let lostTail;
    await a.route(endpoint,async route=>{requests.push(route.request().postDataJSON());await route.continue()});
    await a.route("**/patchboard-private/api/boards/adopt/reconcile",async route=>{
      const request=route.request().postDataJSON();
      if(!lostTail){lostTail=request;const response=await route.fetch();assert.equal(response.status(),200);await route.abort("failed").catch(()=>{});return}
      tails.push(request);await route.continue()
    });
    await promote();await expect(a.getByRole("alert")).toBeVisible(opt);
    assert.deepEqual(requests,[first]);assert.equal(lostTail.initial.requestId,first.requestId);
    assert.equal(lostTail.entities[0].payload.content.markdown,editedBody);
    assert.deepEqual((await readLocal(a,id,"sync_meta")).jazzAdoption.pending.command,lostTail);
    assert.equal((await readLocal(a,id,"boards")).kind,"local-only");
    const committedTail=await api(a,"canvas?board_id="+id);assert.equal(committedTail.status,200);
    assert.equal(committedTail.body.entities.find(e=>e.id===first.entities[0].payload.id).version,2);
    a=await restartOwner();
    await navigateStyled(a,dir);assert.equal((await api(a,"me")).body.signedIn,true);
    await expect(card()).toBeVisible(opt);
    const replayed=[];
    await a.route(endpoint,async route=>{replayed.push(route.request().postDataJSON());await route.continue()});
    await a.route("**/patchboard-private/api/boards/adopt/reconcile",async route=>{tails.push(route.request().postDataJSON());await route.continue()});
    await promote();await expect(a).toHaveURL(dir+"/"+id,opt);
    assert.deepEqual(replayed,[first]);assert.equal(tails.length,1);
    assert.deepEqual(tails[0],lostTail);
    assert.equal(tails[0].initial.requestId,first.requestId);
    assert.equal(tails[0].entities[0].payload.content.markdown,editedBody);
    const meta=await readLocal(a,id,"boards");
    assert.equal(meta.kind,"synced");assert.equal(meta.jazzAdoptedAccountId,owner.identity.accountId);
    await expect(a.getByText(editedBody,{exact:true})).toBeVisible(opt);
    const issued=await api(a,"invite",{board_id:id,role:"viewer"});assert.equal(issued.status,201);
    const token=new URL(issued.body.invite_url).searchParams.get("invite");assert.ok(token);
    const joined=await api(viewer.page,"join",{board_id:id,token});assert.equal(joined.status,200);
    mcp=await connect(await authorize(viewer,id,"board:read","Adopted board independent QA"));
    const entity=success(await mcp.callTool({name:"get_canvas_entity",arguments:{board_id:id,entity_id:first.entities[0].payload.id}}));
    assert.equal(entity.payload.content.markdown,editedBody);assert.equal(entity.version,2);
    const directory=(await api(a,"boards")).body.boards;
    assert.equal(directory.filter(row=>row.board_id===id).length,1);
    await navigateStyled(a,dir);
    await expect(list(a).getByText(title,{exact:true})).toHaveCount(0,opt);
    await expect(a.getByRole("list",{name:"Your boards"}).getByText(title,{exact:true})).toHaveCount(1,opt);
    await navigateStyled(a,localUrl);await expect(a).toHaveURL(dir+"/"+id,opt);
    const deletion=await api(a,"boards/delete",{board_id:id,request_id:randomUUID()});
    assert.equal(deletion.status,200);assert.equal(deletion.body.deleted,true);
    // Deletion can redirect either page. The authenticated context request
    // shares cookies with its page but does not depend on a live JS document.
    const contextApi=async(context,path,data)=>{
      const response=await context.request.fetch(origin+"/patchboard-private/api/"+path,{
        method:data===undefined?"GET":"POST",headers:{"cache-control":"no-cache",...(data===undefined?{}:{"content-type":"application/json",origin})},
        ...(data===undefined?{}:{data})});
      try{return {status:response.status(),body:await response.json()}}
      finally{await response.dispose()}
    };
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
    console.log("LOCAL_ADOPTION_PASS",id,entity.version);
  }finally{releaseCommit?.();await b?.close();await mcp?.close()}
}
