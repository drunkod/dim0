Typewriter packet 04; pinned main e3266f4054f976414bbbbcbf5ba75716fb425767
Issue https://github.com/drunkod/dim0/issues/49; authority #110 https://github.com/drunkod/dim0/issues/110. Existing implementation: https://github.com/drunkod/dim0/blob/e3266f40/webui/src/features/board/harness/node-types/mini-app/view.tsx and https://github.com/drunkod/dim0/blob/e3266f40/webui/src/features/board/harness/export/export-selection-image.ts . Prior evidence: https://github.com/drunkod/dim0/blob/5478860e/docs/migration/wave136/49-closeout-review.md . Port verified Wave137 proof from #261 rehearsal to main; actual canvas right-click at unobstructed candidate points, preserve full selection/dimensions, verify embedded exact caption and measure dark-theme strip ink relative to its background.
This is the complete architect-authored literal change. The isolated workspace contains the exact baseline if replacing. Apply ONLY the following literal patch with apply_patch in current directory. Do not design, independently edit, read external files, build, test, install, use git or spawn agents. Stop on failure; never improvise. Integrator independently verifies bytes, SHA-256, mode and inventory before integration.
Manifest {"task_id": "wave138-04", "base_revision": "e3266f4054f976414bbbbcbf5ba75716fb425767", "files": [{"path": "integrations/patchboard/apps/web/test/helpers/canvas-caption-export-proof.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "912c0cbbc6d8e13a805898f3b9e4e3fe384ad29845455f23829a7016894a6a12", "mode": "0644"}], "deletions": []}
*** Begin Patch
*** Add File: integrations/patchboard/apps/web/test/helpers/canvas-caption-export-proof.mjs
+import assert from "node:assert/strict";
+import {randomUUID} from "node:crypto";
+import {join} from "node:path";
+import {readFile,writeFile} from "node:fs/promises";
+import {expect} from "@playwright/test";
+import {navigateStyled} from "./styled-navigation.mjs";
+import {geometry,cameraEqual} from "./canvas-generation-proof.mjs";
+
+const W=260,H=200,GAP=26,STRIP_H=140,STRIP_Y=H+GAP,PAD=16,SCALE=2;
+const TITLE_A="CAPTION АБВГД / long identifier ALPHA_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789\nВторая строка / second line";
+const TITLE_B="ЗАГОЛОВОК QQQQQQQQ / radically different caption BETA_0123456789\nAnother line / другая строка";
+const BODY="**Статус / STATUS**\nLONG_IDENTIFIER_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
+const SOURCE='function Widget(){const [grown,setGrown]=React.useState(false);return <div><button onClick={()=>setTimeout(()=>setGrown(true),250)}>Grow caption fixture</button><div data-testid="caption-growth-content" style={{height:grown?720:70}}>{grown?"Expanded caption fixture":"Compact caption fixture"}</div></div>}';
+const expectedWidth=(W+PAD*2)*SCALE,expectedHeight=(STRIP_Y+STRIP_H+PAD*2)*SCALE;
+const opt={timeout:30000};
+
+export async function canvasCaptionExportProof({owner,board,origin,authorize,connect,success,save,evidence}){
+  const page=owner.page,host=page.locator("[data-canvas-host]"),url=origin+"/boards/"+board;
+  const client=await connect(await authorize(owner,board,"board:read board:write","Combined caption export fixture"));
+  const call=(name,args)=>client.callTool({name,arguments:{board_id:board,...args}}).then(success);
+  const get=id=>call("get_canvas_entity",{entity_id:id});
+  const card=randomUUID(),strip=randomUUID(),results=[];
+  let stage="create",currentTitle=TITLE_A;
+  const payload=(id,title,body,type,y,h,bg)=>({id,graphUid:board,type:"note",version:1,label:{markdown:title},content:{markdown:body},properties:{nodePosition:{type:"position",position:{x:0,y}},nodeSize:{type:"size",size:{width:W,height:h}},nodeZIndex:{type:"number",number:0}},style:{type,angle:0,groupIds:[],fillStyle:"solid",strokeColor:"#94a3b8",strokeWidth:2,strokeStyle:"solid",backgroundColor:bg,roughness:0,roundness:0,opacity:100,fontFamily:"sans-serif",fontSize:"M",textAlign:"left",textColor:"#172033",textStyle:"normal"}});
+  const cardFixture=payload(card,TITLE_A,SOURCE,"mini-app",0,H,"#ffffff");
+  const stripFixture=payload(strip,"Following status",BODY,"rectangle",STRIP_Y,STRIP_H,"#e2f5e9");
+  const fit=()=>page.getByRole("button",{name:/Fit board|Показать всю доску/});
+  const dimensions=record=>record.payload.properties;
+  const point=(g,x,y)=>({x:g.left+(x-g.x)*g.z,y:g.top+(y-g.y)*g.z});
+  async function setTitle(title){
+    if(title===currentTitle)return;
+    const before=await get(card);
+    await call("patch_canvas_entity",{entity_id:card,expected_version:before.version,request_id:randomUUID(),field_patch:{label_markdown:title}});
+    const after=await get(card);
+    assert.equal(after.version,before.version+1);
+    assert.deepEqual(after.payload,{...before.payload,version:before.version+1,label:{...before.payload.label,markdown:title}});
+    currentTitle=title;
+  }
+  function fitsSelection(g){
+    const a=point(g,-8,-8),b=point(g,W+8,STRIP_Y+STRIP_H+8);
+    return a.x>=g.left&&a.y>=g.safeTop&&b.x<=g.left+g.width&&b.y<=g.safeBottom;
+  }
+  async function fitSelection(){
+    // A deep-link camera effect can overwrite the first Fit board click.
+    // Wait for real geometry, not a timeout or an injected camera.
+    await expect(fit()).toBeVisible(opt);
+    await expect.poll(async()=>{
+      if(fitsSelection(await geometry(page)))return true;
+      await fit().click();
+      return fitsSelection(await geometry(page));
+    },{...opt,intervals:[250,500,1000]}).toBe(true);
+  }
+  async function selectBoth(){
+    await page.keyboard.press("Escape");
+    await fitSelection();
+    const g=await geometry(page),a=point(g,-8,-8),b=point(g,W+8,STRIP_Y+STRIP_H+8);
+    assert.ok(fitsSelection(g),JSON.stringify({g,a,b}));
+    await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:18});await page.mouse.up();
+    // Allow selection chrome to settle before the real contextmenu gesture.
+    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
+    return g;
+  }
+  async function openExportMenu(g,name){
+    const menu=page.getByRole("menuitem",{name,exact:true});
+    const candidates=[point(g,W/2,H+GAP/2),point(g,-12,STRIP_Y+STRIP_H/2),point(g,W/2,STRIP_Y+STRIP_H/2)];
+    const attempts=[];
+    for(const p of candidates){
+      if(p.x<g.left||p.x>g.left+g.width||p.y<g.safeTop||p.y>g.safeBottom)continue;
+      const hit=await page.evaluate(({x,y})=>{
+        const target=document.elementFromPoint(x,y);
+        return {tag:target?.tagName??null,inCanvas:!!target?.closest("[data-canvas-host]"),
+          canvas:target instanceof HTMLCanvasElement,editable:!!target?.closest("input,textarea,[contenteditable=true]")};
+      },p);
+      attempts.push({p,hit});
+      if(!hit.inCanvas||hit.editable)continue;
+      await page.mouse.move(p.x,p.y);
+      await page.mouse.click(p.x,p.y,{button:"right",delay:50});
+      try{await expect(menu).toBeVisible({timeout:3500});return menu;}
+      catch{if(await menu.isVisible())return menu;}
+    }
+    throw Error("Real canvas export menu unavailable: "+JSON.stringify(attempts));
+  }
+  async function downloadPair(tag){
+    stage=tag+" select and PNG";
+    await page.bringToFront();
+    const g=await selectBoth();
+    // Exercise the real production PNG-download fallback. Simulate only
+    // clipboard permission denial; the renderer and Blob are untouched.
+    await page.evaluate(()=>{
+      if(Object.hasOwn(navigator.clipboard,"write"))throw Error("unexpected clipboard override");
+      Object.defineProperty(navigator.clipboard,"write",{configurable:true,value:async()=>{throw new DOMException("Fixture clipboard denial","NotAllowedError")}});
+    });
+    let png;
+    try{
+      const pngMenu=await openExportMenu(g,"Copy selected as PNG");
+      const downloaded=page.waitForEvent("download",opt);await pngMenu.click();
+      const file=await downloaded;
+      assert.equal(file.suggestedFilename(),"selection.png");
+      const bytes=await readFile(await file.path());
+      assert.equal(bytes.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
+      await writeFile(join(evidence,tag+".png"),bytes);
+      png="data:image/png;base64,"+bytes.toString("base64");
+    }finally{await page.evaluate(()=>{delete navigator.clipboard.write})}
+    stage=tag+" SVG";
+    await expect(page.getByRole("menuitem",{name:"Copy selected as PNG",exact:true})).toHaveCount(0,opt);
+    const svgMenu=await openExportMenu(g,"Download as SVG");
+    const downloaded=page.waitForEvent("download",opt);await svgMenu.click();
+    const svg=await readFile(await (await downloaded).path(),"utf8");
+    await writeFile(join(evidence,tag+".svg"),svg);
+    const meta=await page.evaluate(({svg,y,w,h})=>{
+      const doc=new DOMParser().parseFromString(svg,"image/svg+xml");
+      const images=[...doc.querySelectorAll("image")].map(image=>({x:Number(image.getAttribute("x")),y:Number(image.getAttribute("y")),w:Number(image.getAttribute("width")),h:Number(image.getAttribute("height")),title:image.parentElement?.querySelector("title")?.textContent??""}));
+      const caption=doc.querySelector('[data-mini-app-caption="true"]');
+      const captionImage=caption?.querySelector("image");
+      return {parseError:!!doc.querySelector("parsererror"),viewBox:doc.documentElement.getAttribute("viewBox"),titles:[...doc.querySelectorAll("title")].map(el=>el.textContent),text:[...doc.querySelectorAll("text")].map(el=>el.textContent),stripImage:images.find(image=>image.x===13&&image.y===y+13&&image.w===w-26&&image.h===h-26)??null,
+        caption:captionImage?{title:caption.querySelector("title")?.textContent,x:Number(captionImage.getAttribute("x")),y:Number(captionImage.getAttribute("y")),w:Number(captionImage.getAttribute("width")),h:Number(captionImage.getAttribute("height")),embedded:captionImage.getAttribute("href")?.startsWith("data:image/png;base64,")}:null};
+    },{svg,y:STRIP_Y,w:W,h:STRIP_H});
+    assert.equal(meta.parseError,false);
+    assert.equal(meta.viewBox,"0 0 "+(W+2*PAD)+" "+(STRIP_Y+STRIP_H+2*PAD),"both records must be in selection");
+    return {png,svg:"data:image/svg+xml;base64,"+Buffer.from(svg).toString("base64"),meta};
+  }
+  async function observe(title,tag){
+    stage=tag+" load and delayed growth";
+    await setTitle(title);
+    // As in canvas-caption-edit-proof, deep-link the mini-app so its iframe
+    // is interactive for the real growth click. Fit both only after reload.
+    await navigateStyled(page,url+"?center="+card);
+    await expect.poll(async()=>{
+      const g=await geometry(page),p=point(g,W/2,H/2);
+      return Math.abs(p.x-(g.left+g.width/2))<3&&Math.abs(p.y-(g.top+g.height/2))<3;
+    },opt).toBe(true);
+    const titleButton=host.locator("button").filter({hasText:title.split("\n")[0]}).filter({visible:true});
+    await expect(titleButton).toHaveCount(1,opt);await expect(titleButton).toHaveAttribute("title",title,opt);
+    const frame=page.frameLocator('[data-testid="mini-app-iframe"]');
+    const inner=frame.getByTestId("caption-growth-content"),grow=frame.getByRole("button",{name:"Grow caption fixture",exact:true});
+    await expect(inner).toContainText("Compact caption fixture",opt);
+    const iframe=page.getByTestId("mini-app-iframe");
+    const pointerEvents=()=>iframe.evaluate(el=>getComputedStyle(el).pointerEvents);
+    if(await pointerEvents()!=="auto"){
+      const g=await geometry(page),p=point(g,W/2,H/2);
+      await page.mouse.click(p.x,p.y);
+    }
+    await expect.poll(pointerEvents,opt).toBe("auto");
+    const before=await get(card),neighbor=await get(strip),g0=await geometry(page);
+    const beforeHeight=await inner.evaluate(el=>el.getBoundingClientRect().height);
+    await grow.click(opt);
+    await expect(inner).toContainText("Expanded caption fixture",opt);
+    await expect.poll(()=>inner.evaluate(el=>el.getBoundingClientRect().height),opt).toBeGreaterThan(beforeHeight+500);
+    await page.waitForTimeout(1900);
+    const bounds=await titleButton.evaluate(el=>{
+      const host=el.closest("[data-canvas-host]");let card=el.parentElement;while(card&&card.parentElement!==host.children[1])card=card.parentElement;
+      const t=el.getBoundingClientRect(),c=card.getBoundingClientRect();
+      return {title:{left:t.left,top:t.top,right:t.right,bottom:t.bottom},card:{left:c.left,top:c.top,right:c.right,bottom:c.bottom}};
+    });
+    const g=await geometry(page),neighborTop=point(g,0,STRIP_Y).y,t=bounds.title,c=bounds.card;
+    assert.ok(cameraEqual(g0,g),"passive growth moved camera");
+    assert.ok(t.left>=c.left-1&&t.top>=c.top-1&&t.right<=c.right+1&&t.bottom<=c.bottom+1&&t.bottom<neighborTop,JSON.stringify({bounds,neighborTop}));
+    assert.deepEqual(await get(card),before);assert.deepEqual(await get(strip),neighbor);
+    await page.keyboard.press("Escape");
+    await page.screenshot({path:join(evidence,"diagnostics",tag+"-live.png"),animations:"disabled"});
+    // Reload without a center route after observing delayed growth; this
+    // clears the selection and allows a genuine two-record Fit/selection.
+    await navigateStyled(page,url);
+    await expect(titleButton).toHaveAttribute("title",title,opt);
+    assert.deepEqual(await get(card),before);assert.deepEqual(await get(strip),neighbor);
+    const exported=await downloadPair(tag);
+    assert.deepEqual(await get(card),before);assert.deepEqual(await get(strip),neighbor);
+    return {...exported,bounds,neighborTop,camera:g,card:dimensions(before),strip:dimensions(neighbor)};
+  }
+  const compare=async(a,b,format)=>page.evaluate(async({a,b,width,height,pad,w,h,stripY,stripH,scale,format})=>{
+    async function pixels(src){
+      const image=new Image();image.src=src;await image.decode();
+      if(format==="png"&&(image.naturalWidth!==width||image.naturalHeight!==height))throw Error("PNG did not export exactly both records: "+image.naturalWidth+"x"+image.naturalHeight);
+      const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
+      const ctx=canvas.getContext("2d");ctx.drawImage(image,0,0,width,height);
+      return ctx.getImageData(0,0,width,height).data;
+    }
+    const p=await pixels(a),q=await pixels(b);
+    // Sample the flat interior fill outside the 13px text inset, rather
+    // than assuming the light-theme stored foreground is used in dark mode.
+    const sample=((pad+stripY+stripH-6)*scale*width+(pad+w-6)*scale)*4;
+    const stripBackground=Array.from(p.slice(sample,sample+4));
+    if(stripBackground[3]<250)throw Error("Status strip background missing");
+    let header=0,cardOther=0,gap=0,strip=0,outside=0,stripInk=0,minInkX=Infinity,maxInkX=-1;
+    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
+      const i=(y*width+x)*4,wx=x/scale-pad,wy=y/scale-pad;
+      const inX=wx>=0&&wx<w,inStrip=inX&&wy>=stripY&&wy<stripY+stripH;
+      if(inStrip&&wx>3&&wx<w-3&&wy>stripY+3&&wy<stripY+stripH-3&&p[i+3]>100&&Math.max(...[0,1,2].map(k=>Math.abs(p[i+k]-stripBackground[k])))>48){stripInk++;minInkX=Math.min(minInkX,wx);maxInkX=Math.max(maxInkX,wx);}
+      if(Math.max(...[0,1,2,3].map(k=>Math.abs(p[i+k]-q[i+k])))<=12)continue;
+      if(wx>=80&&wx<w-16&&wy>=8&&wy<32)header++;
+      else if(inX&&wy>=0&&wy<h)cardOther++;
+      else if(inX&&wy>=h&&wy<stripY)gap++;
+      else if(inStrip)strip++;
+      else outside++;
+    }
+    return {format,width,height,header,cardOther,gap,strip,outside,stripInk,minInkX:Number.isFinite(minInkX)?minInkX:null,maxInkX,visibleCaptionChange:header>0,stripInset:stripInk>0&&minInkX>=12&&maxInkX<=w-12};
+  },{a,b,width:expectedWidth,height:expectedHeight,pad:PAD,w:W,h:H,stripY:STRIP_Y,stripH:STRIP_H,scale:SCALE,format});
+  try{
+    await call("create_canvas_entity",{kind:"node",payload:cardFixture});
+    await call("create_canvas_entity",{kind:"node",payload:stripFixture});
+    const initialStrip=await get(strip),initialCard=await get(card);
+    for(const [width,height,mode] of [[1192,756,"light"],[430,840,"dark"]]){
+      await page.setViewportSize({width,height});await page.emulateMedia({colorScheme:mode});
+      await navigateStyled(page,url);await page.evaluate(mode=>localStorage.setItem("topix-ui-theme",JSON.stringify({themeId:"noir",mode})),mode);
+      const a=await observe(TITLE_A,"caption-export-"+width+"-a"),b=await observe(TITLE_B,"caption-export-"+width+"-b");
+      await expect(page.locator("html")).toHaveAttribute("data-mode",mode,opt);
+      assert.deepEqual(a.card,b.card);assert.deepEqual(a.strip,b.strip);
+      for(const [observed,title] of [[a,TITLE_A],[b,TITLE_B]]){
+        assert.deepEqual(observed.meta.caption,{title,x:80,y:8,w:W-96,h:24,embedded:true});
+      }
+      stage="compare "+width;
+      const png=await compare(a.png,b.png,"png"),svg=await compare(a.svg,b.svg,"svg");
+      const result={width,height,mode,live:{a:{bounds:a.bounds,neighborTop:a.neighborTop,camera:a.camera},b:{bounds:b.bounds,neighborTop:b.neighborTop,camera:b.camera}},png,svg,svgMeta:{a:a.meta,b:b.meta}};
+      results.push(result);await save("wave137-caption-export-result",{completed:false,results});
+      assert.deepEqual(await get(strip),initialStrip);assert.deepEqual(dimensions(await get(card)),dimensions(initialCard));
+      console.log("WAVE137_CAPTION_EXPORT_OBSERVED",JSON.stringify({width,mode,png,svg}));
+    }
+    const pass=results.every(r=>[r.png,r.svg].every(m=>m.visibleCaptionChange&&m.cardOther===0&&m.gap===0&&m.strip===0&&m.outside===0&&m.stripInset)&&r.svgMeta.a.stripImage&&r.svgMeta.b.stripImage);
+    await save("wave137-caption-export-result",{completed:true,passed:!!pass,results});
+    assert.ok(pass,"Combined export caption/inset regression; inspect wave137-caption-export-result.json and actual PNG/SVG files. No design approval implied.");
+    console.log("WAVE137_CAPTION_EXPORT_PASS");
+  }catch(error){await save("wave137-caption-export-failure",{stage,error:String(error),results});await page.screenshot({path:join(evidence,"diagnostics","caption-export-failure.png"),animations:"disabled"}).catch(()=>{});throw error}
+  finally{await client.close()}
+}
*** End Patch
