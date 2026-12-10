<!-- Archival display only: replace each standalone [SINGLE SPACE PATCH CONTEXT LINE] line with one U+0020 and remove this header to reproduce exact worker input. Original SHA256 07d3395382b923534b603875d372e2d2a8012f1c68e383ba6622b5324d492e4f. -->
# Wave 135 exact implementation packet 07
Pinned base: 93bf907d63afc3a1f4939a7fd9473aa599e680e3. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Reuse qualified real three-note/two-connector folder creation, promote from middle Sheet, hold committed initial acknowledgement, real editor saves middle and first note from second local tab, read actual oplog for both. Two cold restarts, exact initial and one atomic tail replay, check both bodies and all six canonical records, both edited notes v2, four others exact v1. Original active Sheet/root_id restored and actual close to folder. Viewer denial before explicit share, independent read-only MCP all six and all three notes after reload; strict 3 adopt/2 reconcile/1 verify and zero unexpected legacy writes. Keep old Wave134 runner and evidence unchanged.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/0c169ec7/docs/migration/wave125/acceptance.md; https://github.com/drunkod/dim0/blob/93bf907d/docs/migration/wave134/acceptance.md
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "integrations/patchboard/apps/web/test/helpers/wave135-linked-two-note-adoption-proof.mjs", "sha256": "6d5127ae1a90969d4d93ca9a607f4dd9c046ced24701c9a09731ac059f05d1dd", "mode": "0644", "origin": "git:93bf907d63afc3a1f4939a7fd9473aa599e680e3:integrations/patchboard/apps/web/test/helpers/wave134-multi-connector-adoption-proof.mjs"}, {"path": "integrations/patchboard/apps/web/test/helpers/wave135-linked-two-note-viewer.mjs", "sha256": "ba0887362d7e1e05223d33898be5bd6a38d44427bdde563d3480e8e32b84d66c", "mode": "0644", "origin": "git:93bf907d63afc3a1f4939a7fd9473aa599e680e3:integrations/patchboard/apps/web/test/helpers/wave134-multi-connector-viewer.mjs"}, {"path": "integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs", "sha256": "f5c1ab8e499d2624b180aa60ca49b57e69d3783e3bf76ebf03d975a8ff63b9d3", "mode": "0644", "origin": "git:93bf907d63afc3a1f4939a7fd9473aa599e680e3:integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"}]
Expected hashes: [{"path": "integrations/patchboard/apps/web/test/helpers/wave135-linked-two-note-adoption-proof.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "38b4ebb199910f934b97ff26be3700db2fb73719d3b8ab7b29172eb81b3c9b42", "mode": "0644"}, {"path": "integrations/patchboard/apps/web/test/helpers/wave135-linked-two-note-viewer.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "5515b1c623f58f7288b9b2fe97d2f6749731a4cdfa8b2a28d496a23541f37ef2", "mode": "0644"}, {"path": "integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs", "operation": "replace", "baseline_sha256": "f5c1ab8e499d2624b180aa60ca49b57e69d3783e3bf76ebf03d975a8ff63b9d3", "expected_sha256": "f107a875b0cf8c1c439775ed68c68e16d1c0fcb36c3db05ad2c1b9d0ecc61880", "mode": "0644"}]

*** Begin Patch
*** Update File: integrations/patchboard/apps/web/test/helpers/wave135-linked-two-note-adoption-proof.mjs
@@
 import {expect} from "@playwright/test";
 import {navigateStyled} from "./styled-navigation.mjs";
 import {createMultiConnectorFolder} from "./wave134-multi-connector-entry.mjs";
