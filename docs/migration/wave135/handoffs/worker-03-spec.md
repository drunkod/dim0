<!-- Archival display only: replace each standalone [SINGLE SPACE PATCH CONTEXT LINE] line with one U+0020 and remove this header to reproduce exact worker input. Original SHA256 0b9dac2b9f93663288beb7a6e717e6c7f4ca9dad65d2abaa13b1af69435f2f53. -->
# Wave 135 exact implementation packet 03
Pinned base: 93bf907d63afc3a1f4939a7fd9473aa599e680e3. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Actual IDB initial and tail acknowledgement loss, cold replay of both edits in one batch; exact two body changes, both advance v2, four immutable canonical rows. One explicit verifier rejection and six separately corrupted canonical records prevent cutover, exact journal retained; recover both local bodies, registry flips only after all-six canonical equality. Existing single/no-edit browser tests remain.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/0c169ec7/docs/migration/wave125/acceptance.md; https://github.com/drunkod/dim0/blob/93bf907d/docs/migration/wave134/acceptance.md
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "webui/src/features/board/jazz/jazz-adoption-linked-two-note-replay.test.ts", "sha256": "d07c48bcd4b13c13f5118e3f2333e9954e806fe1eb614e3642b46a93a4957b64", "mode": "0644", "origin": "git:93bf907d63afc3a1f4939a7fd9473aa599e680e3:webui/src/features/board/jazz/jazz-adoption-multi-connector-replay.test.ts"}]
Expected hashes: [{"path": "webui/src/features/board/jazz/jazz-adoption-linked-two-note-replay.test.ts", "operation": "create", "baseline_sha256": null, "expected_sha256": "8a40194c27a62c329ac362427875b4166af3a57ea3b1dc047441f359040bddaf", "mode": "0644"}]

*** Begin Patch
*** Update File: webui/src/features/board/jazz/jazz-adoption-linked-two-note-replay.test.ts
@@
 }
 afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks()})
[SINGLE SPACE PATCH CONTEXT LINE]
-for(const edited of [false,true])it("production linked folder frozen initial and tail replay, receipt-bound cutover, leaf edited="+edited,async()=>{
-  const dbName="wave134-adoption-multi-connector-replay-"+crypto.randomUUID()
+it("production linked folder two body edits: exact frozen initial/tail and all-six cutover fence",async()=>{
+  const edited=true
+  const dbName="wave135-adoption-linked-two-note-replay-"+crypto.randomUUID()
   let engine=await IndexedDbEngine.open(dbName)
   const {meta,boardId,folderId,rootId,childId,linkId,thirdId,secondLinkId,content}=fixture()
   let persistence=new BoardPersistence(boardId,{engine})
@@
       initialBytes.push(body)
       if(!first){
         first=structuredClone(command);canonical=versioned(first.entities)
-        if(edited){
-          const batch={id:crypto.randomUUID(),clientId:"second-local-tab",ts:1001,origin:"history",
-            ops:[{type:"node.update",id:asNodeId(childId),patch:{content:"Edited while acknowledgement held"},prev:{content:"Original local subpage body"}}]} as OpBatch
-          persistence.record(batch);await persistence.flush()
-        }
+        const batch={id:crypto.randomUUID(),clientId:"second-local-tab",ts:1001,origin:"history",
+          ops:[{type:"node.update",id:asNodeId(childId),patch:{content:"Edited while acknowledgement held"},prev:{content:"Original local subpage body"}},
+            {type:"node.update",id:asNodeId(rootId),patch:{content:"Second note saved while held"},prev:{content:"Untouched note body"}}]} as OpBatch
+        persistence.record(batch);await persistence.flush()
         throw Error("Lost initial acknowledgement")
       }
       expect(body).toBe(initialBytes[0]);expect(command).toEqual(first)
@@
       if(!tail){
         tail=structuredClone(command)
         expect(tail.initial).toEqual(first);expect(tail.previous).toEqual(canonical)
-        for(const id of [folderId,rootId,linkId,thirdId,secondLinkId])expect(tail.entities.find(r=>r.payload.id===id)).toEqual(first!.entities.find(r=>r.payload.id===id))
-        expect(tail.entities.find(r=>r.payload.id===childId)?.payload.parentId).toBe(folderId)
+        for(const id of [folderId,linkId,thirdId,secondLinkId])expect(tail.entities.find(r=>r.payload.id===id)).toEqual(first!.entities.find(r=>r.payload.id===id))
+        for(const [id,body] of [[childId,"Edited while acknowledgement held"],[rootId,"Second note saved while held"]]){
+          const original=first!.entities.find(r=>r.payload.id===id)!
+          const after=tail.entities.find(r=>r.payload.id===id)!
+          expect(after.payload.parentId).toBe(folderId)
+          expect({...after,payload:{...after.payload,version:original.payload.version,content:original.payload.content}}).toEqual(original)
+          expect(after.payload.content).toMatchObject({markdown:body})
+        }
         canonical=expectedAdoptionTail(canonical,tail.entities);tailHash=await adoptionSnapshotHash(canonical)
         throw Error("Lost tail acknowledgement")
       }
@@
     expect(new Set(initialBytes).size).toBe(1);expect(initialBytes).toHaveLength(edited?10:9)
     expect(tailBytes).toHaveLength(edited?2:0);if(edited)expect(tailBytes[0]).toBe(tailBytes[1])
     expect(verifyCalls).toEqual(Array(8).fill(initialBytes[0]));expect(canonicalReads).toBe(7)
-    for(const id of [folderId,rootId,linkId,thirdId,secondLinkId])expect(canonical.find(r=>r.payload.id===id)).toEqual(versioned(first!.entities).find(r=>r.payload.id===id))
+    for(const id of [folderId,linkId,thirdId,secondLinkId])expect(canonical.find(r=>r.payload.id===id)).toEqual(versioned(first!.entities).find(r=>r.payload.id===id))
     expect(canonical.find(r=>r.payload.id===childId)).toMatchObject({version:edited?2:1,payload:{parentId:folderId,content:{markdown:edited?"Edited while acknowledgement held":"Original local subpage body"}}})
-    expect((await persistence.captureForAdoption()).content.nodes.find(n=>n.id===childId)?.content).toBe(edited?"Edited while acknowledgement held":"Original local subpage body")
+    expect(canonical.find(r=>r.payload.id===rootId)).toMatchObject({version:2,payload:{parentId:folderId,content:{markdown:"Second note saved while held"}}})
+    const local=await persistence.captureForAdoption()
+    expect(local.content.nodes.find(n=>n.id===childId)?.content).toBe("Edited while acknowledgement held")
+    expect(local.content.nodes.find(n=>n.id===rootId)?.content).toBe("Second note saved while held")
   }finally{persistence.close();engine.close()}
 })
*** End Patch
