<!-- Archival display only: replace each standalone [SINGLE SPACE PATCH CONTEXT LINE] line with one U+0020 and remove this header to reproduce exact worker input. Original SHA256 af662d457b7d1c2f96e8f9286a87616491567a16a4a2bb2238258db27ac089dc. -->
# Wave 135 exact implementation packet 11
Pinned base: 93bf907d63afc3a1f4939a7fd9473aa599e680e3. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Retry rejected slot 6. Exact original intended bytes. Apply two literal patches to the two pinned source templates, then the third short patch to remove the obsolete retained comment. Do not combine tool calls or add back the comment. No other changes.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/93bf907d/docs/migration/wave134/acceptance.md
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each of the THREE supplied literal patches in its own tool call exactly as written, in order. The third patch is mandatory. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "integrations/patchboard/apps/server/test/wave134-multi-connector-verifier.test.mjs", "sha256": "6fc72601103eed8561018ce26812fe9a5eb7a8613e1f4c3ed98ea2957a2688be", "mode": "0644", "origin": "git:93bf907d63afc3a1f4939a7fd9473aa599e680e3:integrations/patchboard/apps/server/test/wave134-multi-connector-verifier.test.mjs"}, {"path": "integrations/patchboard/apps/server/test/wave135-linked-two-note-verifier.test.mjs", "sha256": "6fc72601103eed8561018ce26812fe9a5eb7a8613e1f4c3ed98ea2957a2688be", "mode": "0644", "origin": "git:93bf907d63afc3a1f4939a7fd9473aa599e680e3:integrations/patchboard/apps/server/test/wave134-multi-connector-verifier.test.mjs"}]
Expected hashes: [{"path": "integrations/patchboard/apps/server/test/wave134-multi-connector-verifier.test.mjs", "operation": "replace", "baseline_sha256": "6fc72601103eed8561018ce26812fe9a5eb7a8613e1f4c3ed98ea2957a2688be", "expected_sha256": "4636c87c4a2c3bfa4c35ba1027e0af49a3274a97522834364916cf557c2342d3", "mode": "0644"}, {"path": "integrations/patchboard/apps/server/test/wave135-linked-two-note-verifier.test.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "aad2ebe5b481a2d7c2659a36c6ba6d7bd8b4001262f1f28384a778b9984c49c5", "mode": "0644"}]

*** Begin Patch
*** Update File: integrations/patchboard/apps/server/test/wave134-multi-connector-verifier.test.mjs
@@
     await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,{...initial,actorId:viewer}),CanvasPermissionDenied);
     await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,initial:{...initial,actorId:viewer}}),CanvasPermissionDenied);
     const both=desired.map(r=>r.payload.id===root?{...r,payload:{...r.payload,content:{markdown:"Second edit",language:"plain"}}}:r);
