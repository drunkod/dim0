<!-- Archival display only: replace each standalone [SINGLE SPACE PATCH CONTEXT LINE] line with one U+0020 and remove this header to reproduce exact worker input. Original SHA256 710261ccc57354e6bed02592d72893419fa4ffd309ba04c543e5b3416e022981. -->
# Wave 136 exact implementation packet 06
Pinned base: eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Actual two nested folder Sub-board gestures using existing Wave85 coordinates and verify exact parent in local oplog. Inside child, real three notes and two connector gestures as Wave134, two real body edits in same-profile tab while committed initial acknowledgement held. Exact 7-row initial and tail, both parent payloads and connectors immutable, two cold restarts, same active leaf under original inner folder, actual Close restores inner root_id. One shared Helium runner mode, 3 adopt/2 reconcile/1 verify and no other canonical mutations. Existing modes retained.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/eba95b3c/docs/migration/wave135/acceptance.md; https://github.com/drunkod/dim0/blob/93bf907d/docs/migration/wave134/acceptance.md; Wave85 actual nested Sub-board gestures; LocalSheetSyncAction and useHarnessSurfaceFromUrl
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "integrations/patchboard/apps/web/test/helpers/wave136-nested-linked-entry.mjs", "sha256": "e1d250d3e927723bb974bb07defe6c4e1e667a4295f2505d5c631e279b60bfa0", "mode": "0644", "origin": "git:eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad:integrations/patchboard/apps/web/test/helpers/wave134-multi-connector-entry.mjs"}, {"path": "integrations/patchboard/apps/web/test/helpers/wave136-nested-linked-adoption-proof.mjs", "sha256": "38b4ebb199910f934b97ff26be3700db2fb73719d3b8ab7b29172eb81b3c9b42", "mode": "0644", "origin": "git:eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad:integrations/patchboard/apps/web/test/helpers/wave135-linked-two-note-adoption-proof.mjs"}, {"path": "integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs", "sha256": "f107a875b0cf8c1c439775ed68c68e16d1c0fcb36c3db05ad2c1b9d0ecc61880", "mode": "0644", "origin": "git:eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad:integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"}]
Expected hashes: [{"path": "integrations/patchboard/apps/web/test/helpers/wave136-nested-linked-entry.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "ea28a5d36bc526f35e25855942bcb8c14a2a7a7599790fc3974b122fa5d67215", "mode": "0644"}, {"path": "integrations/patchboard/apps/web/test/helpers/wave136-nested-linked-adoption-proof.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "8a698209286b0735a9e51edc4ab42ac591c2ab0a3e39210d1d6ddeb6c2dc0600", "mode": "0644"}, {"path": "integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs", "operation": "replace", "baseline_sha256": "f107a875b0cf8c1c439775ed68c68e16d1c0fcb36c3db05ad2c1b9d0ecc61880", "expected_sha256": "9ffd566e8d089cba0dea6c43290cf45b8635fac55b18a1547942911af75ebdd9", "mode": "0644"}]

*** Begin Patch
*** Update File: integrations/patchboard/apps/web/test/helpers/wave136-nested-linked-entry.mjs
@@
 import {expect} from "@playwright/test";
 import {navigateStyled} from "./styled-navigation.mjs";
