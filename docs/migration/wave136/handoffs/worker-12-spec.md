<!-- Archival display only: replace each standalone [SINGLE SPACE PATCH CONTEXT LINE] line with one U+0020 and remove this header to reproduce exact worker input. Original SHA256 c142ad10a78c2a89fb4873e9bb539c0b0de500ea3e4e2d58d4f974cca6b0490a. -->
# Wave 136 exact implementation packet 12
Pinned base: eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Retry failed packet 5. Exact same precomputed final bytes. Apply each numbered literal patch in its own tool call; stop on first failure. Do not combine tool calls or omit context or lines.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/issues/49; https://github.com/drunkod/dim0/blob/eba95b3c/docs/migration/wave135/acceptance.md
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch once for EACH of the numbered patches, in its own tool call, in order. Never combine or omit any patch. There are 9 calls. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "integrations/patchboard/apps/server/test/helpers/wave136-nested-linked-fixture.mjs", "sha256": "891e91691e33b66c34d16f824bccddef2f9eadfbab36371dcb4cd9f87f30970e", "mode": "0644", "origin": "git:eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad:integrations/patchboard/apps/server/test/helpers/wave134-multi-connector-fixture.mjs"}, {"path": "integrations/patchboard/apps/server/test/wave136-nested-linked-verifier.test.mjs", "sha256": "26a1f1f0b4950642c629d0f56125e9147add787c01a055334cf9c9b4b6840da2", "mode": "0644", "origin": "git:eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad:integrations/patchboard/apps/server/test/wave135-linked-two-note-verifier.test.mjs"}, {"path": "integrations/patchboard/apps/server/test/wave136-nested-linked-stale.test.mjs", "sha256": "efcf01a34aa47f75dc82eafc3b19350f6052569be65ca9851a6d19389bbc70e6", "mode": "0644", "origin": "git:eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad:integrations/patchboard/apps/server/test/wave135-linked-two-note-stale.test.mjs"}]
Expected hashes: [{"path": "integrations/patchboard/apps/server/test/helpers/wave136-nested-linked-fixture.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "83940460552e941ddb77f1158e8cb1df7b056126b427dcd731b4bdbdd83c7f48", "mode": "0644"}, {"path": "integrations/patchboard/apps/server/test/wave136-nested-linked-verifier.test.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "42d4494ed32cfef9e5ceb6279ca7883d8cec0c6374611397cef585b285077469", "mode": "0644"}, {"path": "integrations/patchboard/apps/server/test/wave136-nested-linked-stale.test.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "08c79c4c947fe75dd66c9788647a1267358e97906c8ed7ba00ced9f87a7a20fa", "mode": "0644"}]

Patch 1 of 9
*** Begin Patch
*** Update File: integrations/patchboard/apps/server/test/helpers/wave136-nested-linked-fixture.mjs
@@
 import {randomUUID as uid} from "node:crypto";
 import {app} from "@patchboard/jazz-schema";
 export const fixture=()=>{
-  const boardId=uid(),actorId=uid(),folder=uid().replace(/-/g,""),root=uid().replace(/-/g,""),middle=uid().replace(/-/g,""),leaf=uid().replace(/-/g,""),third=uid().replace(/-/g,""),secondLink=uid().replace(/-/g,"");
+  const boardId=uid(),actorId=uid(),outer=uid().replace(/-/g,""),folder=uid().replace(/-/g,""),root=uid().replace(/-/g,""),middle=uid().replace(/-/g,""),leaf=uid().replace(/-/g,""),third=uid().replace(/-/g,""),secondLink=uid().replace(/-/g,"");
   const payload=(id,patch)=>({id,graphUid:boardId,type:"note",version:7,style:{type:"sheet",groupIds:[]},label:{markdown:id,color:"#abcdef"},
     content:{markdown:"Original body",language:"plain"},properties:{nodePosition:{type:"position",position:{x:1,y:2}}},...patch});
   const anchor=(x,y)=>({type:"position",position:{x,y},isLocalOffset:true});
*** End Patch

Patch 2 of 9
*** Begin Patch
*** Update File: integrations/patchboard/apps/server/test/helpers/wave136-nested-linked-fixture.mjs
@@
     {kind:"link",payload:{id:middle,graphUid:boardId,type:"link",version:7,source:root,target:leaf,parentId:folder,label:{markdown:"Connector"},style:{groupIds:[],strokeColor:"#abcdef"},properties:{startPoint:anchor(100,40),endPoint:anchor(0,40),edgeControlPoint:{type:"position"}},createdAt:"2026-01-01T00:00:00.000Z"}},
     {kind:"node",payload:payload(third,{parentId:folder,content:{markdown:"Third unchanged note",language:"plain"}})},
     {kind:"link",payload:{id:secondLink,graphUid:boardId,type:"link",version:7,source:leaf,target:third,parentId:folder,label:{markdown:"Second connector"},style:{groupIds:[],strokeColor:"#123456"},properties:{startPoint:anchor(100,40),endPoint:anchor(0,40),edgeControlPoint:{type:"position"}},createdAt:"2026-01-02T00:00:00.000Z"}},
-    {kind:"node",payload:payload(folder,{style:{type:"folder",groupIds:[]},label:{markdown:"Original folder",color:"#abcdef"}})},
+    {kind:"node",payload:payload(folder,{parentId:outer,style:{type:"folder",groupIds:[]},label:{markdown:"Original folder",color:"#abcdef"}})},
+    {kind:"node",payload:payload(outer,{style:{type:"folder",groupIds:[]},label:{markdown:"Outer folder",color:"#abcdef"}})},
   ];
-  const initial={boardId,actorId,title:"Root folder with three notes and two immutable connectors",requestId:"initial",capturedSeq:4,entities};
+  const initial={boardId,actorId,title:"Nested folder with three notes and two immutable connectors",requestId:"initial",capturedSeq:4,entities};
   const previous=entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}));
   const change=(id,patch)=>entities.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row);
   const desired=change(leaf,{content:{markdown:"Saved while held",language:"plain"}});
