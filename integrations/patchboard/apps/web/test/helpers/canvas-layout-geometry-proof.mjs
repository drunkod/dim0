import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const close=(a,b,tolerance=2)=>Math.abs(a-b)<=tolerance;

/** Prove layout against live canonical reads and browser-rendered card geometry. */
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
  const folderSpec={title:"Measured folder caption",id:randomUUID(),position:{x:100,y:400},size:{width:150,height:150},angle:0};
  const folderTemplate=structuredClone(templates.folder);
  folderSpec.payload={...folderTemplate,id:folderSpec.id,graphUid:board,version:1,parentId:folderId,
    label:{markdown:folderSpec.title},content:{markdown:"Folder geometry"},properties:{...folderTemplate.properties,
      nodePosition:{type:"position",position:folderSpec.position},nodeSize:{type:"size",size:folderSpec.size}}};
  const created=[];
  let stage="fixture-create",measurement=null,viewerClient;
  try{
    const folderRecord=await folder();
    for(const spec of specs){
      const result=await call(ownerClient,"create_canvas_entity",{kind:"node",payload:spec.payload});
      assert.equal(result.id,spec.id);created.push(result);
    }
    const folderCard=await call(ownerClient,"create_canvas_entity",{kind:"node",payload:folderSpec.payload});
    assert.equal(folderCard.id,folderSpec.id);created.push(folderCard);
    const linkAB=await call(ownerClient,"link_notes",{id:randomUUID(),source_id:specs[0].id,target_id:specs[1].id});
    const linkBC=await call(ownerClient,"link_notes",{id:randomUUID(),source_id:specs[1].id,target_id:specs[2].id});

    const invitation=await api(owner.page,"invite",{board_id:board,role:"viewer"});
    assert.equal(invitation.status,201);
    const members=await api(viewer.page,"join",{board_id:board,token:new URL(invitation.body.invite_url).searchParams.get("invite")});
    assert.equal(members.status,200);
    viewerClient=await connect(await authorize(viewer,board,"board:read","Shared layout geometry viewer"));
    const read=async id=>call(viewerClient,"get_canvas_entity",{entity_id:id});
    const allIds=[folderRecord.id,...specs.map(s=>s.id),folderSpec.id,linkAB.id,linkBC.id];
    const snapshot=()=>Promise.all(allIds.map(read));

    stage="browser-open";
    await page.setViewportSize({width:1440,height:900});
    await navigateStyled(page,url+"?root_id="+folderId);
    const host=page.locator("[data-canvas-host]");
    const titles=[...specs.map(s=>host.getByTitle(s.title,{exact:true})),host.getByTitle(folderSpec.title,{exact:true})];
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
    const measure=async()=>Promise.all([...specs,folderSpec].map(async spec=>{
      const title=host.getByTitle(spec.title,{exact:true});
      return title.evaluate((el,{id,title:expectedTitle})=>{
        const host=el.closest("[data-canvas-host]"),overlay=host.children[1];let card=el;
        while(card&&card.parentElement!==overlay)card=card.parentElement;
        if(!card)throw new Error("title is not under the canvas overlay: "+expectedTitle);
        const h=host.getBoundingClientRect(),m=new DOMMatrix(getComputedStyle(overlay).transform);
        const world=r=>({x:(r.left-h.left-m.e)/m.a,y:(r.top-h.top-m.f)/m.d,w:r.width/m.a,h:r.height/m.d});
        const cr=world(card.getBoundingClientRect()),rawCaption=world(el.getBoundingClientRect());
        // CSS clips overflowing caption text. DOMRect of the inner button can
        // include invisible lines; intersect with each clipping ancestor's
        // world AABB, which conservatively encloses the actual rotated clip.
        let caption={...rawCaption};
        const clips=[];
        for(let ancestor=el.parentElement;ancestor&&ancestor!==overlay;ancestor=ancestor.parentElement){
          const style=getComputedStyle(ancestor);
          if(!["hidden","clip"].includes(style.overflowX)&&!["hidden","clip"].includes(style.overflowY))continue;
          const clip=world(ancestor.getBoundingClientRect());clips.push(clip);
          const x=["hidden","clip"].includes(style.overflowX)?Math.max(caption.x,clip.x):caption.x;
          const right=["hidden","clip"].includes(style.overflowX)?Math.min(caption.x+caption.w,clip.x+clip.w):caption.x+caption.w;
          const y=["hidden","clip"].includes(style.overflowY)?Math.max(caption.y,clip.y):caption.y;
          const bottom=["hidden","clip"].includes(style.overflowY)?Math.min(caption.y+caption.h,clip.y+clip.h):caption.y+caption.h;
          caption={x,y,w:Math.max(0,right-x),h:Math.max(0,bottom-y)};
        }
        if(!clips.length||caption.w<=0||caption.h<=0)throw new Error("Missing visible caption clip: "+expectedTitle);
        return {id,title:expectedTitle,card:cr,caption,rawCaption,clips,rotation:getComputedStyle(card).transform};
      },{id:spec.id,title:spec.title});
    }));
    const before=await measure();measurement=before;
    await page.screenshot({path:join(evidence,"diagnostics","layout-geometry-before.png")});

    const beforeGroup=await snapshot(),groupId=randomUUID();
    const groupTargets=beforeGroup.filter(row=>specs.slice(0,2).some(spec=>spec.id===row.id));
    const groupCmd={entities:groupTargets.map(row=>({entity_id:row.id,expected_version:row.version})),mode:"group",group_id:groupId,request_id:randomUUID()};
    const groupReceipt=await call(ownerClient,"group_canvas_entities",groupCmd);
    assert.deepEqual(await call(ownerClient,"group_canvas_entities",groupCmd),{...groupReceipt,replayed:true});
    const allBefore=await snapshot();
    for(const row of allBefore){
      const old=beforeGroup.find(other=>other.id===row.id);
      if(groupTargets.some(target=>target.id===row.id))assert.deepEqual(row.payload,{...old.payload,version:old.version+1,style:{...old.payload.style,groupIds:[groupId]}});
      else assert.deepEqual(row,old);
    }
    await pause(450);assert.deepEqual(await geometry(),manual);
    const initial=await Promise.all([...specs,folderSpec].map(s=>read(s.id)));
    const input={entities:initial.slice(0,2).concat(initial[3]).map(e=>({entity_id:e.id,expected_version:e.version})),direction:"LR",request_id:randomUUID()};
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
    const selectedSpecs=[...specs.slice(0,2),folderSpec];
    const expectedPhysical=selectedSpecs.map(spec=>physical(spec,receipt.entities.find(e=>e.id===spec.id).position));
    await expect.poll(async()=>{
      const current=await measure();measurement={actual:current,expectedPhysical};
      return selectedSpecs.every((spec,i)=>physicalMatch(current.find(g=>g.id===spec.id).card,expectedPhysical[i]));
    },opt).toBe(true);
    const actual=await measure();measurement={actual,expectedPhysical};
    await page.screenshot({path:join(evidence,"diagnostics","layout-geometry-after.png")});
    const unionOf=rs=>{
      const x=Math.min(...rs.map(r=>r.x)),y=Math.min(...rs.map(r=>r.y));
      return {x,y,w:Math.max(...rs.map(r=>r.x+r.w))-x,h:Math.max(...rs.map(r=>r.y+r.h))-y};
    };
    const selectedActual=selectedSpecs.map(spec=>actual.find(g=>g.id===spec.id));
    const actualSelected=selectedActual.map(g=>unionOf([g.card,g.caption]));
    const expectedUnion={x:Math.min(...actualSelected.map(r=>r.x)),y:Math.min(...actualSelected.map(r=>r.y)),
      right:Math.max(...actualSelected.map(r=>r.x+r.w)),bottom:Math.max(...actualSelected.map(r=>r.y+r.h))};
    const predicted=preview.bounds;
    const boundsDelta={x:expectedUnion.x-predicted.x,y:expectedUnion.y-predicted.y,
      right:expectedUnion.right-(predicted.x+predicted.w),bottom:expectedUnion.bottom-(predicted.y+predicted.h)};
    const boundsExact=Object.values(boundsDelta).every(value=>close(value,0));
    for(let i=0;i<actualSelected.length;i++)for(let j=i+1;j<actualSelected.length;j++){
      const a=actualSelected[i],b=actualSelected[j];
      assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y,"selected rendered cards overlap");
    }
    const perCardDeltas=selectedActual.map((g,i)=>{
      const actualRect=unionOf([g.card,g.caption]),expected=receipt.entities.find(e=>e.id===g.id).bounds;
      return {id:g.id,title:g.title,x:actualRect.x-expected.x,y:actualRect.y-expected.y,
        right:actualRect.x+actualRect.w-(expected.x+expected.w),bottom:actualRect.y+actualRect.h-(expected.y+expected.h)};
    });
    measurement={actual,expectedPhysical,boundsDelta,perCardDeltas,boundsExact};
    const canonical=await Promise.all([...specs,folderSpec].map(s=>read(s.id)));
    const result={folderId,entities:[...specs.map(s=>s.id),folderSpec.id],links:[linkAB.id,linkBC.id],preview,receipt,manual,cameraTrace:await cameraRecords(),
      before,actual,expectedPhysical,boundsDelta,perCardDeltas,boundsExact,roundingTolerance:2,rectangleDomMeasurementUnavailable:true,
      serviceVsActualCaptionUnion:{service:predicted,actual:expectedUnion},fullIssuePass:false};
    await save("canvas-layout-geometry-result",result);
    await writeFile(join(evidence,"diagnostics","canvas-layout-geometry-result.json"),JSON.stringify(result,null,2));
    for(let i=0;i<selectedSpecs.length;i++){
      const g=selectedActual[i],delta=perCardDeltas[i];
      assert.ok(Object.values(delta).filter(v=>typeof v==="number").every(value=>close(value,0)),"rendered card+caption differs from service projection: "+JSON.stringify(delta));
      assert.ok(g.caption.x>=g.card.x-2&&g.caption.y>=g.card.y-2&&g.caption.x+g.caption.w<=g.card.x+g.card.w+2&&g.caption.y+g.caption.h<=g.card.y+g.card.h+2,
        "caption escapes physical card: "+JSON.stringify(g));
    }
    assert.ok(boundsExact,"service projected bounds differ from rendered card+caption union: "+JSON.stringify(boundsDelta));
    assert.deepEqual(canonical[2],initial[2],"unselected neighbor changed");
    for(const e of receipt.entities){const saved=canonical.find(r=>r.id===e.id);assert.equal(saved.version,e.version);assert.deepEqual(saved.payload.properties.nodePosition.position,e.position);}
    assert.deepEqual(await read(linkAB.id),linkAB);assert.deepEqual(await read(linkBC.id),linkBC);assert.deepEqual(await read(folderRecord.id),folderRecord);
    const afterCommit=await snapshot();
    assert.ok(physicalMatch(actual.find(g=>g.id===specs[2].id).card,before.find(g=>g.id===specs[2].id).card),"neighbor moved in viewer");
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
    result.reloaded=reloaded;result.cameraTrace=cameraTrace;result.cameraPreserved=true;
    await save("canvas-layout-geometry-result",result);
    await writeFile(join(evidence,"diagnostics","canvas-layout-geometry-result.json"),JSON.stringify(result,null,2));
    stage="grouped subset ungroup and reload";
    const grouped=await Promise.all(groupTargets.map(row=>read(row.id)));
    assert.deepEqual(grouped.map(row=>row.payload.style.groupIds),[[groupId],[groupId]]);
    const ungroupCmd={entities:grouped.map(row=>({entity_id:row.id,expected_version:row.version})),mode:"ungroup",group_id:groupId,request_id:randomUUID()};
    const ungroupReceipt=await call(ownerClient,"group_canvas_entities",ungroupCmd);
    assert.deepEqual(await call(ownerClient,"group_canvas_entities",ungroupCmd),{...ungroupReceipt,replayed:true});
    const ungrouped=await snapshot();
    for(const row of ungrouped){
      const old=afterCommit.find(other=>other.id===row.id);
      if(grouped.some(target=>target.id===row.id)){
        assert.equal(row.version,old.version+1);
        assert.deepEqual(row.payload,{...old.payload,version:row.version,style:{...old.payload.style,groupIds:[]}});
      }else assert.deepEqual(row,old);
    }
    await pause(1900);assert.deepEqual(await geometry(),manual);
    const ungroupedGeometry=await measure();assert.ok(ungroupedGeometry.every((row,i)=>physicalMatch(row.card,reloaded[i].card)));
    await navigateStyled(page,page.url());for(const title of titles)await expect(title).toBeVisible(opt);
    await expect.poll(async()=>close((await geometry()).z,manual.z,1e-5)&&close((await geometry()).x,manual.x,1e-3)&&close((await geometry()).y,manual.y,1e-3),opt).toBe(true);
    const finalGeometry=await measure();assert.ok(finalGeometry.every((row,i)=>physicalMatch(row.card,ungroupedGeometry[i].card)));
    assert.deepEqual(await snapshot(),ungrouped);
    await page.screenshot({path:join(evidence,"diagnostics","group-layout-ungroup-reload.png")});
    await save("canvas-group-layout-lifecycle-result",{folderId,groupId,selected:groupTargets.map(row=>row.id),groupReceipt,receipt,ungroupReceipt,
      previewNoWrites:true,exactReplays:true,unrelatedNeighborAndLinksUnchanged:true,groupMembershipRemoved:true,viewerCameraPreserved:true,committedGeometryReloaded:true,independentMcp:true});
    console.log("CANVAS_GROUP_LAYOUT_LIFECYCLE_PASS");
    stage="rectangle raster and post-layout mini-app growth";
    const growthFolder=randomUUID(),rectId=randomUUID(),miniId=randomUUID(),miniTitle="Measured growing mini-app";
    const growthParent=await call(ownerClient,"create_folder",{id:growthFolder,title:"Rectangle and growing runtime fixture",x:1600,y:0});
    const newBase=(id,title,body,type,x,y,w,h)=>({id,type:"note",version:1,graphUid:board,parentId:growthFolder,
      label:{markdown:title},content:{markdown:body},properties:{nodePosition:{type:"position",position:{x,y}},
      nodeSize:{type:"size",size:{width:w,height:h}},nodeZIndex:{type:"number",number:0}},
      style:{type,angle:0,groupIds:[],fillStyle:"solid",strokeColor:"#00000000",strokeWidth:0,strokeStyle:"solid",
        backgroundColor:type==="rectangle"?"#ed287b":"#ffffff",roughness:0,roundness:0,opacity:100,
        fontFamily:"sans-serif",fontSize:"M",textAlign:"left",textColor:"#172033",textStyle:"normal"}});
    const rectPayload=newBase(rectId,"Raster geometry rectangle","","rectangle",-120,0,320,180);
    const miniSource='function Widget(){const [grown,setGrown]=React.useState(false);return <div><button onClick={()=>setGrown(true)}>Grow fixture content</button><div data-testid="growth-content" style={{height:grown?720:70,background:"#ddd"}}>{grown?"Expanded fixture":"Compact fixture"}</div></div>}';
    const miniPayload=newBase(miniId,miniTitle,miniSource,"mini-app",40,30,320,240);
    const rectInitial=await call(ownerClient,"create_canvas_entity",{kind:"node",payload:rectPayload});
    const miniInitial=await call(ownerClient,"create_canvas_entity",{kind:"node",payload:miniPayload});
    const growthLink=await call(ownerClient,"link_notes",{id:randomUUID(),source_id:rectId,target_id:miniId});
    const growthUrl=url+"?root_id="+growthFolder;
    await navigateStyled(page,growthUrl);
    const miniTitleIn=p=>p.locator("[data-canvas-host]").getByTitle(miniTitle,{exact:true});
    const frameIn=p=>p.frameLocator('[data-testid="mini-app-iframe"]');
    await expect(miniTitleIn(page)).toBeVisible(opt);
    await expect(page.getByRole("button",{name:"Reset zoom to 100%"})).toBeVisible(opt);
    await page.getByRole("button",{name:"Reset zoom to 100%"}).click();
    await expect.poll(async()=>(await geometry()).z,opt).toBe(1);
    await pause(450);
    // The layout preserves the selection centroid, so use its read-only
    // preview to position the Viewer camera BEFORE the observed interval.
    // The actual preview below still proves no camera change; do not pan
    // or fit between that preview, commit, growth, replay and measurement.
    const setupSnapshot=await Promise.all([growthFolder,rectId,miniId,growthLink.id].map(read));
    const setupInput={entities:[rectInitial,miniInitial].map(row=>({entity_id:row.id,expected_version:row.version})),
      direction:"LR",request_id:randomUUID()};
    const setupBefore=await geometry();
    const planned=await call(ownerClient,"arrange_notes",{...setupInput,preview:true});
    assert.equal(planned.preview,true);assert.deepEqual(await Promise.all([growthFolder,rectId,miniId,growthLink.id].map(read)),setupSnapshot);
    assert.deepEqual(await geometry(),setupBefore);
    const targetX=planned.bounds.x+planned.bounds.w/2-setupBefore.host.width/2;
    const targetY=planned.bounds.y+planned.bounds.h/2-setupBefore.host.height/2;
    const dx=setupBefore.x-targetX,dy=setupBefore.y-targetY;
    const steps=Math.max(1,Math.ceil(Math.abs(dx)/(setupBefore.host.width-200)),Math.ceil(Math.abs(dy)/(setupBefore.host.height-180)));
    await page.keyboard.press("h");
    for(let i=0;i<steps;i++){
      const dX=dx/steps,dY=dy/steps,box=setupBefore.host;
      const x=box.left+box.width/2-dX/2,y=box.top+box.height/2-dY/2;
      await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dX,y+dY,{steps:10});await page.mouse.up();
    }
    await pause(400);
    const growthCamera=await geometry();
    assert.ok(planned.bounds.x-growthCamera.x>12&&planned.bounds.y-growthCamera.y>12&&
      planned.bounds.x+planned.bounds.w-growthCamera.x<growthCamera.host.width-12&&
      planned.bounds.y+planned.bounds.h-growthCamera.y<growthCamera.host.height-12,
      "planned layout must fit in the independently positioned camera before observing it");
    await page.evaluate(()=>{
      const overlay=document.querySelector("[data-canvas-host]").children[1];
      window.__growthCameraTrace=[overlay.style.transform];
      window.__growthCameraObserver=new MutationObserver(records=>{
        for(const entry of records){const style=document.createElement("div").style;style.cssText=entry.oldValue??"";
          if(window.__growthCameraTrace.at(-1)!==style.transform)window.__growthCameraTrace.push(style.transform);}
        if(window.__growthCameraTrace.at(-1)!==overlay.style.transform)window.__growthCameraTrace.push(overlay.style.transform);
      });
      window.__growthCameraObserver.observe(overlay,{attributes:true,attributeFilter:["style"],attributeOldValue:true});
    });
    const traceGrowth=()=>page.evaluate(()=>window.__growthCameraTrace.slice());
    const growthTraceBefore=await traceGrowth();
    const growthSnapshot=()=>Promise.all([growthFolder,rectId,miniId,growthLink.id].map(read));
    const growthBefore=await growthSnapshot();
    const growthInput=setupInput;
    const growthPreview=await call(ownerClient,"arrange_notes",{...growthInput,preview:true});
    assert.equal(growthPreview.preview,true);assert.deepEqual(growthPreview.bounds,planned.bounds);assert.deepEqual(await growthSnapshot(),growthBefore);
    assert.deepEqual(await traceGrowth(),growthTraceBefore);
    const growthReceipt=await call(ownerClient,"arrange_notes",{...growthInput,preview:false});
    assert.equal(growthReceipt.preview,false);assert.deepEqual(growthReceipt.bounds,growthPreview.bounds);
    const miniExpected=growthReceipt.entities.find(row=>row.id===miniId).bounds;
    const rectExpected=growthReceipt.entities.find(row=>row.id===rectId).bounds;
    const measureMini=p=>miniTitleIn(p).evaluate(el=>{
      const host=el.closest("[data-canvas-host]"),overlay=host.children[1],h=host.getBoundingClientRect();
      let card=el;while(card&&card.parentElement!==overlay)card=card.parentElement;
      if(!card)throw new Error("Missing mini-app overlay card");
      const m=new DOMMatrix(getComputedStyle(overlay).transform);
      const world=r=>({x:(r.left-h.left-m.e)/m.a,y:(r.top-h.top-m.f)/m.d,w:r.width/m.a,h:r.height/m.d});
      return {card:world(card.getBoundingClientRect()),caption:world(el.getBoundingClientRect())};
    });
    const contained=({card,caption})=>caption.x>=card.x-2&&caption.y>=card.y-2&&caption.x+caption.w<=card.x+card.w+2&&caption.y+caption.h<=card.y+card.h+2;
    await expect.poll(async()=>physicalMatch((await measureMini(page)).card,miniExpected),opt).toBe(true);
    // Measure the actual painted rectangle, not its stored coordinates.
    // The unique opaque fill gives an independent CSS-pixel raster extent.
    const measureRectangle=async()=>{
      const camera=await geometry();
      const png=await page.screenshot({scale:"css"});
      const pixels=await page.evaluate(async base64=>{
        const img=new Image();img.src="data:image/png;base64,"+base64;await img.decode();
        const c=document.createElement("canvas");c.width=img.naturalWidth;c.height=img.naturalHeight;
        const ctx=c.getContext("2d");ctx.drawImage(img,0,0);const {data}=ctx.getImageData(0,0,c.width,c.height);
        // The minimap paints the same note color. Measure the largest
        // connected painted region, not a union of unrelated pixel islands.
        const width=c.width,height=c.height,n=width*height,mask=new Uint8Array(n),queue=new Int32Array(n);
        for(let p=0;p<n;p++){
          const i=p*4;
          // The renderer adds visible tonal grain. A real 320x180 screenshot
          // had 70.79% coverage at tolerance 8 and 99.61% at tolerance 12.
          // Preserve the connected-component, area and 2-unit bounds checks.
          if(data[i+3]>=240&&Math.abs(data[i]-237)<=12&&Math.abs(data[i+1]-40)<=12&&Math.abs(data[i+2]-123)<=12)mask[p]=1;
        }
        let best={x0:width,y0:height,x1:-1,y1:-1,count:0};
        for(let p=0;p<n;p++){
          if(!mask[p])continue;
          let head=0,tail=1,x0=width,y0=height,x1=-1,y1=-1;
          mask[p]=0;queue[0]=p;
          const visit=q=>{if(mask[q]){mask[q]=0;queue[tail++]=q}};
          while(head<tail){
            const q=queue[head++],x=q%width,y=Math.floor(q/width);
            x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
            if(x>0)visit(q-1);if(x+1<width)visit(q+1);
            if(y>0)visit(q-width);if(y+1<height)visit(q+width);
          }
          if(tail>best.count)best={x0,y0,x1,y1,count:tail};
        }
        return best;
      },png.toString("base64"));
      if(pixels.count<100)return null;
      const {x0,y0,x1,y1,count}=pixels;
      assert.ok(x0>camera.host.left&&y0>camera.host.top&&x1<camera.host.left+camera.host.width-1&&y1<camera.host.top+camera.host.height-1,"raster note must be entirely visible: "+JSON.stringify({pixels,camera,rectExpected}));
      return {x:camera.x+(x0-camera.host.left)/camera.z,y:camera.y+(y0-camera.host.top)/camera.z,
        w:(x1-x0+1)/camera.z,h:(y1-y0+1)/camera.z,count};
    };
    await expect.poll(async()=>{const raster=await measureRectangle();measurement={raster,rectExpected,miniExpected,camera:await geometry()};return !!raster&&physicalMatch(raster,rectExpected)},opt).toBe(true);
    const rectangleBeforeGrowth=await measureRectangle();
    const miniBeforeGrowth=await measureMini(page);
    assert.ok(contained(miniBeforeGrowth));
    assert.ok(rectangleBeforeGrowth.count>rectExpected.w*rectExpected.h*0.9,"raster sample is not a filled rectangle");
    const measuredUnion=unionOf([rectangleBeforeGrowth,miniBeforeGrowth.card,miniBeforeGrowth.caption]);
    assert.ok(physicalMatch(measuredUnion,growthPreview.bounds),"preview bounds differ from actual raster and DOM union");
    const committedGrowth=await growthSnapshot();
    assert.deepEqual(committedGrowth[0],growthParent);assert.deepEqual(committedGrowth[3],growthLink);
    assert.deepEqual(committedGrowth[1].payload.properties.nodeSize,rectPayload.properties.nodeSize);
    assert.deepEqual(committedGrowth[2].payload.properties.nodeSize,miniPayload.properties.nodeSize);
    await expect(frameIn(page).getByText("Compact fixture",{exact:true})).toBeVisible(opt);
    // Exercise content growth on the authorized writer, not a read-only client.
    // The Viewer keeps its independently observed camera and geometry.
    await owner.page.setViewportSize({width:1440,height:900});
    await navigateStyled(owner.page,growthUrl+"&center="+miniId);
    const ownerFrame=frameIn(owner.page),grow=ownerFrame.getByRole("button",{name:"Grow fixture content",exact:true});
    const compact=ownerFrame.getByTestId("growth-content");
    await expect(compact).toContainText("Compact fixture",opt);
    const inside=()=>compact.evaluate(el=>({height:el.getBoundingClientRect().height,scrollHeight:document.documentElement.scrollHeight,viewport:window.innerHeight}));
    const innerBefore=await inside(),ownerCardBefore=await measureMini(owner.page);
    await expect(grow).toBeVisible(opt);const growBox=await grow.boundingBox();assert.ok(growBox);
    await owner.page.mouse.click(growBox.x+growBox.width/2,growBox.y+growBox.height/2);
    await expect(compact).toContainText("Expanded fixture",opt);
    const innerAfter=await inside();assert.ok(innerAfter.height>innerBefore.height+500);
    assert.ok(innerAfter.scrollHeight>innerAfter.viewport,"expanded content must scroll inside the iframe");
    await pause(1900);
    const ownerCardAfter=await measureMini(owner.page),miniAfterGrowth=await measureMini(page),rectangleAfterGrowth=await measureRectangle();
    assert.ok(physicalMatch(ownerCardAfter.card,ownerCardBefore.card));
    assert.ok(physicalMatch(miniAfterGrowth.card,miniBeforeGrowth.card)&&contained(miniAfterGrowth)&&contained(ownerCardAfter));
    assert.ok(physicalMatch(rectangleAfterGrowth,rectangleBeforeGrowth));
    assert.deepEqual(await growthSnapshot(),committedGrowth,"widget content growth changed shared canonical geometry or state");
    assert.deepEqual(await call(ownerClient,"arrange_notes",{...growthInput,preview:false}),{...growthReceipt,replayed:true});
    assert.deepEqual(await growthSnapshot(),committedGrowth);
    assert.deepEqual(await traceGrowth(),growthTraceBefore,"viewer camera moved during layout, growth or replay");
    assert.deepEqual(await geometry(),growthCamera);
    const growthResult={folderId:growthFolder,rectId,miniId,preview:growthPreview,receipt:growthReceipt,
      rectangleBeforeGrowth,rectangleAfterGrowth,miniBeforeGrowth,miniAfterGrowth,ownerCardBefore,ownerCardAfter,
      innerBefore,innerAfter,measuredUnion,rectangleRasterMeasured:true,miniAppContentActuallyGrew:true,authoredDimensionsUnchanged:true,
      independentViewerCameraUnchanged:true,canonicalReplay:true,fullIssuePass:false};
    await page.screenshot({path:join(evidence,"diagnostics","layout-raster-and-growth-viewer.png")});
    await owner.page.screenshot({path:join(evidence,"diagnostics","layout-raster-and-growth-owner.png")});
    await save("canvas-layout-raster-growth-result",growthResult);
    await writeFile(join(evidence,"diagnostics","canvas-layout-raster-growth-result.json"),JSON.stringify(growthResult,null,2));
    console.log("CANVAS_LAYOUT_RASTER_GROWTH_PASS",JSON.stringify({rectangle:rectangleAfterGrowth,innerBefore,innerAfter,viewerCameraPreserved:true}));
    console.log("CANVAS_LAYOUT_GEOMETRY_PASS",JSON.stringify({boundsExact,boundsDelta,fullIssuePass:false}));
  }catch(error){
    const failure={stage,error:String(error),measurement};
    await save("canvas-layout-geometry-failure",failure);
    await writeFile(join(evidence,"diagnostics","canvas-layout-geometry-failure.json"),JSON.stringify(failure,null,2));
    try{await page.screenshot({path:join(evidence,"diagnostics","layout-geometry-failure.png")});}catch{}
    throw error;
  }finally{await Promise.allSettled([viewerClient?.close(),ownerClient.close()].filter(Boolean));}
}
