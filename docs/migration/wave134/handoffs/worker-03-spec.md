<!-- Archival display only: replace each standalone [SINGLE SPACE PATCH CONTEXT LINE] line with one U+0020 and remove this header to reproduce exact worker input. Original SHA256 807fa150953ef71dc555c9934d86d4dd8d8ce4d4fc4b2173dd2b163b6c6a9cda. -->
# Wave 134 exact implementation packet 03
Pinned base: 322978db76447c3251366a1ec15d3dae9da49c5a. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Actual IDB initial and tail acknowledgement loss, cold replay, unchanged and edited six-record captures. One explicit verifier rejection and six separately corrupted canonical records prevent cutover, exact journal retained, no local data loss. Only child body advances version, folder/other two notes/both links exact. All existing route/registry production code unchanged.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/322978db/docs/migration/wave133/acceptance.md; https://github.com/drunkod/dim0/blob/fb25db47/docs/migration/wave132/acceptance.md
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "webui/src/features/board/jazz/jazz-adoption-multi-connector-replay.test.ts", "sha256": "f452c2a228b15775dffa63156659f08d689709c421ab22069f4459e626f2c331", "mode": "0644", "origin": "git:322978db76447c3251366a1ec15d3dae9da49c5a:webui/src/features/board/jazz/jazz-adoption-linked-folder-replay.test.ts"}]
Expected hashes: [{"path": "webui/src/features/board/jazz/jazz-adoption-multi-connector-replay.test.ts", "operation": "create", "baseline_sha256": null, "expected_sha256": "d07c48bcd4b13c13f5118e3f2333e9954e806fe1eb614e3642b46a93a4957b64", "mode": "0644"}]

*** Begin Patch
*** Update File: webui/src/features/board/jazz/jazz-adoption-multi-connector-replay.test.ts
@@
 vi.mock("./jazz-auth-client",()=>({currentJazzIdentity:vi.fn()}))
 const identity={id:crypto.randomUUID(),accountId:crypto.randomUUID(),name:"Fixture owner"}
 const fixture=()=>{
-  const meta=newLocalBoard("Root folder with two linked notes",1000),boardId=meta.id
-  const folderId=crypto.randomUUID().replace(/-/g,""),rootId=crypto.randomUUID().replace(/-/g,""),childId=crypto.randomUUID().replace(/-/g,""),linkId=crypto.randomUUID().replace(/-/g,"")
+  const meta=newLocalBoard("Root folder with three linked notes",1000),boardId=meta.id
+  const folderId=crypto.randomUUID().replace(/-/g,""),rootId=crypto.randomUUID().replace(/-/g,""),childId=crypto.randomUUID().replace(/-/g,""),linkId=crypto.randomUUID().replace(/-/g,""),thirdId=crypto.randomUUID().replace(/-/g,""),secondLinkId=crypto.randomUUID().replace(/-/g,"")
   const make=(id:string,x:number,content:string)=>({
     id,type:"sheet",x,y:2,w:100,h:80,z:0,angle:0,content,style:{},groups:[],
     data:{noteType:"note",styleType:"sheet",version:1,graphUid:boardId,properties:{},parentId:folderId,label:{markdown:id}},
@@
     {...make(folderId,1,""),type:"folder",data:{...make(folderId,1,"").data,styleType:"folder",parentId:null,label:{markdown:"Original folder"}}} as BoardContent["nodes"][number],
     make(rootId,1,"Untouched note body"),
     make(childId,200,"Original local subpage body"),
-  ],edges:[edge],groups:[]}
-  return {meta,boardId,folderId,rootId,childId,linkId,content}
+    make(thirdId,400,"Third unchanged note"),
+  ],edges:[edge,{...structuredClone(edge),id:secondLinkId as typeof edge.id,source:{nodeId:asNodeId(childId),localOffset:{x:100,y:40}},target:{nodeId:asNodeId(thirdId),localOffset:{x:0,y:40}},content:"Second connector",z:2}],groups:[]}
+  return {meta,boardId,folderId,rootId,childId,linkId,thirdId,secondLinkId,content}
 }
[SINGLE SPACE PATCH CONTEXT LINE]
 const versioned=(rows:JazzAdoptionCommand["entities"]):JazzAdoptionReconcileCommand["previous"]=>rows.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
@@
 afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks()})