-  return {boardId,actorId,folder,root,middle,leaf,third,secondLink,initial,previous,entities,desired,change,command:{initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"tail",entities:desired}};
+  return {boardId,actorId,outer,folder,root,middle,leaf,third,secondLink,initial,previous,entities,desired,change,command:{initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"tail",entities:desired}};
 };
 export const inventory=async(db,boardId)=>Promise.all([app.canvasEntities,app.canvasBatchReceipts,app.boardAdoptionReceipts,app.canvasNoteRevisionHeads,app.canvasNoteRevisions].map(async table=>(await db.all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));
*** End Patch

Patch 3 of 9
*** Begin Patch
*** Update File: integrations/patchboard/apps/server/test/wave136-nested-linked-verifier.test.mjs
@@
 import {reconcileBoardAdoptionTail,verifyAdoptedDocumentCapture} from "../src/board-adoption-reconcile.ts";
 import {CanvasConflict,CanvasInvalid,CanvasPermissionDenied,listCanvasEntities,jazzCanvasStorageId} from "../src/canvas-entity-service.ts";
 import {patchCanvasMarkdown} from "../src/canvas-versioned-patch.ts";
-import {fixture,inventory} from "./helpers/wave134-multi-connector-fixture.mjs";
+import {fixture,inventory} from "./helpers/wave136-nested-linked-fixture.mjs";
 process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
[SINGLE SPACE PATCH CONTEXT LINE]
-test("Wave135 two-note atomic reconciliation, cold replay and fixed participant set",async()=>{
-  const path=await mkdtemp(join(tmpdir(),"wave135-linked-two-note-"));
+test("Wave136 nested-folder two-note atomic reconciliation, cold replay and fixed participant set",async()=>{
+  const path=await mkdtemp(join(tmpdir(),"wave136-nested-linked-"));
   const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
   let server=await open();
-  const {boardId,actorId,folder,root,middle,leaf,third,secondLink,initial,previous,entities,desired,change,command}=fixture();
+  const {boardId,actorId,outer,folder,root,middle,leaf,third,secondLink,initial,previous,entities,desired,change,command}=fixture();
   const verify=tail=>verifyAdoptedDocumentCapture(server.db,initial,tail);
   const current=()=>listCanvasEntities(server.db,boardId,actorId);
   const baseline=rows=>rows.map(({kind,version,payload})=>({kind,version,payload}));
   try{
     const initialReceipt=await adoptCapturedBoard(server.db,initial);
-    assert.deepEqual(initialReceipt,{boardId,adopted:true,replayed:false,capturedSeq:4,entityCount:6});
+    assert.deepEqual(initialReceipt,{boardId,adopted:true,replayed:false,capturedSeq:4,entityCount:7});
     const original=await current(),before=await inventory(server.db,boardId);
+    assert.equal(original.length,7);
+    assert.equal(original.find(r=>r.id===outer).payload.parentId??null,null);
+    assert.equal(original.find(r=>r.id===folder).payload.parentId,outer);
     assert.deepEqual(await verify(),{boardId,verified:true,documentCount:0});
     const viewer=uid();await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"},{id:uid()}).wait({tier:"global"});
     await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,{...initial,actorId:viewer}),CanvasPermissionDenied);
*** End Patch

Patch 4 of 9
*** Begin Patch
*** Update File: integrations/patchboard/apps/server/test/wave136-nested-linked-verifier.test.mjs
@@
     for(const invalid of [allThree,change(secondLink,{source:leaf,target:root}),change(secondLink,{source:root,target:leaf}),change(secondLink,{target:uid()}),change(secondLink,{parentId:root}),change(secondLink,{style:{groupIds:[],strokeColor:"#abcdef"}}),both.map(r=>r.payload.id===third?{...r,payload:{...r.payload,content:{markdown:"Third participant",language:"plain"}}}:r),change(middle,{source:leaf,target:root}),change(middle,{target:uid()}),change(middle,{label:{markdown:"Renamed"}}),
       change(middle,{style:{groupIds:[],strokeColor:"#123456"}}),change(middle,{parentId:null}),
       change(leaf,{label:{markdown:"Renamed"}}),change(leaf,{parentId:null}),change(root,{parentId:leaf}),change(middle,{parentId:root}),
-      change(folder,{label:{markdown:"Renamed folder"}}),change(folder,{parentId:root}),change(folder,{content:{markdown:"Folder edit"}}),[...desired,{kind:"node",payload:{...desired[0].payload,id:uid()}}]]){
+      change(outer,{label:{markdown:"Renamed outer"}}),change(outer,{parentId:folder}),change(folder,{parentId:null}),change(root,{parentId:outer}),change(secondLink,{parentId:outer}),change(folder,{label:{markdown:"Renamed folder"}}),change(folder,{parentId:root}),change(folder,{content:{markdown:"Folder edit"}}),[...desired,{kind:"node",payload:{...desired[0].payload,id:uid()}}]]){
       await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,entities:invalid}),CanvasInvalid);
       assert.deepEqual(await inventory(server.db,boardId),before);
     }
     const receiptRow=await server.db.one(app.boardAdoptionReceipts.where({id:boardId}));
