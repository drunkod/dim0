# Wave135 corrective packet 14
Issue https://github.com/drunkod/dim0/issues/112. Existing revision policy: https://github.com/drunkod/dim0/blob/93bf907d/integrations/patchboard/apps/server/src/canvas-note-revisions.ts#L13-L24. Pinned base 93bf907d63afc3a1f4939a7fd9473aa599e680e3. Exact fixture-only correction for existing Sheet exclusion. Authorized input inventory [{"path": "integrations/patchboard/apps/server/test/wave135-linked-two-note-verifier.test.mjs", "sha256": "aad2ebe5b481a2d7c2659a36c6ba6d7bd8b4001262f1f28384a778b9984c49c5", "mode": "0644", "origin": "verified worker-11 output at pinned base 93bf907d63afc3a1f4939a7fd9473aa599e680e3"}]. Expected hash 26a1f1f0b4950642c629d0f56125e9147add787c01a055334cf9c9b4b6840da2. Use apply_patch with the literal patch below exactly once inside your isolated workspace. No external reads, independent design, tests, builds, dependencies, git, or delegation. Stop on failure.

*** Begin Patch
*** Update File: integrations/patchboard/apps/server/test/wave135-linked-two-note-verifier.test.mjs
@@
     assert.deepEqual(after.find(r=>r.id===leaf),{...original.find(r=>r.id===leaf),version:2,payload:{...desired[0].payload,version:2}});
     assert.deepEqual(after.find(r=>r.id===root),{...original.find(r=>r.id===root),version:2,payload:{...both.find(r=>r.payload.id===root).payload,version:2}});
     assert.equal(committed[1].length,before[1].length+1);
-    // Both revision heads/rows advance as part of the one transaction.
-    assert.equal(committed[3].length,before[3].length+2);
-    assert.equal(committed[4].length,before[4].length+2);
+    // Existing revision policy excludes Sheet-style notes. Do not invent
+    // restore history during adoption; all version and receipt fences remain.
+    assert.deepEqual(committed[3],before[3]);
+    assert.deepEqual(committed[4],before[4]);
     assert.deepEqual(await verify(fence),{boardId,verified:true,documentCount:0});
     await assert.rejects(()=>verify(),CanvasConflict);
     await assert.rejects(()=>verify({...fence,snapshotHash:"0".repeat(64)}),CanvasConflict);
*** End Patch
