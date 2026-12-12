import { localBoardCardAction } from "./local-board-card-actions.mjs";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {createNestedLinkedFolder} from "./wave136-nested-linked-entry.mjs";

export async function mixedLinkedAssetsProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner}){
 let page=owner.page,reader,boardId,first,receipt,verifyReceipt,routeError,stage="create local board",imageProof=[];
 const dir=origin+"/boards",opt={timeout:45000},title="D112 mixed linked image adoption";
 const rootBody="D112 mixed first note",leafBody="D112 mixed second note",thirdBody="D112 mixed third note";
 const endpoint="**/patchboard-private/api/boards/adopt",verifyEndpoint=endpoint+"/verify-capture";
 const editor=p=>p.locator(".tiptap-editor:not(.sheet-inline-tiptap) .tiptap");
 const list=()=>page.getByRole("list",{name:"On this device"});
 const card=()=>list().getByRole("button",{name:title,exact:true});
 const readLocal=(store,id)=>page.evaluate(async({store,id})=>{
  const db=await new Promise((ok,no)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
  try{return await new Promise((ok,no)=>{const s=db.transaction(store,"readonly").objectStore(store);const r=store==="oplog"?s.getAll(IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER])):s.get(id);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}finally{db.close()}
 },{store,id});
 const ops=async()=>((await readLocal("oplog",boardId))??[]).flatMap(r=>r.batch.ops??[]);
 const captureImages=async()=>{
  const snap=await readLocal("snapshots",boardId),tail=await readLocal("oplog",boardId);
  const nodes=new Map((snap?.content?.nodes??[]).map(n=>[n.id,n]));
  for(const entry of tail??[]){if(entry.seq<=(snap?.seq??0))continue;for(const op of entry.batch.ops??[]){
   if(op.type==="node.add")nodes.set(op.node.id,op.node);
   if(op.type==="node.remove")nodes.delete(op.id);
   if(op.type==="node.update"){const n=nodes.get(op.id);if(n)nodes.set(op.id,{...n,...op.patch,data:{...n.data,...op.patch?.data,properties:{...n.data?.properties,...op.patch?.data?.properties}}});}
  }}
  return [...nodes.values()].filter(n=>n.type==="image").map(n=>({id:n.id,url:n.data?.properties?.imageUrl?.image?.url??n.data?.src})).filter(n=>typeof n.url==="string"&&n.url.startsWith("data:image/")).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 };
 const typeBody=async(p,body)=>{const e=editor(p);await expect(e).toHaveAttribute("contenteditable","true",opt);await e.fill(body);await expect(e).toContainText(body,opt)};
 const canonical=async p=>{const r=await api(p,"canvas?board_id="+boardId);assert.equal(r.status,200);return r.body.entities.sort((a,b)=>a.id.localeCompare(b.id))};
 const fetchBytes=(p,path)=>p.evaluate(async path=>{const r=await fetch(path,{cache:"no-store"}),bytes=new Uint8Array(await r.arrayBuffer());return {status:r.status,mime:r.headers.get("content-type"),base64:btoa(Array.from(bytes,x=>String.fromCharCode(x)).join(""))}},path);
 let initialRequests=0,verifyRequests=0;
 const guard=fn=>async route=>{try{await fn(route)}catch(error){routeError=error;await route.abort().catch(()=>{})}};
 const promote=async resume=>{await expect(card()).toBeVisible(opt);await card().hover();await localBoardCardAction(card(),resume?"Resume sync":"Enable sync").click()};
 try{
  assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
  await navigateStyled(page,dir);await list().getByText("New Board",{exact:true}).click();await expect(page).toHaveURL(/\/local\/.+/,opt);boardId=new URL(page.url()).pathname.split("/")[2];
  const {outer,folder,root,leaf,third,link,secondLink}=await createNestedLinkedFolder({page,origin,boardId,editor,ops,typeBody,rootBody,originalBody:leafBody,thirdBody,opt});
  stage="add two actual local root image files";
  await navigateStyled(page,origin+"/local/"+boardId);
  const canvas=page.locator("canvas").first();await expect(canvas).toBeVisible(opt);const rect=await canvas.boundingBox();assert.ok(rect);
  for(const drop of [{mime:"image/png",name:"d112.png",color:"#1259af",x:0.38,y:0.40},{mime:"image/jpeg",name:"d112.jpg",color:"#bf4218",x:0.64,y:0.62}]){
   const dt=await page.evaluateHandle(async({mime,name,color})=>{
    const c=document.createElement("canvas");c.width=64;c.height=48;const ctx=c.getContext("2d");ctx.fillStyle=color;ctx.fillRect(0,0,64,48);ctx.fillStyle="#fff";ctx.fillRect(8,8,24,24);
    const blob=await new Promise(resolve=>c.toBlob(resolve,mime));const transfer=new DataTransfer();transfer.items.add(new File([blob],name,{type:mime}));return transfer;
   },drop);
   const before=await captureImages();const pos={clientX:rect.x+rect.width*drop.x,clientY:rect.y+rect.height*drop.y,dataTransfer:dt};
   await canvas.dispatchEvent("dragover",pos);await canvas.dispatchEvent("drop",pos);
   await expect.poll(async()=>(await captureImages()).length,opt).toBe(before.length+1);await dt.dispose();
  }
  const images=(await captureImages()).map(raw=>{const m=/^data:(image\/(?:png|jpeg));base64,(.+)$/.exec(raw.url);assert.ok(m);const bytes=Buffer.from(m[2],"base64");return {entityId:raw.id,mime:m[1],base64:m[2],sha256:createHash("sha256").update(bytes).digest("hex"),byteLength:bytes.length}});
  assert.equal(images.length,2);assert.deepEqual(images.map(x=>x.mime).sort(),["image/jpeg","image/png"]);
  await navigateStyled(page,dir);const meta=await readLocal("boards",boardId);assert.equal(meta.kind,"local-only");
  if(meta.title!==title){await list().getByRole("heading",{name:meta.title,exact:true}).dispatchEvent("dblclick");await list().getByRole("textbox").fill(title);await list().getByRole("textbox").press("Enter");}
  assert.equal((await api(viewer.page,"canvas?board_id="+boardId)).status,403);
  stage="initial real adoption commit with lost response";
  await page.route(endpoint,guard(async route=>{initialRequests++;assert.equal(initialRequests,1);first=route.request().postDataJSON();const r=await route.fetch();assert.equal(r.status(),200,await r.text());receipt=await r.json();await route.abort("failed")}));
  await promote(false);
  await expect.poll(()=>!!receipt||!!routeError,opt).toBe(true);if(routeError)throw routeError;
  assert.equal(first.boardId,boardId);assert.equal(first.actorId,owner.identity.accountId);assert.equal(first.entities.length,9);assert.equal(receipt.entityCount,9);assert.equal(receipt.replayed,false);
  for(const image of images){const sidecar=first.images.find(x=>x.entityId===image.entityId);assert.ok(sidecar);assert.equal(sidecar.base64,image.base64);assert.equal(sidecar.mime,image.mime);assert.equal(sidecar.sha256,image.sha256);}
  const committed=await canonical(page);assert.equal(committed.length,9);assert.ok(committed.every(r=>r.version===1));
  assert.equal(committed.find(r=>r.id===folder).payload.parentId,outer);
  for(const [id,source,target] of [[link,root,leaf],[secondLink,leaf,third]]){const row=committed.find(r=>r.id===id);assert.equal(row.payload.parentId,folder);assert.equal(row.payload.source,source);assert.equal(row.payload.target,target);}
  for(const id of [root,leaf,third])assert.equal(committed.find(r=>r.id===id).payload.parentId,folder);
  assert.equal((await readLocal("boards",boardId)).kind,"local-only");
  await card().hover();await expect(localBoardCardAction(card(),"Resume sync")).toBeVisible(opt);
  stage="cold restart and exact adoption replay";
  page=await restartOwner();await navigateStyled(page,dir);
  assert.deepEqual((await readLocal("sync_meta",boardId)).jazzAdoption.initial,first);
  await page.route(endpoint,guard(async route=>{initialRequests++;assert.deepEqual(route.request().postDataJSON(),first);const r=await route.fetch();assert.equal(r.status(),200);assert.deepEqual(await r.json(),{...receipt,replayed:true});await route.fulfill({response:r})}));
  await page.route(verifyEndpoint,guard(async route=>{verifyRequests++;assert.deepEqual(route.request().postDataJSON(),first);const r=await route.fetch();assert.equal(r.status(),200);verifyReceipt=await r.json();assert.deepEqual(verifyReceipt,{boardId,verified:true,documentCount:0});await route.fulfill({response:r})}));
  await promote(true);await expect(page).toHaveURL(dir+"/"+boardId,opt);if(routeError)throw routeError;
  assert.equal(initialRequests,2);assert.equal(verifyRequests,1);
  assert.equal((await readLocal("boards",boardId)).kind,"synced");
  assert.deepEqual(await canonical(page),committed);
  assert.equal((await api(page,"boards")).body.boards.filter(r=>r.board_id===boardId).length,1);
  stage="independent OAuth Viewer and original bytes";
  for(const image of first.images){const path=origin+"/patchboard-private/api/assets?board_id="+boardId+"&asset_id="+image.assetId;assert.equal((await fetchBytes(viewer.page,path)).status,403);}
  const invite=await api(page,"invite",{board_id:boardId,role:"viewer"});assert.equal(invite.status,201);
  assert.equal((await api(viewer.page,"join",{board_id:boardId,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
  reader=await connect(await authorize(viewer,boardId,"board:read","D112 mixed independent Viewer"));
  const verifyViewer=async()=>{
   const listed=success(await reader.callTool({name:"list_canvas_entities",arguments:{board_id:boardId,limit:500}}));
   assert.deepEqual(listed.entities.sort((a,b)=>a.id.localeCompare(b.id)),committed);
   for(const row of committed)assert.deepEqual(success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:boardId,entity_id:row.id}})),row);
   for(const image of first.images){
    const row=committed.find(r=>r.id===image.entityId),path=row.payload.properties.imageUrl.image.url;
    const bytes=await fetchBytes(viewer.page,origin+path);
    assert.deepEqual(bytes,{status:200,mime:image.mime,base64:image.base64});
    assert.equal(createHash("sha256").update(Buffer.from(bytes.base64,"base64")).digest("hex"),image.sha256);
   }
  };
  await verifyViewer();
  await navigateStyled(viewer.page,dir+"/"+boardId+"?root_id="+folder);
  for(const body of [rootBody,leafBody,thirdBody])await expect(viewer.page.getByText(body,{exact:true})).toBeVisible(opt);
  await viewer.page.reload({waitUntil:"load"});await verifyViewer();
  await restartOwner();page=owner.page;await navigateStyled(page,dir+"/"+boardId);assert.deepEqual(await canonical(page),committed);
  imageProof=images.map(({base64,...rest})=>rest);
  await save("d112-mixed-assets-result",{boardId,initialRequests,verifyRequests,entityCount:9,images:imageProof,originalBytes:2,independentOAuthViewer:true,coldProfileRestart:true,exactReplay:true,linkedEndpoints:true,sameId:true});
  console.log("D112_MIXED_ASSETS_HELIUM_PASS");
 }catch(error){await save("d112-mixed-assets-failure",{stage,boardId,initialRequests,verifyRequests,receipt,routeError:String(routeError),error:String(error)}).catch(()=>{});throw error}
 finally{await reader?.close().catch(()=>{});}
}