-    await server.db.update(app.boardAdoptionReceipts,boardId,{entityCount:5}).wait({tier:"global"});
+    await server.db.update(app.boardAdoptionReceipts,boardId,{entityCount:6}).wait({tier:"global"});
     const badCount=await inventory(server.db,boardId);
     await assert.rejects(()=>verify(),CanvasConflict);
     await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,pairCommand),CanvasConflict);
*** End Patch

Patch 5 of 9
*** Begin Patch
*** Update File: integrations/patchboard/apps/server/test/wave136-nested-linked-verifier.test.mjs
@@
     assert.equal(ack.replayed,false);
     const fence={capturedSeq:ack.capturedSeq,snapshotHash:ack.snapshotHash};
     const after=await current(),committed=await inventory(server.db,boardId);
-    for(const id of [folder,middle,third,secondLink])assert.deepEqual(after.find(r=>r.id===id),original.find(r=>r.id===id));
+    for(const id of [outer,folder,middle,third,secondLink])assert.deepEqual(after.find(r=>r.id===id),original.find(r=>r.id===id));
+    assert.equal(after.length,7);
+    assert.equal(after.find(r=>r.id===outer).payload.parentId??null,null);
+    assert.equal(after.find(r=>r.id===folder).payload.parentId,outer);
     assert.equal(after.find(r=>r.id===middle).payload.source,root);
     assert.equal(after.find(r=>r.id===middle).payload.target,leaf);
     assert.equal(after.find(r=>r.id===secondLink).payload.source,leaf);
*** End Patch

Patch 6 of 9
*** Begin Patch
*** Update File: integrations/patchboard/apps/server/test/wave136-nested-linked-verifier.test.mjs
@@
     const restoredReceipt=await reconcileBoardAdoptionTail(server.db,restore);
     const restored=await current(),restoredInventory=await inventory(server.db,boardId);
     for(const id of [root,leaf])assert.deepEqual(restored.find(r=>r.id===id),{...original.find(r=>r.id===id),version:4,payload:{...original.find(r=>r.id===id).payload,version:4}});
-    for(const id of [folder,middle,third,secondLink])assert.deepEqual(restored.find(r=>r.id===id),original.find(r=>r.id===id));
+    for(const id of [outer,folder,middle,third,secondLink])assert.deepEqual(restored.find(r=>r.id===id),original.find(r=>r.id===id));
     const restoredFence={capturedSeq:8,snapshotHash:restoredReceipt.snapshotHash};
     await assert.rejects(()=>verify(fence),CanvasConflict);
     assert.deepEqual(await verify(restoredFence),{boardId,verified:true,documentCount:0});
*** End Patch

Patch 7 of 9
*** Begin Patch
*** Update File: integrations/patchboard/apps/server/test/wave136-nested-linked-verifier.test.mjs
@@
     await assert.rejects(()=>verify(finalFence),CanvasConflict);
     assert.deepEqual(await reconcileBoardAdoptionTail(server.db,pairCommand),{...ack,replayed:true});
     assert.deepEqual(await inventory(server.db,boardId),changed);
