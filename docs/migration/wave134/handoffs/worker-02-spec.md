<!-- Archival display only: replace each standalone [SINGLE SPACE PATCH CONTEXT LINE] line with one U+0020 and remove this header to reproduce exact worker input. Original SHA256 3be131f9602c5f58224dcbad4945f3aa6c8ade76e4268e5a934f3c3139ec3f95. -->
# Wave 134 exact implementation packet 02
Pinned base: 322978db76447c3251366a1ec15d3dae9da49c5a. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Actual IndexedDB capture exact six IDs, both connectors' endpoints/parents/anchors and deterministic unstamped second connector. Invalid second endpoint blocks before journal/network, cold reopen preserves source. Exact frozen old four-record linked-folder initial replay rejects expansion to six; unchanged local data and journal. Existing Wave133 captures remain tested.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/322978db/docs/migration/wave133/acceptance.md; https://github.com/drunkod/dim0/blob/fb25db47/docs/migration/wave132/acceptance.md
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "webui/src/features/board/jazz/jazz-adoption-multi-connector-capture.test.ts", "sha256": "da4b570cb44320f7ba5e6ad3590e0338bb58f54d6ef329cecad137f579a21711", "mode": "0644", "origin": "git:322978db76447c3251366a1ec15d3dae9da49c5a:webui/src/features/board/jazz/jazz-adoption-linked-folder-capture.test.ts"}]
Expected hashes: [{"path": "webui/src/features/board/jazz/jazz-adoption-multi-connector-capture.test.ts", "operation": "create", "baseline_sha256": null, "expected_sha256": "0efb3aadcaf5256a84fca142eeef9713165185bc998002ce0668f2dfc35c8651", "mode": "0644"}]