-import {verifyMultiConnectorViewer} from "./wave134-multi-connector-viewer.mjs";
+import {verifyLinkedTwoNoteViewer} from "./wave135-linked-two-note-viewer.mjs";
[SINGLE SPACE PATCH CONTEXT LINE]
-export async function wave134MultiConnectorAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner}){
+export async function wave135LinkedTwoNoteAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner}){
   let page=owner.page,boardId,folder,root,leaf,third,link,secondLink,anchors,peer,routeError,initial,initialBytes,initialReceipt,tail,tailBytes,tailReceipt,verified;
-  const dir=origin+"/boards",opt={timeout:30000},title="Wave134 local multi-connector folder";
+  const dir=origin+"/boards",opt={timeout:30000},title="Wave135 local linked two-note reconciliation";
   const initialEndpoint="**/patchboard-private/api/boards/adopt",tailEndpoint=initialEndpoint+"/reconcile",verifyEndpoint=initialEndpoint+"/verify-capture";
-  const originalBody="Wave134 existing local leaf",editedBody="Wave134 leaf saved while acknowledgement held";
-  const rootBody="Wave134 untouched root note",thirdBody="Wave134 third unchanged note";
+  const originalBody="Wave135 existing local leaf",editedBody="Wave135 leaf saved while acknowledgement held";
+  const rootBody="Wave135 original first note",editedRootBody="Wave135 first note saved while acknowledgement held",thirdBody="Wave135 third unchanged note";
   const list=()=>page.getByRole("list",{name:"On this device"});
   const card=()=>list().getByRole("button",{name:title,exact:true});
   const editor=p=>p.locator(".tiptap-editor:not(.sheet-inline-tiptap) .tiptap");
@@
     const original=await canonical();assert.deepEqual(original.map(r=>r.version),[1,1,1,1,1,1]);
     for(const row of [initialFolder,initialRoot,initialLink,initialLeaf,initialThird,initialSecond])assert.deepEqual(original.find(r=>r.id===row.payload.id).payload,{...row.payload,version:1});
     assert.equal((await api(viewer.page,"canvas?board_id="+boardId)).status,403);
-    // Edit only the existing leaf from a second same-profile local tab while
+    // Edit two existing notes from a second same-profile local tab while
     // the initial committed acknowledgement is deliberately withheld.
     peer=await owner.context.newPage();await navigateStyled(peer,pageUrl());await peer.bringToFront();
     await expect(editor(peer)).toContainText(originalBody,opt);
     await typeBody(peer,editedBody);
     await expect.poll(async()=>(await ops(peer)).some(op=>op.type==="node.update"&&op.id===leaf&&op.patch?.content===editedBody),opt).toBe(true);
+    await navigateStyled(peer,origin+"/local/"+boardId+"/sheets/"+root+"?root_id="+folder);
+    await expect(editor(peer)).toContainText(rootBody,opt);
+    await typeBody(peer,editedRootBody);
+    await expect.poll(async()=>(await ops(peer)).some(op=>op.type==="node.update"&&op.id===root&&op.patch?.content===editedRootBody),opt).toBe(true);
     await peer.close();peer=undefined;await page.bringToFront();
     assert.deepEqual(await canonical(),original);
     releaseInitial();
@@
       assert.equal(tail.previousCapturedSeq,initial.capturedSeq);
       assert.equal(tail.entities.length,6);
       assert.deepEqual(tail.entities.find(r=>r.payload.id===folder),initialFolder);
-      assert.deepEqual(tail.entities.find(r=>r.payload.id===root),initialRoot);
+      const rootAfter=tail.entities.find(r=>r.payload.id===root);
+      assert.deepEqual({...rootAfter,payload:{...rootAfter.payload,version:initialRoot.payload.version,content:initialRoot.payload.content}},initialRoot);
+      assert.equal(rootAfter.payload.content.markdown,editedRootBody);
       assert.deepEqual(tail.entities.find(r=>r.payload.id===link),initialLink);
       assert.deepEqual(tail.entities.find(r=>r.payload.id===third),initialThird);
       assert.deepEqual(tail.entities.find(r=>r.payload.id===secondLink),initialSecond);
@@
     await expect(page.locator('[data-sonner-toast][data-type="error"]').filter({hasText:/fetch|sync/i}).first()).toBeVisible(opt);
     const pending=await localRows();assert.equal(pending.meta.kind,"local-only");assert.deepEqual(pending.sync.jazzAdoption.pending.command,tail);
     const committed=await canonical(),originalLeaf=original.find(r=>r.id===leaf);
-    for(const id of [folder,root,link,third,secondLink])assert.deepEqual(committed.find(r=>r.id===id),original.find(r=>r.id===id));
+    for(const id of [folder,link,third,secondLink])assert.deepEqual(committed.find(r=>r.id===id),original.find(r=>r.id===id));
     assert.deepEqual(committed.find(r=>r.id===leaf),{...originalLeaf,version:2,payload:{...originalLeaf.payload,version:2,content:{...originalLeaf.payload.content,markdown:editedBody}}});
-    await restartOwner();page=owner.page;await navigateStyled(page,pageUrl());await expect(editor(page)).toContainText(editedBody,opt);
+    const originalRoot=original.find(r=>r.id===root);
+    assert.deepEqual(committed.find(r=>r.id===root),{...originalRoot,version:2,payload:{...originalRoot.payload,version:2,content:{...originalRoot.payload.content,markdown:editedRootBody}}});
+    await restartOwner();page=owner.page;await navigateStyled(page,origin+"/local/"+boardId+"/sheets/"+root+"?root_id="+folder);
+    await expect(editor(page)).toContainText(editedRootBody,opt);
+    await navigateStyled(page,pageUrl());await expect(editor(page)).toContainText(editedBody,opt);
     assert.deepEqual((await localRows()).sync,pending.sync);
     await watchInitial();
     await page.route(tailEndpoint,guard(async route=>{
@@
     await expect(editor(page)).toHaveAttribute("contenteditable","true",opt);
     await page.getByRole("button",{name:"Close",exact:true}).click();
     await expect(page).toHaveURL(syncedLayer(),opt);
-    await expect(page.getByText(rootBody,{exact:true})).toBeVisible(opt);
+    await expect(page.getByText(editedRootBody,{exact:true})).toBeVisible(opt);
     await expect(page.getByText(editedBody,{exact:true})).toBeVisible(opt);
     await expect(page.getByText(thirdBody,{exact:true})).toBeVisible(opt);
     assert.equal(initialReplays,2);assert.equal(tailReplays,1);assert.equal(verifyCount,1);
     const final=await localRows();assert.equal(final.meta.kind,"synced");assert.equal(final.meta.jazzAdoptedAccountId,owner.identity.accountId);
     assert.deepEqual(await canonical(),committed);
     assert.equal((await api(page,"boards")).body.boards.filter(row=>row.board_id===boardId).length,1);
-    const viewerProof=await verifyMultiConnectorViewer({owner,viewer,origin,boardId,folder,root,link,leaf,third,secondLink,committed,editedBody,rootBody,thirdBody,editor,canonical,api,authorize,connect,success,opt});
+    const viewerProof=await verifyLinkedTwoNoteViewer({owner,viewer,origin,boardId,folder,root,link,leaf,third,secondLink,committed,editedBody,rootBody:editedRootBody,thirdBody,editor,canonical,api,authorize,connect,success,opt});
     await navigateStyled(page,dir);await expect(list().getByRole("button",{name:title,exact:true})).toHaveCount(0,opt);
-    await save("wave134-multi-connector-adoption-result",{boardId,folder,root,link,leaf,third,secondLink,initial,initialReceipt,tail,tailReceipt,verified,original,committed,initialRequests:3,tailRequests:2,exactInitialBytes:true,exactTailBytes:true,coldRestarts:2,restoredOriginalBoard:true,restoredOriginalFolder:true,restoredActiveChild:true,...viewerProof});
-    console.log("WAVE134_MULTI_CONNECTOR_HELIUM_PASS",JSON.stringify({boardId,folder,folderVersion:1,untouchedNote:root,connector:link,secondConnector:secondLink,thirdNote:third,editedNote:leaf,untouchedVersion:1,connectorVersion:1,secondConnectorVersion:1,thirdVersion:1,editedVersion:2,initialRequests:3,tailRequests:2,verifyRequests:1,exactReplay:true,originalBoardRestored:true,originalFolderRestored:true,independentViewerReload:true}));
+    await save("wave135-linked-two-note-adoption-result",{boardId,folder,root,link,leaf,third,secondLink,initial,initialReceipt,tail,tailReceipt,verified,original,committed,initialRequests:3,tailRequests:2,exactInitialBytes:true,exactTailBytes:true,coldRestarts:2,restoredOriginalBoard:true,restoredOriginalFolder:true,restoredActiveChild:true,...viewerProof});
+    console.log("WAVE135_LINKED_TWO_NOTE_HELIUM_PASS",JSON.stringify({boardId,folder,folderVersion:1,secondEditedNote:root,connector:link,secondConnector:secondLink,thirdNote:third,editedNote:leaf,secondEditedVersion:2,connectorVersion:1,secondConnectorVersion:1,thirdVersion:1,editedVersion:2,initialRequests:3,tailRequests:2,verifyRequests:1,exactReplay:true,originalBoardRestored:true,originalFolderRestored:true,independentViewerReload:true}));
   }finally{releaseInitial();if(peer)await peer.close().catch(()=>{})}
 }
*** End Patch

*** Begin Patch
*** Update File: integrations/patchboard/apps/web/test/helpers/wave135-linked-two-note-viewer.mjs
@@
 import {expect} from "@playwright/test";
 import {navigateStyled} from "./styled-navigation.mjs";
[SINGLE SPACE PATCH CONTEXT LINE]
-export async function verifyMultiConnectorViewer({owner,viewer,origin,boardId,folder,root,link,leaf,third,secondLink,committed,editedBody,rootBody,thirdBody,editor,canonical,api,authorize,connect,success,opt}){
+export async function verifyLinkedTwoNoteViewer({owner,viewer,origin,boardId,folder,root,link,leaf,third,secondLink,committed,editedBody,rootBody,thirdBody,editor,canonical,api,authorize,connect,success,opt}){
   const page=owner.page,view=viewer.page;
   assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
   assert.equal((await api(view,"canvas?board_id="+boardId)).status,403);
   const invite=await api(page,"invite",{board_id:boardId,role:"viewer"});
   assert.equal(invite.status,201);
   assert.equal((await api(view,"join",{board_id:boardId,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
-  const reader=await connect(await authorize(viewer,boardId,"board:read","Wave134 independent multi-connector reader"));
+  const reader=await connect(await authorize(viewer,boardId,"board:read","Wave135 independent linked two-note reader"));
   try{
     const names=(await reader.listTools()).tools.map(t=>t.name);
     assert.ok(!names.includes("patch_canvas_entity"));
     const listed=success(await reader.callTool({name:"list_canvas_entities",arguments:{board_id:boardId,limit:500}}));
     assert.deepEqual(listed.entities.sort((a,b)=>a.id.localeCompare(b.id)),committed);
     for(const row of committed)assert.deepEqual(success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:boardId,entity_id:row.id}})),row);
+    for(const [id,body] of [[root,rootBody],[leaf,editedBody]]){
+      const row=committed.find(r=>r.id===id);
+      assert.equal(row.version,2);assert.equal(row.payload.content.markdown,body);
+    }
+    assert.equal(committed.find(r=>r.id===third).version,1);
     const connector=committed.find(r=>r.id===link);
     assert.equal(connector.kind,"link");assert.equal(connector.version,1);
     assert.equal(connector.payload.source,root);assert.equal(connector.payload.target,leaf);
*** End Patch

*** Begin Patch
*** Update File: integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
@@
 import {wave124OfflineSheetPageProof} from "./helpers/wave124-offline-sheet-page-proof.mjs";
 import {wave125OfflineSheetPageProof} from "./helpers/wave125-offline-sheet-page-proof.mjs";
 import {wave125FolderPdfTextProof} from "./helpers/wave125-folder-pdf-text-proof.mjs";
+import {wave135LinkedTwoNoteAdoptionProof} from "./helpers/wave135-linked-two-note-adoption-proof.mjs";
 import {wave134MultiConnectorAdoptionProof} from "./helpers/wave134-multi-connector-adoption-proof.mjs";
 import {wave133LinkedFolderAdoptionProof} from "./helpers/wave133-linked-folder-adoption-proof.mjs";
 import {wave132LinkedBoardAdoptionProof} from "./helpers/wave132-linked-board-adoption-proof.mjs";
@@
 const wave120=process.argv.includes("--wave120-local-fetch-transcript-batch");
 const wave121=process.argv.includes("--wave121-local-code-folder-pdf");
 const wave123=process.argv.includes("--wave123-browser-qualification");
+const wave135=process.argv.includes("--wave135-linked-two-note-adoption");
 const wave134=process.argv.includes("--wave134-multi-connector-adoption");
 const wave133=process.argv.includes("--wave133-linked-folder-adoption");
 const wave132=process.argv.includes("--wave132-linked-board-adoption");
@@
 const wave126=process.argv.includes("--wave126-multi-pdf-nested-sheet");
 const wave125=process.argv.includes("--wave125-sheet-recovery-two-note-pdf");
 const wave124=process.argv.includes("--wave124-folder-pdf-text-sheet-page");
-const wave119=wave134||wave133||wave132||wave131||wave130||wave129||wave128||wave127||wave126||wave125||wave124||wave123||wave121||wave120||process.argv.includes("--wave119-two-conversation-adoption");
+const wave119=wave135||wave134||wave133||wave132||wave131||wave130||wave129||wave128||wave127||wave126||wave125||wave124||wave123||wave121||wave120||process.argv.includes("--wave119-two-conversation-adoption");
 const wave118=wave119||process.argv.includes("--wave118-private-transcript-adoption");
 const wave117=wave118||process.argv.includes("--wave117-paged-pdf-adoption");
 const wave116=process.argv.includes("--wave116-local-pdf-folder-pair");
@@
 let legacyPort=await freePort();while([uiPort,backendPort,tlsPort].includes(legacyPort))legacyPort=await freePort();
 const legacyOrigin="http://127.0.0.1:"+legacyPort;
 const audit=wave110Audit||wave111||wave113||wave114||wave115||wave116||wave117?legacyAuthorityAudit({origin,legacyOrigin,phase:()=>stage,
-  ...(wave134||wave133||wave132||wave131||wave130||wave129||wave128?{requiredRoutes:["POST boards","GET boards","GET canvas"]}:wave127?{requiredRoutes:["POST boards","GET boards","GET canvas","POST canvas/patch","POST canvas/create-sheet-child"]}:(wave126||wave125||wave124)?{requiredRoutes:["POST boards","GET boards","GET canvas","POST canvas/patch","POST canvas/create-sheet-child","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave123?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-web","POST assistant-web","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave121?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-code","POST assistant-code","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave120?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-web","POST assistant-web","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads","POST assistant/threads"]}:wave117?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads","POST assistant/threads"]}:wave116?{requiredRoutes:["POST boards","GET canvas","GET assistant-local-document-parser","POST assistant-local-document-parser","POST canvas/format","POST canvas/patch"]}:wave115?{requiredRoutes:["POST boards","GET canvas","GET assistant-web","POST assistant-web"]}:wave114?{requiredRoutes:["POST boards","GET canvas","POST canvas/format","POST canvas/patch"]}:wave113?{requiredRoutes:["POST boards","GET canvas","POST assistant/threads","GET assistant/threads","GET assistant-code","POST assistant-code"]}:wave111?{requiredRoutes:["POST boards","GET canvas","GET document-parser","POST document-parser","POST canvas/write-document","POST canvas/doc-search","POST canvas/delete","POST assistant/threads","GET assistant/threads","POST canvas/format","POST canvas/patch"]}:{})}):null;
+  ...(wave135||wave134||wave133||wave132||wave131||wave130||wave129||wave128?{requiredRoutes:["POST boards","GET boards","GET canvas"]}:wave127?{requiredRoutes:["POST boards","GET boards","GET canvas","POST canvas/patch","POST canvas/create-sheet-child"]}:(wave126||wave125||wave124)?{requiredRoutes:["POST boards","GET boards","GET canvas","POST canvas/patch","POST canvas/create-sheet-child","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave123?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-web","POST assistant-web","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave121?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-code","POST assistant-code","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave120?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-web","POST assistant-web","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads","POST assistant/threads"]}:wave117?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads","POST assistant/threads"]}:wave116?{requiredRoutes:["POST boards","GET canvas","GET assistant-local-document-parser","POST assistant-local-document-parser","POST canvas/format","POST canvas/patch"]}:wave115?{requiredRoutes:["POST boards","GET canvas","GET assistant-web","POST assistant-web"]}:wave114?{requiredRoutes:["POST boards","GET canvas","POST canvas/format","POST canvas/patch"]}:wave113?{requiredRoutes:["POST boards","GET canvas","POST assistant/threads","GET assistant/threads","GET assistant-code","POST assistant-code"]}:wave111?{requiredRoutes:["POST boards","GET canvas","GET document-parser","POST document-parser","POST canvas/write-document","POST canvas/doc-search","POST canvas/delete","POST assistant/threads","GET assistant/threads","POST canvas/format","POST canvas/patch"]}:{})}):null;
 const host=new URL(origin).host,cert=join(root,"fixture-cert.pem"),key=join(root,"fixture-key.pem");
 execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN="+hostname,
   "-addext","subjectAltName=DNS:"+hostname,"-keyout",key,"-out",cert],{stdio:"ignore"});
@@
 async function startBackend(enabled=backendMode,sharing=sharingMode,mcp=mcpMode){
   backendMode=enabled;sharingMode=sharing;mcpMode=mcp;
   const profile={PATCHBOARD_PRIVATE_ROOT:storeRoot,PATCHBOARD_PERSISTENT_TEXT_CATALOG:enabled,PATCHBOARD_PERSISTENT_FILTERED_SHARING:sharing,PATCHBOARD_PERSISTENT_MCP_TABLE_CREATE:mcp,PATCHBOARD_PERSISTENT_NATIVE_ROW_EDITING:rowEditing&&enabled==="1"?"1":"0"};
-  backend=wave134||wave133||wave132||wave131||wave130||wave129||wave128||wave127
+  backend=wave135||wave134||wave133||wave132||wave131||wave130||wave129||wave128||wave127
     ?launch(process.execPath,["--import","tsx","src/private-demo.ts"],join(patchboard,"apps/server"),profile)
     :wave126
     ?launch(process.execPath,["--import","tsx","--import","./test/helpers/wave126-multi-pdf-ocr-preload.mjs","src/private-demo.ts"],join(patchboard,"apps/server"),{...profile,DIM0_WAVE126_MULTI_PDF_OCR_FIXTURE:"1",SASH_AI_LOCAL_MISTRAL_OCR:"1",SASH_AI_MISTRAL_OCR_KEY:"synthetic-wave116-server"})
@@
       stage="Wave60 three-child adoption";
       await localBoardAdoptionProof({owner:adopter,viewer,origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(adopter),nestedFolder:true,threeChildren:true});
     };
-    if(wave134){
+    if(wave135){
+      assert.ok(helium,"Wave135 requires installed Helium");
+      stage="Wave135 actual local linked two-note promotion";
+      await wave135LinkedTwoNoteAdoptionProof({owner,viewer:await account("Wave135 independent linked two-note Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
+      stage="Wave135 strict authority audit";
+      const report=audit.report(),routes=report.transcriptCanonicalRequests;
+      assert.equal(routes["POST boards/adopt"],3);assert.equal(routes["POST boards/adopt/reconcile"],2);assert.equal(routes["POST boards/adopt/verify-capture"],1);
+      for(const path of ["POST assistant/threads","POST assistant/threads/mutate","POST boards/adopt/verify-documents"])assert.equal(routes[path],undefined);
+      for(const path of ["POST canvas/patch","POST assistant-web","POST assistant-code","POST assistant-local-document-parser"])assert.equal(report.canonicalBrowserRequests[path],undefined);
+      await save("wave135-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
+      audit.assertClean();console.log("WAVE135_AUTHORITY_PASS");
+    }else if(wave134){
       assert.ok(helium,"Wave134 requires installed Helium");
       stage="Wave134 actual local multi-connector folder promotion";
       await wave134MultiConnectorAdoptionProof({owner,viewer:await account("Wave134 independent multi-connector Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
*** End Patch
