<!-- Archival display only: replace each standalone [SINGLE SPACE PATCH CONTEXT LINE] line with one U+0020 and remove this header to reproduce exact worker input. Original SHA256 26e9a791b1da3704c3063ba390cdc2858f581764938de4085e942de1c5f72de2. -->
# Wave 136 exact implementation packet 03
Pinned base: eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Actual IDB two-note exact retry, lost initial/tail acknowledgement and seven independent canonical row mismatch cutover fences. Restore only after all-seven exact owner snapshot, same board ID. Include centrally traced route contract and exact nested active leaf/Close assertions for actual Helium.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/eba95b3c/docs/migration/wave135/acceptance.md; https://github.com/drunkod/dim0/blob/93bf907d/docs/migration/wave134/acceptance.md
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "webui/src/features/board/jazz/jazz-adoption-nested-linked-replay.test.ts", "sha256": "8a40194c27a62c329ac362427875b4166af3a57ea3b1dc047441f359040bddaf", "mode": "0644", "origin": "git:eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad:webui/src/features/board/jazz/jazz-adoption-linked-two-note-replay.test.ts"}, {"path": "docs/migration/wave136/112-route-and-capture.md", "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", "mode": "0644", "origin": "empty placeholder"}]
Expected hashes: [{"path": "webui/src/features/board/jazz/jazz-adoption-nested-linked-replay.test.ts", "operation": "create", "baseline_sha256": null, "expected_sha256": "2e581748d5d6abcd25948b9290f3ae09a062b3b3ec3719e81bb265877fb051c4", "mode": "0644"}, {"path": "docs/migration/wave136/112-route-and-capture.md", "operation": "create", "baseline_sha256": null, "expected_sha256": "e66a74069b04bfa2712a464a7d1fec62553ead827a7fb57c1e46b748e01bb36f", "mode": "0644"}]

*** Begin Patch
*** Update File: webui/src/features/board/jazz/jazz-adoption-nested-linked-replay.test.ts
@@
 vi.mock("./jazz-auth-client",()=>({currentJazzIdentity:vi.fn()}))
 const identity={id:crypto.randomUUID(),accountId:crypto.randomUUID(),name:"Fixture owner"}
 const fixture=()=>{
-  const meta=newLocalBoard("Root folder with three linked notes",1000),boardId=meta.id
-  const folderId=crypto.randomUUID().replace(/-/g,""),rootId=crypto.randomUUID().replace(/-/g,""),childId=crypto.randomUUID().replace(/-/g,""),linkId=crypto.randomUUID().replace(/-/g,""),thirdId=crypto.randomUUID().replace(/-/g,""),secondLinkId=crypto.randomUUID().replace(/-/g,"")
+  const meta=newLocalBoard("Nested folder with three linked notes",1000),boardId=meta.id
+  const outerId=crypto.randomUUID().replace(/-/g,""),folderId=crypto.randomUUID().replace(/-/g,""),rootId=crypto.randomUUID().replace(/-/g,""),childId=crypto.randomUUID().replace(/-/g,""),linkId=crypto.randomUUID().replace(/-/g,""),thirdId=crypto.randomUUID().replace(/-/g,""),secondLinkId=crypto.randomUUID().replace(/-/g,"")
   const make=(id:string,x:number,content:string)=>({
     id,type:"sheet",x,y:2,w:100,h:80,z:0,angle:0,content,style:{},groups:[],
     data:{noteType:"note",styleType:"sheet",version:1,graphUid:boardId,properties:{},parentId:folderId,label:{markdown:id}},
   }) as unknown as BoardContent["nodes"][number]
   const edge={id:linkId,pathStyle:"straight",z:1,source:{nodeId:rootId,localOffset:{x:100,y:40}},target:{nodeId:childId,localOffset:{x:0,y:40}},content:"Original connector",style:{strokeColor:"#abcdef"},groups:[],data:{version:1,createdAt:"2026-01-01T00:00:00.000Z",graphUid:boardId,parentId:folderId}} as unknown as BoardContent["edges"][number]
   const content:BoardContent={schemaVersion:1 as BoardContent["schemaVersion"],nodes:[
-    {...make(folderId,1,""),type:"folder",data:{...make(folderId,1,"").data,styleType:"folder",parentId:null,label:{markdown:"Original folder"}}} as BoardContent["nodes"][number],
+    {...make(folderId,1,""),type:"folder",data:{...make(folderId,1,"").data,styleType:"folder",parentId:outerId,label:{markdown:"Original folder"}}} as BoardContent["nodes"][number],
+    {...make(outerId,1,""),type:"folder",data:{...make(outerId,1,"").data,styleType:"folder",parentId:null,label:{markdown:"Outer folder"}}} as BoardContent["nodes"][number],
     make(rootId,1,"Untouched note body"),
     make(childId,200,"Original local subpage body"),
     make(thirdId,400,"Third unchanged note"),
   ],edges:[edge,{...structuredClone(edge),id:secondLinkId as typeof edge.id,source:{nodeId:asNodeId(childId),localOffset:{x:100,y:40}},target:{nodeId:asNodeId(thirdId),localOffset:{x:0,y:40}},content:"Second connector",z:2}],groups:[]}
-  return {meta,boardId,folderId,rootId,childId,linkId,thirdId,secondLinkId,content}
+  return {meta,boardId,outerId,folderId,rootId,childId,linkId,thirdId,secondLinkId,content}
 }
