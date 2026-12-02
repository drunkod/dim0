import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function offlineImageReaderProof({owner,other,board,origin,api,authorize,connect,success,save,evidence,restartOwner}){
  let page=owner.page,stage="create fixture";
  const opt={timeout:30000},boardTitle="Persistent catalog rehearsal",folder=randomUUID(),folderTitle="Offline image folder";
  const trace=[],client=await connect(await authorize(owner,board,"board:read board:write","Offline image fixture"));
  const call=(name,args)=>client.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const observe=request=>{
    const url=new URL(request.url());
    if(url.origin===origin&&url.pathname.startsWith("/patchboard-private/api/")&&
      (request.method()!=="GET"||url.pathname==="/patchboard-private/api/assets"))trace.push({path:url.pathname,method:request.method()});
  };
  const inspect=target=>target.evaluate(async({board,subjectId,accountId})=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    const all=store=>new Promise((resolve,reject)=>{const r=db.transaction(store,"readonly").objectStore(store).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{
      const rows=(await all("jazz_board_replicas")).filter(row=>row.boardId===board&&row.subjectId===subjectId&&row.accountId===accountId);
      const drafts=(await all("jazz_note_outbox")).filter(row=>row.boardId===board&&row.accountId===accountId);
      return {rows,drafts};
    }finally{db.close()}
  },{board,subjectId:owner.identity.id,accountId:owner.identity.accountId});
  const setNetwork=async(offline)=>{
    if(owner.offlineCdp)await owner.offlineCdp.send("Network.emulateNetworkConditions",{offline,latency:0,downloadThroughput:offline?0:-1,uploadThroughput:offline?0:-1});
    await page.context().setOffline(offline);
  };
  try{
    await call("create_folder",{id:folder,title:folderTitle,x:400,y:100,parent_id:null});
    await navigateStyled(page,origin+"/boards/"+board+"?root_id="+folder);
    const canvas=page.locator("canvas").first();
    await expect(canvas).toBeVisible(opt);
    const rect=await canvas.boundingBox();assert.ok(rect);
    const transfer=await page.evaluateHandle(async()=>{
      const c=document.createElement("canvas");c.width=64;c.height=48;
      const ctx=c.getContext("2d");ctx.fillStyle="#1259af";ctx.fillRect(0,0,64,48);
      ctx.fillStyle="#fff";ctx.fillRect(8,8,24,24);
      const blob=await new Promise(resolve=>c.toBlob(resolve,"image/png"));
      const t=new DataTransfer();t.items.add(new File([blob],"offline-fixture.png",{type:"image/png"}));return t;
    });
    await canvas.dispatchEvent("dragover",{dataTransfer:transfer,clientX:rect.x+rect.width/2,clientY:rect.y+rect.height/2});
    await canvas.dispatchEvent("drop",{dataTransfer:transfer,clientX:rect.x+rect.width/2,clientY:rect.y+rect.height/2});
    const images=async()=> (await api(page,"canvas?board_id="+board)).body.entities.filter(row=>row.payload.style?.type==="image");
    await expect.poll(async()=>(await images()).length,opt).toBe(1);
    const [image]=await images();
    const id=image.id,asset=image.payload.properties.imageUrl.image.url;
    assert.equal(image.payload.parentId,folder);
    assert.ok(asset.startsWith("/patchboard-private/api/assets?board_id="+board+"&asset_id="));
    const assetId=new URL(asset,origin).searchParams.get("asset_id");
    const online=await page.evaluate(async path=>{
      const response=await fetch(path,{cache:"no-store"});
      const bytes=new Uint8Array(await response.arrayBuffer());
      return {status:response.status,mime:response.headers.get("content-type"),base64:btoa(Array.from(bytes,x=>String.fromCharCode(x)).join(""))};
    },asset);
    assert.equal(online.status,200);assert.equal(online.mime,"image/png");
    const bytes=Buffer.from(online.base64,"base64"),sha256=createHash("sha256").update(bytes).digest("hex");
    const canonical=await call("get_canvas_entity",{entity_id:id});
    assert.equal(canonical.payload.parentId,folder);
    const beforeFolder=await call("get_canvas_entity",{entity_id:folder});

    stage="download nested image and bytes atomically";
    await expect(page.getByRole("button",{name:"Download for offline use",exact:true})).toBeEnabled(opt);
    await page.getByRole("button",{name:"Download for offline use",exact:true}).click();
    await expect(page.getByText("Available offline",{exact:true})).toBeVisible(opt);
    const persisted=await inspect(page);
    assert.equal(persisted.rows.length,1);assert.deepEqual(persisted.drafts,[]);
    const row=persisted.rows[0];
    assert.equal(row.snapshot.entities.find(entity=>entity.id===id).payload.parentId,folder);
    assert.deepEqual(row.assets,[{assetId,mime:online.mime,base64:online.base64,sha256,byteLength:bytes.length}]);

    stage="failed image refresh preserves complete download";
    let failedRefresh=0;
    const assetPattern=origin+asset;
    await page.route(assetPattern,async route=>{
      if(route.request().method()==="GET"){failedRefresh++;await route.fulfill({status:503,body:"fixture failure"})}
      else await route.continue();
    });
    await page.getByRole("button",{name:"Refresh offline copy",exact:true}).click();
    await expect(page.getByText("Could not download this board. Try again.",{exact:true})).toBeVisible(opt);
    await expect(page.getByText("Available offline",{exact:true})).toBeVisible(opt);
    assert.ok(failedRefresh>0);
    assert.deepEqual(await inspect(page),persisted);
    await page.unroute(assetPattern);

    stage="offline persistent profile restart";
    await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller),opt).toBe(true);
    await navigateStyled(page,origin+"/offline");
    await expect(page.getByRole("link",{name:boardTitle,exact:true})).toBeVisible(opt);
    page.context().on("request",observe);
    await page.context().setOffline(true);
    page=await restartOwner(true);
    page.context().on("request",observe);
    await page.goto(origin+"/offline",{waitUntil:"domcontentloaded"});
    await expect.poll(()=>page.evaluate(()=>navigator.onLine),opt).toBe(false);
    assert.equal(await page.evaluate(async()=>{try{await fetch("/patchboard-private/api/me",{cache:"no-store"});return false}catch{return true}}),true);
    await page.getByRole("link",{name:boardTitle,exact:true}).click();
    await expect(page).toHaveURL(origin+"/offline/"+board,opt);
    await page.getByRole("link",{name:"Open folder "+folderTitle,exact:true}).click();
    await expect(page).toHaveURL(new RegExp("/offline/"+board+"\\?root_id="+folder),opt);
    const article=page.locator('article[data-entity-id="'+id+'"]');
    await article.getByRole("button",{name:/^Open note /}).click();
    const cached=article.getByTestId("offline-cached-image");
    await expect(cached).toBeVisible(opt);
    await expect.poll(()=>cached.evaluate(el=>el.complete&&el.naturalWidth>0&&el.naturalHeight>0),opt).toBe(true);
    const localSrc=await cached.getAttribute("src");
    assert.equal(localSrc,"data:"+online.mime+";base64,"+online.base64);
    assert.equal(createHash("sha256").update(Buffer.from(localSrc.split(",")[1],"base64")).digest("hex"),sha256);
    await expect(article.getByText("Note ID: "+id,{exact:true})).toBeVisible(opt);
    const preview=page.getByRole("img",{name:"Downloaded canvas preview",exact:true});
    await expect(preview).toBeVisible(opt);
    await expect.poll(()=>preview.evaluate(el=>el.complete&&el.naturalWidth>0),opt).toBe(true);
    const previewInk=await preview.evaluate(image=>{
      const c=document.createElement("canvas");c.width=image.naturalWidth;c.height=image.naturalHeight;
      const ctx=c.getContext("2d");ctx.drawImage(image,0,0);const {data}=ctx.getImageData(0,0,c.width,c.height);
      let blue=0;
      for(let i=0;i<data.length;i+=4)if(data[i]<60&&data[i+1]>65&&data[i+1]<130&&data[i+2]>130&&data[i+2]<220&&data[i+3]>200)blue++;
      return {width:c.width,height:c.height,blue};
    });
    assert.ok(previewInk.blue>100,JSON.stringify(previewInk));
    await expect(page.locator("[contenteditable=true], textarea")).toHaveCount(0,opt);
    await page.screenshot({path:join(evidence,"diagnostics","offline-image-reader.png"),animations:"disabled"});
    assert.deepEqual(await inspect(page),persisted);
    assert.deepEqual(trace,[]);

    stage="reconnect and compare canonical board";
    await setNetwork(false);
    await expect.poll(()=>page.evaluate(()=>navigator.onLine),opt).toBe(true);
    assert.deepEqual(await call("get_canvas_entity",{entity_id:id}),canonical);
    assert.deepEqual(await call("get_canvas_entity",{entity_id:folder}),beforeFolder);
    assert.deepEqual(trace,[]);
    page.context().off("request",observe);

    stage="independent account and same-profile switch";
    await navigateStyled(other.page,origin+"/offline/"+board+"?root_id="+folder);
    await expect(other.page.getByText("This board is not available offline.",{exact:true})).toBeVisible(opt);
    await expect(other.page.getByTestId("offline-cached-image")).toHaveCount(0);
    await navigateStyled(page,origin+"/boards");
    await page.getByRole("button",{name:"Sign out",exact:true}).click();
    await expect(page).toHaveURL(/\/signin/,opt);
    await navigateStyled(page,origin+"/signup");
    await page.getByRole("button",{name:"Create account with passkey",exact:true}).click();
    await expect(page).toHaveURL(origin+"/boards",opt);
    assert.notEqual((await api(page,"me")).body.accountId,owner.identity.accountId);
    await navigateStyled(page,origin+"/offline");
    await expect(page.getByText("No downloaded boards for this account.",{exact:true})).toBeVisible(opt);
    await setNetwork(true);
    await page.goto(origin+"/offline/"+board+"?root_id="+folder,{waitUntil:"domcontentloaded"});
    await expect(page.getByText("This board is not available offline.",{exact:true})).toBeVisible(opt);
    await expect(page.getByTestId("offline-cached-image")).toHaveCount(0);
    await expect(page.getByRole("img",{name:"Downloaded canvas preview",exact:true})).toHaveCount(0);
    await setNetwork(false);
    await save("offline-image-reader-result",{boardId:board,folder,imageId:id,assetId,sha256,mime:online.mime,byteLength:bytes.length,
      canonicalVersion:canonical.version,previewInk,offlineRestart:true,failedAssetRefreshPreserved:true,localImageDecoded:true,
      noAssetRequests:true,noPrivateWrites:true,noOutboxChange:true,canonicalUnchanged:true,separateAccountNoCopy:true,sameProfileAccountSwitch:true});
    console.log("OFFLINE_IMAGE_READER_PASS",board,id,sha256);
  }catch(error){await save("offline-image-reader-failure",{stage,error:String(error),trace});throw error}
  finally{await setNetwork(false).catch(()=>{});await client.close();await save("offline-image-reader-trace",{stage,trace})}
}
