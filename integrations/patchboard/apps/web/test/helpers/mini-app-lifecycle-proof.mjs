import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

/** Prove mini-app lifecycle recovery, shared-state freshness, and applet separation in real browsers. */
export async function miniAppLifecycleProof({owner,editor,viewer,board,origin,api,authorize,connect,success,save,evidence,diagnostics}){
  const page=owner.page,editorPage=editor.page,viewerPage=viewer.page,opt={timeout:30000};
  const ownerClient=await connect(await authorize(owner,board,"board:read board:write","Mini-app lifecycle QA"));
  let editorClient;
  let viewerClient;
  const call=async(client,name,args)=>success(await client.callTool({name,arguments:{board_id:board,...args}}));
  const folder=randomUUID(),rootId=randomUUID(),childId=randomUUID(),appletId=randomUUID();
  const rootSource='function Widget(){const [value,setValue]=React.useState(host.initialState?.value??"initial");return <div><button aria-label="Save lifecycle state" onClick={()=>{const next="editor-latest";setValue(next);host.saveState({value:next})}}>Save lifecycle state</button><div>Lifecycle value: {value}</div><div>Ready runtime fixture</div></div>}';
  const childSource='function Widget(){return <div>Folder runtime fixture</div>}';
  const appletSource='<Widget state={{ count: 0 }} persist><div><Button onClick={set("count", count + 1)}>Increment declarative applet</Button><div>Declarative applet count: {count}</div></div></Widget>';
  const style=type=>({type,angle:0,groupIds:[],fillStyle:"solid",strokeColor:"#94a3b8",strokeWidth:1.5,strokeStyle:"solid",backgroundColor:"#ffffff",roughness:0,roundness:1,opacity:100,fontFamily:"sans-serif",fontSize:"M",textAlign:"left",textColor:"#172033",textStyle:"normal"});
  const create=(id,title,source,type,parent,x,y)=>call(ownerClient,"create_canvas_entity",{kind:"node",payload:{id,type:"note",version:1,graphUid:board,...(parent?{parentId:parent}:{}),label:{markdown:title},content:{markdown:source},properties:{nodePosition:{type:"position",position:{x,y}},nodeSize:{type:"size",size:{width:520,height:320}},nodeZIndex:{type:"number",number:0}},style:style(type)}});
  const base=origin+"/boards/"+board,rootUrl=base+"?center="+rootId;
  const frame=page.getByTestId("mini-app-iframe"),inner=page.frameLocator('[data-testid="mini-app-iframe"]');
  const rootReady=inner.getByText("Ready runtime fixture",{exact:true});
  const step=async(label,action)=>diagnostics?diagnostics.step(page,label,null,action):action();
  const folderPoint=async()=>{
    const entity=await call(ownerClient,"get_canvas_entity",{entity_id:folder});
    const shape={...entity.payload.properties.nodePosition.position,...entity.payload.properties.nodeSize.size};
    return page.locator("[data-canvas-host]").evaluate((host,shape)=>{
      const r=host.getBoundingClientRect(),m=new DOMMatrix(getComputedStyle(host.children[1]).transform);
      return {x:r.left+m.e+(shape.x+shape.width/2)*m.a,y:r.top+m.f+(shape.y+shape.height/2)*m.d};
    },shape);
  };
  const enterFolder=async()=>{
    await page.getByRole("button",{name:"Select",exact:true}).click();
    const pos=await folderPoint();
    await page.mouse.dblclick(pos.x,pos.y);
    await expect(page).toHaveURL(url=>url.searchParams.get("root_id")===folder,opt);
    await expect(rootReady).toHaveCount(0,opt);
    await expect(inner.getByText("Folder runtime fixture",{exact:true})).toBeVisible(opt);
  };
  let releaseFirst,firstFulfilledResolve;
  let initialRoute,slowRoute,failedRoute;
  const firstGate=new Promise(resolve=>{releaseFirst=resolve});
  const firstFulfilled=new Promise(resolve=>{firstFulfilledResolve=resolve});
  let documentCount=0,frameNavigations=0,firstDocumentReady=false;
  page.on("request",request=>{if(request.resourceType()==="document"&&new URL(request.url()).pathname==="/mini-app/index.html")documentCount++});
  page.on("framenavigated",child=>{if(child.parentFrame()===page.mainFrame()&&new URL(child.url()).pathname==="/mini-app/index.html")frameNavigations++});
  await navigateStyled(page,base);
  const installReadyObserver=()=>{
    if(window!==window.top)return;
    window.__miniAppLifecycleMessages={total:0,current:0,detached:0};
    window.addEventListener("message",event=>{
      if(event.data?.type!=="mini-app:ready")return;
      const record=window.__miniAppLifecycleMessages;
      record.total++;
      const iframe=document.querySelector('[data-testid="mini-app-iframe"]');
      if(iframe&&event.source===iframe.contentWindow)record.current++;
      else record.detached++;
    },true);
  };
  await page.addInitScript(installReadyObserver);
  await page.evaluate(installReadyObserver);
  const invite=async(person,role)=>{
    const issued=await api(page,"invite",{board_id:board,role});assert.equal(issued.status,201);
    const token=new URL(issued.body.invite_url).searchParams.get("invite");assert.ok(token);
    const joined=await api(person.page,"join",{board_id:board,token});assert.equal(joined.status,200);
  };
  try{
    await invite(editor,"editor");await invite(viewer,"viewer");
    editorClient=await connect(await authorize(editor,board,"board:read board:write","Mini-app lifecycle QA"));
    viewerClient=await connect(await authorize(viewer,board,"board:read","Mini-app lifecycle QA"));
    await navigateStyled(page,base);
    await call(ownerClient,"create_folder",{id:folder,title:"Lifecycle folder",x:700,y:0,parent_id:null});
    // Intercept the real iframe document only; runtime prefetches are allowed through.
    initialRoute=async route=>{
      if(route.request().resourceType()!=="document")return route.continue();
      const response=await route.fetch();
      if(!firstDocumentReady){firstDocumentReady=true;await firstGate;try{await route.fulfill({response});}catch{}finally{firstFulfilledResolve();}return;}
      await route.fulfill({response});
    };
    await page.route("**/mini-app/index.html*",initialRoute);
    await create(rootId,"Lifecycle root mini-app",rootSource,"mini-app",null,0,0);
    await create(childId,"Lifecycle folder mini-app",childSource,"mini-app",folder,0,0);
    await create(appletId,"Declarative lifecycle applet",appletSource,"applet",folder,560,0);
    await expect.poll(()=>firstDocumentReady,opt).toBe(true);
    const canceledFrame=await frame.elementHandle();assert.ok(canceledFrame);
    await step("Lifecycle: enter folder before held runtime is ready",enterFolder);
    assert.equal(await canceledFrame.evaluate(el=>el.isConnected),false);
    const readyBeforeRelease=await page.evaluate(()=>({...window.__miniAppLifecycleMessages}));
    releaseFirst();await firstFulfilled;
    assert.equal((await page.evaluate(()=>window.__miniAppLifecycleMessages)).detached,readyBeforeRelease.detached,"Detached runtime readiness must not reach the active folder view");
    await page.unroute("**/mini-app/index.html*",initialRoute);

    // The declarative applet has its own source/runtime and click; it is not the mini-app iframe fixture.
    await navigateStyled(page,base+"?root_id="+folder+"&center="+appletId);
    const appletButton=page.getByRole("button",{name:"Increment declarative applet",exact:true});
    await expect(page.getByText("Declarative applet count: 0",{exact:true})).toBeVisible(opt);
    const appletBox=await appletButton.boundingBox();assert.ok(appletBox);
    await page.mouse.click(appletBox.x+appletBox.width/2,appletBox.y+appletBox.height/2);
    await expect(page.getByText("Declarative applet count: 1",{exact:true})).toBeVisible(opt);
    const appletEntity=await call(editorClient,"get_canvas_entity",{entity_id:appletId});
    assert.equal(appletEntity.payload.content.markdown,appletSource,"Applet click must not rewrite declarative source");

    // The editor writes state from its own rendered widget while the owner remains in the folder.
    await navigateStyled(editorPage,rootUrl);
    const editorInner=editorPage.frameLocator('[data-testid="mini-app-iframe"]');
    await expect(editorInner.getByText("Lifecycle value: initial",{exact:true})).toBeVisible(opt);
    const editorWrite=editorPage.waitForResponse(response=>response.url().endsWith("/api/mini-app-state")&&response.request().method()==="POST");
    const editorButton=editorInner.getByRole("button",{name:"Save lifecycle state",exact:true});
    await expect(editorButton).toBeVisible(opt);
    const editorBox=await editorButton.boundingBox();assert.ok(editorBox);
    await editorPage.mouse.click(editorBox.x+editorBox.width/2,editorBox.y+editorBox.height/2);
    assert.equal((await editorWrite).status(),200);
    const statePath="mini-app-state?board_id="+board+"&note_id="+rootId;
    await expect.poll(async()=>{const result=await api(page,statePath);return result.body.value?.value==="editor-latest";},opt).toBe(true);
    const canonical=await call(editorClient,"get_canvas_entity",{entity_id:rootId});
    assert.equal(canonical.payload.content.markdown,rootSource,"OAuth MCP canonical source changed during runtime/state lifecycle");

    // Return through a real deep link after releasing the original, now-detached document.
    const navigationsBeforeReturn=frameNavigations;
    await step("Lifecycle: return by deep link and mount fresh runtime",()=>navigateStyled(page,rootUrl));
    await expect(frame).toHaveCount(1,opt);
    await expect(rootReady).toBeVisible(opt);
    await expect(inner.getByText("Lifecycle value: editor-latest",{exact:true})).toBeVisible(opt);
    const readiness=await page.evaluate(()=>window.__miniAppLifecycleMessages);assert.ok(readiness.current>=1);assert.equal(readiness.detached,0);
    await expect.poll(()=>frameNavigations,opt).toBeGreaterThan(navigationsBeforeReturn);
    const refreshed=await call(ownerClient,"get_canvas_entity",{entity_id:rootId});
    assert.equal(refreshed.payload.content.markdown,rootSource);

    // Pan with the actual H shortcut; the offscreen canvas node pauses and remounts on return.
    const pan=page.getByRole("button",{name:"Pan",exact:true}),host=page.locator("[data-canvas-host]");
    for(let cycle=0;cycle<2;cycle++){
      await page.keyboard.press("h");await expect(pan).toHaveAttribute("aria-pressed","true",opt);
      const box=await host.boundingBox();assert.ok(box);
      const startX=box.x+100,endX=box.x+box.width-100,y=box.y+box.height/2;
      await page.mouse.move(startX,y);await page.mouse.down();await page.mouse.move(endX,y,{steps:8});await page.mouse.up();
      await expect(frame).toHaveCount(0,opt);
      await page.mouse.move(endX,y);await page.mouse.down();await page.mouse.move(startX,y,{steps:8});await page.mouse.up();
      await expect(frame).toHaveCount(1,opt);
      await expect(inner.getByText("Lifecycle value: editor-latest",{exact:true})).toBeVisible(opt);
    }

    // A real, bounded 6.5s runtime response proves slow startup still completes inside the handshake window.
    await enterFolder();
    let slowStartupMs=0;
    slowRoute=async route=>{
      if(route.request().resourceType()!=="document")return route.continue();
      const started=Date.now(),response=await route.fetch();
      await new Promise(resolve=>setTimeout(resolve,6500));
      slowStartupMs=Date.now()-started;await route.fulfill({response});
    };
    await page.route("**/mini-app/index.html*",slowRoute);
    await step("Lifecycle: recover from deliberate slow runtime startup",()=>navigateStyled(page,rootUrl));
    await expect(rootReady).toBeVisible(opt);
    assert.ok(slowStartupMs>=6400&&slowStartupMs<15000,`Unexpected slow startup duration: ${slowStartupMs}`);
    await page.unroute("**/mini-app/index.html*",slowRoute);

    // Abort the actual runtime document request; Retry must recover after the network failure is removed.
    await enterFolder();
    failedRoute=route=>route.request().resourceType()==="document"?route.abort("failed"):route.continue();
    await page.route("**/mini-app/index.html*",failedRoute);
    await step("Lifecycle: expose genuine runtime failure and Retry",()=>navigateStyled(page,rootUrl));
    await expect(page.getByText("Mini-app failed to load",{exact:true})).toBeVisible(opt);
    await expect(frame).toHaveCount(0,opt);
    await page.unroute("**/mini-app/index.html*",failedRoute);
    await page.getByRole("button",{name:"Retry",exact:true}).click();
    await expect(rootReady).toBeVisible(opt);
    await expect(inner.getByText("Lifecycle value: editor-latest",{exact:true})).toBeVisible(opt);

    await navigateStyled(viewerPage,rootUrl);
    const viewerInner=viewerPage.frameLocator('[data-testid="mini-app-iframe"]');
    await expect(viewerInner.getByText("Lifecycle value: editor-latest",{exact:true})).toBeVisible(opt);
    const viewerCanonical=await call(viewerClient,"get_canvas_entity",{entity_id:rootId});
    assert.equal(viewerCanonical.payload.content.markdown,rootSource);
    const finalState=await api(page,statePath);
    assert.equal(finalState.body.value.value,"editor-latest");
    const result={actualHeldRuntimeDocument:true,spaFolderUnmount:true,detachedReadyDidNotAffectReturn:true,newFrameLoads:frameNavigations-navigationsBeforeReturn,editorStateWhileOwnerUnmounted:true,canonicalMiniAppSourceUnchanged:true,declarativeAppletSourcePreserved:true,appletClickSeparate:true,slowStartupMs,blockedRuntimeShowsRetry:true,retryRecovered:true,offscreenPanCycles:2,viewerReadsLatest:true};
    await save("mini-app-lifecycle-result",result);
    await page.screenshot({path:join(evidence,"mini-app-lifecycle-recovered.png"),animations:"disabled"});
    console.log("MINI_APP_LIFECYCLE_PASS",JSON.stringify(result));
    return result;
  }finally{
    releaseFirst();
    if(initialRoute)await page.unroute("**/mini-app/index.html*",initialRoute).catch(()=>{});
    if(slowRoute)await page.unroute("**/mini-app/index.html*",slowRoute).catch(()=>{});
    if(failedRoute)await page.unroute("**/mini-app/index.html*",failedRoute).catch(()=>{});
    await Promise.all([ownerClient.close(),editorClient?.close(),viewerClient?.close()]);
  }
}
