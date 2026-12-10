<!-- Archival display only: replace each standalone [SINGLE SPACE PATCH CONTEXT LINE] line with one U+0020 and remove this header to reproduce exact worker input. Original SHA256 8b7cfc71491f042594bd96d23e5d8774fa8218f2258051bc5d5ba1a515515e16. -->
# Wave 134 exact implementation packet 04
Pinned base: 322978db76447c3251366a1ec15d3dae9da49c5a. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Actual Jazz SQLite six-row fixture; one immutable root folder, three notes, distinct connector pairs. Both canonical links and all five exact parent links, single edited note v2, restoration v3 still fixes participant. Exact cold receipt replay, stale hash/count/sequence and Viewer denial, no second participant including third note, duplicate/reverse pair and second connector mutation denied before writes. Canonical verifier and transaction unchanged.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/322978db/docs/migration/wave133/acceptance.md; https://github.com/drunkod/dim0/blob/fb25db47/docs/migration/wave132/acceptance.md
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "integrations/patchboard/apps/server/test/helpers/wave134-multi-connector-fixture.mjs", "sha256": "abb43b19f3b71ad9775c472f6a7645314dfe76f7bb29df1f7072ecab732ceff8", "mode": "0644", "origin": "git:322978db76447c3251366a1ec15d3dae9da49c5a:integrations/patchboard/apps/server/test/helpers/wave133-linked-folder-fixture.mjs"}, {"path": "integrations/patchboard/apps/server/test/wave134-multi-connector-verifier.test.mjs", "sha256": "139e87a78fd8a26dd3a7495eeeaf8c3023c5f2326bfc95bebec408d79357b873", "mode": "0644", "origin": "git:322978db76447c3251366a1ec15d3dae9da49c5a:integrations/patchboard/apps/server/test/wave133-linked-folder-verifier.test.mjs"}]
Expected hashes: [{"path": "integrations/patchboard/apps/server/test/helpers/wave134-multi-connector-fixture.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "891e91691e33b66c34d16f824bccddef2f9eadfbab36371dcb4cd9f87f30970e", "mode": "0644"}, {"path": "integrations/patchboard/apps/server/test/wave134-multi-connector-verifier.test.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "6fc72601103eed8561018ce26812fe9a5eb7a8613e1f4c3ed98ea2957a2688be", "mode": "0644"}]

*** Begin Patch
*** Update File: integrations/patchboard/apps/server/test/helpers/wave134-multi-connector-fixture.mjs
@@
 import {randomUUID as uid} from "node:crypto";
 import {app} from "@patchboard/jazz-schema";
 export const fixture=()=>{
-  const boardId=uid(),actorId=uid(),folder=uid().replace(/-/g,""),root=uid().replace(/-/g,""),middle=uid().replace(/-/g,""),leaf=uid().replace(/-/g,"");
+  const boardId=uid(),actorId=uid(),folder=uid().replace(/-/g,""),root=uid().replace(/-/g,""),middle=uid().replace(/-/g,""),leaf=uid().replace(/-/g,""),third=uid().replace(/-/g,""),secondLink=uid().replace(/-/g,"");
   const payload=(id,patch)=>({id,graphUid:boardId,type:"note",version:7,style:{type:"sheet",groupIds:[]},label:{markdown:id,color:"#abcdef"},
     content:{markdown:"Original body",language:"plain"},properties:{nodePosition:{type:"position",position:{x:1,y:2}}},...patch});
   const anchor=(x,y)=>({type:"position",position:{x,y},isLocalOffset:true});
@@
     {kind:"node",payload:payload(leaf,{parentId:folder})},
     {kind:"node",payload:payload(root,{parentId:folder,content:{markdown:"Untouched note",language:"plain"}})},
     {kind:"link",payload:{id:middle,graphUid:boardId,type:"link",version:7,source:root,target:leaf,parentId:folder,label:{markdown:"Connector"},style:{groupIds:[],strokeColor:"#abcdef"},properties:{startPoint:anchor(100,40),endPoint:anchor(0,40),edgeControlPoint:{type:"position"}},createdAt:"2026-01-01T00:00:00.000Z"}},
+    {kind:"node",payload:payload(third,{parentId:folder,content:{markdown:"Third unchanged note",language:"plain"}})},
+    {kind:"link",payload:{id:secondLink,graphUid:boardId,type:"link",version:7,source:leaf,target:third,parentId:folder,label:{markdown:"Second connector"},style:{groupIds:[],strokeColor:"#123456"},properties:{startPoint:anchor(100,40),endPoint:anchor(0,40),edgeControlPoint:{type:"position"}},createdAt:"2026-01-02T00:00:00.000Z"}},
     {kind:"node",payload:payload(folder,{style:{type:"folder",groupIds:[]},label:{markdown:"Original folder",color:"#abcdef"}})},
   ];
