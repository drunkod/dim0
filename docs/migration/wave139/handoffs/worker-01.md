TYPEWRITER ONLY; exact architect-authored packet 01; pinned main e3266f4054f976414bbbbcbf5ba75716fb425767.
References https://github.com/drunkod/dim0/issues/110#issuecomment-7454387166 ; https://github.com/drunkod/dim0/issues/112#issuecomment-7454386502 ; https://github.com/drunkod/dim0/blob/e3266f40/integrations/patchboard/apps/web/test/helpers/image-asset-proof.mjs ; https://github.com/drunkod/dim0/blob/e3266f40/integrations/patchboard/apps/server/test/wave109-asset-profile-ingress.test.mjs ; https://github.com/drunkod/dim0/blob/e3266f40/docs/migration/wave120/acceptance.md .
Wait for the actual enabled Note control and scope the drop to the harness. In authority mode hold real initial snapshot reads and prove the early drop is rejected, with no asset POST or canonical image. Release them; perform one ready drop, match upload/create acknowledgements and exact MCP readback. Preserve all prior image, viewer, replay, Sheet, revocation and profile assertions.
Apply ONLY this literal patch using apply_patch. Do not design, independently edit, read external files, use git, test, build, install or spawn agents. Stop on failure; never improvise. Integrator independently verifies baseline, output bytes, SHA-256, mode, inventory and actual runtime.
Manifest {"task_id": "wave139-01", "base_revision": "e3266f4054f976414bbbbcbf5ba75716fb425767", "files": [{"path": "integrations/patchboard/apps/web/test/helpers/image-asset-proof.mjs", "operation": "replace", "baseline_sha256": "cf3ffd4eee5d428baabae8163c8c48645b3d3544afd98db63180b52602645276", "expected_sha256": "1dbc0ba3d889a06d879bf09a33f643c4c5c5f9dbcceccbd8d6b8be325e4a6b04", "mode": "0644"}], "deletions": []}
*** Begin Patch
*** Update File: integrations/patchboard/apps/web/test/helpers/image-asset-proof.mjs
@@
     const dt=new DataTransfer();dt.items.add(new File([blob],"fixture.png",{type:"image/png"}));return dt;
   });
   const imageRecords=async()=> (await call("list_canvas_entities",{limit:500})).entities.filter(e=>e.payload?.properties?.imageUrl?.image?.url?.includes("/patchboard-private/api/assets?"));
