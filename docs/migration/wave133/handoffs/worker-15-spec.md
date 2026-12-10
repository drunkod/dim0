# Wave133 exact corrective packet 15
Pinned base fb25db47e63ab53663c965c98a308d35921e08eb. Issue https://github.com/drunkod/dim0/issues/112. Identical final bytes to rejected packets 12–14. The orchestrator supplied one exact previously verified baseline file INSIDE your isolated output workspace; authorized baseline inventory and hash are recorded in the manifest. No external input read, pipe, shell redirection or permission changes. Use the apply_patch tool with the literal patch below exactly once. All context and replacement lines are final; do not make further changes. No tests, builds, dependencies, git, or delegation. If the patch cannot be applied, stop and report. Final expected SHA256 da4b570cb44320f7ba5e6ad3590e0338bb58f54d6ef329cecad137f579a21711.

*** Begin Patch
*** Update File: webui/src/features/board/jazz/jazz-adoption-linked-folder-capture.test.ts
@@
   let engine=await IndexedDbEngine.open(name)
   const {meta,boardId,content,folderId}=fixture()
   const smaller=structuredClone(content)
-  smaller.nodes=smaller.nodes.filter(node=>node.id!==folderId).map(node=>({...node,data:{...node.data,parentId:null}}))
-  const data={...(smaller.edges[0]!.data as {parentId?:string})};delete data.parentId;smaller.edges[0]!.data=data
+  smaller.nodes=smaller.nodes.filter(node=>node.id!==folderId).map(node=>{
+    if(!node.data)throw new Error("Missing fixture note data")
+    return {...node,data:{...node.data,parentId:null}}
+  })
+  const data=smaller.edges[0]!.data
+  if(!data)throw new Error("Missing fixture edge data")
+  delete data.parentId
   const first:JazzAdoptionCommand={boardId,actorId:identity.accountId,title:meta.title,requestId:"old-frozen-request",capturedSeq:4,entities:captureEntities(smaller,boardId)}
   expect(first.entities).toHaveLength(3)
   const journal={initial:first,acknowledgedSeq:4,baseline:versioned(first.entities)}
@@
 })
 it("preserves folder link parent and an absent stored creation stamp deterministically",()=>{
   const {boardId,content,linkId,folderId}=fixture()
-  const data={...(content.edges[0]!.data as {createdAt?:string})};delete data.createdAt;content.edges[0]!.data=data
+  const data=content.edges[0]!.data
+  if(!data)throw new Error("Missing fixture edge data")
+  Reflect.deleteProperty(data,"createdAt")
   const a=captureEntities(content,boardId),b=captureEntities(content,boardId)
   expect(a).toEqual(b)
   expect(a.find(r=>r.payload.id===linkId)?.payload).toMatchObject({parentId:folderId})
*** End Patch
