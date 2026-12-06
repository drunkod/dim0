<!-- Archival display only: replace each standalone [SINGLE SPACE PATCH CONTEXT LINE] line with one U+0020 and remove this header to reproduce exact worker input. Original SHA256 a8faff3a2734deae315fb2b70e23673aac3d7865822aa2e356e5703703db938e. -->
# Wave 134 exact implementation packet 07
Pinned base: 322978db76447c3251366a1ec15d3dae9da49c5a. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Installed Helium actual original root folder and three notes at nonoverlapping positions. Two real connector gestures through exposed caption margins, exact edge.add IDs, parent and endpoint offsets in original oplog. Promote from middle note inside folder, lose both acknowledgements, two cold restarts, exact replay and receipt verification, restore original active note then Close to same folder. All six IDs, five original parent IDs, both connectors' full payloads and v1, other notes v1, edited note v2. Independent Viewer denied before explicit share, exact read-only MCP all six and all three notes in original folder after reload. Strict 3 adopt/2 reconcile/1 verify and zero legacy writes; previous runner modes retained.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/322978db/docs/migration/wave133/acceptance.md; real folder and connector pointer gestures, LocalSheetSyncAction restores root_id
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "integrations/patchboard/apps/web/test/helpers/wave134-multi-connector-entry.mjs", "sha256": "9e6d2f66186c6076aa55a26077f66c111fa9dd79419a13a760a93cd13e5e549c", "mode": "0644", "origin": "git:322978db76447c3251366a1ec15d3dae9da49c5a:integrations/patchboard/apps/web/test/helpers/wave133-linked-folder-entry.mjs"}, {"path": "integrations/patchboard/apps/web/test/helpers/wave134-multi-connector-viewer.mjs", "sha256": "f9d47319c5c49885a092b3cc6db445534790188e2f9574f89c9769b98a980f44", "mode": "0644", "origin": "git:322978db76447c3251366a1ec15d3dae9da49c5a:integrations/patchboard/apps/web/test/helpers/wave133-linked-folder-viewer.mjs"}, {"path": "integrations/patchboard/apps/web/test/helpers/wave134-multi-connector-adoption-proof.mjs", "sha256": "20061718082d184185e8c516a6c42052e9b4211404a8a94580f01c3cb674c135", "mode": "0644", "origin": "git:322978db76447c3251366a1ec15d3dae9da49c5a:integrations/patchboard/apps/web/test/helpers/wave133-linked-folder-adoption-proof.mjs"}, {"path": "integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs", "sha256": "10cb2ffba11a6413f4bb488506444321cec381e562c4e6893457def893eb0cab", "mode": "0644", "origin": "git:322978db76447c3251366a1ec15d3dae9da49c5a:integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"}]
Expected hashes: [{"path": "integrations/patchboard/apps/web/test/helpers/wave134-multi-connector-entry.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "e1d250d3e927723bb974bb07defe6c4e1e667a4295f2505d5c631e279b60bfa0", "mode": "0644"}, {"path": "integrations/patchboard/apps/web/test/helpers/wave134-multi-connector-viewer.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "ba0887362d7e1e05223d33898be5bd6a38d44427bdde563d3480e8e32b84d66c", "mode": "0644"}, {"path": "integrations/patchboard/apps/web/test/helpers/wave134-multi-connector-adoption-proof.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "6d5127ae1a90969d4d93ca9a607f4dd9c046ced24701c9a09731ac059f05d1dd", "mode": "0644"}, {"path": "integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs", "operation": "replace", "baseline_sha256": "10cb2ffba11a6413f4bb488506444321cec381e562c4e6893457def893eb0cab", "expected_sha256": "f5c1ab8e499d2624b180aa60ca49b57e69d3783e3bf76ebf03d975a8ff63b9d3", "mode": "0644"}]

*** Begin Patch
*** Update File: integrations/patchboard/apps/web/test/helpers/wave134-multi-connector-entry.mjs
@@
 import {expect} from "@playwright/test";
 import {navigateStyled} from "./styled-navigation.mjs";
[SINGLE SPACE PATCH CONTEXT LINE]
-export async function createLinkedLocalFolder({page,origin,boardId,editor,ops,typeBody,rootBody,originalBody,opt}){
+export async function createMultiConnectorFolder({page,origin,boardId,editor,ops,typeBody,rootBody,originalBody,thirdBody,opt}){
   const local=origin+"/local/"+boardId,ids=[];
   await page.getByRole("button",{name:"More actions",exact:true}).click();
   await page.getByRole("menuitem",{name:/^Sub-board/}).click();
@@
   await page.keyboard.press("Escape");await page.keyboard.press("Escape");
   const layer=local+"?root_id="+folder;
   const surface=id=>local+"/sheets/"+id+"?root_id="+folder;
-  for(const [x,y,x2,y2] of [[300,300,550,520],[650,300,900,520]]){
+  for(const [x,y,x2,y2] of [[300,300,485,520],[540,300,725,520],[780,300,965,520]]){
     await navigateStyled(page,layer);
     await page.getByRole("button",{name:"Note",exact:true}).click();
     await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x2,y2,{steps:10});await page.mouse.up();
@@
     await expect.poll(find,opt).not.toBeNull();ids.push(await find());
     await page.keyboard.press("Escape");
   }
-  const [root,leaf]=ids;
-  for(const [id,body] of [[root,rootBody],[leaf,originalBody]]){
+  const [root,leaf,third]=ids;
+  for(const [id,body] of [[root,rootBody],[leaf,originalBody],[third,thirdBody]]){
     await navigateStyled(page,surface(id));
     await typeBody(page,body);
     await expect.poll(async()=>(await ops()).some(op=>op.type==="node.update"&&op.id===id&&op.patch?.content===body),opt).toBe(true);
   }
   await navigateStyled(page,layer);
   const control=body=>page.getByTitle("Double-click to edit",{exact:true}).filter({has:page.getByText(body,{exact:true})});
-  await expect(control(rootBody)).toBeVisible(opt);
-  await expect(control(originalBody)).toBeVisible(opt);
-  const a=await control(rootBody).boundingBox(),b=await control(originalBody).boundingBox();
-  assert.ok(a&&b&&b.x>a.x);
-  // Sheet content has a pointer-events-auto DOM overlay; the bottom 24px
-  // caption has 4px side margins. Start in the canvas-exposed right margin,
-  // still within the original node bounds. Pointer capture then receives
-  // the real drag and resolves the second note via the engine hit test.
-  await page.getByRole("button",{name:"Connector",exact:true}).click();
-  const start={x:a.x+a.width-2,y:a.y+a.height+12};
-  const end={x:b.x+2,y:b.y+b.height+12};
-  const exposed=await page.evaluate(({x,y})=>{
-    const hit=document.elementFromPoint(x,y);
-    return !!hit?.closest("[data-canvas-host]")&&!hit.closest('[title="Double-click to edit"]');
-  },start);
-  assert.ok(exposed,"Sheet's canvas margin must be exposed for the real connector gesture");
-  await page.mouse.move(start.x,start.y);
-  await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:18});await page.mouse.up();
-  const edge=async()=>(await ops()).find(op=>op.type==="edge.add")?.edge??null;
-  await expect.poll(edge,opt).not.toBeNull();
-  const attached=await edge();
-  assert.ok(attached.id&&attached.source?.nodeId===root&&attached.target?.nodeId===leaf,JSON.stringify(attached));
-  assert.equal((await ops()).filter(op=>op.type==="edge.add").length,1);
-  assert.equal(attached.data?.parentId,folder);
-  assert.equal(new Set([folder,root,leaf,attached.id]).size,4);
-  return {folder,root,leaf,link:attached.id,source:attached.source,target:attached.target};
+  const bodies=[rootBody,originalBody,thirdBody];
+  const bounds=[];
+  for(const body of bodies){
+    await expect(control(body)).toBeVisible(opt);
+    const box=await control(body).boundingBox();assert.ok(box);bounds.push(box);
+  }
+  assert.ok(bounds[0].x<bounds[1].x&&bounds[1].x<bounds[2].x);
+  const links=[];
+  // The actual Sheet DOM body intercepts pointerdown, so use the
+  // exposed bottom-caption margins already qualified in Waves132/133.
+  for(let i=0;i<2;i++){
+    const a=bounds[i],b=bounds[i+1];
+    await page.getByRole("button",{name:"Connector",exact:true}).click();
+    const start={x:a.x+a.width-2,y:a.y+a.height+12};
+    const end={x:b.x+2,y:b.y+b.height+12};
+    const exposed=await page.evaluate(({x,y})=>{
+      const hit=document.elementFromPoint(x,y);
+      return !!hit?.closest("[data-canvas-host]")&&!hit.closest('[title="Double-click to edit"]');
+    },start);
+    assert.ok(exposed,"Sheet's canvas margin must be exposed for each real connector gesture");
+    await page.mouse.move(start.x,start.y);
+    await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:18});await page.mouse.up();
+    const edge=async()=>(await ops()).find(op=>op.type==="edge.add"&&!links.some(link=>link.id===op.edge.id))?.edge??null;
+    await expect.poll(edge,opt).not.toBeNull();
+    const attached=await edge();
+    assert.ok(attached.id&&attached.source?.nodeId===ids[i]&&attached.target?.nodeId===ids[i+1],JSON.stringify(attached));
+    assert.equal(attached.data?.parentId,folder);
+    links.push(attached);
+    await page.keyboard.press("Escape");
+  }
+  assert.equal((await ops()).filter(op=>op.type==="edge.add").length,2);
+  assert.equal(new Set([folder,root,leaf,third,...links.map(link=>link.id)]).size,6);
+  return {folder,root,leaf,third,link:links[0].id,secondLink:links[1].id,anchors:links.map(link=>({id:link.id,source:link.source,target:link.target}))};
 }