-  await navigateStyled(page,url);
-  const canvas=page.locator("canvas").first();
-  await expect(canvas).toBeVisible(opt);
-  const dt=await transfer(page),rect=await canvas.boundingBox();
-  await canvas.dispatchEvent("dragover",{dataTransfer:dt,clientX:rect.x+rect.width/2,clientY:rect.y+rect.height/2});
-  await canvas.dispatchEvent("drop",{dataTransfer:dt,clientX:rect.x+rect.width/2,clientY:rect.y+rect.height/2});
+  const canvas=page.locator("[data-canvas-host] canvas").first();
+  const noteTool=page.getByRole("button",{name:"Note",exact:true});
+  const dropImage=async()=>{
+    await expect(canvas).toBeVisible(opt);
+    const dt=await transfer(page);
+    try{
+      return await canvas.evaluate((el,dataTransfer)=>{
+        const rect=el.getBoundingClientRect();
+        const init={bubbles:true,cancelable:true,clientX:rect.x+rect.width/2,clientY:rect.y+rect.height/2,dataTransfer};
+        const dragover=new DragEvent("dragover",init),drop=new DragEvent("drop",init);
+        el.dispatchEvent(dragover);el.dispatchEvent(drop);
+        return {withinCanvas:!!el.closest("[data-canvas-host]"),files:Array.from(dataTransfer.files).map(file=>({type:file.type,size:file.size})),
+          dragoverAccepted:dragover.defaultPrevented,dropAccepted:drop.defaultPrevented};
+      },dt);
+    }finally{await dt.dispose()}
+  };
+  let beforeHydration=null;
+  if(authority){
+    // Reproduce the zero-image failure mode without changing any production
+    // state: hold the actual authenticated initial snapshot GETs, then
+    // demonstrate the pre-hydration drop is declined (zero writes).
+    // Only the real ready gesture below is allowed to create the image.
+    const snapshot=url=>url.pathname==="/patchboard-private/api/canvas"&&url.searchParams.get("board_id")===board;
+    let release,held=0;
+    const gate=new Promise(resolve=>{release=resolve});
+    const hold=async route=>{
+      if(route.request().method()==="GET"){held++;await gate}
+      await route.continue();
+    };
+    await page.route(snapshot,hold);
+    try{
+      await navigateStyled(page,url);
+      await expect.poll(()=>held,opt).toBeGreaterThan(0);
+      await expect(noteTool).toBeDisabled(opt);
+      beforeHydration=await dropImage();
+      assert.equal(beforeHydration.withinCanvas,true);
+      assert.equal(beforeHydration.files.length,1);
+      assert.equal(beforeHydration.files[0].type,"image/png");
+      assert.equal(beforeHydration.dragoverAccepted,false);
+      assert.equal(beforeHydration.dropAccepted,false);
+      assert.equal(uploads.length,0);
+      assert.equal((await imageRecords()).length,0);
+      console.log("WAVE139_PREHYDRATION_DROP_DECLINED",JSON.stringify(beforeHydration));
+    }finally{
+      release();
+      await page.unroute(snapshot,hold);
+    }
+  }else await navigateStyled(page,url);
+  await expect(noteTool).toBeEnabled(opt);
+  // Register before the single accepted mutation; wait for its actual
+  // responses, not a second drop or a fabricated canvas entity.
+  const [uploadAck,createAck,accepted]=await Promise.all([
+    page.waitForResponse(r=>{const u=new URL(r.url());return r.request().method()==="POST"&&u.pathname==="/patchboard-private/api/assets"&&u.searchParams.get("board_id")===board},opt),
+    page.waitForResponse(r=>{const u=new URL(r.url());return r.request().method()==="POST"&&u.pathname==="/patchboard-private/api/canvas/create"&&r.request().postDataJSON()?.board_id===board},opt),
+    dropImage(),
+  ]);
+  assert.equal(accepted.withinCanvas,true);
+  assert.equal(accepted.files.length,1);
+  assert.equal(accepted.files[0].type,"image/png");
+  assert.equal(accepted.dragoverAccepted,true);assert.equal(accepted.dropAccepted,true);
+  assert.equal(uploadAck.status(),200);assert.equal(createAck.status(),201);
+  const uploadResult=await uploadAck.json(),created=await createAck.json();
   await expect.poll(async()=>(await imageRecords()).length,opt).toBe(1);
   const record=(await imageRecords())[0],asset=record.payload.properties.imageUrl.image.url;
   assert.ok(asset.startsWith("/patchboard-private/api/assets?board_id="+board+"&asset_id="));
+  assert.equal(uploadResult.url,asset);
+  assert.deepEqual(created,record);
+  assert.deepEqual(await call("get_canvas_entity",{entity_id:created.id}),created);
+  await save("image-drop-acknowledgement",{beforeHydration,accepted,uploadStatus:200,createStatus:201,entityId:created.id,version:created.version,exactMcpReadback:true});
+  console.log("WAVE139_IMAGE_DROP_ACK_PASS",JSON.stringify({beforeHydration,accepted,uploadStatus:200,createStatus:201,exactMcpReadback:true}));
   const dimensions=record.payload.properties.nodeSize.size;
   assert.equal(dimensions.width,420);assert.equal(dimensions.height,236);
   const bytesOf=(p,path)=>p.evaluate(async path=>{
*** End Patch