-    for(const invalid of [both,change(secondLink,{source:leaf,target:root}),change(secondLink,{source:root,target:leaf}),change(secondLink,{target:uid()}),change(secondLink,{parentId:root}),change(secondLink,{style:{groupIds:[],strokeColor:"#abcdef"}}),change(third,{content:{markdown:"Second participant"}}).map(r=>r.payload.id===leaf?desired[0]:r),change(middle,{source:leaf,target:root}),change(middle,{target:uid()}),change(middle,{label:{markdown:"Renamed"}}),
+    const allThree=both.map(r=>r.payload.id===third?{...r,payload:{...r.payload,content:{markdown:"Third edit",language:"plain"}}}:r);
+    for(const invalid of [allThree,change(secondLink,{source:leaf,target:root}),change(secondLink,{source:root,target:leaf}),change(secondLink,{target:uid()}),change(secondLink,{parentId:root}),change(secondLink,{style:{groupIds:[],strokeColor:"#abcdef"}}),change(third,{content:{markdown:"Third participant"}}).map(r=>r.payload.id===leaf?desired[0]:r.payload.id===root?both.find(x=>x.payload.id===root):r),change(middle,{source:leaf,target:root}),change(middle,{target:uid()}),change(middle,{label:{markdown:"Renamed"}}),
       change(middle,{style:{groupIds:[],strokeColor:"#123456"}}),change(middle,{parentId:null}),
       change(leaf,{label:{markdown:"Renamed"}}),change(leaf,{parentId:null}),change(root,{parentId:leaf}),change(middle,{parentId:root}),
       change(folder,{label:{markdown:"Renamed folder"}}),change(folder,{parentId:root}),change(folder,{content:{markdown:"Folder edit"}}),[...desired,{kind:"node",payload:{...desired[0].payload,id:uid()}}]]){
*** End Patch

*** Begin Patch
*** Update File: integrations/patchboard/apps/server/test/wave135-linked-two-note-verifier.test.mjs
@@
 import {fixture,inventory} from "./helpers/wave134-multi-connector-fixture.mjs";
 process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
[SINGLE SPACE PATCH CONTEXT LINE]
-test("Wave134 exact multi-connector capture, immutable connector replay and fixed participant",async()=>{
-  const path=await mkdtemp(join(tmpdir(),"wave134-linked-folder-"));
+test("Wave135 two-note atomic reconciliation, cold replay and fixed participant set",async()=>{
+  const path=await mkdtemp(join(tmpdir(),"wave135-linked-two-note-"));
   const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
   let server=await open();
   const {boardId,actorId,folder,root,middle,leaf,third,secondLink,initial,previous,entities,desired,change,command}=fixture();
@@
     await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,{...initial,actorId:viewer}),CanvasPermissionDenied);
     await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,initial:{...initial,actorId:viewer}}),CanvasPermissionDenied);
     const both=desired.map(r=>r.payload.id===root?{...r,payload:{...r.payload,content:{markdown:"Second edit",language:"plain"}}}:r);
-    for(const invalid of [both,change(secondLink,{source:leaf,target:root}),change(secondLink,{source:root,target:leaf}),change(secondLink,{target:uid()}),change(secondLink,{parentId:root}),change(secondLink,{style:{groupIds:[],strokeColor:"#abcdef"}}),change(third,{content:{markdown:"Second participant"}}).map(r=>r.payload.id===leaf?desired[0]:r),change(middle,{source:leaf,target:root}),change(middle,{target:uid()}),change(middle,{label:{markdown:"Renamed"}}),
+    const pairCommand={...command,entities:both};
+    const allThree=both.map(r=>r.payload.id===third?{...r,payload:{...r.payload,content:{markdown:"Third edit",language:"plain"}}}:r);
+    for(const invalid of [allThree,change(secondLink,{source:leaf,target:root}),change(secondLink,{source:root,target:leaf}),change(secondLink,{target:uid()}),change(secondLink,{parentId:root}),change(secondLink,{style:{groupIds:[],strokeColor:"#abcdef"}}),both.map(r=>r.payload.id===third?{...r,payload:{...r.payload,content:{markdown:"Third participant",language:"plain"}}}:r),change(middle,{source:leaf,target:root}),change(middle,{target:uid()}),change(middle,{label:{markdown:"Renamed"}}),
       change(middle,{style:{groupIds:[],strokeColor:"#123456"}}),change(middle,{parentId:null}),
       change(leaf,{label:{markdown:"Renamed"}}),change(leaf,{parentId:null}),change(root,{parentId:leaf}),change(middle,{parentId:root}),
       change(folder,{label:{markdown:"Renamed folder"}}),change(folder,{parentId:root}),change(folder,{content:{markdown:"Folder edit"}}),[...desired,{kind:"node",payload:{...desired[0].payload,id:uid()}}]]){
@@
     await server.db.update(app.boardAdoptionReceipts,boardId,{entityCount:5}).wait({tier:"global"});
     const badCount=await inventory(server.db,boardId);
     await assert.rejects(()=>verify(),CanvasConflict);
-    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,command),CanvasConflict);
+    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,pairCommand),CanvasConflict);
     assert.deepEqual(await inventory(server.db,boardId),badCount);
     await server.db.update(app.boardAdoptionReceipts,boardId,{entityCount:receiptRow.entityCount}).wait({tier:"global"});
     assert.deepEqual(await inventory(server.db,boardId),before);
-    const ack=await reconcileBoardAdoptionTail(server.db,command);
+    const ack=await reconcileBoardAdoptionTail(server.db,pairCommand);
     assert.equal(ack.replayed,false);
     const fence={capturedSeq:ack.capturedSeq,snapshotHash:ack.snapshotHash};
     const after=await current(),committed=await inventory(server.db,boardId);
-    for(const id of [folder,root,middle,third,secondLink])assert.deepEqual(after.find(r=>r.id===id),original.find(r=>r.id===id));
+    for(const id of [folder,middle,third,secondLink])assert.deepEqual(after.find(r=>r.id===id),original.find(r=>r.id===id));
     assert.equal(after.find(r=>r.id===middle).payload.source,root);
     assert.equal(after.find(r=>r.id===middle).payload.target,leaf);
     assert.equal(after.find(r=>r.id===secondLink).payload.source,leaf);
     assert.equal(after.find(r=>r.id===secondLink).payload.target,third);
     for(const id of [root,leaf,middle,third,secondLink])assert.equal(after.find(r=>r.id===id).payload.parentId,folder);
     assert.deepEqual(after.find(r=>r.id===leaf),{...original.find(r=>r.id===leaf),version:2,payload:{...desired[0].payload,version:2}});
+    assert.deepEqual(after.find(r=>r.id===root),{...original.find(r=>r.id===root),version:2,payload:{...both.find(r=>r.payload.id===root).payload,version:2}});
     assert.equal(committed[1].length,before[1].length+1);
+    // Both revision heads/rows advance as part of the one transaction.
+    assert.equal(committed[3].length,before[3].length+2);
+    assert.equal(committed[4].length,before[4].length+2);
     assert.deepEqual(await verify(fence),{boardId,verified:true,documentCount:0});
     await assert.rejects(()=>verify(),CanvasConflict);
     await assert.rejects(()=>verify({...fence,snapshotHash:"0".repeat(64)}),CanvasConflict);
     await server.close();server=await open();
     assert.deepEqual(await adoptCapturedBoard(server.db,initial),{...initialReceipt,replayed:true});
-    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,command),{...ack,replayed:true});
+    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,pairCommand),{...ack,replayed:true});
     assert.deepEqual(await current(),after);
     assert.deepEqual(await inventory(server.db,boardId),committed);
     assert.deepEqual(await listCanvasEntities(server.db,boardId,viewer),after);