*** End Patch

*** Begin Patch
*** Update File: integrations/patchboard/apps/web/test/helpers/wave134-multi-connector-viewer.mjs
@@
 import {expect} from "@playwright/test";
 import {navigateStyled} from "./styled-navigation.mjs";
[SINGLE SPACE PATCH CONTEXT LINE]
-export async function verifyLinkedFolderViewer({owner,viewer,origin,boardId,folder,root,link,leaf,committed,editedBody,rootBody,editor,canonical,api,authorize,connect,success,opt}){
+export async function verifyMultiConnectorViewer({owner,viewer,origin,boardId,folder,root,link,leaf,third,secondLink,committed,editedBody,rootBody,thirdBody,editor,canonical,api,authorize,connect,success,opt}){
   const page=owner.page,view=viewer.page;
   assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
   assert.equal((await api(view,"canvas?board_id="+boardId)).status,403);
   const invite=await api(page,"invite",{board_id:boardId,role:"viewer"});
   assert.equal(invite.status,201);
   assert.equal((await api(view,"join",{board_id:boardId,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
-  const reader=await connect(await authorize(viewer,boardId,"board:read","Wave133 independent linked-folder reader"));
+  const reader=await connect(await authorize(viewer,boardId,"board:read","Wave134 independent multi-connector reader"));
   try{
     const names=(await reader.listTools()).tools.map(t=>t.name);
     assert.ok(!names.includes("patch_canvas_entity"));
@@
     const connector=committed.find(r=>r.id===link);
     assert.equal(connector.kind,"link");assert.equal(connector.version,1);
     assert.equal(connector.payload.source,root);assert.equal(connector.payload.target,leaf);
+    const second=committed.find(r=>r.id===secondLink);
+    assert.equal(second.kind,"link");assert.equal(second.version,1);
+    assert.equal(second.payload.source,leaf);assert.equal(second.payload.target,third);
     const rootFolder=committed.find(r=>r.id===folder);
     assert.equal(rootFolder.payload.style.type,"folder");assert.equal(rootFolder.version,1);assert.equal(rootFolder.payload.parentId??null,null);
-    for(const id of [root,leaf,link])assert.equal(committed.find(r=>r.id===id).payload.parentId,folder);
+    for(const id of [root,leaf,link,third,secondLink])assert.equal(committed.find(r=>r.id===id).payload.parentId,folder);
     assert.deepEqual(await canonical(view),committed);
     await navigateStyled(view,origin+"/boards/"+boardId+"?root_id="+folder);
     await expect(view.getByText(rootBody,{exact:true})).toBeVisible(opt);
     await expect(view.getByText(editedBody,{exact:true})).toBeVisible(opt);
+    await expect(view.getByText(thirdBody,{exact:true})).toBeVisible(opt);
     await view.reload({waitUntil:"load"});
     await expect(view).toHaveURL(url=>url.pathname==="/boards/"+boardId&&url.searchParams.get("root_id")===folder,opt);
     await expect(view.getByText(rootBody,{exact:true})).toBeVisible(opt);
     await expect(view.getByText(editedBody,{exact:true})).toBeVisible(opt);
+    await expect(view.getByText(thirdBody,{exact:true})).toBeVisible(opt);
     assert.deepEqual(await canonical(view),committed);
-    for(const [id,body] of [[root,rootBody],[leaf,editedBody]]){
+    for(const [id,body] of [[root,rootBody],[leaf,editedBody],[third,thirdBody]]){
       await navigateStyled(view,origin+"/boards/"+boardId+"/sheets/"+id+"?root_id="+folder);
       await expect(editor(view)).toContainText(body,opt);
       await expect(editor(view)).toHaveAttribute("contenteditable","false",opt);
     }
-    return {deniedBeforeSharing:true,independentViewerReload:true,readOnlyBothNotes:true,mcpExactAllFour:true};
+    return {deniedBeforeSharing:true,independentViewerReload:true,readOnlyAllThreeNotes:true,mcpExactAllSix:true};
   }finally{await reader.close()}
 }
*** End Patch

*** Begin Patch
*** Update File: integrations/patchboard/apps/web/test/helpers/wave134-multi-connector-adoption-proof.mjs
@@
 import assert from "node:assert/strict";
 import {expect} from "@playwright/test";
 import {navigateStyled} from "./styled-navigation.mjs";
-import {createLinkedLocalFolder} from "./wave133-linked-folder-entry.mjs";
-import {verifyLinkedFolderViewer} from "./wave133-linked-folder-viewer.mjs";
+import {createMultiConnectorFolder} from "./wave134-multi-connector-entry.mjs";
+import {verifyMultiConnectorViewer} from "./wave134-multi-connector-viewer.mjs";
[SINGLE SPACE PATCH CONTEXT LINE]
-export async function wave133LinkedFolderAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner}){
-  let page=owner.page,boardId,folder,root,leaf,link,source,target,peer,routeError,initial,initialBytes,initialReceipt,tail,tailBytes,tailReceipt,verified;
-  const dir=origin+"/boards",opt={timeout:30000},title="Wave133 local linked folder";
+export async function wave134MultiConnectorAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner}){
+  let page=owner.page,boardId,folder,root,leaf,third,link,secondLink,anchors,peer,routeError,initial,initialBytes,initialReceipt,tail,tailBytes,tailReceipt,verified;
+  const dir=origin+"/boards",opt={timeout:30000},title="Wave134 local multi-connector folder";
   const initialEndpoint="**/patchboard-private/api/boards/adopt",tailEndpoint=initialEndpoint+"/reconcile",verifyEndpoint=initialEndpoint+"/verify-capture";
-  const originalBody="Wave133 existing local leaf",editedBody="Wave133 leaf saved while acknowledgement held";
-  const rootBody="Wave133 untouched root note";
+  const originalBody="Wave134 existing local leaf",editedBody="Wave134 leaf saved while acknowledgement held";
+  const rootBody="Wave134 untouched root note",thirdBody="Wave134 third unchanged note";
   const list=()=>page.getByRole("list",{name:"On this device"});
   const card=()=>list().getByRole("button",{name:title,exact:true});
   const editor=p=>p.locator(".tiptap-editor:not(.sheet-inline-tiptap) .tiptap");
@@
   const createBoard=async()=>{
     await navigateStyled(page,dir);await list().getByText("New Board",{exact:true}).click();
     await expect(page).toHaveURL(/\/local\/.+/,opt);boardId=new URL(page.url()).pathname.split("/")[2];
-    ({folder,root,leaf,link,source,target}=await createLinkedLocalFolder({page,origin,boardId,editor,ops,typeBody,rootBody,originalBody,opt}));
+    ({folder,root,leaf,third,link,secondLink,anchors}=await createMultiConnectorFolder({page,origin,boardId,editor,ops,typeBody,rootBody,originalBody,thirdBody,opt}));
   };
   let initialReplays=0,tailReplays=0,verifyCount=0,releaseInitial;
   const gate=new Promise(resolve=>{releaseInitial=resolve});
@@
     await promote(false);
     await expect.poll(()=>!!initialReceipt||!!routeError,opt).toBe(true);if(routeError)throw routeError;
     assert.equal(initial.boardId,boardId);assert.equal(initial.actorId,owner.identity.accountId);
-    assert.equal(initial.entities.length,4);assert.equal(initialReceipt.entityCount,4);assert.equal(initialReceipt.replayed,false);
+    assert.equal(initial.entities.length,6);assert.equal(initialReceipt.entityCount,6);assert.equal(initialReceipt.replayed,false);
     assert.equal(initial.documents,undefined);assert.equal(initial.images,undefined);
     const initialFolder=initial.entities.find(r=>r.payload.id===folder),initialRoot=initial.entities.find(r=>r.payload.id===root),initialLink=initial.entities.find(r=>r.payload.id===link),initialLeaf=initial.entities.find(r=>r.payload.id===leaf);
     assert.equal(initialFolder.kind,"node");assert.equal(initialFolder.payload.style.type,"folder");assert.equal(initialFolder.payload.parentId??null,null);
-    for(const row of [initialRoot,initialLink,initialLeaf])assert.equal(row.payload.parentId,folder);
+    const initialThird=initial.entities.find(r=>r.payload.id===third),initialSecond=initial.entities.find(r=>r.payload.id===secondLink);
+    for(const row of [initialRoot,initialLink,initialLeaf,initialThird,initialSecond])assert.equal(row.payload.parentId,folder);
+    assert.equal(initialThird.payload.content.markdown,thirdBody);
     assert.equal(initialRoot.payload.content.markdown,rootBody);
     assert.equal(initialLeaf.payload.content.markdown,originalBody);
     assert.equal(initialLink.kind,"link");assert.equal(initialLink.payload.source,root);assert.equal(initialLink.payload.target,leaf);
-    assert.deepEqual(initialLink.payload.properties.startPoint,{type:"position",position:source.localOffset,isLocalOffset:true});
-    assert.deepEqual(initialLink.payload.properties.endPoint,{type:"position",position:target.localOffset,isLocalOffset:true});
-    const original=await canonical();assert.deepEqual(original.map(r=>r.version),[1,1,1,1]);
-    for(const row of [initialFolder,initialRoot,initialLink,initialLeaf])assert.deepEqual(original.find(r=>r.id===row.payload.id).payload,{...row.payload,version:1});
+    assert.equal(initialSecond.kind,"link");assert.equal(initialSecond.payload.source,leaf);assert.equal(initialSecond.payload.target,third);
+    for(const anchor of anchors){
+      const payload=initial.entities.find(row=>row.payload.id===anchor.id).payload;
+      assert.deepEqual(payload.properties.startPoint,{type:"position",position:anchor.source.localOffset,isLocalOffset:true});
+      assert.deepEqual(payload.properties.endPoint,{type:"position",position:anchor.target.localOffset,isLocalOffset:true});
+    }
+    const original=await canonical();assert.deepEqual(original.map(r=>r.version),[1,1,1,1,1,1]);
+    for(const row of [initialFolder,initialRoot,initialLink,initialLeaf,initialThird,initialSecond])assert.deepEqual(original.find(r=>r.id===row.payload.id).payload,{...row.payload,version:1});
     assert.equal((await api(viewer.page,"canvas?board_id="+boardId)).status,403);
     // Edit only the existing leaf from a second same-profile local tab while
     // the initial committed acknowledgement is deliberately withheld.
@@
       tailBytes=route.request().postData();tail=route.request().postDataJSON();
       assert.deepEqual(tail.initial,initial);
       assert.equal(tail.previousCapturedSeq,initial.capturedSeq);
-      assert.equal(tail.entities.length,4);
+      assert.equal(tail.entities.length,6);
       assert.deepEqual(tail.entities.find(r=>r.payload.id===folder),initialFolder);
       assert.deepEqual(tail.entities.find(r=>r.payload.id===root),initialRoot);
       assert.deepEqual(tail.entities.find(r=>r.payload.id===link),initialLink);
+      assert.deepEqual(tail.entities.find(r=>r.payload.id===third),initialThird);
+      assert.deepEqual(tail.entities.find(r=>r.payload.id===secondLink),initialSecond);
       const leafAfter=tail.entities.find(r=>r.payload.id===leaf);
       assert.deepEqual({...leafAfter,payload:{...leafAfter.payload,version:initialLeaf.payload.version,content:initialLeaf.payload.content}},initialLeaf);
       assert.equal(leafAfter.payload.content.markdown,editedBody);
@@
     await expect(page.locator('[data-sonner-toast][data-type="error"]').filter({hasText:/fetch|sync/i}).first()).toBeVisible(opt);
     const pending=await localRows();assert.equal(pending.meta.kind,"local-only");assert.deepEqual(pending.sync.jazzAdoption.pending.command,tail);
     const committed=await canonical(),originalLeaf=original.find(r=>r.id===leaf);
-    for(const id of [folder,root,link])assert.deepEqual(committed.find(r=>r.id===id),original.find(r=>r.id===id));
+    for(const id of [folder,root,link,third,secondLink])assert.deepEqual(committed.find(r=>r.id===id),original.find(r=>r.id===id));
     assert.deepEqual(committed.find(r=>r.id===leaf),{...originalLeaf,version:2,payload:{...originalLeaf.payload,version:2,content:{...originalLeaf.payload.content,markdown:editedBody}}});
     await restartOwner();page=owner.page;await navigateStyled(page,pageUrl());await expect(editor(page)).toContainText(editedBody,opt);
     assert.deepEqual((await localRows()).sync,pending.sync);
@@
     await expect(page).toHaveURL(syncedLayer(),opt);
     await expect(page.getByText(rootBody,{exact:true})).toBeVisible(opt);
     await expect(page.getByText(editedBody,{exact:true})).toBeVisible(opt);
+    await expect(page.getByText(thirdBody,{exact:true})).toBeVisible(opt);
     assert.equal(initialReplays,2);assert.equal(tailReplays,1);assert.equal(verifyCount,1);
     const final=await localRows();assert.equal(final.meta.kind,"synced");assert.equal(final.meta.jazzAdoptedAccountId,owner.identity.accountId);
     assert.deepEqual(await canonical(),committed);
     assert.equal((await api(page,"boards")).body.boards.filter(row=>row.board_id===boardId).length,1);
-    const viewerProof=await verifyLinkedFolderViewer({owner,viewer,origin,boardId,folder,root,link,leaf,committed,editedBody,rootBody,editor,canonical,api,authorize,connect,success,opt});
+    const viewerProof=await verifyMultiConnectorViewer({owner,viewer,origin,boardId,folder,root,link,leaf,third,secondLink,committed,editedBody,rootBody,thirdBody,editor,canonical,api,authorize,connect,success,opt});
     await navigateStyled(page,dir);await expect(list().getByRole("button",{name:title,exact:true})).toHaveCount(0,opt);
-    await save("wave133-linked-folder-adoption-result",{boardId,folder,root,link,leaf,initial,initialReceipt,tail,tailReceipt,verified,original,committed,initialRequests:3,tailRequests:2,exactInitialBytes:true,exactTailBytes:true,coldRestarts:2,restoredOriginalBoard:true,restoredOriginalFolder:true,restoredActiveChild:true,...viewerProof});
-    console.log("WAVE133_LINKED_FOLDER_HELIUM_PASS",JSON.stringify({boardId,folder,folderVersion:1,untouchedNote:root,connector:link,editedNote:leaf,untouchedVersion:1,connectorVersion:1,editedVersion:2,initialRequests:3,tailRequests:2,verifyRequests:1,exactReplay:true,originalBoardRestored:true,originalFolderRestored:true,independentViewerReload:true}));
+    await save("wave134-multi-connector-adoption-result",{boardId,folder,root,link,leaf,third,secondLink,initial,initialReceipt,tail,tailReceipt,verified,original,committed,initialRequests:3,tailRequests:2,exactInitialBytes:true,exactTailBytes:true,coldRestarts:2,restoredOriginalBoard:true,restoredOriginalFolder:true,restoredActiveChild:true,...viewerProof});
+    console.log("WAVE134_MULTI_CONNECTOR_HELIUM_PASS",JSON.stringify({boardId,folder,folderVersion:1,untouchedNote:root,connector:link,secondConnector:secondLink,thirdNote:third,editedNote:leaf,untouchedVersion:1,connectorVersion:1,secondConnectorVersion:1,thirdVersion:1,editedVersion:2,initialRequests:3,tailRequests:2,verifyRequests:1,exactReplay:true,originalBoardRestored:true,originalFolderRestored:true,independentViewerReload:true}));
   }finally{releaseInitial();if(peer)await peer.close().catch(()=>{})}
 }
*** End Patch

*** Begin Patch
*** Update File: integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
@@
 import {wave124OfflineSheetPageProof} from "./helpers/wave124-offline-sheet-page-proof.mjs";
 import {wave125OfflineSheetPageProof} from "./helpers/wave125-offline-sheet-page-proof.mjs";
 import {wave125FolderPdfTextProof} from "./helpers/wave125-folder-pdf-text-proof.mjs";
+import {wave134MultiConnectorAdoptionProof} from "./helpers/wave134-multi-connector-adoption-proof.mjs";
 import {wave133LinkedFolderAdoptionProof} from "./helpers/wave133-linked-folder-adoption-proof.mjs";
 import {wave132LinkedBoardAdoptionProof} from "./helpers/wave132-linked-board-adoption-proof.mjs";
 import {wave131SheetTreeAdoptionProof} from "./helpers/wave131-sheet-tree-adoption-proof.mjs";
@@
 const wave120=process.argv.includes("--wave120-local-fetch-transcript-batch");
 const wave121=process.argv.includes("--wave121-local-code-folder-pdf");
 const wave123=process.argv.includes("--wave123-browser-qualification");
+const wave134=process.argv.includes("--wave134-multi-connector-adoption");
 const wave133=process.argv.includes("--wave133-linked-folder-adoption");
 const wave132=process.argv.includes("--wave132-linked-board-adoption");
 const wave131=process.argv.includes("--wave131-sheet-tree-adoption");
@@
 const wave126=process.argv.includes("--wave126-multi-pdf-nested-sheet");
 const wave125=process.argv.includes("--wave125-sheet-recovery-two-note-pdf");
 const wave124=process.argv.includes("--wave124-folder-pdf-text-sheet-page");
-const wave119=wave133||wave132||wave131||wave130||wave129||wave128||wave127||wave126||wave125||wave124||wave123||wave121||wave120||process.argv.includes("--wave119-two-conversation-adoption");
+const wave119=wave134||wave133||wave132||wave131||wave130||wave129||wave128||wave127||wave126||wave125||wave124||wave123||wave121||wave120||process.argv.includes("--wave119-two-conversation-adoption");
 const wave118=wave119||process.argv.includes("--wave118-private-transcript-adoption");
 const wave117=wave118||process.argv.includes("--wave117-paged-pdf-adoption");
 const wave116=process.argv.includes("--wave116-local-pdf-folder-pair");
@@
 let legacyPort=await freePort();while([uiPort,backendPort,tlsPort].includes(legacyPort))legacyPort=await freePort();
 const legacyOrigin="http://127.0.0.1:"+legacyPort;
 const audit=wave110Audit||wave111||wave113||wave114||wave115||wave116||wave117?legacyAuthorityAudit({origin,legacyOrigin,phase:()=>stage,
-  ...(wave133||wave132||wave131||wave130||wave129||wave128?{requiredRoutes:["POST boards","GET boards","GET canvas"]}:wave127?{requiredRoutes:["POST boards","GET boards","GET canvas","POST canvas/patch","POST canvas/create-sheet-child"]}:(wave126||wave125||wave124)?{requiredRoutes:["POST boards","GET boards","GET canvas","POST canvas/patch","POST canvas/create-sheet-child","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave123?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-web","POST assistant-web","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave121?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-code","POST assistant-code","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave120?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-web","POST assistant-web","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads","POST assistant/threads"]}:wave117?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads","POST assistant/threads"]}:wave116?{requiredRoutes:["POST boards","GET canvas","GET assistant-local-document-parser","POST assistant-local-document-parser","POST canvas/format","POST canvas/patch"]}:wave115?{requiredRoutes:["POST boards","GET canvas","GET assistant-web","POST assistant-web"]}:wave114?{requiredRoutes:["POST boards","GET canvas","POST canvas/format","POST canvas/patch"]}:wave113?{requiredRoutes:["POST boards","GET canvas","POST assistant/threads","GET assistant/threads","GET assistant-code","POST assistant-code"]}:wave111?{requiredRoutes:["POST boards","GET canvas","GET document-parser","POST document-parser","POST canvas/write-document","POST canvas/doc-search","POST canvas/delete","POST assistant/threads","GET assistant/threads","POST canvas/format","POST canvas/patch"]}:{})}):null;
+  ...(wave134||wave133||wave132||wave131||wave130||wave129||wave128?{requiredRoutes:["POST boards","GET boards","GET canvas"]}:wave127?{requiredRoutes:["POST boards","GET boards","GET canvas","POST canvas/patch","POST canvas/create-sheet-child"]}:(wave126||wave125||wave124)?{requiredRoutes:["POST boards","GET boards","GET canvas","POST canvas/patch","POST canvas/create-sheet-child","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave123?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-web","POST assistant-web","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave121?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-code","POST assistant-code","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave120?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-web","POST assistant-web","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads","POST assistant/threads"]}:wave117?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads","POST assistant/threads"]}:wave116?{requiredRoutes:["POST boards","GET canvas","GET assistant-local-document-parser","POST assistant-local-document-parser","POST canvas/format","POST canvas/patch"]}:wave115?{requiredRoutes:["POST boards","GET canvas","GET assistant-web","POST assistant-web"]}:wave114?{requiredRoutes:["POST boards","GET canvas","POST canvas/format","POST canvas/patch"]}:wave113?{requiredRoutes:["POST boards","GET canvas","POST assistant/threads","GET assistant/threads","GET assistant-code","POST assistant-code"]}:wave111?{requiredRoutes:["POST boards","GET canvas","GET document-parser","POST document-parser","POST canvas/write-document","POST canvas/doc-search","POST canvas/delete","POST assistant/threads","GET assistant/threads","POST canvas/format","POST canvas/patch"]}:{})}):null;
 const host=new URL(origin).host,cert=join(root,"fixture-cert.pem"),key=join(root,"fixture-key.pem");
 execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN="+hostname,
   "-addext","subjectAltName=DNS:"+hostname,"-keyout",key,"-out",cert],{stdio:"ignore"});
@@
 async function startBackend(enabled=backendMode,sharing=sharingMode,mcp=mcpMode){
   backendMode=enabled;sharingMode=sharing;mcpMode=mcp;
   const profile={PATCHBOARD_PRIVATE_ROOT:storeRoot,PATCHBOARD_PERSISTENT_TEXT_CATALOG:enabled,PATCHBOARD_PERSISTENT_FILTERED_SHARING:sharing,PATCHBOARD_PERSISTENT_MCP_TABLE_CREATE:mcp,PATCHBOARD_PERSISTENT_NATIVE_ROW_EDITING:rowEditing&&enabled==="1"?"1":"0"};
-  backend=wave133||wave132||wave131||wave130||wave129||wave128||wave127
+  backend=wave134||wave133||wave132||wave131||wave130||wave129||wave128||wave127
     ?launch(process.execPath,["--import","tsx","src/private-demo.ts"],join(patchboard,"apps/server"),profile)
     :wave126
     ?launch(process.execPath,["--import","tsx","--import","./test/helpers/wave126-multi-pdf-ocr-preload.mjs","src/private-demo.ts"],join(patchboard,"apps/server"),{...profile,DIM0_WAVE126_MULTI_PDF_OCR_FIXTURE:"1",SASH_AI_LOCAL_MISTRAL_OCR:"1",SASH_AI_MISTRAL_OCR_KEY:"synthetic-wave116-server"})
@@
       stage="Wave60 three-child adoption";
       await localBoardAdoptionProof({owner:adopter,viewer,origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(adopter),nestedFolder:true,threeChildren:true});
     };
-    if(wave133){
+    if(wave134){
+      assert.ok(helium,"Wave134 requires installed Helium");
+      stage="Wave134 actual local multi-connector folder promotion";
+      await wave134MultiConnectorAdoptionProof({owner,viewer:await account("Wave134 independent multi-connector Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
+      stage="Wave134 strict authority audit";
+      const report=audit.report(),routes=report.transcriptCanonicalRequests;
+      assert.equal(routes["POST boards/adopt"],3);assert.equal(routes["POST boards/adopt/reconcile"],2);assert.equal(routes["POST boards/adopt/verify-capture"],1);
+      for(const path of ["POST assistant/threads","POST assistant/threads/mutate","POST boards/adopt/verify-documents"])assert.equal(routes[path],undefined);
+      for(const path of ["POST canvas/patch","POST assistant-web","POST assistant-code","POST assistant-local-document-parser"])assert.equal(report.canonicalBrowserRequests[path],undefined);
+      await save("wave134-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
+      audit.assertClean();console.log("WAVE134_AUTHORITY_PASS");
+    }else if(wave133){
       assert.ok(helium,"Wave133 requires installed Helium");
       stage="Wave133 actual local linked folder promotion";
       await wave133LinkedFolderAdoptionProof({owner,viewer:await account("Wave133 independent linked folder Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
*** End Patch