[SINGLE SPACE PATCH CONTEXT LINE]
-export async function createMultiConnectorFolder({page,origin,boardId,editor,ops,typeBody,rootBody,originalBody,thirdBody,opt}){
+export async function createNestedLinkedFolder({page,origin,boardId,editor,ops,typeBody,rootBody,originalBody,thirdBody,opt}){
   const local=origin+"/local/"+boardId,ids=[];
-  await page.getByRole("button",{name:"More actions",exact:true}).click();
-  await page.getByRole("menuitem",{name:/^Sub-board/}).click();
-  await expect(page.getByRole("menu")).toHaveCount(0,opt);
-  await page.mouse.move(350,260);await page.mouse.down();await page.mouse.move(690,550,{steps:10});await page.mouse.up();
-  const findFolder=async()=>(await ops()).find(op=>op.type==="node.add"&&op.node.type==="folder")?.node.id??null;
-  await expect.poll(findFolder,opt).not.toBeNull();const folder=await findFolder();
-  await page.keyboard.press("Escape");await page.keyboard.press("Escape");
+  const folderIds=[];
+  for(const [x,y,x2,y2] of [[580,310,850,580],[270,310,520,580]]){
+    const parent=folderIds[0]??null;
+    await navigateStyled(page,parent?local+"?root_id="+parent:local);
+    await page.getByRole("button",{name:"More actions",exact:true}).click();
+    await page.getByRole("menuitem",{name:/^Sub-board/}).click();
+    await expect(page.getByRole("menu")).toHaveCount(0,opt);
+    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x2,y2,{steps:10});await page.mouse.up();
+    const findFolder=async()=>(await ops()).find(op=>op.type==="node.add"&&op.node.type==="folder"&&!folderIds.includes(op.node.id))?.node??null;
+    await expect.poll(findFolder,opt).not.toBeNull();
+    const node=await findFolder();
+    assert.equal(node.data?.parentId??null,parent);
+    folderIds.push(node.id);
+    await page.keyboard.press("Escape");await page.keyboard.press("Escape");
+  }
+  const [outer,folder]=folderIds;
   const layer=local+"?root_id="+folder;
   const surface=id=>local+"/sheets/"+id+"?root_id="+folder;
   for(const [x,y,x2,y2] of [[300,300,485,520],[540,300,725,520],[780,300,965,520]]){
@@
     await page.keyboard.press("Escape");
   }
   assert.equal((await ops()).filter(op=>op.type==="edge.add").length,2);
-  assert.equal(new Set([folder,root,leaf,third,...links.map(link=>link.id)]).size,6);
-  return {folder,root,leaf,third,link:links[0].id,secondLink:links[1].id,anchors:links.map(link=>({id:link.id,source:link.source,target:link.target}))};
+  assert.equal(new Set([outer,folder,root,leaf,third,...links.map(link=>link.id)]).size,7);
+  return {outer,folder,root,leaf,third,link:links[0].id,secondLink:links[1].id,anchors:links.map(link=>({id:link.id,source:link.source,target:link.target}))};
 }
*** End Patch

*** Begin Patch
*** Update File: integrations/patchboard/apps/web/test/helpers/wave136-nested-linked-adoption-proof.mjs
@@
 import assert from "node:assert/strict";
 import {expect} from "@playwright/test";
 import {navigateStyled} from "./styled-navigation.mjs";