-    // Reverting the participant's body does not release the identity fence.
-    const restore={...command,previousCapturedSeq:5,previous:baseline(after),capturedSeq:6,requestId:"restore",entities};
+    const lateA={...pairCommand,previousCapturedSeq:5,previous:baseline(after),capturedSeq:6,requestId:"late-a",entities:both.map(r=>r.payload.id===leaf?{...r,payload:{...r.payload,content:{markdown:"Later first edit",language:"plain"}}}:r)};
+    const ackA=await reconcileBoardAdoptionTail(server.db,lateA),stateA=await current();
+    assert.equal(stateA.find(r=>r.id===leaf).version,3);
+    assert.deepEqual(stateA.find(r=>r.id===root),after.find(r=>r.id===root));
+    assert.deepEqual(await verify({capturedSeq:6,snapshotHash:ackA.snapshotHash}),{boardId,verified:true,documentCount:0});
+    const lateB={...lateA,previousCapturedSeq:6,previous:baseline(stateA),capturedSeq:7,requestId:"late-b",entities:lateA.entities.map(r=>r.payload.id===root?{...r,payload:{...r.payload,content:{markdown:"Later second edit",language:"plain"}}}:r)};
+    const ackB=await reconcileBoardAdoptionTail(server.db,lateB),stateB=await current();
+    assert.equal(stateB.find(r=>r.id===root).version,3);
+    assert.deepEqual(stateB.find(r=>r.id===leaf),stateA.find(r=>r.id===leaf));
+    assert.deepEqual(await verify({capturedSeq:7,snapshotHash:ackB.snapshotHash}),{boardId,verified:true,documentCount:0});
+    const restore={...pairCommand,previousCapturedSeq:7,previous:baseline(stateB),capturedSeq:8,requestId:"restore-both",entities};
     const restoredReceipt=await reconcileBoardAdoptionTail(server.db,restore);
     const restored=await current(),restoredInventory=await inventory(server.db,boardId);
