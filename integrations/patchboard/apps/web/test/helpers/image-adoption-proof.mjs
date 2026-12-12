import { localBoardCardAction } from "./local-board-card-actions.mjs";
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
  /** Reconstruct image nodes from the durable snapshot and operation tail. */
  const captureLocalImages=async id=>{
    const snapshot=await readLocal("snapshots",id),tail=await readLocal("oplog",id);
    const nodes=new Map((snapshot?.content?.nodes??[]).map(node=>[node.id,node]));
    for(const entry of tail??[]){
      if(entry.seq<=(snapshot?.seq??0))continue;
      for(const op of entry.batch.ops??[]){
        if(op.type==="node.add")nodes.set(op.node.id,op.node);
        if(op.type==="node.remove")nodes.delete(op.node.id);
        if(op.type==="node.update"){
          const current=nodes.get(op.id);
          if(current)nodes.set(op.id,{...current,...op.patch,data:{...current.data,...op.patch?.data,properties:{...current.data?.properties,...op.patch?.data?.properties}}});
        }
      }
    }
    return [...nodes.values()].filter(node=>node.type==="image").map(node=>({
      id:node.id,url:node.data?.properties?.imageUrl?.image?.url??node.data?.src,
    })).filter(image=>typeof image.url==="string"&&image.url.startsWith("data:image/")).sort((x,y)=>x.id<y.id?-1:x.id>y.id?1:0);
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
    const canvas=a.locator("canvas").first();await expect(canvas).toBeVisible(opt);
    const rect=await canvas.boundingBox();assert.ok(rect);
    const drops=[
      {mime:"image/png",name:"adopted-image.png",color:"#1259af",x:0.38,y:0.40},
      {mime:"image/jpeg",name:"adopted-image.jpg",color:"#bf4218",x:0.64,y:0.62},
    ];
    const images=[];
    for(const drop of drops){
      const dt=await a.evaluateHandle(async({mime,name,color})=>{
        const c=document.createElement("canvas");c.width=64;c.height=48;
        const ctx=c.getContext("2d");ctx.fillStyle=color;ctx.fillRect(0,0,64,48);
        ctx.fillStyle="#fff";ctx.fillRect(8,8,24,24);
        const blob=await new Promise(resolve=>c.toBlob(resolve,mime));
        const t=new DataTransfer();t.items.add(new File([blob],name,{type:mime}));return t;
      },drop);
      const before=(await captureLocalImages(id)).map(image=>image.id);
      await canvas.dispatchEvent("dragover",{dataTransfer:dt,clientX:rect.x+rect.width*drop.x,clientY:rect.y+rect.height*drop.y});
      await canvas.dispatchEvent("drop",{dataTransfer:dt,clientX:rect.x+rect.width*drop.x,clientY:rect.y+rect.height*drop.y});
      await expect.poll(async()=>{
        const current=await captureLocalImages(id);return current.length===before.length+1&&current.some(image=>!before.includes(image.id));
      },opt).toBe(true);
      const current=await captureLocalImages(id);
      const added=current.find(image=>!before.includes(image.id));assert.ok(added);
      const match=/^data:(image\/(?:png|jpeg));base64,(.+)$/.exec(added.url);assert.ok(match);
      const bytes=Buffer.from(match[2],"base64"),sha256=createHash("sha256").update(bytes).digest("hex");
      images.push({id:added.id,mime:match[1],base64:match[2],sha256,byteLength:bytes.length});
    }
    assert.equal((await captureLocalImages(id)).length,2);
    await navigateStyled(a,dir);
    await list().getByRole("heading",{name:"Untitled board",exact:true}).dispatchEvent("dblclick");
    await list().getByRole("textbox").fill(title);await list().getByRole("textbox").press("Enter");
    const card=()=>list().getByRole("button",{name:title,exact:true});
    const promote=async()=>{await card().hover();await localBoardCardAction(card(),/^(Enable|Resume) sync$/).click()};
    await a.route(endpoint,async route=>{
      first=route.request().postDataJSON();const response=await route.fetch();
      receipt={status:response.status(),body:await response.json()};await route.abort("failed").catch(()=>{});
    });
    await promote();await expect.poll(()=>receipt?.status,opt).toBe(200);
    await expect(a.getByRole("alert")).toBeVisible(opt);
    assert.equal(first.boardId,id);assert.equal(first.title,title);assert.match(first.requestId,/^[A-Za-z0-9_-]{1,128}$/);
    assert.equal(first.entities.length,2);assert.equal(first.image,undefined);assert.equal(first.images.length,2);
    const sorted=[...images].sort((x,y)=>x.id<y.id?-1:x.id>y.id?1:0);
    assert.deepEqual(first.images.map(image=>image.entityId),sorted.map(image=>image.id));
    for(let i=0;i<sorted.length;i++){
      const sidecar=first.images[i],expected=sorted[i],entity=first.entities.find(row=>row.payload.id===expected.id);
      assert.ok(entity);assert.equal(sidecar.mime,expected.mime);assert.equal(sidecar.sha256,expected.sha256);assert.equal(sidecar.base64,expected.base64);
      const path=entity.payload.properties.imageUrl.image.url;
      assert.equal(path,"/patchboard-private/api/assets?board_id="+id+"&asset_id="+sidecar.assetId);
    }
    assert.equal((await readLocal("boards",id)).kind,"local-only");
    const journal=await readLocal("sync_meta",id);
    assert.deepEqual(journal.jazzAdoption.initial,first);
    assert.deepEqual(await captureLocalImages(id),sorted.map(image=>({id:image.id,url:`data:${image.mime};base64,${image.base64}`})) );
    assert.deepEqual(sorted.map(image=>image.mime).sort(),["image/jpeg","image/png"]);
    assert.notEqual(sorted[0].sha256,sorted[1].sha256);
    a=await restartOwner();
    await navigateStyled(a,dir);assert.equal((await api(a,"me")).body.signedIn,true);
    await expect(card()).toBeVisible(opt);await card().hover();
    await expect(localBoardCardAction(card(),"Resume sync")).toBeVisible(opt);
    const replays=[];let replayResponse;
    await a.route(endpoint,async route=>{
      replays.push(route.request().postDataJSON());const response=await route.fetch();
      replayResponse={status:response.status(),body:await response.json()};await route.abort("failed").catch(()=>{});
    });
    await promote();await expect.poll(()=>replayResponse?.status,opt).toBe(200);await expect(a.getByRole("alert")).toBeVisible(opt);
    assert.deepEqual(replays,[first]);assert.equal(replayResponse.body.replayed,true);
    assert.deepEqual((await readLocal("sync_meta",id)).jazzAdoption.initial,first);
    assert.equal((await readLocal("boards",id)).kind,"local-only");
    a=await restartOwner();await navigateStyled(a,dir);assert.equal((await api(a,"me")).body.signedIn,true);
    await expect(card()).toBeVisible(opt);
    const finalReplays=[];let finalResponse;
    await a.route(endpoint,async route=>{finalReplays.push(route.request().postDataJSON());const response=await route.fetch();finalResponse={status:response.status(),body:await response.json()};await route.fulfill({response})});
    await promote();await expect(a).toHaveURL(dir+"/"+id,opt);
    assert.deepEqual(finalReplays,[first]);
    // The successful retry response is the real response; a repeated Resume cannot duplicate records.
    assert.equal(finalResponse.status,200);assert.equal(finalResponse.body.replayed,true);assert.equal(finalResponse.body.entityCount,2);
    assert.equal((await readLocal("boards",id)).kind,"synced");
    const assetPaths=sorted.map(image=>{
      const entity=first.entities.find(row=>row.payload.id===image.id);
      return entity.payload.properties.imageUrl.image.url;
    });
    for(const path of assetPaths)assert.equal((await fetchBytes(viewer.page,origin+path)).status,403);
    const invite=await api(a,"invite",{board_id:id,role:"viewer"});assert.equal(invite.status,201);
    assert.equal((await api(viewer.page,"join",{board_id:id,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
    reader=await connect(await authorize(viewer,id,"board:read","Adopted images independent QA"));
    const call=(name,args)=>reader.callTool({name,arguments:{board_id:id,...args}}).then(success);
    const entities=(await call("list_canvas_entities",{limit:500})).entities;
    assert.equal(entities.length,2);
    assert.equal((await api(a,"boards")).body.boards.filter(row=>row.board_id===id).length,1);
    for(const image of sorted){
      const path=assetPaths[sorted.indexOf(image)];
      const record=await call("get_canvas_entity",{entity_id:image.id});
      assert.equal(record.payload.id,image.id);assert.equal(record.payload.style.type,"image");assert.equal(record.version,1);
      assert.equal(record.payload.properties.imageUrl.image.url,path);
    }
    await navigateStyled(viewer.page,dir+"/"+id);
    const evidence=[];
    for(let i=0;i<sorted.length;i++){
      const image=sorted[i],read=await fetchBytes(viewer.page,origin+assetPaths[i]);
      assert.equal(read.status,200);assert.equal(read.mime,image.mime);assert.equal(read.base64,image.base64);
      assert.equal(createHash("sha256").update(Buffer.from(read.base64,"base64")).digest("hex"),image.sha256);
      await navigateStyled(viewer.page,dir+"/"+id);
      assert.deepEqual(await fetchBytes(viewer.page,origin+assetPaths[i]),read);
      evidence.push({entityId:image.id,assetId:first.images.find(sidecar=>sidecar.entityId===image.id).assetId,sha256:image.sha256,byteLength:image.byteLength,mime:image.mime});
    }
    assert.deepEqual((await call("list_canvas_entities",{limit:500})).entities,entities);
    assert.equal((await api(a,"boards")).body.boards.filter(row=>row.board_id===id).length,1);
    await save("image-adoption-result",{boardId:id,images:evidence,requestId:first.requestId,requestReplay:true,lostResponseAfterCommit:true,twoRestarts:true,secondReplayLostResponse:true,oneBoard:true,twoImages:true,independentViewerBytes:true,independentMcp:true,deniedOutsider:true});
    console.log("IMAGE_ADOPTION_PASS",id,JSON.stringify(evidence));
  }finally{await reader?.close()}
}