-import {createMultiConnectorFolder} from "./wave134-multi-connector-entry.mjs";
-import {verifyLinkedTwoNoteViewer} from "./wave135-linked-two-note-viewer.mjs";
+import {createNestedLinkedFolder} from "./wave136-nested-linked-entry.mjs";
+import {verifyNestedLinkedViewer} from "./wave136-nested-linked-viewer.mjs";
[SINGLE SPACE PATCH CONTEXT LINE]
-export async function wave135LinkedTwoNoteAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner}){
-  let page=owner.page,boardId,folder,root,leaf,third,link,secondLink,anchors,peer,routeError,initial,initialBytes,initialReceipt,tail,tailBytes,tailReceipt,verified;
-  const dir=origin+"/boards",opt={timeout:30000},title="Wave135 local linked two-note reconciliation";
+export async function wave136NestedLinkedAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner}){
+  let page=owner.page,boardId,outer,folder,root,leaf,third,link,secondLink,anchors,peer,routeError,initial,initialBytes,initialReceipt,tail,tailBytes,tailReceipt,verified;
+  const dir=origin+"/boards",opt={timeout:30000},title="Wave136 local nested linked two-note reconciliation";
   const initialEndpoint="**/patchboard-private/api/boards/adopt",tailEndpoint=initialEndpoint+"/reconcile",verifyEndpoint=initialEndpoint+"/verify-capture";
-  const originalBody="Wave135 existing local leaf",editedBody="Wave135 leaf saved while acknowledgement held";
-  const rootBody="Wave135 original first note",editedRootBody="Wave135 first note saved while acknowledgement held",thirdBody="Wave135 third unchanged note";
+  const originalBody="Wave136 existing local leaf",editedBody="Wave136 leaf saved while acknowledgement held";
+  const rootBody="Wave136 original first note",editedRootBody="Wave136 first note saved while acknowledgement held",thirdBody="Wave136 third unchanged note";
   const list=()=>page.getByRole("list",{name:"On this device"});
   const card=()=>list().getByRole("button",{name:title,exact:true});
   const editor=p=>p.locator(".tiptap-editor:not(.sheet-inline-tiptap) .tiptap");
@@
   const createBoard=async()=>{
     await navigateStyled(page,dir);await list().getByText("New Board",{exact:true}).click();
     await expect(page).toHaveURL(/\/local\/.+/,opt);boardId=new URL(page.url()).pathname.split("/")[2];
-    ({folder,root,leaf,third,link,secondLink,anchors}=await createMultiConnectorFolder({page,origin,boardId,editor,ops,typeBody,rootBody,originalBody,thirdBody,opt}));
+    ({outer,folder,root,leaf,third,link,secondLink,anchors}=await createNestedLinkedFolder({page,origin,boardId,editor,ops,typeBody,rootBody,originalBody,thirdBody,opt}));
   };
   let initialReplays=0,tailReplays=0,verifyCount=0,releaseInitial;
   const gate=new Promise(resolve=>{releaseInitial=resolve});
@@
     await promote(false);
     await expect.poll(()=>!!initialReceipt||!!routeError,opt).toBe(true);if(routeError)throw routeError;
     assert.equal(initial.boardId,boardId);assert.equal(initial.actorId,owner.identity.accountId);
-    assert.equal(initial.entities.length,6);assert.equal(initialReceipt.entityCount,6);assert.equal(initialReceipt.replayed,false);
+    assert.equal(initial.entities.length,7);assert.equal(initialReceipt.entityCount,7);assert.equal(initialReceipt.replayed,false);
     assert.equal(initial.documents,undefined);assert.equal(initial.images,undefined);
     const initialFolder=initial.entities.find(r=>r.payload.id===folder),initialRoot=initial.entities.find(r=>r.payload.id===root),initialLink=initial.entities.find(r=>r.payload.id===link),initialLeaf=initial.entities.find(r=>r.payload.id===leaf);
-    assert.equal(initialFolder.kind,"node");assert.equal(initialFolder.payload.style.type,"folder");assert.equal(initialFolder.payload.parentId??null,null);
+    const initialOuter=initial.entities.find(r=>r.payload.id===outer);
+    assert.equal(initialOuter.kind,"node");assert.equal(initialOuter.payload.style.type,"folder");assert.equal(initialOuter.payload.parentId??null,null);
+    assert.equal(initialFolder.kind,"node");assert.equal(initialFolder.payload.style.type,"folder");assert.equal(initialFolder.payload.parentId,outer);
     const initialThird=initial.entities.find(r=>r.payload.id===third),initialSecond=initial.entities.find(r=>r.payload.id===secondLink);
     for(const row of [initialRoot,initialLink,initialLeaf,initialThird,initialSecond])assert.equal(row.payload.parentId,folder);
     assert.equal(initialThird.payload.content.markdown,thirdBody);
@@
       assert.deepEqual(payload.properties.startPoint,{type:"position",position:anchor.source.localOffset,isLocalOffset:true});
       assert.deepEqual(payload.properties.endPoint,{type:"position",position:anchor.target.localOffset,isLocalOffset:true});
     }
-    const original=await canonical();assert.deepEqual(original.map(r=>r.version),[1,1,1,1,1,1]);
-    for(const row of [initialFolder,initialRoot,initialLink,initialLeaf,initialThird,initialSecond])assert.deepEqual(original.find(r=>r.id===row.payload.id).payload,{...row.payload,version:1});
+    const original=await canonical();assert.deepEqual(original.map(r=>r.version),[1,1,1,1,1,1,1]);
+    for(const row of [initialOuter,initialFolder,initialRoot,initialLink,initialLeaf,initialThird,initialSecond])assert.deepEqual(original.find(r=>r.id===row.payload.id).payload,{...row.payload,version:1});
     assert.equal((await api(viewer.page,"canvas?board_id="+boardId)).status,403);
     // Edit two existing notes from a second same-profile local tab while
     // the initial committed acknowledgement is deliberately withheld.
@@
       tailBytes=route.request().postData();tail=route.request().postDataJSON();
       assert.deepEqual(tail.initial,initial);
       assert.equal(tail.previousCapturedSeq,initial.capturedSeq);
-      assert.equal(tail.entities.length,6);
+      assert.equal(tail.entities.length,7);
+      assert.deepEqual(tail.entities.find(r=>r.payload.id===outer),initialOuter);
       assert.deepEqual(tail.entities.find(r=>r.payload.id===folder),initialFolder);
       const rootAfter=tail.entities.find(r=>r.payload.id===root);
       assert.deepEqual({...rootAfter,payload:{...rootAfter.payload,version:initialRoot.payload.version,content:initialRoot.payload.content}},initialRoot);
