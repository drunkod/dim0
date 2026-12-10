<!-- Archival display only: replace each standalone [SINGLE SPACE PATCH CONTEXT LINE] line with one U+0020 and remove this header to reproduce exact worker input. Original SHA256 f680ebf3411b915f07c330f29ee65515b910bafc19f9423c3de5d95a016b2a48. -->
# Wave 135 exact implementation packet 02
Pinned base: 93bf907d63afc3a1f4939a7fd9473aa599e680e3. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Real IDB previously frozen one-note pending request on six-row board, newer second edit in oplog, cold restart. Exact prior bytes replay, acknowledge canonical first participant at v2, reject late second participant before dispatch/verification/cutover. Preserve both local bodies, edges, latest journal across another cold reopen; subsequent attempt sends initial only. Existing root/folder frozen tests retained.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/0c169ec7/docs/migration/wave125/acceptance.md; https://github.com/drunkod/dim0/blob/93bf907d/docs/migration/wave134/acceptance.md
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "webui/src/features/board/jazz/jazz-adoption-linked-two-note-frozen.test.ts", "sha256": "0efb3aadcaf5256a84fca142eeef9713165185bc998002ce0668f2dfc35c8651", "mode": "0644", "origin": "git:93bf907d63afc3a1f4939a7fd9473aa599e680e3:webui/src/features/board/jazz/jazz-adoption-multi-connector-capture.test.ts"}]
Expected hashes: [{"path": "webui/src/features/board/jazz/jazz-adoption-linked-two-note-frozen.test.ts", "operation": "create", "baseline_sha256": null, "expected_sha256": "4d2bc7df5decde0a14a7d05eef305b176562aa6c5d2482ad2750b43242306063", "mode": "0644"}]

*** Begin Patch
*** Update File: webui/src/features/board/jazz/jazz-adoption-linked-two-note-frozen.test.ts
@@
 import {afterEach,expect,it,vi} from "vitest"
-import {asNodeId} from "@canvas-harness/core"
+import {asNodeId,type OpBatch} from "@canvas-harness/core"
 import type {BoardContent} from "../model"
 import {BoardPersistence} from "../persist/local/board-persistence"
 import {BoardRegistry,newLocalBoard} from "../persist/local/board-registry"
 import {IndexedDbEngine} from "../persist/local/indexeddb-engine"
 import {createLocalStores,getLocalStores} from "@/features/local-stores"
 import {currentJazzIdentity} from "./jazz-auth-client"
-import {captureEntities,promoteLocalJazzBoard} from "./promote-local-jazz-board"
-import {validateProtectedAdoptionTail,type JazzAdoptionCommand,type JazzAdoptionReconcileCommand} from "./jazz-board-adoption"
+import {captureEntities,promoteLocalJazzBoard,expectedAdoptionTail,adoptionSnapshotHash} from "./promote-local-jazz-board"
+import {type JazzAdoptionCommand,type JazzAdoptionReconcileCommand} from "./jazz-board-adoption"
[SINGLE SPACE PATCH CONTEXT LINE]
 vi.mock("@/features/local-stores",async original=>({
   ...(await original<typeof import("@/features/local-stores")>()),getLocalStores:vi.fn(),
@@
 }
 afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks()})