-    assert.equal(restored.find(r=>r.id===leaf).version,3);
-    assert.deepEqual(restored.find(r=>r.id===leaf).payload,{...original.find(r=>r.id===leaf).payload,version:3});
-    for(const id of [folder,root,middle,third,secondLink])assert.deepEqual(restored.find(r=>r.id===id),original.find(r=>r.id===id));
-    const restoredFence={capturedSeq:6,snapshotHash:restoredReceipt.snapshotHash};
+    for(const id of [root,leaf])assert.deepEqual(restored.find(r=>r.id===id),{...original.find(r=>r.id===id),version:4,payload:{...original.find(r=>r.id===id).payload,version:4}});
+    for(const id of [folder,middle,third,secondLink])assert.deepEqual(restored.find(r=>r.id===id),original.find(r=>r.id===id));
+    const restoredFence={capturedSeq:8,snapshotHash:restoredReceipt.snapshotHash};
     await assert.rejects(()=>verify(fence),CanvasConflict);
     assert.deepEqual(await verify(restoredFence),{boardId,verified:true,documentCount:0});
-    const switchLeaf={...command,previousCapturedSeq:6,previous:baseline(restored),capturedSeq:7,requestId:"switch",entities:change(root,{content:{markdown:"Switch",language:"plain"}})};
+    const switchLeaf={...pairCommand,previousCapturedSeq:8,previous:baseline(restored),capturedSeq:9,requestId:"switch",entities:change(third,{content:{markdown:"Switch",language:"plain"}})};
     await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,switchLeaf),CanvasInvalid);
     assert.deepEqual(await inventory(server.db,boardId),restoredInventory);
     // A sequence-only receipt uses the same canonical hash and retains the participant.
@@
     const next=await reconcileBoardAdoptionTail(server.db,seqOnly);
     assert.equal(next.snapshotHash,restoredReceipt.snapshotHash);assert.deepEqual(await current(),restored);
     await assert.rejects(()=>verify(restoredFence),CanvasConflict);
-    const finalFence={capturedSeq:7,snapshotHash:next.snapshotHash};
+    const finalFence={capturedSeq:9,snapshotHash:next.snapshotHash};
     assert.deepEqual(await verify(finalFence),{boardId,verified:true,documentCount:0});
     // A later peer edit of the untouched sibling blocks verification but not
     // historical exact replay of the already committed first tail.
-    await patchCanvasMarkdown(server.db,{boardId,actorId,id:root,expectedVersion:1,requestId:"later-note",patch:{content_markdown:"Later peer sibling"}});
+    await patchCanvasMarkdown(server.db,{boardId,actorId,id:third,expectedVersion:1,requestId:"later-note",patch:{content_markdown:"Later peer sibling"}});
     const changed=await inventory(server.db,boardId);
     await assert.rejects(()=>verify(finalFence),CanvasConflict);
-    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,command),{...ack,replayed:true});
+    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,pairCommand),{...ack,replayed:true});
     assert.deepEqual(await inventory(server.db,boardId),changed);
-    console.log("WAVE134_MULTI_CONNECTOR_REPLAY_PASS",JSON.stringify({folderVersion:1,untouchedVersion:1,thirdVersion:1,connectorVersion:1,secondConnectorVersion:1,editedVersion:2,restoredVersion:3,participantFixed:true,exactReplay:true}));
+    console.log("WAVE135_TWO_NOTE_REPLAY_PASS",JSON.stringify({folderVersion:1,thirdVersion:1,connectorVersion:1,secondConnectorVersion:1,editedVersions:[2,2],restoredVersions:[4,4],participantFixed:true,exactReplay:true}));
   }finally{await server.close();await rm(path,{recursive:true,force:true})}
 });
*** End Patch

*** Begin Patch
*** Update File: integrations/patchboard/apps/server/test/wave135-linked-two-note-verifier.test.mjs
@@
     const switchLeaf={...pairCommand,previousCapturedSeq:8,previous:baseline(restored),capturedSeq:9,requestId:"switch",entities:change(third,{content:{markdown:"Switch",language:"plain"}})};
     await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,switchLeaf),CanvasInvalid);
     assert.deepEqual(await inventory(server.db,boardId),restoredInventory);
-    // A sequence-only receipt uses the same canonical hash and retains the participant.
     const seqOnly={...switchLeaf,requestId:"seq-only",entities};
     const next=await reconcileBoardAdoptionTail(server.db,seqOnly);
     assert.equal(next.snapshotHash,restoredReceipt.snapshotHash);assert.deepEqual(await current(),restored);
*** End Patch