@@
     await expect(page.locator('[data-sonner-toast][data-type="error"]').filter({hasText:/fetch|sync/i}).first()).toBeVisible(opt);
     const pending=await localRows();assert.equal(pending.meta.kind,"local-only");assert.deepEqual(pending.sync.jazzAdoption.pending.command,tail);
     const committed=await canonical(),originalLeaf=original.find(r=>r.id===leaf);
-    for(const id of [folder,link,third,secondLink])assert.deepEqual(committed.find(r=>r.id===id),original.find(r=>r.id===id));
+    for(const id of [outer,folder,link,third,secondLink])assert.deepEqual(committed.find(r=>r.id===id),original.find(r=>r.id===id));
     assert.deepEqual(committed.find(r=>r.id===leaf),{...originalLeaf,version:2,payload:{...originalLeaf.payload,version:2,content:{...originalLeaf.payload.content,markdown:editedBody}}});
     const originalRoot=original.find(r=>r.id===root);
     assert.deepEqual(committed.find(r=>r.id===root),{...originalRoot,version:2,payload:{...originalRoot.payload,version:2,content:{...originalRoot.payload.content,markdown:editedRootBody}}});
@@
     const final=await localRows();assert.equal(final.meta.kind,"synced");assert.equal(final.meta.jazzAdoptedAccountId,owner.identity.accountId);
     assert.deepEqual(await canonical(),committed);
     assert.equal((await api(page,"boards")).body.boards.filter(row=>row.board_id===boardId).length,1);
-    const viewerProof=await verifyLinkedTwoNoteViewer({owner,viewer,origin,boardId,folder,root,link,leaf,third,secondLink,committed,editedBody,rootBody:editedRootBody,thirdBody,editor,canonical,api,authorize,connect,success,opt});
+    const viewerProof=await verifyNestedLinkedViewer({owner,viewer,origin,boardId,outer,folder,root,link,leaf,third,secondLink,committed,editedBody,rootBody:editedRootBody,thirdBody,editor,canonical,api,authorize,connect,success,opt});
     await navigateStyled(page,dir);await expect(list().getByRole("button",{name:title,exact:true})).toHaveCount(0,opt);
-    await save("wave135-linked-two-note-adoption-result",{boardId,folder,root,link,leaf,third,secondLink,initial,initialReceipt,tail,tailReceipt,verified,original,committed,initialRequests:3,tailRequests:2,exactInitialBytes:true,exactTailBytes:true,coldRestarts:2,restoredOriginalBoard:true,restoredOriginalFolder:true,restoredActiveChild:true,...viewerProof});
-    console.log("WAVE135_LINKED_TWO_NOTE_HELIUM_PASS",JSON.stringify({boardId,folder,folderVersion:1,secondEditedNote:root,connector:link,secondConnector:secondLink,thirdNote:third,editedNote:leaf,secondEditedVersion:2,connectorVersion:1,secondConnectorVersion:1,thirdVersion:1,editedVersion:2,initialRequests:3,tailRequests:2,verifyRequests:1,exactReplay:true,originalBoardRestored:true,originalFolderRestored:true,independentViewerReload:true}));
+    await save("wave136-nested-linked-adoption-result",{boardId,outer,folder,root,link,leaf,third,secondLink,initial,initialReceipt,tail,tailReceipt,verified,original,committed,initialRequests:3,tailRequests:2,exactInitialBytes:true,exactTailBytes:true,coldRestarts:2,restoredOriginalBoard:true,restoredOriginalFolder:true,restoredActiveChild:true,...viewerProof});
+    console.log("WAVE136_NESTED_LINKED_HELIUM_PASS",JSON.stringify({boardId,outer,outerVersion:1,folder,folderVersion:1,secondEditedNote:root,connector:link,secondConnector:secondLink,thirdNote:third,editedNote:leaf,secondEditedVersion:2,connectorVersion:1,secondConnectorVersion:1,thirdVersion:1,editedVersion:2,initialRequests:3,tailRequests:2,verifyRequests:1,exactReplay:true,originalBoardRestored:true,originalFolderRestored:true,independentViewerReload:true}));
   }finally{releaseInitial();if(peer)await peer.close().catch(()=>{})}
 }
*** End Patch

*** Begin Patch
*** Update File: integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
@@
 import {wave124OfflineSheetPageProof} from "./helpers/wave124-offline-sheet-page-proof.mjs";
 import {wave125OfflineSheetPageProof} from "./helpers/wave125-offline-sheet-page-proof.mjs";
 import {wave125FolderPdfTextProof} from "./helpers/wave125-folder-pdf-text-proof.mjs";