-    console.log("WAVE135_TWO_NOTE_REPLAY_PASS",JSON.stringify({folderVersion:1,thirdVersion:1,connectorVersion:1,secondConnectorVersion:1,editedVersions:[2,2],restoredVersions:[4,4],participantFixed:true,exactReplay:true}));
+    console.log("WAVE136_NESTED_LINKED_REPLAY_PASS",JSON.stringify({outerVersion:1,folderVersion:1,thirdVersion:1,connectorVersion:1,secondConnectorVersion:1,editedVersions:[2,2],restoredVersions:[4,4],participantFixed:true,exactReplay:true}));
   }finally{await server.close();await rm(path,{recursive:true,force:true})}
 });
*** End Patch

Patch 8 of 9
*** Begin Patch
*** Update File: integrations/patchboard/apps/server/test/wave136-nested-linked-stale.test.mjs
@@
 import {reconcileBoardAdoptionTail,verifyAdoptedDocumentCapture} from "../src/board-adoption-reconcile.ts";
 import {CanvasConflict,CanvasInvalid,CanvasPermissionDenied,listCanvasEntities,jazzCanvasStorageId} from "../src/canvas-entity-service.ts";
 import {patchCanvasMarkdown} from "../src/canvas-versioned-patch.ts";
-import {fixture,inventory} from "./helpers/wave134-multi-connector-fixture.mjs";
+import {fixture,inventory} from "./helpers/wave136-nested-linked-fixture.mjs";
 process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
[SINGLE SPACE PATCH CONTEXT LINE]
-for(const stale of ["edited-version","root-version","third-version","folder-version","connector-version","second-version","second-style"])test("Wave135 two-note tail stale canonical "+stale+" rejects atomically",async()=>{
-  const path=await mkdtemp(join(tmpdir(),"wave135-stale-"));
+for(const stale of ["edited-version","root-version","third-version","folder-version","connector-version","second-version","second-style","outer-version","outer-deleted","inner-parent","note-parent","second-parent"])test("Wave136 nested two-note tail stale canonical "+stale+" rejects atomically",async()=>{
+  const path=await mkdtemp(join(tmpdir(),"wave136-stale-"));
   const server=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
-  const {boardId,actorId,folder,root,middle,leaf,third,secondLink,initial,command}=fixture();
+  const {boardId,actorId,outer,folder,root,middle,leaf,third,secondLink,initial,command}=fixture();
   try{
     await adoptCapturedBoard(server.db,initial);
     const other=uid();
     if(stale==="edited-version"||stale==="root-version"||stale==="third-version"){
       await patchCanvasMarkdown(server.db,{boardId,actorId,id:stale==="root-version"?root:stale==="third-version"?third:leaf,expectedVersion:1,requestId:"peer-change",patch:{content_markdown:"Peer changed body"}});
-    }else if(stale.startsWith("folder-")||stale==="note-parent"||stale==="third-parent"){
+    }else if(stale.startsWith("outer-")||stale==="inner-parent"||stale==="note-parent"){
+      const row=await server.db.one(app.canvasEntities.where({id:jazzCanvasStorageId(stale.startsWith("outer-")?outer:stale==="inner-parent"?folder:root)}));
+      const patch=stale==="outer-version"?{version:2,payload:{...row.payload,version:2}}:
+        stale==="outer-deleted"?{deleted:true}:{payload:{...row.payload,parentId:stale==="inner-parent"?null:outer}};
+      await server.db.update(app.canvasEntities,row.id,patch).wait({tier:"global"});
+    }else if(stale.startsWith("folder-")||stale==="third-parent"){
       const row=await server.db.one(app.canvasEntities.where({id:jazzCanvasStorageId(stale==="note-parent"?root:stale==="third-parent"?third:folder)}));
       const patch=stale==="folder-version"?{version:2,payload:{...row.payload,version:2}}:
         stale==="folder-deleted"?{deleted:true}:
*** End Patch

Patch 9 of 9
*** Begin Patch
*** Update File: integrations/patchboard/apps/server/test/wave136-nested-linked-stale.test.mjs
@@
     await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,initial),CanvasConflict);
     assert.deepEqual(await inventory(server.db,boardId),before);
     assert.equal(before[1].length,0);
-    console.log("WAVE135_STALE_TWO_NOTE_PASS",stale);
+    console.log("WAVE136_STALE_NESTED_LINKED_PASS",stale);
   }finally{await server.close();await rm(path,{recursive:true,force:true})}
 });
*** End Patch