[SINGLE SPACE PATCH CONTEXT LINE]
-it("admits exact converted connector IDs, rejects dangling endpoint before journal save, keeps source recoverable",async()=>{
-  const dbName="wave134-adoption-multi-connector-admission-"+crypto.randomUUID()
-  let engine=await IndexedDbEngine.open(dbName)
-  const {meta,boardId,folderId,rootId,childId,linkId,thirdId,secondLinkId,content}=fixture()
+// A pre-upgrade one-note pending command must be sent exactly as frozen.
+it("replays a frozen one-note tail before rejecting a newer second participant, preserving both local bodies",async()=>{
+  const name="wave135-frozen-one-participant-"+crypto.randomUUID()
+  let engine=await IndexedDbEngine.open(name)
+  const {meta,boardId,rootId,childId,content}=fixture()
   let persistence=new BoardPersistence(boardId,{engine})
+  const entities=captureEntities(content,boardId)
+  const initial:JazzAdoptionCommand={boardId,actorId:identity.accountId,title:meta.title,requestId:"initial",capturedSeq:4,entities}
+  const previous=versioned(entities)
+  const changed=structuredClone(content)
+  changed.nodes.find(n=>n.id===childId)!.content="Frozen first edit"
+  const firstTail:JazzAdoptionReconcileCommand={initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"old-single-note-tail",entities:captureEntities(changed,boardId)}
+  const baseline=expectedAdoptionTail(previous,firstTail.entities)
+  const hash=await adoptionSnapshotHash(baseline)
+  const journal={initial,acknowledgedSeq:4,baseline:previous,pending:{state:"pending",command:firstTail}}
+  const sent:string[]=[]
+  const send=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
+    const url=String(input),body=init?.body as string
+    sent.push(url)
+    if(url.endsWith("/boards/adopt")){
+      expect(body).toBe(JSON.stringify(initial))
+      return Response.json({boardId,adopted:true,replayed:true,capturedSeq:4,entityCount:6})
+    }
+    if(url.endsWith("/boards/adopt/reconcile")){
+      expect(body).toBe(JSON.stringify(firstTail))
+      return Response.json({replayed:true,receiptId:"old-single-note-receipt",capturedSeq:5,snapshotHash:hash})
+    }
+    throw Error("Unexpected route "+url)
+  })
+  const reopen=async()=>{
+    persistence.close();engine.close();engine=await IndexedDbEngine.open(name);persistence=new BoardPersistence(boardId,{engine});setup(engine)
+  }
   try{
     await new BoardRegistry({engine}).createBoard(meta)
-    await engine.put("snapshots",{content,seq:4},boardId)
-    const capture=await persistence.captureForAdoption()
-    const rows=captureEntities(capture.content,boardId,capture.documents)
-    expect(rows.map(row=>row.payload.id)).toEqual([folderId,rootId,childId,thirdId,linkId,secondLinkId])
-    expect(rows[0].payload).toMatchObject({style:{type:"folder"},label:{markdown:"Original folder"},parentId:null})
-    for(const row of rows.slice(1))expect(row.payload.parentId).toBe(folderId)
-    expect(rows[4]).toMatchObject({kind:"link",payload:{id:linkId,source:rootId,target:childId,createdAt:"2026-01-01T00:00:00.000Z",label:{markdown:"Original connector"},properties:{startPoint:{isLocalOffset:true,position:{x:100,y:40}},endPoint:{isLocalOffset:true,position:{x:0,y:40}}}}})
-    expect(rows[5]).toMatchObject({kind:"link",payload:{id:secondLinkId,source:childId,target:thirdId,parentId:folderId,label:{markdown:"Second connector"},properties:{startPoint:{isLocalOffset:true,position:{x:100,y:40}},endPoint:{isLocalOffset:true,position:{x:0,y:40}}}}})
-    expect(rows[2].payload.content).toMatchObject({markdown:"Original local subpage body"})
-    const initial:JazzAdoptionCommand={boardId,actorId:identity.accountId,title:meta.title,requestId:"initial",capturedSeq:capture.seq,entities:rows}
-    const previous=versioned(rows)
-    expect(()=>validateProtectedAdoptionTail(initial,previous,rows)).not.toThrow()
-    expect(()=>validateProtectedAdoptionTail(initial,previous,rows.slice().reverse())).not.toThrow()
-    const bad=structuredClone(content)
-    bad.edges[1]!.target={nodeId:asNodeId(crypto.randomUUID().replace(/-/g,"")),localOffset:{x:0,y:40}}
-    await engine.put("snapshots",{content:bad,seq:5},boardId)
-    setup(engine)
-    const send=vi.fn();vi.stubGlobal("fetch",send)
+    await engine.put("snapshots",{content:changed,seq:5},boardId)
+    await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:journal})
+    const batch={id:crypto.randomUUID(),clientId:"late-local-tab",ts:1001,origin:"history",
+      ops:[{type:"node.update",id:asNodeId(rootId),patch:{content:"Late second edit"},prev:{content:"Untouched note body"}}]} as OpBatch
+    persistence.record(batch);await persistence.flush()
+    await reopen()
+    expect(await engine.get("sync_meta",boardId)).toMatchObject({jazzAdoption:journal})
+    vi.stubGlobal("fetch",send)
     await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow(/reconciliation slice/)
-    expect(send).not.toHaveBeenCalled()
-    expect(await engine.get("sync_meta",boardId)).toBeUndefined()
+    expect(sent).toEqual(["/patchboard-private/api/boards/adopt","/patchboard-private/api/boards/adopt/reconcile"])
+    const acknowledged=await engine.get("sync_meta",boardId)
+    expect(acknowledged).toMatchObject({jazzAdoption:{initial,acknowledgedSeq:5,baseline}})
+    expect(acknowledged?.jazzAdoption).not.toHaveProperty("pending")
     expect((await new BoardRegistry({engine}).getBoard(boardId))?.kind).toBe("local-only")
-    persistence.close();engine.close();engine=await IndexedDbEngine.open(dbName);persistence=new BoardPersistence(boardId,{engine})
-    expect((await persistence.captureForAdoption()).content).toEqual(bad)
-    expect(await engine.get("sync_meta",boardId)).toBeUndefined()
+    await reopen()
+    expect(await engine.get("sync_meta",boardId)).toEqual(acknowledged)
+    const recovered=await persistence.captureForAdoption()
+    expect(recovered.seq).toBe(6)
+    expect(recovered.content.nodes.find(n=>n.id===childId)?.content).toBe("Frozen first edit")
+    expect(recovered.content.nodes.find(n=>n.id===rootId)?.content).toBe("Late second edit")
+    expect(recovered.content.edges).toEqual(content.edges)
+    await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow(/reconciliation slice/)
+    expect(sent.slice(2)).toEqual(["/patchboard-private/api/boards/adopt"])
+    expect(await engine.get("sync_meta",boardId)).toEqual(acknowledged)
   }finally{persistence.close();engine.close()}
 })