+import {wave136NestedLinkedAdoptionProof} from "./helpers/wave136-nested-linked-adoption-proof.mjs";
 import {wave135LinkedTwoNoteAdoptionProof} from "./helpers/wave135-linked-two-note-adoption-proof.mjs";
 import {wave134MultiConnectorAdoptionProof} from "./helpers/wave134-multi-connector-adoption-proof.mjs";
 import {wave133LinkedFolderAdoptionProof} from "./helpers/wave133-linked-folder-adoption-proof.mjs";
@@
 const wave120=process.argv.includes("--wave120-local-fetch-transcript-batch");
 const wave121=process.argv.includes("--wave121-local-code-folder-pdf");
 const wave123=process.argv.includes("--wave123-browser-qualification");
+const wave136=process.argv.includes("--wave136-nested-linked-adoption");
 const wave135=process.argv.includes("--wave135-linked-two-note-adoption");
 const wave134=process.argv.includes("--wave134-multi-connector-adoption");
 const wave133=process.argv.includes("--wave133-linked-folder-adoption");
@@
 const wave126=process.argv.includes("--wave126-multi-pdf-nested-sheet");
 const wave125=process.argv.includes("--wave125-sheet-recovery-two-note-pdf");
 const wave124=process.argv.includes("--wave124-folder-pdf-text-sheet-page");
-const wave119=wave135||wave134||wave133||wave132||wave131||wave130||wave129||wave128||wave127||wave126||wave125||wave124||wave123||wave121||wave120||process.argv.includes("--wave119-two-conversation-adoption");
+const wave119=wave136||wave135||wave134||wave133||wave132||wave131||wave130||wave129||wave128||wave127||wave126||wave125||wave124||wave123||wave121||wave120||process.argv.includes("--wave119-two-conversation-adoption");
 const wave118=wave119||process.argv.includes("--wave118-private-transcript-adoption");
 const wave117=wave118||process.argv.includes("--wave117-paged-pdf-adoption");
 const wave116=process.argv.includes("--wave116-local-pdf-folder-pair");
