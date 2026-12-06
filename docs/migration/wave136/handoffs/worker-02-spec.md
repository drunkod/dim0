<!-- Archival display only: replace each standalone [SINGLE SPACE PATCH CONTEXT LINE] line with one U+0020 and remove this header to reproduce exact worker input. Original SHA256 1242c4af502b8fd17692fc76a247caec61935c5f1ca7e90dd15fef11a459839f. -->
# Wave 136 exact implementation packet 02
Pinned base: eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Actual IDB admission preserves both exact folder IDs, six parent relationships, both connectors, all seven original IDs. Invalid dangling link rejected before journal/network and source retained cold. Previously frozen six-record root-linked initial bytes replay without expanding frozen count or altering parent; local graph retained across restart. Client capture uses shared linkedAdoptionTailIds and existing size/asset checks.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/eba95b3c/docs/migration/wave135/acceptance.md; https://github.com/drunkod/dim0/blob/93bf907d/docs/migration/wave134/acceptance.md
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "webui/src/features/board/jazz/jazz-adoption-nested-linked-capture.test.ts", "sha256": "0efb3aadcaf5256a84fca142eeef9713165185bc998002ce0668f2dfc35c8651", "mode": "0644", "origin": "git:eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad:webui/src/features/board/jazz/jazz-adoption-multi-connector-capture.test.ts"}]
Expected hashes: [{"path": "webui/src/features/board/jazz/jazz-adoption-nested-linked-capture.test.ts", "operation": "create", "baseline_sha256": null, "expected_sha256": "c449e9899f65a350f24461fb4d6d6fb35cb1aa22021ba6edb9c8d2ec2360c84c", "mode": "0644"}]

*** Begin Patch
*** Update File: webui/src/features/board/jazz/jazz-adoption-nested-linked-capture.test.ts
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
 afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks()})
[SINGLE SPACE PATCH CONTEXT LINE]
 it("admits exact converted connector IDs, rejects dangling endpoint before journal save, keeps source recoverable",async()=>{
-  const dbName="wave134-adoption-multi-connector-admission-"+crypto.randomUUID()
+  const dbName="wave136-adoption-multi-connector-admission-"+crypto.randomUUID()
   let engine=await IndexedDbEngine.open(dbName)
-  const {meta,boardId,folderId,rootId,childId,linkId,thirdId,secondLinkId,content}=fixture()
+  const {meta,boardId,outerId,folderId,rootId,childId,linkId,thirdId,secondLinkId,content}=fixture()
   let persistence=new BoardPersistence(boardId,{engine})
   try{
     await new BoardRegistry({engine}).createBoard(meta)
     await engine.put("snapshots",{content,seq:4},boardId)
     const capture=await persistence.captureForAdoption()
     const rows=captureEntities(capture.content,boardId,capture.documents)
-    expect(rows.map(row=>row.payload.id)).toEqual([folderId,rootId,childId,thirdId,linkId,secondLinkId])
-    expect(rows[0].payload).toMatchObject({style:{type:"folder"},label:{markdown:"Original folder"},parentId:null})
-    for(const row of rows.slice(1))expect(row.payload.parentId).toBe(folderId)
-    expect(rows[4]).toMatchObject({kind:"link",payload:{id:linkId,source:rootId,target:childId,createdAt:"2026-01-01T00:00:00.000Z",label:{markdown:"Original connector"},properties:{startPoint:{isLocalOffset:true,position:{x:100,y:40}},endPoint:{isLocalOffset:true,position:{x:0,y:40}}}}})
-    expect(rows[5]).toMatchObject({kind:"link",payload:{id:secondLinkId,source:childId,target:thirdId,parentId:folderId,label:{markdown:"Second connector"},properties:{startPoint:{isLocalOffset:true,position:{x:100,y:40}},endPoint:{isLocalOffset:true,position:{x:0,y:40}}}}})
-    expect(rows[2].payload.content).toMatchObject({markdown:"Original local subpage body"})
+    expect(rows.map(row=>row.payload.id)).toEqual([folderId,outerId,rootId,childId,thirdId,linkId,secondLinkId])
+    expect(rows[0].payload).toMatchObject({style:{type:"folder"},label:{markdown:"Original folder"},parentId:outerId})
+    expect(rows[1].payload).toMatchObject({style:{type:"folder"},label:{markdown:"Outer folder"},parentId:null})
+    for(const row of rows.slice(2))expect(row.payload.parentId).toBe(folderId)
+    expect(rows[5]).toMatchObject({kind:"link",payload:{id:linkId,source:rootId,target:childId,createdAt:"2026-01-01T00:00:00.000Z",label:{markdown:"Original connector"},properties:{startPoint:{isLocalOffset:true,position:{x:100,y:40}},endPoint:{isLocalOffset:true,position:{x:0,y:40}}}}})
+    expect(rows[6]).toMatchObject({kind:"link",payload:{id:secondLinkId,source:childId,target:thirdId,parentId:folderId,label:{markdown:"Second connector"},properties:{startPoint:{isLocalOffset:true,position:{x:100,y:40}},endPoint:{isLocalOffset:true,position:{x:0,y:40}}}}})
+    expect(rows[3].payload.content).toMatchObject({markdown:"Original local subpage body"})
     const initial:JazzAdoptionCommand={boardId,actorId:identity.accountId,title:meta.title,requestId:"initial",capturedSeq:capture.seq,entities:rows}
     const previous=versioned(rows)
     expect(()=>validateProtectedAdoptionTail(initial,previous,rows)).not.toThrow()
@@
 })
[SINGLE SPACE PATCH CONTEXT LINE]
[SINGLE SPACE PATCH CONTEXT LINE]
-it("replays the exact old frozen four-record linked-folder request without expanding into a six-record graph",async()=>{
-  const name="wave134-frozen-folder-link-"+crypto.randomUUID()
+it("replays the exact old frozen six-record linked-folder request without expanding into a seven-record graph",async()=>{
+  const name="wave136-frozen-folder-link-"+crypto.randomUUID()
   let engine=await IndexedDbEngine.open(name)
-  const {meta,boardId,content,thirdId,secondLinkId}=fixture()
+  const {meta,boardId,content,outerId,folderId}=fixture()
   const smaller=structuredClone(content)
-  smaller.nodes=smaller.nodes.filter(node=>node.id!==thirdId)
-  smaller.edges=smaller.edges.filter(edge=>edge.id!==secondLinkId)
+  smaller.nodes=smaller.nodes.filter(node=>node.id!==outerId).map(node=>{
+    if(node.id!==folderId)return node
+    if(!node.data)throw Error("Missing folder metadata")
+    return {...node,data:{...node.data,parentId:null}}
+  })
   const first:JazzAdoptionCommand={boardId,actorId:identity.accountId,title:meta.title,requestId:"old-frozen-request",capturedSeq:4,entities:captureEntities(smaller,boardId)}
-  expect(first.entities).toHaveLength(4)
+  expect(first.entities).toHaveLength(6)
   const journal={initial:first,acknowledgedSeq:4,baseline:versioned(first.entities)}
   const frozen=JSON.stringify(first)
   let calls=0
   const send=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
     expect(String(input)).toBe("/patchboard-private/api/boards/adopt")
     expect(init?.body).toBe(frozen);calls++
-    return Response.json({boardId,adopted:true,replayed:true,capturedSeq:4,entityCount:4})
+    return Response.json({boardId,adopted:true,replayed:true,capturedSeq:4,entityCount:6})
   })
   let persistence=new BoardPersistence(boardId,{engine})
   try{
*** End Patch