*** Begin Patch
*** Update File: webui/src/features/board/jazz/jazz-adoption-multi-connector-capture.test.ts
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
 it("admits exact converted connector IDs, rejects dangling endpoint before journal save, keeps source recoverable",async()=>{
-  const dbName="wave133-adoption-linked-folder-admission-"+crypto.randomUUID()
+  const dbName="wave134-adoption-multi-connector-admission-"+crypto.randomUUID()
   let engine=await IndexedDbEngine.open(dbName)
-  const {meta,boardId,folderId,rootId,childId,linkId,content}=fixture()
+  const {meta,boardId,folderId,rootId,childId,linkId,thirdId,secondLinkId,content}=fixture()
   let persistence=new BoardPersistence(boardId,{engine})
   try{
     await new BoardRegistry({engine}).createBoard(meta)
     await engine.put("snapshots",{content,seq:4},boardId)
     const capture=await persistence.captureForAdoption()
     const rows=captureEntities(capture.content,boardId,capture.documents)
-    expect(rows.map(row=>row.payload.id)).toEqual([folderId,rootId,childId,linkId])
+    expect(rows.map(row=>row.payload.id)).toEqual([folderId,rootId,childId,thirdId,linkId,secondLinkId])
     expect(rows[0].payload).toMatchObject({style:{type:"folder"},label:{markdown:"Original folder"},parentId:null})
     for(const row of rows.slice(1))expect(row.payload.parentId).toBe(folderId)
-    expect(rows[3]).toMatchObject({kind:"link",payload:{id:linkId,source:rootId,target:childId,createdAt:"2026-01-01T00:00:00.000Z",label:{markdown:"Original connector"},properties:{startPoint:{isLocalOffset:true,position:{x:100,y:40}},endPoint:{isLocalOffset:true,position:{x:0,y:40}}}}})
+    expect(rows[4]).toMatchObject({kind:"link",payload:{id:linkId,source:rootId,target:childId,createdAt:"2026-01-01T00:00:00.000Z",label:{markdown:"Original connector"},properties:{startPoint:{isLocalOffset:true,position:{x:100,y:40}},endPoint:{isLocalOffset:true,position:{x:0,y:40}}}}})
+    expect(rows[5]).toMatchObject({kind:"link",payload:{id:secondLinkId,source:childId,target:thirdId,parentId:folderId,label:{markdown:"Second connector"},properties:{startPoint:{isLocalOffset:true,position:{x:100,y:40}},endPoint:{isLocalOffset:true,position:{x:0,y:40}}}}})
     expect(rows[2].payload.content).toMatchObject({markdown:"Original local subpage body"})
     const initial:JazzAdoptionCommand={boardId,actorId:identity.accountId,title:meta.title,requestId:"initial",capturedSeq:capture.seq,entities:rows}
     const previous=versioned(rows)
     expect(()=>validateProtectedAdoptionTail(initial,previous,rows)).not.toThrow()
     expect(()=>validateProtectedAdoptionTail(initial,previous,rows.slice().reverse())).not.toThrow()
     const bad=structuredClone(content)
-    bad.edges[0]!.target={nodeId:asNodeId(crypto.randomUUID().replace(/-/g,"")),localOffset:{x:0,y:40}}
+    bad.edges[1]!.target={nodeId:asNodeId(crypto.randomUUID().replace(/-/g,"")),localOffset:{x:0,y:40}}
     await engine.put("snapshots",{content:bad,seq:5},boardId)
     setup(engine)
     const send=vi.fn();vi.stubGlobal("fetch",send)
@@
 })
[SINGLE SPACE PATCH CONTEXT LINE]
[SINGLE SPACE PATCH CONTEXT LINE]
-it("replays the exact old frozen three-record root-linked initial request without expanding into a folder",async()=>{
-  const name="wave133-frozen-root-link-"+crypto.randomUUID()
+it("replays the exact old frozen four-record linked-folder request without expanding into a six-record graph",async()=>{
+  const name="wave134-frozen-folder-link-"+crypto.randomUUID()
   let engine=await IndexedDbEngine.open(name)
-  const {meta,boardId,content,folderId}=fixture()
+  const {meta,boardId,content,thirdId,secondLinkId}=fixture()
   const smaller=structuredClone(content)
-  smaller.nodes=smaller.nodes.filter(node=>node.id!==folderId).map(node=>{
-    if(!node.data)throw new Error("Missing fixture note data")
-    return {...node,data:{...node.data,parentId:null}}
-  })
-  const data=smaller.edges[0]!.data
-  if(!data)throw new Error("Missing fixture edge data")
-  delete data.parentId
+  smaller.nodes=smaller.nodes.filter(node=>node.id!==thirdId)
+  smaller.edges=smaller.edges.filter(edge=>edge.id!==secondLinkId)
   const first:JazzAdoptionCommand={boardId,actorId:identity.accountId,title:meta.title,requestId:"old-frozen-request",capturedSeq:4,entities:captureEntities(smaller,boardId)}
-  expect(first.entities).toHaveLength(3)
+  expect(first.entities).toHaveLength(4)
   const journal={initial:first,acknowledgedSeq:4,baseline:versioned(first.entities)}
   const frozen=JSON.stringify(first)
   let calls=0
   const send=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
     expect(String(input)).toBe("/patchboard-private/api/boards/adopt")
     expect(init?.body).toBe(frozen);calls++
-    return Response.json({boardId,adopted:true,replayed:true,capturedSeq:4,entityCount:3})
+    return Response.json({boardId,adopted:true,replayed:true,capturedSeq:4,entityCount:4})
   })
   let persistence=new BoardPersistence(boardId,{engine})
   try{
@@
   }finally{persistence.close();engine.close()}
 })
 it("preserves folder link parent and an absent stored creation stamp deterministically",()=>{
-  const {boardId,content,linkId,folderId}=fixture()
-  const data=content.edges[0]!.data
+  const {boardId,content,secondLinkId,folderId}=fixture()
+  const data=content.edges[1]!.data
   if(!data)throw new Error("Missing fixture edge data")
   Reflect.deleteProperty(data,"createdAt")
   const a=captureEntities(content,boardId),b=captureEntities(content,boardId)
   expect(a).toEqual(b)
-  expect(a.find(r=>r.payload.id===linkId)?.payload).toMatchObject({parentId:folderId})
-  expect(a.find(r=>r.payload.id===linkId)?.payload.createdAt).toBeUndefined()
+  expect(a.find(r=>r.payload.id===secondLinkId)?.payload).toMatchObject({parentId:folderId})
+  expect(a.find(r=>r.payload.id===secondLinkId)?.payload.createdAt).toBeUndefined()
 })
*** End Patch