@@
 let legacyPort=await freePort();while([uiPort,backendPort,tlsPort].includes(legacyPort))legacyPort=await freePort();
 const legacyOrigin="http://127.0.0.1:"+legacyPort;
 const audit=wave110Audit||wave111||wave113||wave114||wave115||wave116||wave117?legacyAuthorityAudit({origin,legacyOrigin,phase:()=>stage,
-  ...(wave135||wave134||wave133||wave132||wave131||wave130||wave129||wave128?{requiredRoutes:["POST boards","GET boards","GET canvas"]}:wave127?{requiredRoutes:["POST boards","GET boards","GET canvas","POST canvas/patch","POST canvas/create-sheet-child"]}:(wave126||wave125||wave124)?{requiredRoutes:["POST boards","GET boards","GET canvas","POST canvas/patch","POST canvas/create-sheet-child","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave123?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-web","POST assistant-web","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave121?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-code","POST assistant-code","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave120?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-web","POST assistant-web","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads","POST assistant/threads"]}:wave117?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads","POST assistant/threads"]}:wave116?{requiredRoutes:["POST boards","GET canvas","GET assistant-local-document-parser","POST assistant-local-document-parser","POST canvas/format","POST canvas/patch"]}:wave115?{requiredRoutes:["POST boards","GET canvas","GET assistant-web","POST assistant-web"]}:wave114?{requiredRoutes:["POST boards","GET canvas","POST canvas/format","POST canvas/patch"]}:wave113?{requiredRoutes:["POST boards","GET canvas","POST assistant/threads","GET assistant/threads","GET assistant-code","POST assistant-code"]}:wave111?{requiredRoutes:["POST boards","GET canvas","GET document-parser","POST document-parser","POST canvas/write-document","POST canvas/doc-search","POST canvas/delete","POST assistant/threads","GET assistant/threads","POST canvas/format","POST canvas/patch"]}:{})}):null;
+  ...(wave136||wave135||wave134||wave133||wave132||wave131||wave130||wave129||wave128?{requiredRoutes:["POST boards","GET boards","GET canvas"]}:wave127?{requiredRoutes:["POST boards","GET boards","GET canvas","POST canvas/patch","POST canvas/create-sheet-child"]}:(wave126||wave125||wave124)?{requiredRoutes:["POST boards","GET boards","GET canvas","POST canvas/patch","POST canvas/create-sheet-child","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave123?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-web","POST assistant-web","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave121?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-code","POST assistant-code","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave120?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-web","POST assistant-web","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads","POST assistant/threads"]}:wave117?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads","POST assistant/threads"]}:wave116?{requiredRoutes:["POST boards","GET canvas","GET assistant-local-document-parser","POST assistant-local-document-parser","POST canvas/format","POST canvas/patch"]}:wave115?{requiredRoutes:["POST boards","GET canvas","GET assistant-web","POST assistant-web"]}:wave114?{requiredRoutes:["POST boards","GET canvas","POST canvas/format","POST canvas/patch"]}:wave113?{requiredRoutes:["POST boards","GET canvas","POST assistant/threads","GET assistant/threads","GET assistant-code","POST assistant-code"]}:wave111?{requiredRoutes:["POST boards","GET canvas","GET document-parser","POST document-parser","POST canvas/write-document","POST canvas/doc-search","POST canvas/delete","POST assistant/threads","GET assistant/threads","POST canvas/format","POST canvas/patch"]}:{})}):null;
 const host=new URL(origin).host,cert=join(root,"fixture-cert.pem"),key=join(root,"fixture-key.pem");
 execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN="+hostname,
   "-addext","subjectAltName=DNS:"+hostname,"-keyout",key,"-out",cert],{stdio:"ignore"});
@@
 async function startBackend(enabled=backendMode,sharing=sharingMode,mcp=mcpMode){
   backendMode=enabled;sharingMode=sharing;mcpMode=mcp;
   const profile={PATCHBOARD_PRIVATE_ROOT:storeRoot,PATCHBOARD_PERSISTENT_TEXT_CATALOG:enabled,PATCHBOARD_PERSISTENT_FILTERED_SHARING:sharing,PATCHBOARD_PERSISTENT_MCP_TABLE_CREATE:mcp,PATCHBOARD_PERSISTENT_NATIVE_ROW_EDITING:rowEditing&&enabled==="1"?"1":"0"};
-  backend=wave135||wave134||wave133||wave132||wave131||wave130||wave129||wave128||wave127
+  backend=wave136||wave135||wave134||wave133||wave132||wave131||wave130||wave129||wave128||wave127
     ?launch(process.execPath,["--import","tsx","src/private-demo.ts"],join(patchboard,"apps/server"),profile)
     :wave126
     ?launch(process.execPath,["--import","tsx","--import","./test/helpers/wave126-multi-pdf-ocr-preload.mjs","src/private-demo.ts"],join(patchboard,"apps/server"),{...profile,DIM0_WAVE126_MULTI_PDF_OCR_FIXTURE:"1",SASH_AI_LOCAL_MISTRAL_OCR:"1",SASH_AI_MISTRAL_OCR_KEY:"synthetic-wave116-server"})
@@
       stage="Wave60 three-child adoption";
       await localBoardAdoptionProof({owner:adopter,viewer,origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(adopter),nestedFolder:true,threeChildren:true});
     };
-    if(wave135){
+    if(wave136){
+      assert.ok(helium,"Wave136 requires installed Helium");
+      stage="Wave136 actual local nested linked two-note promotion";
+      await wave136NestedLinkedAdoptionProof({owner,viewer:await account("Wave136 independent nested linked Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
+      stage="Wave136 strict authority audit";
+      const report=audit.report(),routes=report.transcriptCanonicalRequests;
+      assert.equal(routes["POST boards/adopt"],3);assert.equal(routes["POST boards/adopt/reconcile"],2);assert.equal(routes["POST boards/adopt/verify-capture"],1);
+      for(const path of ["POST assistant/threads","POST assistant/threads/mutate","POST boards/adopt/verify-documents"])assert.equal(routes[path],undefined);
+      for(const path of ["POST canvas/patch","POST assistant-web","POST assistant-code","POST assistant-local-document-parser"])assert.equal(report.canonicalBrowserRequests[path],undefined);
+      await save("wave136-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
+      audit.assertClean();console.log("WAVE136_AUTHORITY_PASS");
+    }else if(wave135){
       assert.ok(helium,"Wave135 requires installed Helium");
       stage="Wave135 actual local linked two-note promotion";
       await wave135LinkedTwoNoteAdoptionProof({owner,viewer:await account("Wave135 independent linked two-note Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
*** End Patch
