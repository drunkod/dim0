import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const close=(a,b,tolerance=2)=>Math.abs(a-b)<=tolerance;

/** Prove layout against live canonical reads and browser-rendered sheet geometry. */
export async function canvasLayoutGeometryProof({owner,viewer,board,origin,api,authorize,connect,success,save,evidence}){
  const page=viewer.page,opt={timeout:30000},folderId=randomUUID(),url=origin+"/boards/"+board;
  const templates=JSON.parse(await readFile(new URL("../../../../packages/jazz-schema/canvas-note-templates.json",import.meta.url),"utf8"));
  const ownerClient=await connect(await authorize(owner,board,"board:read board:write","Shared layout geometry fixture"));
  const call=(client,name,args)=>client.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const folder=async()=>call(ownerClient,"create_folder",{id:folderId,title:"Layout geometry fixture",x:0,y:0});
  const specs=[
    {key:"a",title:"Captioned layout card",body:"Layout card A",position:{x:0,y:0},size:{width:320,height:240},angle:0},
    {key:"b",title:"Rotated layout card",body:"Layout card B",position:{x:70,y:20},size:{width:300,height:220},angle:25},
    {key:"c",title:"Unselected neighbor",body:"Layout neighbor",position:{x:760,y:20},size:{width:280,height:200},angle:0},
  ].map(spec=>{
    const payload=structuredClone(templates.sheet),id=randomUUID();
    return {...spec,id,payload:{...payload,id,type:"note",version:1,graphUid:board,parentId:folderId,
      label:{markdown:spec.title},content:{markdown:spec.body},properties:{...payload.properties,
        nodePosition:{type:"position",position:spec.position},nodeSize:{type:"size",size:spec.size}},style:{...payload.style,angle:spec.angle}}};
  });
  const created=[];
  let stage="fixture-create",measurement=null,viewerClient;
  try{
    const folderRecord=await folder();
    for(const spec of specs){
      const result=await call(ownerClient,"create_canvas_entity",{kind:"node",payload:spec.payload});
      assert.equal(result.id,spec.id);created.push(result);
    }
    const linkAB=await call(ownerClient,"link_notes",{id:randomUUID(),source_id:specs[0].id,target_id:specs[1].id});
    const linkBC=await call(ownerClient,"link_notes",{id:randomUUID(),source_id:specs[1].id,target_id:specs[2].id});

    const invitation=await api(owner.page,"invite",{board_id:board,role:"viewer"});
    assert.equal(invitation.status,201);
    const members=await api(viewer.page,"join",{board_id:board,token:new URL(invitation.body.invite_url).searchParams.get("invite")});
    assert.equal(members.status,200);
    viewerClient=await connect(await authorize(viewer,board,"board:read","Shared layout geometry viewer"));
    const read=async id=>call(viewerClient,"get_canvas_entity",{entity_id:id});
    const allIds=[folderRecord.id,...specs.map(s=>s.id),linkAB.id,linkBC.id];
    const snapshot=()=>Promise.all(allIds.map(read));

    stage="browser-open";
    await page.setViewportSize({width:1440,height:900});
    await navigateStyled(page,url+"?root_id="+folderId);
    const host=page.locator("[data-canvas-host]");
    const titles=specs.map(s=>host.getByTitle(s.title,{exact:true}));
    for(const title of titles)await expect(title).toBeVisible(opt);
    const geometry=async()=>page.locator("[data-canvas-host]").evaluate(host=>{
      const r=host.getBoundingClientRect(),overlay=host.children[1],m=new DOMMatrix(getComputedStyle(overlay).transform);
      return {x:-m.e/m.a,y:-m.f/m.d,z:m.a,host:{left:r.left,top:r.top,width:r.width,height:r.height},transform:overlay.style.transform};
    });
    await expect(page.getByRole("button",{name:"Reset zoom to 100%"})).toBeVisible(opt);
    await page.getByRole("button",{name:"Reset zoom to 100%"}).click();
    await expect.poll(async()=>(await geometry()).z,{timeout:opt.timeout}).toBe(1);
    await pause(450);const beforePan=await geometry();
    await page.keyboard.press("h");await page.mouse.move(1300,700);await page.mouse.down();
    await page.mouse.move(1275,720,{steps:4});await page.mouse.up();await pause(400);
    const manual=await geometry();
    assert.ok(close(manual.z,1,1e-5));
    assert.ok(!close(manual.x,beforePan.x,0.5)||!close(manual.y,beforePan.y,0.5),"manual pan did not change camera transform");
    const measure=async()=>Promise.all(specs.map(async spec=>{
      const title=host.getByTitle(spec.title,{exact:true});
      return title.evaluate((el,{id,title:expectedTitle})=>{
        const host=el.closest("[data-canvas-host]"),overlay=host.children[1];let card=el;
        while(card&&card.parentElement!==overlay)card=card.parentElement;
        if(!card)throw new Error("title is not under the canvas overlay: "+expectedTitle);
        const h=host.getBoundingClientRect(),m=new DOMMatrix(getComputedStyle(overlay).transform);
        const world=r=>({x:(r.left-h.left-m.e)/m.a,y:(r.top-h.top-m.f)/m.d,w:r.width/m.a,h:r.height/m.d});
        const cr=world(card.getBoundingClientRect()),tr=world(el.getBoundingClientRect());
        return {id,title:expectedTitle,card:cr,caption:tr,rotation:getComputedStyle(card).transform,captionContainer:world(el.parentElement.getBoundingClientRect())};
      },{id:spec.id,title:spec.title});
    }));
    const before=await measure();measurement=before;
    await page.screenshot({path:join(evidence,"diagnostics","layout-geometry-before.png")});

    const allBefore=await snapshot();
    const initial=await Promise.all(specs.map(s=>read(s.id)));
    const input={entities:initial.slice(0,2).map(e=>({entity_id:e.id,expected_version:e.version})),direction:"LR",request_id:randomUUID()};
    const trace=await page.evaluate(()=>{
      const overlay=document.querySelector("[data-canvas-host]").children[1];window.__layoutGeometryTrace=[];
      const record=value=>{const style=document.createElement("div").style;style.cssText=value||"";const transform=style.transform||"none";
        if(window.__layoutGeometryTrace.at(-1)?.transform!==transform)window.__layoutGeometryTrace.push({ms:performance.now(),transform});};
      record(overlay.getAttribute("style"));window.__layoutGeometryObserver=new MutationObserver(records=>{
        for(const entry of records)record(entry.oldValue);record(overlay.getAttribute("style"));});
      window.__layoutGeometryObserver.observe(overlay,{attributes:true,attributeFilter:["style"],attributeOldValue:true});
      return window.__layoutGeometryTrace;
    });
    const cameraRecords=async()=>page.evaluate(()=>window.__layoutGeometryTrace);
    stage="preview";
    const preview=await call(ownerClient,"arrange_notes",{...input,preview:true});
    assert.equal(preview.preview,true);
    assert.deepEqual(await snapshot(),allBefore,"preview changed canonical entities");
    assert.deepEqual(await cameraRecords(),trace,"preview changed camera");
    stage="commit";
    const receipt=await call(ownerClient,"arrange_notes",{...input,preview:false});
    assert.equal(receipt.preview,false);
    assert.deepEqual(receipt.bounds,preview.bounds);
    const physical=(spec,pos)=>{
      const w=spec.size.width,h=spec.size.height,rad=spec.angle*Math.PI/180;
      const corners=[[0,0],[w,0],[0,h],[w,h]].map(([x,y])=>({x:w/2+(x-w/2)*Math.cos(rad)-(y-h/2)*Math.sin(rad),y:h/2+(x-w/2)*Math.sin(rad)+(y-h/2)*Math.cos(rad)}));
      const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y);
      return {id:spec.id,x:pos.x+Math.min(...xs),y:pos.y+Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)};
    };
    const physicalMatch=(a,b)=>["x","y","w","h"].every(k=>close(a[k],b[k]));
    const expectedPhysical=specs.slice(0,2).map(spec=>physical(spec,receipt.entities.find(e=>e.id===spec.id).position));
    await expect.poll(async()=>{
      const current=await measure();measurement={actual:current,expectedPhysical};
      return current.slice(0,2).every((g,i)=>physicalMatch(g.card,expectedPhysical[i]));
    },opt).toBe(true);
    const actual=await measure();measurement={actual,expectedPhysical};
    await page.screenshot({path:join(evidence,"diagnostics","layout-geometry-after.png")});
    const unionOf=rs=>{
      const x=Math.min(...rs.map(r=>r.x)),y=Math.min(...rs.map(r=>r.y));
      return {x,y,w:Math.max(...rs.map(r=>r.x+r.w))-x,h:Math.max(...rs.map(r=>r.y+r.h))-y};
    };
    const actualSelected=actual.slice(0,2).map(g=>unionOf([g.card,g.caption]));
    const expectedUnion={x:Math.min(...actualSelected.map(r=>r.x)),y:Math.min(...actualSelected.map(r=>r.y)),
      right:Math.max(...actualSelected.map(r=>r.x+r.w)),bottom:Math.max(...actualSelected.map(r=>r.y+r.h))};
    const predicted=preview.bounds;
    const boundsDelta={x:expectedUnion.x-predicted.x,y:expectedUnion.y-predicted.y,
      right:expectedUnion.right-(predicted.x+predicted.w),bottom:expectedUnion.bottom-(predicted.y+predicted.h)};
    const boundsExact=Object.values(boundsDelta).every(value=>close(value,0));
    const overlap=actualSelected[0].x+actualSelected[0].w<=actualSelected[1].x||actualSelected[1].x+actualSelected[1].w<=actualSelected[0].x||
      actualSelected[0].y+actualSelected[0].h<=actualSelected[1].y||actualSelected[1].y+actualSelected[1].h<=actualSelected[0].y;
    assert.ok(overlap,"selected rendered cards overlap");
    for(let i=0;i<2;i++){
      const g=actual[i],p=expectedPhysical[i];
      assert.ok(close(g.card.x,p.x)&&close(g.card.y,p.y)&&close(g.card.w,p.w)&&close(g.card.h,p.h),JSON.stringify({actual:g.card,expected:p}));
      assert.ok(g.caption.x>=g.card.x-2&&g.caption.y>=g.card.y-2&&g.caption.x+g.caption.w<=g.card.x+g.card.w+2&&g.caption.y+g.caption.h<=g.card.y+g.card.h+2,
        "caption escapes physical card: "+JSON.stringify(g));
    }
    const canonical=await Promise.all(specs.map(s=>read(s.id)));
    assert.deepEqual(canonical[2],initial[2],"unselected neighbor changed");
    for(const e of receipt.entities){const saved=canonical.find(r=>r.id===e.id);assert.equal(saved.version,e.version);assert.deepEqual(saved.payload.properties.nodePosition.position,e.position);}
    assert.deepEqual(await read(linkAB.id),linkAB);assert.deepEqual(await read(linkBC.id),linkBC);assert.deepEqual(await read(folderRecord.id),folderRecord);
    const afterCommit=await snapshot();
    assert.ok(physicalMatch(actual[2].card,before[2].card),"neighbor moved in viewer");
    stage="replay";
    assert.deepEqual(await call(ownerClient,"arrange_notes",{...input,preview:false}),{...receipt,replayed:true});
    assert.deepEqual(await snapshot(),afterCommit);
    assert.deepEqual(await cameraRecords(),trace,"receipt replay changed camera");
    await pause(1900);assert.deepEqual(await cameraRecords(),trace,"delayed camera adjustment observed");
    const cameraAfter=await geometry();assert.deepEqual(cameraAfter,manual,"layout changed camera transform");
    const cameraTrace=await cameraRecords();
    stage="reload";
    await navigateStyled(page,page.url());
    for(const title of titles)await expect(title).toBeVisible(opt);
    await expect.poll(async()=>close((await geometry()).z,manual.z,1e-5)&&close((await geometry()).x,manual.x,1e-3)&&close((await geometry()).y,manual.y,1e-3),opt).toBe(true);
    const reloaded=await measure();
    assert.ok(reloaded.every((g,i)=>physicalMatch(g.card,actual[i].card)));
    assert.deepEqual(await snapshot(),afterCommit);
    await page.screenshot({path:join(evidence,"diagnostics","layout-geometry-reload.png")});
    const result={folderId,entities:specs.map(s=>s.id),links:[linkAB.id,linkBC.id],preview,receipt,manual,cameraTrace,
      before,actual,reloaded,expectedPhysical,boundsDelta,boundsExact,serviceExtentIsConservativeAllowance:!boundsExact&&boundsDelta.x>=-2&&boundsDelta.y>=-2&&boundsDelta.right<=2&&boundsDelta.bottom<=2,
      serviceVsActualCaptionUnion:{service:predicted,actual:expectedUnion},fullIssuePass:false};
    await save("canvas-layout-geometry-result",result);
    await writeFile(join(evidence,"diagnostics","canvas-layout-geometry-result.json"),JSON.stringify(result,null,2));
    assert.ok(boundsExact||result.serviceExtentIsConservativeAllowance,"service bounds fail to contain rendered caption union: "+JSON.stringify(boundsDelta));
    console.log("CANVAS_LAYOUT_GEOMETRY_PASS",JSON.stringify({boundsExact,boundsDelta,fullIssuePass:false}));
  }catch(error){
    const failure={stage,error:String(error),measurement};
    await save("canvas-layout-geometry-failure",failure);
    await writeFile(join(evidence,"diagnostics","canvas-layout-geometry-failure.json"),JSON.stringify(failure,null,2));
    try{await page.screenshot({path:join(evidence,"diagnostics","layout-geometry-failure.png")});}catch{}
    throw error;
  }finally{await Promise.allSettled([viewerClient?.close(),ownerClient.close()].filter(Boolean));}
}