-  const initial={boardId,actorId,title:"Root folder with two notes and an immutable connector",requestId:"initial",capturedSeq:4,entities};
+  const initial={boardId,actorId,title:"Root folder with three notes and two immutable connectors",requestId:"initial",capturedSeq:4,entities};
   const previous=entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}));
   const change=(id,patch)=>entities.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row);
   const desired=change(leaf,{content:{markdown:"Saved while held",language:"plain"}});
-  return {boardId,actorId,folder,root,middle,leaf,initial,previous,entities,desired,change,command:{initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"tail",entities:desired}};
+  return {boardId,actorId,folder,root,middle,leaf,third,secondLink,initial,previous,entities,desired,change,command:{initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"tail",entities:desired}};
 };
 export const inventory=async(db,boardId)=>Promise.all([app.canvasEntities,app.canvasBatchReceipts,app.boardAdoptionReceipts,app.canvasNoteRevisionHeads,app.canvasNoteRevisions].map(async table=>(await db.all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));
*** End Patch

*** Begin Patch
*** Update File: integrations/patchboard/apps/server/test/wave134-multi-connector-verifier.test.mjs
@@
 import {reconcileBoardAdoptionTail,verifyAdoptedDocumentCapture} from "../src/board-adoption-reconcile.ts";
 import {CanvasConflict,CanvasInvalid,CanvasPermissionDenied,listCanvasEntities,jazzCanvasStorageId} from "../src/canvas-entity-service.ts";
 import {patchCanvasMarkdown} from "../src/canvas-versioned-patch.ts";
-import {fixture,inventory} from "./helpers/wave133-linked-folder-fixture.mjs";
+import {fixture,inventory} from "./helpers/wave134-multi-connector-fixture.mjs";
 process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
[SINGLE SPACE PATCH CONTEXT LINE]
-test("Wave133 exact linked folder capture, immutable connector replay and fixed participant",async()=>{
-  const path=await mkdtemp(join(tmpdir(),"wave133-linked-folder-"));
+test("Wave134 exact multi-connector capture, immutable connector replay and fixed participant",async()=>{
+  const path=await mkdtemp(join(tmpdir(),"wave134-linked-folder-"));
   const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
   let server=await open();
-  const {boardId,actorId,folder,root,middle,leaf,initial,previous,entities,desired,change,command}=fixture();
+  const {boardId,actorId,folder,root,middle,leaf,third,secondLink,initial,previous,entities,desired,change,command}=fixture();
   const verify=tail=>verifyAdoptedDocumentCapture(server.db,initial,tail);
   const current=()=>listCanvasEntities(server.db,boardId,actorId);
   const baseline=rows=>rows.map(({kind,version,payload})=>({kind,version,payload}));
   try{
     const initialReceipt=await adoptCapturedBoard(server.db,initial);
-    assert.deepEqual(initialReceipt,{boardId,adopted:true,replayed:false,capturedSeq:4,entityCount:4});
+    assert.deepEqual(initialReceipt,{boardId,adopted:true,replayed:false,capturedSeq:4,entityCount:6});
     const original=await current(),before=await inventory(server.db,boardId);
     assert.deepEqual(await verify(),{boardId,verified:true,documentCount:0});
     const viewer=uid();await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"},{id:uid()}).wait({tier:"global"});
     await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,{...initial,actorId:viewer}),CanvasPermissionDenied);
     await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,initial:{...initial,actorId:viewer}}),CanvasPermissionDenied);
     const both=desired.map(r=>r.payload.id===root?{...r,payload:{...r.payload,content:{markdown:"Second edit",language:"plain"}}}:r);
-    for(const invalid of [both,change(middle,{source:leaf,target:root}),change(middle,{target:uid()}),change(middle,{label:{markdown:"Renamed"}}),
+    for(const invalid of [both,change(secondLink,{source:leaf,target:root}),change(secondLink,{source:root,target:leaf}),change(secondLink,{target:uid()}),change(secondLink,{parentId:root}),change(secondLink,{style:{groupIds:[],strokeColor:"#abcdef"}}),change(third,{content:{markdown:"Second participant"}}).map(r=>r.payload.id===leaf?desired[0]:r),change(middle,{source:leaf,target:root}),change(middle,{target:uid()}),change(middle,{label:{markdown:"Renamed"}}),
       change(middle,{style:{groupIds:[],strokeColor:"#123456"}}),change(middle,{parentId:null}),
       change(leaf,{label:{markdown:"Renamed"}}),change(leaf,{parentId:null}),change(root,{parentId:leaf}),change(middle,{parentId:root}),
       change(folder,{label:{markdown:"Renamed folder"}}),change(folder,{parentId:root}),change(folder,{content:{markdown:"Folder edit"}}),[...desired,{kind:"node",payload:{...desired[0].payload,id:uid()}}]]){
@@
       assert.deepEqual(await inventory(server.db,boardId),before);
     }
     const receiptRow=await server.db.one(app.boardAdoptionReceipts.where({id:boardId}));
-    await server.db.update(app.boardAdoptionReceipts,boardId,{entityCount:3}).wait({tier:"global"});
+    await server.db.update(app.boardAdoptionReceipts,boardId,{entityCount:5}).wait({tier:"global"});
     const badCount=await inventory(server.db,boardId);
     await assert.rejects(()=>verify(),CanvasConflict);
     await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,command),CanvasConflict);
@@
     assert.equal(ack.replayed,false);
     const fence={capturedSeq:ack.capturedSeq,snapshotHash:ack.snapshotHash};
     const after=await current(),committed=await inventory(server.db,boardId);
-    for(const id of [folder,root,middle])assert.deepEqual(after.find(r=>r.id===id),original.find(r=>r.id===id));
+    for(const id of [folder,root,middle,third,secondLink])assert.deepEqual(after.find(r=>r.id===id),original.find(r=>r.id===id));
     assert.equal(after.find(r=>r.id===middle).payload.source,root);
     assert.equal(after.find(r=>r.id===middle).payload.target,leaf);
-    for(const id of [root,leaf,middle])assert.equal(after.find(r=>r.id===id).payload.parentId,folder);
+    assert.equal(after.find(r=>r.id===secondLink).payload.source,leaf);
+    assert.equal(after.find(r=>r.id===secondLink).payload.target,third);
+    for(const id of [root,leaf,middle,third,secondLink])assert.equal(after.find(r=>r.id===id).payload.parentId,folder);
     assert.deepEqual(after.find(r=>r.id===leaf),{...original.find(r=>r.id===leaf),version:2,payload:{...desired[0].payload,version:2}});
     assert.equal(committed[1].length,before[1].length+1);
     assert.deepEqual(await verify(fence),{boardId,verified:true,documentCount:0});
@@
     const restored=await current(),restoredInventory=await inventory(server.db,boardId);
     assert.equal(restored.find(r=>r.id===leaf).version,3);
     assert.deepEqual(restored.find(r=>r.id===leaf).payload,{...original.find(r=>r.id===leaf).payload,version:3});
-    for(const id of [folder,root,middle])assert.deepEqual(restored.find(r=>r.id===id),original.find(r=>r.id===id));
+    for(const id of [folder,root,middle,third,secondLink])assert.deepEqual(restored.find(r=>r.id===id),original.find(r=>r.id===id));
     const restoredFence={capturedSeq:6,snapshotHash:restoredReceipt.snapshotHash};
     await assert.rejects(()=>verify(fence),CanvasConflict);
     assert.deepEqual(await verify(restoredFence),{boardId,verified:true,documentCount:0});
@@
     await assert.rejects(()=>verify(finalFence),CanvasConflict);
     assert.deepEqual(await reconcileBoardAdoptionTail(server.db,command),{...ack,replayed:true});
     assert.deepEqual(await inventory(server.db,boardId),changed);
-    console.log("WAVE133_LINKED_FOLDER_REPLAY_PASS",JSON.stringify({folderVersion:1,untouchedVersion:1,connectorVersion:1,editedVersion:2,restoredVersion:3,participantFixed:true,exactReplay:true}));
+    console.log("WAVE134_MULTI_CONNECTOR_REPLAY_PASS",JSON.stringify({folderVersion:1,untouchedVersion:1,thirdVersion:1,connectorVersion:1,secondConnectorVersion:1,editedVersion:2,restoredVersion:3,participantFixed:true,exactReplay:true}));
   }finally{await server.close();await rm(path,{recursive:true,force:true})}
 });
*** End Patch