[SINGLE SPACE PATCH CONTEXT LINE]
 const versioned=(rows:JazzAdoptionCommand["entities"]):JazzAdoptionReconcileCommand["previous"]=>rows.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
@@
 }
 afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks()})
[SINGLE SPACE PATCH CONTEXT LINE]
-it("production linked folder two body edits: exact frozen initial/tail and all-six cutover fence",async()=>{
+it("production linked folder two body edits: exact frozen initial/tail and all-seven cutover fence",async()=>{
   const edited=true
-  const dbName="wave135-adoption-linked-two-note-replay-"+crypto.randomUUID()
+  const dbName="wave136-adoption-nested-linked-replay-"+crypto.randomUUID()
   let engine=await IndexedDbEngine.open(dbName)
-  const {meta,boardId,folderId,rootId,childId,linkId,thirdId,secondLinkId,content}=fixture()
+  const {meta,boardId,outerId,folderId,rootId,childId,linkId,thirdId,secondLinkId,content}=fixture()
   let persistence=new BoardPersistence(boardId,{engine})
   let first:JazzAdoptionCommand|undefined,tail:JazzAdoptionReconcileCommand|undefined
   let canonical:ReturnType<typeof versioned>=[],tailHash:string|undefined,canonicalReads=0
@@
       initialBytes.push(body)
       if(!first){
         first=structuredClone(command);canonical=versioned(first.entities)
+        expect(first.entities).toHaveLength(7)
+        expect(first.entities.find(r=>r.payload.id===outerId)?.payload.parentId).toBeNull()
+        expect(first.entities.find(r=>r.payload.id===folderId)?.payload.parentId).toBe(outerId)
         const batch={id:crypto.randomUUID(),clientId:"second-local-tab",ts:1001,origin:"history",
           ops:[{type:"node.update",id:asNodeId(childId),patch:{content:"Edited while acknowledgement held"},prev:{content:"Original local subpage body"}},
             {type:"node.update",id:asNodeId(rootId),patch:{content:"Second note saved while held"},prev:{content:"Untouched note body"}}]} as OpBatch
@@
         throw Error("Lost initial acknowledgement")
       }
       expect(body).toBe(initialBytes[0]);expect(command).toEqual(first)
-      return Response.json({boardId,adopted:true,replayed:true,capturedSeq:first.capturedSeq,entityCount:6})
+      return Response.json({boardId,adopted:true,replayed:true,capturedSeq:first.capturedSeq,entityCount:7})
     }
     if(url.endsWith("/boards/adopt/reconcile")){
       expect(edited).toBe(true)
@@
       if(!tail){
         tail=structuredClone(command)
         expect(tail.initial).toEqual(first);expect(tail.previous).toEqual(canonical)
-        for(const id of [folderId,linkId,thirdId,secondLinkId])expect(tail.entities.find(r=>r.payload.id===id)).toEqual(first!.entities.find(r=>r.payload.id===id))
+        for(const id of [outerId,folderId,linkId,thirdId,secondLinkId])expect(tail.entities.find(r=>r.payload.id===id)).toEqual(first!.entities.find(r=>r.payload.id===id))
         for(const [id,body] of [[childId,"Edited while acknowledgement held"],[rootId,"Second note saved while held"]]){
           const original=first!.entities.find(r=>r.payload.id===id)!
           const after=tail.entities.find(r=>r.payload.id===id)!
@@
       await checkLocal()
       expect(url.endsWith(boardId)).toBe(true)
       canonicalReads++
-      // Every one of the six rows participates in the cutover fence.
-      const corruptId=[folderId,rootId,childId,linkId,thirdId,secondLinkId][canonicalReads-1]
+      // Every one of the seven rows participates in the cutover fence.
+      const corruptId=[outerId,folderId,rootId,childId,linkId,thirdId,secondLinkId][canonicalReads-1]
       const rows=corruptId?canonical.map(row=>row.payload.id===corruptId?{...row,payload:{...row.payload,label:{markdown:"Independent change"}}}:row):canonical
       return Response.json({board_id:boardId,role:"owner",entities:rows.map(row=>({...row,id:row.payload.id,boardId,updatedBy:identity.accountId}))})
     }
@@
     await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow(/HTTP 409/)
     const retained=await engine.get("sync_meta",boardId)
     await checkLocal();await reopen();expect(await engine.get("sync_meta",boardId)).toEqual(retained)
-    for(let i=0;i<6;i++){
+    for(let i=0;i<7;i++){
       await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow("The Jazz board changed independently.")
       const unchanged=await engine.get("sync_meta",boardId)
       await checkLocal();await reopen();expect(await engine.get("sync_meta",boardId)).toEqual(unchanged)
@@
     const result=await promoteLocalJazzBoard(boardId,identity)
     expect(result).toEqual({boardId,capturedSeq:edited?5:4})
     expect((await registry().getBoard(boardId))).toMatchObject({id:boardId,kind:"synced",jazzAdoptedAccountId:identity.accountId})
-    expect(new Set(initialBytes).size).toBe(1);expect(initialBytes).toHaveLength(edited?10:9)
+    expect(new Set(initialBytes).size).toBe(1);expect(initialBytes).toHaveLength(edited?11:10)
     expect(tailBytes).toHaveLength(edited?2:0);if(edited)expect(tailBytes[0]).toBe(tailBytes[1])
-    expect(verifyCalls).toEqual(Array(8).fill(initialBytes[0]));expect(canonicalReads).toBe(7)
-    for(const id of [folderId,linkId,thirdId,secondLinkId])expect(canonical.find(r=>r.payload.id===id)).toEqual(versioned(first!.entities).find(r=>r.payload.id===id))
+    expect(verifyCalls).toEqual(Array(9).fill(initialBytes[0]));expect(canonicalReads).toBe(8)
+    for(const id of [outerId,folderId,linkId,thirdId,secondLinkId])expect(canonical.find(r=>r.payload.id===id)).toEqual(versioned(first!.entities).find(r=>r.payload.id===id))
     expect(canonical.find(r=>r.payload.id===childId)).toMatchObject({version:edited?2:1,payload:{parentId:folderId,content:{markdown:edited?"Edited while acknowledgement held":"Original local subpage body"}}})
     expect(canonical.find(r=>r.payload.id===rootId)).toMatchObject({version:2,payload:{parentId:folderId,content:{markdown:"Second note saved while held"}}})
     const local=await persistence.captureForAdoption()
*** End Patch

*** Begin Patch
*** Update File: docs/migration/wave136/112-route-and-capture.md
@@
+# Wave136 client capture and route trace
+
+Pinned base eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad. Issue [#112](https://github.com/drunkod/dim0/issues/112). Existing [Wave135](../wave135/acceptance.md) and [Wave134](../wave134/acceptance.md) proofs.
+
+CodeGraph callers of linkedAdoptionTailIds: client captureEntities (promote-local-jazz-board.ts:63), adoptCapturedJazzBoard and validateProtectedAdoptionTail (jazz-board-adoption.ts:257,103), server authorizedPrivateBoardRequest, reconcileBoardAdoptionTail and verifyAdoptedDocumentCapture. The separate canonical initial adoption transaction in board-adoption.ts:195-280 already visits folder parents before children, rejects cycles and checks connector placement. No additional client or server production gate requires an edit for this exact two-folder hierarchy. Existing asset, byte, account, receipt and all-row fences remain.
+
+LocalSheetSyncAction (harness/chrome/node-surface-host/local-sheet-sync-action.tsx:46-62) records location.search root_id before unmounting to /boards, then returns to /boards/$id/sheets/$noteId with that same root_id. useHarnessSurfaceFromUrl (harness/hooks/use-surface-from-url.tsx) keeps search params in both open and close callbacks. Therefore the inner folder ID, not its ancestor ID, must remain root_id. Browser proof creates the two folders through the actual Sub-board tool, saves original leaf and first note while initial acknowledgement is held, cold-restarts twice, verifies exact initial and tail request bytes, returns to same active leaf under inner folder, presses Close and verifies /boards/$id?root_id=<inner>. Independent read-only Viewer checks both original folder payloads, all five child parent IDs, all note bodies and both original links. No new navigation mechanism or local database schema.
+
+Regression uses real IndexedDB journals with mock canonical responses, explicit verifier failure and seven separately corrupted canonical row responses (including outer and inner folders) before successful cutover; old exact frozen six-record command covered separately.
*** End Patch
