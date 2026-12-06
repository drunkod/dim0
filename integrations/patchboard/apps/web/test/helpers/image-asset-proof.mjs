import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {join} from "node:path";

export async function imageAssetProof({owner,viewer,board,origin,api,authorize,connect,success,save,evidence,authority=false}){
  const page=owner.page,other=viewer.page,url=origin+"/boards/"+board,opt={timeout:30000};
  const legacyRequests=[],uploads=[];
  const capture=r=>{
    const u=new URL(r.url());
    if(/\/files(?:\/|$)/.test(u.pathname))legacyRequests.push({path:u.pathname,method:r.method()});
    if(u.pathname==="/patchboard-private/api/assets"&&r.method()==="POST"){
      const headers=r.headers();
      uploads.push({board:u.searchParams.get("board_id"),account:headers["x-expected-account-id"],subject:headers["x-expected-subject-id"]});
    }
  };
  if(authority){page.on("request",capture);other.on("request",capture)}
  const client=await connect(await authorize(owner,board,"board:read board:write","Image asset rehearsal"));
  const call=(name,args)=>client.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const transfer=async(p)=>p.evaluateHandle(async()=>{
    const c=document.createElement("canvas");c.width=2560;c.height=1440;
    const ctx=c.getContext("2d");ctx.fillStyle="#1259af";ctx.fillRect(0,0,2560,1440);ctx.fillStyle="#fff";ctx.fillRect(80,80,480,480);
    const blob=await new Promise(resolve=>c.toBlob(resolve,"image/png"));
    const dt=new DataTransfer();dt.items.add(new File([blob],"fixture.png",{type:"image/png"}));return dt;
  });
  const imageRecords=async()=> (await call("list_canvas_entities",{limit:500})).entities.filter(e=>e.payload?.properties?.imageUrl?.image?.url?.includes("/patchboard-private/api/assets?"));
  await navigateStyled(page,url);
  const canvas=page.locator("canvas").first();
  await expect(canvas).toBeVisible(opt);
  const dt=await transfer(page),rect=await canvas.boundingBox();
  await canvas.dispatchEvent("dragover",{dataTransfer:dt,clientX:rect.x+rect.width/2,clientY:rect.y+rect.height/2});
  await canvas.dispatchEvent("drop",{dataTransfer:dt,clientX:rect.x+rect.width/2,clientY:rect.y+rect.height/2});
  await expect.poll(async()=>(await imageRecords()).length,opt).toBe(1);
  const record=(await imageRecords())[0],asset=record.payload.properties.imageUrl.image.url;
  assert.ok(asset.startsWith("/patchboard-private/api/assets?board_id="+board+"&asset_id="));
  const dimensions=record.payload.properties.nodeSize.size;
  assert.equal(dimensions.width,420);assert.equal(dimensions.height,236);
  const bytesOf=(p,path)=>p.evaluate(async path=>{
    const response=await fetch(path,{cache:"no-store"});
    const bytes=await response.arrayBuffer();
    if(!response.ok)return {status:response.status};
    const bitmap=await createImageBitmap(new Blob([bytes],{type:response.headers.get("content-type")}));
    const sha256=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
    const out={status:response.status,width:bitmap.width,height:bitmap.height,size:bytes.byteLength,sha256,mime:response.headers.get("content-type")};
    bitmap.close();return out;
  },path);
  const canvasBytes=await bytesOf(page,asset);
  assert.equal(canvasBytes.status,200);assert.equal(canvasBytes.width,1920);assert.equal(canvasBytes.height,1080);
  assert.equal(canvasBytes.mime,"image/png");assert.ok(canvasBytes.size>0);
  const replay=await page.evaluate(async ({asset,identity})=>{
    const response=await fetch(asset,{cache:"no-store"});
    const bytes=await response.blob();
    const repeat=await fetch(asset.split("&asset_id=")[0],{method:"POST",headers:{"content-type":bytes.type,...(identity?{"X-Expected-Account-Id":identity.accountId,"X-Expected-Subject-Id":identity.id}:{})},body:bytes});
    return {read:response.status,repeat:repeat.status,asset:await repeat.json()};
  },{asset,identity:authority?owner.identity:null});
  assert.equal(replay.read,200);assert.equal(replay.repeat,200);assert.equal(replay.asset.url,asset);assert.deepEqual(await bytesOf(page,asset),canvasBytes);
  const sheet=randomUUID();
  await call("write_note",{id:sheet,title:"Image Sheet",markdown:"Paste here",note_type:"sheet",x:600,y:100});
  const sheetUrl=url+"/sheets/"+sheet;
  await navigateStyled(page,sheetUrl);
  const edit=page.locator(".tiptap-editor:not(.sheet-inline-tiptap) .tiptap");
  await expect(edit).toHaveAttribute("contenteditable","true",opt);
  await edit.click();await edit.press("End");
  const clip=await transfer(page);
  await edit.evaluate((el,dt)=>el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:dt,bubbles:true,cancelable:true})),clip);
  const getSheet=()=>call("get_canvas_entity",{entity_id:sheet});
  await expect.poll(async()=>(await getSheet()).payload.content?.markdown,opt).toContain("/patchboard-private/api/assets?");
  const stored=await getSheet();
  const img=edit.locator("img").first();
  const sheetAsset=await img.getAttribute("src");
  assert.ok(sheetAsset&&sheetAsset.includes("/patchboard-private/api/assets?"));
  const sheetBytes=await bytesOf(page,sheetAsset);
  assert.equal(sheetBytes.status,200);assert.equal(sheetBytes.width,1920);assert.equal(sheetBytes.height,1080);
  assert.equal(sheetBytes.mime,"image/png");assert.ok(sheetBytes.size>0);
  await expect.poll(()=>img.evaluate(el=>el.complete&&el.naturalWidth>0),opt).toBe(true);
  await navigateStyled(page,sheetUrl);
  await expect.poll(()=>edit.locator("img").first().evaluate(el=>el.complete&&el.naturalWidth>0),opt).toBe(true);
  const noAccess=await other.evaluate(async url=>(await fetch(url,{cache:"no-store"})).status,origin+asset);
  assert.equal(noAccess,403);
  const invite=await api(page,"invite",{board_id:board,role:"viewer"});
  assert.equal(invite.status,201);
  const joined=await api(other,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")});
  assert.equal(joined.status,200);
  await navigateStyled(other,sheetUrl);
  const viewerImage=other.locator(".tiptap-editor:not(.sheet-inline-tiptap) .tiptap img").first();
  await expect.poll(()=>viewerImage.evaluate(el=>el.complete&&el.naturalWidth>0),opt).toBe(true);
  const canvasAsset=await other.evaluate(async path=>{const r=await fetch(path,{cache:"no-store"});return {status:r.status,size:(await r.blob()).size}},asset);
  assert.equal(canvasAsset.status,200);assert.ok(canvasAsset.size>0);
  const reader=await connect(await authorize(viewer,board,"board:read","Independent image reader"));
  const read=await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:sheet}}).then(success);
  assert.deepEqual(read,stored);
  assert.deepEqual(await bytesOf(other,asset),canvasBytes);
  assert.deepEqual(await bytesOf(other,sheetAsset),sheetBytes);
  let legacyProof=null;
  if(authority){
    assert.equal(uploads.length,3);
    assert.ok(uploads.every(r=>r.board===board&&r.account===owner.identity.accountId&&r.subject===owner.identity.id));
    const legacySheet=randomUUID(),legacyPath="file:///wave109-obsolete-fixture.png";
    const mixedMarkdown="![Legacy fixture]("+legacyPath+")\n\n![Canonical fixture]("+sheetAsset+")";
    await call("write_note",{id:legacySheet,title:"Wave109 mixed image references",markdown:mixedMarkdown,note_type:"sheet",x:100,y:140});
    const mixed=await call("get_canvas_entity",{entity_id:legacySheet});
    assert.equal(mixed.payload.content.markdown,mixedMarkdown);
    const mixedUrl=url+"/sheets/"+legacySheet;
    for(const p of [page,other]){
      await navigateStyled(p,url);
      const preview=p.locator(".sheet-inline-tiptap").filter({has:p.getByText("Image unavailable",{exact:true})});
      await expect(preview).toHaveCount(1,opt);
      await expect(preview.locator("img")).toHaveCount(1,opt);
      await expect(preview.locator("img")).toHaveAttribute("src",sheetAsset,opt);
      await navigateStyled(p,mixedUrl);
      const panel=p.locator(".tiptap-editor:not(.sheet-inline-tiptap)");
      await expect(panel.getByText("Image unavailable",{exact:true})).toBeVisible(opt);
      await expect(panel.locator("img")).toHaveCount(1,opt);
      await expect(panel.locator("img")).toHaveAttribute("src",sheetAsset,opt);
      await expect.poll(()=>panel.locator("img").evaluate(el=>el.complete&&el.naturalWidth===1920),opt).toBe(true);
      await p.reload({waitUntil:"load"});
      await expect(panel.getByText("Image unavailable",{exact:true})).toBeVisible(opt);
      await expect.poll(()=>panel.locator("img").evaluate(el=>el.complete&&el.naturalWidth===1920),opt).toBe(true);
    }
    const independent=await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:legacySheet}}).then(success);
    const independentCanvas=await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:record.id}}).then(success);
    assert.deepEqual(independent,mixed);assert.deepEqual(independentCanvas,record);
    assert.deepEqual(await call("get_canvas_entity",{entity_id:legacySheet}),mixed);
    assert.deepEqual(legacyRequests,[]);
    await other.screenshot({path:join(evidence,"diagnostics/wave109-legacy-image-placeholder.png"),animations:"disabled"});
    legacyProof={legacyReferenceRetained:true,legacyRequests:[],inlinePlaceholder:true,fullPlaceholder:true,canonicalImageLoaded:true,independentViewer:true,independentMcp:true,uploads};
  }
  const beforeRevocation=await imageRecords();
  const removal=await api(page,"members/remove",{board_id:board,user_id:viewer.identity.accountId});
  assert.equal(removal.status,200);assert.equal(removal.body.removed,true);
  // The viewer page may be redirected by the access-removal subscription.
  // Read through its authenticated context, with cache bypass and exact URL.
  const deniedRead=async path=>{
    const response=await other.context().request.get(new URL(path,origin).href,{headers:{"cache-control":"no-cache"}});
    try{return response.status()}finally{await response.dispose()}
  };
  assert.equal(await deniedRead(asset),403);
  assert.equal(await deniedRead(sheetAsset),403);
  const deniedMcp=await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:sheet}}).catch(()=>({isError:true}));
  assert.equal(deniedMcp.isError,true);
  assert.deepEqual(await bytesOf(page,asset),canvasBytes);
  assert.deepEqual(await bytesOf(page,sheetAsset),sheetBytes);
  assert.deepEqual(await getSheet(),stored);assert.deepEqual(await imageRecords(),beforeRevocation);
  await reader.close();await client.close();
  await save("image-assets-result",{canvasDrop:true,sheetPaste:true,reload:true,independentViewer:true,independentMcp:true,deniedOutsider:true,assetReplay:true,
    downscaledFrom:{width:2560,height:1440},canvasNodeDimensions:dimensions,canvasBytes,sheetBytes,revokedPreviouslyAuthorizedViewer:true,
    revokedCanvasReadStatus:403,revokedSheetReadStatus:403,revokedMcpDenied:true,ownerAssetsUnchanged:true,...(authority?{authority:legacyProof}:{})});
  console.log("IMAGE_ASSET_PASS");
  if(authority){assert.deepEqual(legacyRequests,[]);page.off("request",capture);other.off("request",capture);console.log("WAVE109_IMAGE_AUTHORITY_PASS")}
}
