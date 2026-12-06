<!-- Archival display only: replace each standalone [SINGLE SPACE PATCH CONTEXT LINE] line with one U+0020 and remove this header to reproduce exact worker input. Original SHA256 fe52bf43002e3f332dac1a5371eacca59bf2f8ac827de06115498f33f4c70db9. -->
# Wave 135 exact implementation packet 04
Pinned base: 93bf907d63afc3a1f4939a7fd9473aa599e680e3. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Seven actual Jazz atomic rejection cases for valid two-note tail including stale first and second edited note, unedited sibling, folder, and both connectors. Same full inventory of entities, batch receipts, initial receipts, note revision heads and revisions before/after; zero success tail receipts. Keep Wave134 twenty single-note stale tests unchanged.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/0c169ec7/docs/migration/wave125/acceptance.md; https://github.com/drunkod/dim0/blob/93bf907d/docs/migration/wave134/acceptance.md
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "integrations/patchboard/apps/server/test/wave135-linked-two-note-stale.test.mjs", "sha256": "63e1ef2f81485e08aa9a7860241b6b8c2b6dfe5c87366b9482d428c098ab17df", "mode": "0644", "origin": "git:93bf907d63afc3a1f4939a7fd9473aa599e680e3:integrations/patchboard/apps/server/test/wave134-multi-connector-stale.test.mjs"}]
Expected hashes: [{"path": "integrations/patchboard/apps/server/test/wave135-linked-two-note-stale.test.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "efcf01a34aa47f75dc82eafc3b19350f6052569be65ca9851a6d19389bbc70e6", "mode": "0644"}]

*** Begin Patch
*** Update File: integrations/patchboard/apps/server/test/wave135-linked-two-note-stale.test.mjs
@@
 import {fixture,inventory} from "./helpers/wave134-multi-connector-fixture.mjs";
 process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
[SINGLE SPACE PATCH CONTEXT LINE]
-for(const stale of ["connector-version","connector-endpoint","connector-deleted","connector-style","connector-parent","second-version","second-endpoint","second-deleted","second-style","second-parent","folder-version","folder-label","folder-deleted","folder-parent","note-parent","third-parent","third-version","edited-version","root-version","extra-participant"])test("Wave134 stale canonical "+stale+" rejects atomically",async()=>{
-  const path=await mkdtemp(join(tmpdir(),"wave134-stale-"));
+for(const stale of ["edited-version","root-version","third-version","folder-version","connector-version","second-version","second-style"])test("Wave135 two-note tail stale canonical "+stale+" rejects atomically",async()=>{
+  const path=await mkdtemp(join(tmpdir(),"wave135-stale-"));
   const server=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
   const {boardId,actorId,folder,root,middle,leaf,third,secondLink,initial,command}=fixture();
   try{
@@
       await server.db.insert(app.canvasEntities,{boardId,kind:"node",payload,version:1,updatedBy:actorId},{id:other}).wait({tier:"global"});
     }
     const before=await inventory(server.db,boardId);
-    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,command),CanvasConflict);
+    const entities=command.entities.map(row=>row.payload.id===root?{...row,payload:{...row.payload,content:{markdown:"Second edit",language:"plain"}}}:row);
+    // Both body edits are valid on the frozen baseline. The conflict is
+    // caused only by the actual stale canonical row, not admission.
+    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,entities}),CanvasConflict);
     await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,initial),CanvasConflict);
     assert.deepEqual(await inventory(server.db,boardId),before);
     assert.equal(before[1].length,0);
-    console.log("WAVE134_STALE_MULTI_CONNECTOR_PASS",stale);
+    console.log("WAVE135_STALE_TWO_NOTE_PASS",stale);
   }finally{await server.close();await rm(path,{recursive:true,force:true})}
 });
*** End Patch