[SINGLE SPACE PATCH CONTEXT LINE]
 for(const edited of [false,true])it("production linked folder frozen initial and tail replay, receipt-bound cutover, leaf edited="+edited,async()=>{
-  const dbName="wave133-adoption-linked-folder-replay-"+crypto.randomUUID()
+  const dbName="wave134-adoption-multi-connector-replay-"+crypto.randomUUID()
   let engine=await IndexedDbEngine.open(dbName)
-  const {meta,boardId,folderId,rootId,childId,linkId,content}=fixture()
+  const {meta,boardId,folderId,rootId,childId,linkId,thirdId,secondLinkId,content}=fixture()
   let persistence=new BoardPersistence(boardId,{engine})
   let first:JazzAdoptionCommand|undefined,tail:JazzAdoptionReconcileCommand|undefined
   let canonical:ReturnType<typeof versioned>=[],tailHash:string|undefined,canonicalReads=0
@@
         throw Error("Lost initial acknowledgement")
       }
       expect(body).toBe(initialBytes[0]);expect(command).toEqual(first)
-      return Response.json({boardId,adopted:true,replayed:true,capturedSeq:first.capturedSeq,entityCount:4})
+      return Response.json({boardId,adopted:true,replayed:true,capturedSeq:first.capturedSeq,entityCount:6})
     }
     if(url.endsWith("/boards/adopt/reconcile")){
       expect(edited).toBe(true)
@@
       if(!tail){
         tail=structuredClone(command)
         expect(tail.initial).toEqual(first);expect(tail.previous).toEqual(canonical)
-        for(const id of [folderId,rootId,linkId])expect(tail.entities.find(r=>r.payload.id===id)).toEqual(first!.entities.find(r=>r.payload.id===id))
+        for(const id of [folderId,rootId,linkId,thirdId,secondLinkId])expect(tail.entities.find(r=>r.payload.id===id)).toEqual(first!.entities.find(r=>r.payload.id===id))
         expect(tail.entities.find(r=>r.payload.id===childId)?.payload.parentId).toBe(folderId)
         canonical=expectedAdoptionTail(canonical,tail.entities);tailHash=await adoptionSnapshotHash(canonical)
         throw Error("Lost tail acknowledgement")
@@
       await checkLocal()
       expect(url.endsWith(boardId)).toBe(true)
       canonicalReads++
-      // Every one of the four rows participates in the cutover fence.
-      const corruptId=[folderId,rootId,childId,linkId][canonicalReads-1]
+      // Every one of the six rows participates in the cutover fence.
+      const corruptId=[folderId,rootId,childId,linkId,thirdId,secondLinkId][canonicalReads-1]
       const rows=corruptId?canonical.map(row=>row.payload.id===corruptId?{...row,payload:{...row.payload,label:{markdown:"Independent change"}}}:row):canonical
       return Response.json({board_id:boardId,role:"owner",entities:rows.map(row=>({...row,id:row.payload.id,boardId,updatedBy:identity.accountId}))})
     }
@@
     await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow(/HTTP 409/)
     const retained=await engine.get("sync_meta",boardId)
     await checkLocal();await reopen();expect(await engine.get("sync_meta",boardId)).toEqual(retained)
-    for(let i=0;i<4;i++){
+    for(let i=0;i<6;i++){
       await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow("The Jazz board changed independently.")
       const unchanged=await engine.get("sync_meta",boardId)
       await checkLocal();await reopen();expect(await engine.get("sync_meta",boardId)).toEqual(unchanged)
@@
     const result=await promoteLocalJazzBoard(boardId,identity)
     expect(result).toEqual({boardId,capturedSeq:edited?5:4})
     expect((await registry().getBoard(boardId))).toMatchObject({id:boardId,kind:"synced",jazzAdoptedAccountId:identity.accountId})
-    expect(new Set(initialBytes).size).toBe(1);expect(initialBytes).toHaveLength(edited?8:7)
+    expect(new Set(initialBytes).size).toBe(1);expect(initialBytes).toHaveLength(edited?10:9)
     expect(tailBytes).toHaveLength(edited?2:0);if(edited)expect(tailBytes[0]).toBe(tailBytes[1])
-    expect(verifyCalls).toEqual(Array(6).fill(initialBytes[0]));expect(canonicalReads).toBe(5)
-    for(const id of [folderId,rootId,linkId])expect(canonical.find(r=>r.payload.id===id)).toEqual(versioned(first!.entities).find(r=>r.payload.id===id))
+    expect(verifyCalls).toEqual(Array(8).fill(initialBytes[0]));expect(canonicalReads).toBe(7)
+    for(const id of [folderId,rootId,linkId,thirdId,secondLinkId])expect(canonical.find(r=>r.payload.id===id)).toEqual(versioned(first!.entities).find(r=>r.payload.id===id))
     expect(canonical.find(r=>r.payload.id===childId)).toMatchObject({version:edited?2:1,payload:{parentId:folderId,content:{markdown:edited?"Edited while acknowledgement held":"Original local subpage body"}}})
     expect((await persistence.captureForAdoption()).content.nodes.find(n=>n.id===childId)?.content).toBe(edited?"Edited while acknowledgement held":"Original local subpage body")
   }finally{persistence.close();engine.close()}
*** End Patch
