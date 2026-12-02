import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function imageAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner}){
  const opt={timeout:30000},title="Image adoption rehearsal",dir=origin+"/boards";
  const endpoint="**/patchboard-private/api/boards/adopt";
  let a=owner.page,reader,first,receipt;
  const list=()=>a.getByRole("list",{name:"On this device"});
  const readLocal=(store,id)=>a.evaluate(async({store,id})=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{return await new Promise((resolve,reject)=>{
      const s=db.transaction(store,"readonly").objectStore(store);
      const r=store==="oplog"?s.getAll(IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER])):s.get(id);
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    })}finally{db.close()}
  },{store,id});
  const captureLocalImage=async id=>{
    const snapshot=await readLocal("snapshots",id),tail=await readLocal("oplog",id);
    const nodes=new Map((snapshot?.content?.nodes??[]).map(node=>[node.id,node]));
    for(const entry of tail??[]){
      if(entry.seq<=(snapshot?.seq??0))continue;
      for(const op of entry.batch.ops??[]){
        if(op.type==="node.add")nodes.set(op.node.id,op.node);
        if(op.type==="node.remove")nodes.delete(op.id);
      }
    }
    const images=[...nodes.values()].filter(node=>node.type==="image");
    if(images.length!==1)return null;
    const node=images[0];
    const url=node.data?.properties?.imageUrl?.image?.url??node.data?.src;
    if(typeof url!=="string"||!url.startsWith("data:image/"))return null;
    return {id:node.id,url};
  };
  const fetchBytes=(page,path)=>page.evaluate(async path=>{
    const response=await fetch(path,{cache:"no-store"});
    const bytes=new Uint8Array(await response.arrayBuffer());
    const base64=btoa(Array.from(bytes,x=>String.fromCharCode(x)).join(""));
    return {status:response.status,mime:response.headers.get("content-type"),base64};
  },path);
  try{
    await navigateStyled(a,dir);
    await list().getByText("New Board",{exact:true}).click();
    await expect(a).toHaveURL(/\/local\/.+/,opt);
    const id=new URL(a.url()).pathname.split("/")[2];
    const canvas=a.locator("canvas").first();
    await expect(canvas).toBeVisible(opt);
    const dt=await a.evaluateHandle(async()=>{
      const c=document.createElement("canvas");c.width=64;c.height=48;
      const ctx=c.getContext("2d");ctx.fillStyle="#1259af";ctx.fillRect(0,0,64,48);
      ctx.fillStyle="#fff";ctx.fillRect(8,8,24,24);
      const blob=await new Promise(resolve=>c.toBlob(resolve,"image/png"));
      const t=new DataTransfer();t.items.add(new File([blob],"adopted-image.png",{type:"image/png"}));return t;
    });
    const rect=await canvas.boundingBox();
    assert.ok(rect);
    await canvas.dispatchEvent("dragover",{dataTransfer:dt,clientX:rect.x+rect.width/2,clientY:rect.y+rect.height/2});
    await canvas.dispatchEvent("drop",{dataTransfer:dt,clientX:rect.x+rect.width/2,clientY:rect.y+rect.height/2});
    await expect.poll(async()=>!!await captureLocalImage(id),opt).toBe(true);
    const image=await captureLocalImage(id);
    const match=/^data:(image\/(?:png|jpeg));base64,(.+)$/.exec(image.url);
    assert.ok(match);
    const bytes=Buffer.from(match[2],"base64"),sha256=createHash("sha256").update(bytes).digest("hex");
    await navigateStyled(a,dir);
    await list().getByRole("heading",{name:"Untitled board",exact:true}).dispatchEvent("dblclick");
    await list().getByRole("textbox").fill(title);await list().getByRole("textbox").press("Enter");
    const card=()=>list().getByRole("button",{name:title,exact:true});
    const promote=async()=>{await card().hover();await card().getByRole("button",{name:/^(Enable|Resume) sync$/}).click()};
    await a.route(endpoint,async route=>{
      first=route.request().postDataJSON();const response=await route.fetch();
      receipt={status:response.status(),body:await response.json()};
      await route.abort("failed").catch(()=>{});
    });
    await promote();await expect.poll(()=>receipt?.status,opt).toBe(200);
    await expect(a.getByRole("alert")).toBeVisible(opt);
    assert.equal(first.boardId,id);assert.equal(first.entities.length,1);
    assert.equal(first.image.entityId,image.id);assert.equal(first.image.sha256,sha256);
    assert.equal(first.image.base64,match[2]);assert.equal(first.image.mime,match[1]);
    const path=first.entities[0].payload.properties.imageUrl.image.url;
    assert.equal(path,"/patchboard-private/api/assets?board_id="+id+"&asset_id="+first.image.assetId);
    assert.equal((await readLocal("boards",id)).kind,"local-only");
    assert.deepEqual(await captureLocalImage(id),image);
    a=await restartOwner();
    await navigateStyled(a,dir);assert.equal((await api(a,"me")).body.signedIn,true);
    await expect(card()).toBeVisible(opt);
    await card().hover();await expect(card().getByRole("button",{name:"Resume sync",exact:true})).toBeVisible(opt);
    const replays=[];let replayResponse;
    await a.route(endpoint,async route=>{
      replays.push(route.request().postDataJSON());const response=await route.fetch();
      replayResponse={status:response.status(),body:await response.json()};await route.fulfill({response});
    });
    await promote();await expect(a).toHaveURL(dir+"/"+id,opt);
    assert.deepEqual(replays,[first]);assert.equal(replayResponse?.status,200);assert.equal(replayResponse.body.replayed,true);
    assert.equal((await readLocal("boards",id)).kind,"synced");
    const denied=await fetchBytes(viewer.page,origin+path);assert.equal(denied.status,403);
    const invite=await api(a,"invite",{board_id:id,role:"viewer"});assert.equal(invite.status,201);
    assert.equal((await api(viewer.page,"join",{board_id:id,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
    reader=await connect(await authorize(viewer,id,"board:read","Adopted image independent QA"));
    const call=(name,args)=>reader.callTool({name,arguments:{board_id:id,...args}}).then(success);
    const record=await call("get_canvas_entity",{entity_id:image.id});
    assert.equal(record.payload.id,image.id);assert.equal(record.payload.style.type,"image");
    assert.equal(record.version,1);assert.equal(record.payload.properties.imageUrl.image.url,path);
    const entities=(await call("list_canvas_entities",{limit:500})).entities;
    assert.equal(entities.length,1);
    assert.equal((await api(a,"boards")).body.boards.filter(row=>row.board_id===id).length,1);
    await navigateStyled(viewer.page,dir+"/"+id);
    const read=await fetchBytes(viewer.page,origin+path);assert.equal(read.status,200);
    assert.equal(read.mime,match[1]);assert.equal(read.base64,match[2]);
    assert.equal(createHash("sha256").update(Buffer.from(read.base64,"base64")).digest("hex"),sha256);
    await navigateStyled(viewer.page,dir+"/"+id);
    assert.deepEqual(await fetchBytes(viewer.page,origin+path),read);
    await save("image-adoption-result",{boardId:id,imageId:image.id,assetId:first.image.assetId,sha256,byteLength:bytes.length,mime:match[1],requestReplay:true,lostResponseAfterCommit:true,processRestart:true,oneBoard:true,oneImage:true,independentViewerBytes:true,independentMcp:true,deniedOutsider:true});
    console.log("IMAGE_ADOPTION_PASS",id,image.id);
  }finally{await reader?.close()}
}
