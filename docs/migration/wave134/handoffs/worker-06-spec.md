<!-- Archival display only: replace each standalone [SINGLE SPACE PATCH CONTEXT LINE] line with one U+0020 and remove this header to reproduce exact worker input. Original SHA256 deade92c176c2e60a6c5c4d339c32db22a290d02594040f9f5274b21e464dd88. -->
# Wave 134 exact implementation packet 06
Pinned base: 322978db76447c3251366a1ec15d3dae9da49c5a. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Twenty real Jazz stale-record cases including second connector's version, endpoint, deletion, style and parent, third note version/parent, plus original thirteen. Atomic rejection of new tail and final verifier with exact complete row/receipt/revision inventory and zero success receipts. Existing previous server cases retained.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/322978db/docs/migration/wave133/acceptance.md; https://github.com/drunkod/dim0/blob/fb25db47/docs/migration/wave132/acceptance.md
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "integrations/patchboard/apps/server/test/wave134-multi-connector-stale.test.mjs", "sha256": "45da2823bf651aa888a5406c165dc2f210ee37115f40f4ae2f87b81903287928", "mode": "0644", "origin": "git:322978db76447c3251366a1ec15d3dae9da49c5a:integrations/patchboard/apps/server/test/wave133-linked-folder-stale.test.mjs"}]
Expected hashes: [{"path": "integrations/patchboard/apps/server/test/wave134-multi-connector-stale.test.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "63e1ef2f81485e08aa9a7860241b6b8c2b6dfe5c87366b9482d428c098ab17df", "mode": "0644"}]

*** Begin Patch
*** Update File: integrations/patchboard/apps/server/test/wave134-multi-connector-stale.test.mjs
@@
 import {reconcileBoardAdoptionTail,verifyAdoptedDocumentCapture} from "../src/board-adoption-reconcile.ts";
 import {CanvasConflict,CanvasInvalid,CanvasPermissionDenied,listCanvasEntities,jazzCanvasStorageId} from "../src/canvas-entity-service.ts";
 import {patchCanvasMarkdown} from "../src/canvas-versioned-patch.ts";
-import {fixture,inventory} from "./helpers/wave133-linked-folder-fixture.mjs";
+import {fixture,inventory} from "./helpers/wave134-multi-connector-fixture.mjs";
 process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
[SINGLE SPACE PATCH CONTEXT LINE]
-for(const stale of ["connector-version","connector-endpoint","connector-deleted","connector-style","connector-parent","folder-version","folder-label","folder-deleted","folder-parent","note-parent","edited-version","root-version","extra-participant"])test("Wave133 stale canonical "+stale+" rejects atomically",async()=>{
-  const path=await mkdtemp(join(tmpdir(),"wave133-stale-"));
+for(const stale of ["connector-version","connector-endpoint","connector-deleted","connector-style","connector-parent","second-version","second-endpoint","second-deleted","second-style","second-parent","folder-version","folder-label","folder-deleted","folder-parent","note-parent","third-parent","third-version","edited-version","root-version","extra-participant"])test("Wave134 stale canonical "+stale+" rejects atomically",async()=>{
+  const path=await mkdtemp(join(tmpdir(),"wave134-stale-"));
   const server=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
-  const {boardId,actorId,folder,root,middle,leaf,initial,command}=fixture();
+  const {boardId,actorId,folder,root,middle,leaf,third,secondLink,initial,command}=fixture();
   try{
     await adoptCapturedBoard(server.db,initial);
     const other=uid();
-    if(stale==="edited-version"||stale==="root-version"){
-      await patchCanvasMarkdown(server.db,{boardId,actorId,id:stale==="root-version"?root:leaf,expectedVersion:1,requestId:"peer-change",patch:{content_markdown:"Peer changed body"}});
-    }else if(stale.startsWith("folder-")||stale==="note-parent"){
-      const row=await server.db.one(app.canvasEntities.where({id:jazzCanvasStorageId(stale==="note-parent"?root:folder)}));
+    if(stale==="edited-version"||stale==="root-version"||stale==="third-version"){
+      await patchCanvasMarkdown(server.db,{boardId,actorId,id:stale==="root-version"?root:stale==="third-version"?third:leaf,expectedVersion:1,requestId:"peer-change",patch:{content_markdown:"Peer changed body"}});
+    }else if(stale.startsWith("folder-")||stale==="note-parent"||stale==="third-parent"){
+      const row=await server.db.one(app.canvasEntities.where({id:jazzCanvasStorageId(stale==="note-parent"?root:stale==="third-parent"?third:folder)}));
       const patch=stale==="folder-version"?{version:2,payload:{...row.payload,version:2}}:
         stale==="folder-deleted"?{deleted:true}:
         stale==="folder-label"?{payload:{...row.payload,label:{markdown:"Independent folder rename"}}}:
-        {payload:{...row.payload,parentId:stale==="note-parent"?null:root}};
+        {payload:{...row.payload,parentId:stale.endsWith("note-parent")||stale==="third-parent"?null:root}};
       await server.db.update(app.canvasEntities,row.id,patch).wait({tier:"global"});
-    }else if(stale.startsWith("connector-")){
-      const row=await server.db.one(app.canvasEntities.where({id:jazzCanvasStorageId(middle)}));
-      const patch=stale==="connector-version"?{version:2,payload:{...row.payload,version:2}}:
-        stale==="connector-deleted"?{deleted:true}:
-        stale==="connector-endpoint"?{payload:{...row.payload,source:leaf,target:root}}:
-        stale==="connector-parent"?{payload:{...row.payload,parentId:other}}:
+    }else if(stale.startsWith("connector-")||stale.startsWith("second-")){
+      const row=await server.db.one(app.canvasEntities.where({id:jazzCanvasStorageId(stale.startsWith("second-")?secondLink:middle)}));
+      const change=stale.split("-")[1];
+      const patch=change==="version"?{version:2,payload:{...row.payload,version:2}}:
+        change==="deleted"?{deleted:true}:
+        change==="endpoint"?{payload:{...row.payload,source:leaf,target:root}}:
+        change==="parent"?{payload:{...row.payload,parentId:other}}:
         {payload:{...row.payload,style:{...row.payload.style,strokeColor:"#112233"}}};
       await server.db.update(app.canvasEntities,row.id,patch).wait({tier:"global"});
     }else{
@@
     await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,initial),CanvasConflict);
     assert.deepEqual(await inventory(server.db,boardId),before);
     assert.equal(before[1].length,0);
-    console.log("WAVE133_STALE_LINKED_FOLDER_PASS",stale);
+    console.log("WAVE134_STALE_MULTI_CONNECTOR_PASS",stale);
   }finally{await server.close();await rm(path,{recursive:true,force:true})}
 });
*** End Patch
