import assert from "node:assert/strict";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

/** Prove image retry and icon board-scope behavior using controlled provider fixtures. */
export async function assetPickerProof({owner,viewer,board,origin,api,authorize,connect,success,save,evidence,diagnostics}){
  const page=owner.page,other=viewer.page,options={timeout:30000};
  const clients=[];
  let stage="setup",searchRequests=0,uploadRequests=0,iconSearchRequests=0,iconSvgRequests=0,iconRouteOutcome="not-started";
  let iconGateRelease,iconRouteFinishedResolve;
  const iconGate=new Promise(resolve=>{iconGateRelease=resolve;});
  const iconRouteFinished=new Promise(resolve=>{iconRouteFinishedResolve=resolve;});
  const imageSearchPattern="**/patchboard-private/api/utils/images/search?*";
  const uploadPattern="**/patchboard-private/api/assets?*";
  const iconSearchPattern=/^https:\/\/api\.iconify\.design\/search\?/;
  const iconSvgUrl="https://api.iconify.design/lucide/home.svg";
  const iconSvgHandler=async route=>{
    if(route.request().resourceType()!=="fetch")return route.continue();
    iconSvgRequests++;
    iconRouteOutcome="held";
    try{
      await iconGate;
      await route.fulfill({status:200,contentType:"image/svg+xml",headers:{"access-control-allow-origin":"*"},
        body:'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect x="4" y="4" width="24" height="24" fill="#1259af"/></svg>'});
      iconRouteOutcome="delivered";
    }catch(error){iconRouteOutcome="canceled";throw error;}
    finally{iconRouteFinishedResolve(iconRouteOutcome);}
  };
  const imageFixtureBytes=await page.evaluate(()=>{
    const canvas=document.createElement("canvas");canvas.width=64;canvas.height=48;
    const context=canvas.getContext("2d");context.fillStyle="#1259af";context.fillRect(0,0,64,48);
    context.fillStyle="#fff";context.fillRect(8,8,24,24);
    return canvas.toDataURL("image/png").split(",")[1];
  }).then(value=>Buffer.from(value,"base64"));
  const createReader=async(actor,targetBoard,label)=>{
    const reader=await connect(await authorize(actor,targetBoard,"board:read",label));clients.push(reader);return reader;
  };
  const listBoard=async(reader,targetBoard)=>success(await reader.callTool({name:"list_canvas_entities",arguments:{board_id:targetBoard,limit:500}}));
  const sorted=entities=>entities.slice().sort((a,b)=>a.id.localeCompare(b.id));
  const openPicker=async kind=>{
    await page.getByRole("button",{name:"More actions",exact:true}).click();
    await page.getByRole("menuitem",{name:kind==="image"?/^Images/:/^Icons/}).click();
    const heading=kind==="image"?"Search images":"Search icons";
    await expect(page.getByRole("heading",{name:heading,exact:true})).toBeVisible(options);
  };
  const clickImage=async dialog=>{
    const button=dialog.getByRole("button",{name:"Fixture image attribution",exact:true});
    await expect(button).toBeEnabled(options);await button.click();
  };
  const imageRecords=async reader=>(await listBoard(reader,board)).entities
    .filter(entity=>entity.payload?.properties?.imageUrl?.image?.url?.includes("/patchboard-private/api/assets?"));
  const iconRecords=async(reader,targetBoard)=>(await listBoard(reader,targetBoard)).entities
    .filter(entity=>entity.payload?.properties?.iconData?.icon?.icon==="lucide:home");
  let sourceReader,targetReader,sourceBaseline,targetBaseline,sourceAfterImage,imageRecord,iconRecord,targetIconRecord;
  let secondBoard,stageError;
  const routeHandlers=[];
  const installRoute=async(pattern,handler)=>{await page.route(pattern,handler);routeHandlers.push([pattern,handler]);};
  try{
    stage="create target board and invite independent viewer";
    await page.setViewportSize({width:1440,height:900});await other.setViewportSize({width:1440,height:900});
    const created=await api(page,"boards",{title:"Asset picker scope target"});assert.equal(created.status,201);
    secondBoard=created.body.board_id;assert.ok(secondBoard);
    for(const targetBoard of [board,secondBoard]){
      const invite=await api(page,"invite",{board_id:targetBoard,role:"viewer"});assert.equal(invite.status,201);
      const joined=await api(other,"join",{board_id:targetBoard,token:new URL(invite.body.invite_url).searchParams.get("invite")});
      assert.equal(joined.status,200);
    }
    sourceReader=await createReader(owner,board,"Independent asset source reader");
    targetReader=await createReader(viewer,secondBoard,"Independent asset target reader");
    // The viewer also receives its own source-board read grant for isolation checks.
    const viewerSourceReader=await createReader(viewer,board,"Independent asset source viewer reader");
    const ownerTargetReader=await createReader(owner,secondBoard,"Independent asset target owner reader");
    sourceBaseline=sorted((await listBoard(viewerSourceReader,board)).entities);
    targetBaseline=sorted((await listBoard(targetReader,secondBoard)).entities);
    await navigateStyled(page,origin+"/boards/"+board);
    await expect(page.locator("canvas").first()).toBeVisible(options);

    stage="controlled image search and canceled picker";
    const imageSearchHandler=async route=>{
      searchRequests++;
      const url=new URL(route.request().url());
      assert.equal(url.searchParams.get("query"),"fixture");assert.equal(url.searchParams.get("engine"),"unsplash");
      await route.fulfill({status:200,contentType:"application/json",headers:{"access-control-allow-origin":"*"},
        body:JSON.stringify({images:[{url:"https://asset-fixture.invalid/picker.png",description:"Fixture image attribution"}]})});
    };
    const imageUrlHandler=async route=>route.fulfill({status:200,contentType:"image/png",headers:{"access-control-allow-origin":"*"},body:imageFixtureBytes});
    await installRoute(imageSearchPattern,imageSearchHandler);
    await installRoute("https://asset-fixture.invalid/picker.png",imageUrlHandler);
    await openPicker("image");
    const imageDialog=page.getByRole("dialog");
    const imageInput=imageDialog.getByPlaceholder("Search Unsplash…",{exact:true});
    await imageInput.fill("fixture");
    await expect(imageDialog.getByRole("img",{name:"Fixture image attribution",exact:true})).toBeVisible(options);
    await page.keyboard.press("Escape");await expect(imageDialog).toHaveCount(0);
    assert.deepEqual(sorted((await listBoard(viewerSourceReader,board)).entities),sourceBaseline);

    stage="image upload synthetic failure and real retry";
    await openPicker("image");
    const retryDialog=page.getByRole("dialog"),retryInput=retryDialog.getByPlaceholder("Search Unsplash…",{exact:true});
    await retryInput.fill("fixture");
    await expect(retryDialog.getByRole("img",{name:"Fixture image attribution",exact:true})).toBeVisible(options);
    const uploadHandler=async route=>{
      if(route.request().method()!=="POST")return route.continue();
      uploadRequests++;
      if(uploadRequests===1)return route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({detail:"synthetic acceptance failure"})});
      const response=await route.fetch();const body=await response.body();
      assert.equal(response.status(),200,"Native Jazz asset upload must succeed");
      const result=await response.json();assert.ok(result.asset_id||result.url);
      await route.fulfill({response,body});
    };
    await installRoute(uploadPattern,uploadHandler);
    await clickImage(retryDialog);
    await expect(retryDialog.getByRole("alert")).toHaveText("Could not add image. Try again.",options);
    await expect(retryDialog).toBeVisible(options);await expect(retryInput).toHaveValue("fixture");
    await expect(retryDialog.getByRole("button",{name:"Fixture image attribution",exact:true})).toBeEnabled(options);
    assert.deepEqual(sorted((await listBoard(viewerSourceReader,board)).entities),sourceBaseline);
    await clickImage(retryDialog);
    await expect(retryDialog).toHaveCount(0);
    await expect.poll(async()=>(await imageRecords(viewerSourceReader)).length,options).toBe(1);
    imageRecord=(await imageRecords(viewerSourceReader))[0];
    const storedImage=imageRecord.payload.properties.imageUrl.image.url;
    assert.ok(storedImage.startsWith("/patchboard-private/api/assets?board_id="+board+"&asset_id="));
    assert.equal(imageRecord.payload.style?.type,"image");
    const position=imageRecord.payload.properties.nodePosition.position,size=imageRecord.payload.properties.nodeSize.size;
    assert.ok([position.x,position.y,size.width,size.height].every(Number.isFinite));
    assert.ok(size.width>0&&size.height>0);
    assert.equal(imageRecord.payload.parentId??null,null,"Image should be a root node");
    const bytes=await page.evaluate(async path=>{const response=await fetch(path,{cache:"no-store"});const blob=await response.blob();return {status:response.status,type:blob.type,size:blob.size};},storedImage);
    assert.equal(bytes.status,200);assert.match(bytes.type,/^image\//);assert.ok(bytes.size>0);
    const viewerBytes=await other.evaluate(async path=>{const response=await fetch(path,{cache:"no-store"});const blob=await response.blob();return {status:response.status,type:blob.type,size:blob.size};},origin+storedImage);
    assert.equal(viewerBytes.status,200);assert.match(viewerBytes.type,/^image\//);assert.ok(viewerBytes.size>0);
    await navigateStyled(page,origin+"/boards/"+board);
    const reloadedImage=(await imageRecords(viewerSourceReader)).find(entity=>entity.id===imageRecord.id);
    assert.deepEqual(reloadedImage,imageRecord);
    sourceAfterImage=sorted((await listBoard(viewerSourceReader,board)).entities);
    assert.equal(sourceAfterImage.length,sourceBaseline.length+1);
    await page.screenshot({path:join(evidence,"asset-picker-image-retry.png"),animations:"disabled"});
    await save("asset-picker-image-result",{boardId:board,fixture:true,liveProvider:false,attributionPreviewOnly:true,searchRequests,uploadRequests,syntheticFailureStatus:503,successfulNativeUploadStatus:200,assetUrl:storedImage,recordId:imageRecord.id,viewerFetch:true,reloadSameRecord:true});

    stage="delayed icon callback board scope";
    const iconSearchHandler=async route=>{
      iconSearchRequests++;
      await route.fulfill({status:200,contentType:"application/json",headers:{"access-control-allow-origin":"*"},body:JSON.stringify({icons:["lucide:home"]})});
    };
    await installRoute(iconSearchPattern,iconSearchHandler);
    await installRoute(iconSvgUrl,iconSvgHandler);
    await openPicker("icon");
    const iconDialog=page.getByRole("dialog"),iconInput=iconDialog.getByPlaceholder("Search Icon…",{exact:true});
    await iconInput.fill("home");
    const iconButton=iconDialog.locator('button[title="lucide:home"]');await expect(iconButton).toBeVisible(options);await iconButton.click();
    await expect.poll(()=>iconSvgRequests,{timeout:options.timeout}).toBeGreaterThan(0);
    assert.equal(iconRouteOutcome,"held","Icon SVG fetch must be held before switching boards");
    await page.evaluate(target=>{window.history.pushState({},"",target);window.dispatchEvent(new PopStateEvent("popstate"));},"/boards/"+secondBoard);
    await expect(page).toHaveURL(origin+"/boards/"+secondBoard,options);
    await expect(page.getByText("Asset picker scope target",{exact:true}).first()).toBeVisible(options);
    await expect(page.getByRole("button",{name:"Share this board",exact:true})).toBeVisible(options);
    await expect(page.locator("canvas").first()).toBeVisible(options);
    iconGateRelease();
    await iconRouteFinished;
    await expect.poll(async()=>(await listBoard(viewerSourceReader,board)).entities.length,options).toBe(sourceAfterImage.length);
    await page.waitForTimeout(3500);
    assert.deepEqual(sorted((await listBoard(viewerSourceReader,board)).entities),sourceAfterImage);
    assert.deepEqual(sorted((await listBoard(ownerTargetReader,secondBoard)).entities),targetBaseline);
    await page.screenshot({path:join(evidence,"asset-picker-icon-stale-scope.png"),animations:"disabled"});
    await save("asset-picker-icon-scope-result",{fixture:true,liveProvider:false,sourceBoardUnchanged:true,targetBoardUnchanged:true,routeOutcome:iconRouteOutcome,callbackGuardProven:iconRouteOutcome==="delivered",iconSearchRequests,iconSvgRequests});
    console.log("ASSET_PICKER_ICON_SCOPE_PASS",JSON.stringify({boardId:board,targetBoard:secondBoard,routeOutcome:iconRouteOutcome,callbackGuardProven:iconRouteOutcome==="delivered"}));

    stage="positive icon insert on target board";
    await openPicker("icon");
    const positiveDialog=page.getByRole("dialog"),positiveInput=positiveDialog.getByPlaceholder("Search Icon…",{exact:true});
    await positiveInput.fill("home");
    const positiveButton=positiveDialog.locator('button[title="lucide:home"]');await expect(positiveButton).toBeVisible(options);await positiveButton.click();
    await expect(positiveDialog).toHaveCount(0);
    await expect.poll(async()=>(await iconRecords(ownerTargetReader,secondBoard)).length,options).toBe(1);
    targetIconRecord=(await iconRecords(ownerTargetReader,secondBoard))[0];
    assert.equal(targetIconRecord.payload.properties.iconData.icon.icon,"lucide:home");
    assert.equal(targetIconRecord.payload.parentId??null,null,"Icon should be a root node");
    await navigateStyled(page,origin+"/boards/"+secondBoard);
    const replay=(await iconRecords(ownerTargetReader,secondBoard)).find(entity=>entity.id===targetIconRecord.id);
    assert.deepEqual(replay,targetIconRecord);
    assert.deepEqual(sorted((await listBoard(viewerSourceReader,board)).entities),sourceAfterImage);
    assert.equal((await iconRecords(viewerSourceReader,board)).length,0);
    await page.screenshot({path:join(evidence,"asset-picker-icon-target.png"),animations:"disabled"});
    await save("asset-picker-result",{fixture:true,liveProvider:false,attributionPreviewOnly:true,imageRetry:true,failedImageNoMutation:true,nativeImageUpload:true,imageReload:true,iconDelayedScope:true,iconRouteOutcome,iconCallbackGuardProven:iconRouteOutcome==="delivered",positiveIcon:true,positiveIconReload:true,sourceBoardImageCount:1,targetBoardIconCount:1,imageId:imageRecord.id,iconId:targetIconRecord.id});
    console.log("ASSET_PICKER_PASS",JSON.stringify({fixture:true,liveProvider:false,imageId:imageRecord.id,iconId:targetIconRecord.id,iconRouteOutcome}));
  }catch(error){stageError=error;throw error;}
  finally{
    iconGateRelease();
    await Promise.race([iconRouteFinished,new Promise(resolve=>setTimeout(resolve,1000))]).catch(()=>{});
    for(const [pattern,handler] of routeHandlers.reverse())await page.unroute(pattern,handler).catch(()=>{});
    for(const client of clients.reverse())await client.close().catch(()=>{});
    const trace={stage,error:stageError?String(stageError.stack??stageError):null,boardId:board,targetBoard:secondBoard,
      searchRequests,uploadRequests,iconSearchRequests,iconSvgRequests,iconRouteOutcome,imageRecordId:imageRecord?.id??null,iconRecordId:targetIconRecord?.id??null};
    await save("asset-picker-trace",trace).catch(()=>{});
    if(stageError)await page.screenshot({path:join(evidence,"asset-picker-failure.png"),animations:"disabled"}).catch(()=>{});
  }
}