-
-
-it("replays the exact old frozen four-record linked-folder request without expanding into a six-record graph",async()=>{
-  const name="wave134-frozen-folder-link-"+crypto.randomUUID()
-  let engine=await IndexedDbEngine.open(name)
-  const {meta,boardId,content,thirdId,secondLinkId}=fixture()
-  const smaller=structuredClone(content)
-  smaller.nodes=smaller.nodes.filter(node=>node.id!==thirdId)
-  smaller.edges=smaller.edges.filter(edge=>edge.id!==secondLinkId)
-  const first:JazzAdoptionCommand={boardId,actorId:identity.accountId,title:meta.title,requestId:"old-frozen-request",capturedSeq:4,entities:captureEntities(smaller,boardId)}
-  expect(first.entities).toHaveLength(4)
-  const journal={initial:first,acknowledgedSeq:4,baseline:versioned(first.entities)}
-  const frozen=JSON.stringify(first)
-  let calls=0
-  const send=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
-    expect(String(input)).toBe("/patchboard-private/api/boards/adopt")
-    expect(init?.body).toBe(frozen);calls++
-    return Response.json({boardId,adopted:true,replayed:true,capturedSeq:4,entityCount:4})
-  })
-  let persistence=new BoardPersistence(boardId,{engine})
-  try{
-    await new BoardRegistry({engine}).createBoard(meta)
-    await engine.put("snapshots",{content:smaller,seq:4},boardId)
-    await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:journal})
-    await engine.put("snapshots",{content,seq:5},boardId)
-    persistence.close();engine.close();engine=await IndexedDbEngine.open(name);persistence=new BoardPersistence(boardId,{engine})
-    setup(engine);vi.stubGlobal("fetch",send)
-    await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow(/reconciliation slice/)
-    expect(calls).toBe(1)
-    expect(await engine.get("sync_meta",boardId)).toEqual({boardId,syncedSeq:0,jazzAdoption:journal})
-    expect((await new BoardRegistry({engine}).getBoard(boardId))?.kind).toBe("local-only")
-    expect((await persistence.captureForAdoption()).content).toEqual(content)
-  }finally{persistence.close();engine.close()}
-})
-it("preserves folder link parent and an absent stored creation stamp deterministically",()=>{
-  const {boardId,content,secondLinkId,folderId}=fixture()
-  const data=content.edges[1]!.data
-  if(!data)throw new Error("Missing fixture edge data")
-  Reflect.deleteProperty(data,"createdAt")
-  const a=captureEntities(content,boardId),b=captureEntities(content,boardId)
-  expect(a).toEqual(b)
-  expect(a.find(r=>r.payload.id===secondLinkId)?.payload).toMatchObject({parentId:folderId})
-  expect(a.find(r=>r.payload.id===secondLinkId)?.payload.createdAt).toBeUndefined()
-})
*** End Patch
