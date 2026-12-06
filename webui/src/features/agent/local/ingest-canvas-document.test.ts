import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import { asNodeId } from "@canvas-harness/core"
import { createDefaultNote } from "@/features/board/types/note"
import { noteToNode } from "@/features/board/harness/convert/note-to-node"
import { engineCases } from "@/test/engines"
import { freshStore } from "@/test/canvas"
import { createLocalStores,getLocalStores } from "@/features/local-stores"
import { installHistoryBatchIds } from "@/features/board/harness/canvas/use-history-batch-ids"
import { addDocumentNode } from "@/features/board/harness/agent/doc-node"
import { setCanvasStoreRef } from "@/features/board/harness/canvas-store-ref"
import { useBoardAppStore } from "@/features/board/harness/store/board-app-store"
import { newLocalBoard } from "@/features/board/persist/local/board-registry"
import { BoardPersistence } from "@/features/board/persist/local/board-persistence"
import { setBoardPersistenceRef } from "@/features/board/persist/local/board-persistence-ref"
import { IndexedDbEngine } from "@/features/board/persist/local/indexeddb-engine"
import type { Collection,StorageEngine,Txn } from "@/features/board/persist/local/engine"
import { jazzAdoptionPayload,reconcileCapturedJazzBoardTail,type JazzAdoptionCommand,type JazzAdoptionReconcileJournal,type JazzBoardReconcileDependencies } from "@/features/board/jazz/jazz-board-adoption"
import {adoptionSnapshotHash,expectedAdoptionTail} from "@/features/board/jazz/promote-local-jazz-board"
import { ingestDocument } from "./ingest-doc"
import {DocChunkIndex} from "@/features/board/search/doc-index"
import {rebuildDocIndex} from "@/features/board/search/use-doc-index"
import {makeDocSearchTool} from "../engine/doc-search"
import type {ToolContext} from "../engine/types"
import { ingestCanvasDocument } from "./ingest-canvas-document"
import {prepareDevicePdfImport,discoverDeviceLocalPdf} from "./device-local-pdf"
import {currentJazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {rememberVerifiedOfflineIdentity,forgetOfflineIdentity} from "@/features/board/jazz/jazz-offline-identity"

vi.mock("@/features/board/jazz/jazz-auth-client",()=>({currentJazzIdentity:vi.fn()}))

vi.mock("@/features/local-stores",async original=>({
  ...(await original<typeof import("@/features/local-stores")>()),getLocalStores:vi.fn(),
}))
const title="Local research.md",markdown="The quasar is blue and the measurement is reproducible."
async function prepare(engine:StorageEngine) {
  const local=createLocalStores(engine)
  vi.mocked(getLocalStores).mockResolvedValue(local)
  const board=newLocalBoard("Local document fixture",1)
  await local.boards.createBoard(board)
  const store=freshStore(),p=new BoardPersistence(board.id,{engine,debounceMs:60000})
  const removeHistoryIds=installHistoryBatchIds(store)
  const detach=p.attach(store)
  setCanvasStoreRef(store);setBoardPersistenceRef(p)
  useBoardAppStore.getState().setBoardScope({boardId:board.id,rootId:null})
  const input={store,boardId:board.id,rootId:null,title,markdown,pages:1,expectedExistingId:null}
  const close=()=>{detach();removeHistoryIds();p.close();setBoardPersistenceRef(null);setCanvasStoreRef(null);useBoardAppStore.getState().setBoardScope({})}
  return {local,board,store,p,input,close}
}

for(const {label,make} of engineCases)describe("atomic canvas document import "+label,()=>{
  let engine:StorageEngine,f:Awaited<ReturnType<typeof prepare>>
  beforeEach(async()=>{engine=await make();f=await prepare(engine)})
  afterEach(()=>{f.close();engine.close();vi.restoreAllMocks()})

  it("reproduces old split write: visible node and stored document but no durable node before debounce",async()=>{
    const result=await ingestDocument({boardId:f.board.id,title,markdown,pages:1})
    addDocumentNode(f.store,{boardId:f.board.id,docId:result.docId!,title})
    expect(f.store.getNode(asNodeId(result.docId!))).toBeDefined()
    const reader=new BoardPersistence(f.board.id,{engine})
    const captured=await reader.captureWithDocuments()
    expect(captured.documents.map(doc=>doc.id)).toEqual([result.docId])
    expect(captured.content.nodes).toEqual([])
    expect(()=>jazzAdoptionPayload(captured.content,f.board.id,captured.documents)).toThrow("Local document has no matching canvas node")
    await f.p.flush()
    const committed=await reader.captureWithDocuments()
    expect(committed.content.nodes.map(node=>node.id)).toEqual([result.docId])
    reader.close()
  })

  it("commits document and node before success without waiting for any debounce",async()=>{
    const result=await ingestCanvasDocument(f.input)
    const capture=await new BoardPersistence(f.board.id,{engine}).captureWithDocuments()
    expect(capture.documents).toEqual([{id:result.docId,title,pages:1,chunks:[{index:0,text:markdown}]}])
    expect(capture.content.nodes.map(node=>node.id)).toEqual([result.docId])
    expect(f.store.getNode(asNodeId(result.docId!))?.type).toBe("document")
    expect(jazzAdoptionPayload(capture.content,f.board.id,capture.documents)).toHaveLength(1)
    // Attachment must not append the same already committed batch a second time.
    await f.p.flush()
    const after=await f.p.captureWithDocuments()
    expect(after.seq).toBe(capture.seq)
    expect(after.content.nodes.map(node=>node.id)).toEqual([result.docId])
    expect(jazzAdoptionPayload(after.content,f.board.id,after.documents)).toHaveLength(1)
    f.store.undo()
    expect(f.store.getAllNodes().map(node=>node.id)).toEqual([result.docId])
  })

  it("confirmed same-title replacement preserves exactly one node and geometry",async()=>{
    const first=await ingestCanvasDocument(f.input)
    const before=await f.p.captureWithDocuments()
    const second=await ingestCanvasDocument({...f.input,markdown:"Replacement passage",expectedExistingId:first.docId!})
    expect(second.docId).toBe(first.docId);expect(second.replaced).toBe(true)
    const after=await f.p.captureWithDocuments()
    expect(after.content).toEqual(before.content);expect(after.seq).toBe(before.seq)
    expect(after.documents[0].chunks).toEqual([{index:0,text:"Replacement passage"}])
    expect(f.store.getAllNodes()).toHaveLength(1)
    await expect(ingestCanvasDocument(f.input)).rejects.toThrow("Document changed")
  })

  it("rejects stale board context before writing anything",async()=>{
    useBoardAppStore.getState().setBoardScope({boardId:"other",rootId:null})
    await expect(ingestCanvasDocument(f.input)).rejects.toThrow("Board context changed")
    expect((await f.p.captureWithDocuments()).documents).toEqual([])
    expect(f.store.getAllNodes()).toHaveLength(0)
  })

  it("rejects unconfirmed orphan replacement without changing its original chunks",async()=>{
    const orphan=await ingestDocument({boardId:f.board.id,title,markdown,pages:1})
    await expect(ingestCanvasDocument({...f.input,expectedExistingId:orphan.docId!,markdown:"Replacement"})).rejects.toThrow("Document canvas node")
    const capture=await f.p.captureWithDocuments()
    expect(capture.documents[0].chunks).toEqual([{index:0,text:markdown}])
    expect(capture.content.nodes).toEqual([])
  })

  it("rolls back document, chunks and oplog if a chunk write fails",async()=>{
    const tx=engine.tx.bind(engine)
    const fail=<R>(collections:Collection[],fn:(t:Txn)=>Promise<R>):Promise<R>=>tx(collections,t=>fn({
      ...t,put:async(c,value,key)=>{if(c==="chunks")throw new Error("simulated chunk write failure");await t.put(c,value,key)},
    }))
    engine.tx=fail
    try{await expect(ingestCanvasDocument(f.input)).rejects.toThrow("simulated chunk write failure")}
    finally{engine.tx=tx}
    const capture=await f.p.captureWithDocuments()
    expect(capture.documents).toEqual([]);expect(capture.content.nodes).toEqual([]);expect(capture.seq).toBe(0)
    expect(await f.local.docs.chunksForBoard(f.board.id)).toEqual([])
    expect(f.store.getAllNodes()).toHaveLength(0)
  })
})

it("immediate IndexedDB close/reopen after import success preserves matching document and node",async()=>{
  const name="document-atomic-"+crypto.randomUUID(),engine=await IndexedDbEngine.open(name)
  const f=await prepare(engine)
  const result=await ingestCanvasDocument(f.input)
  f.close();engine.close()
  const reopened=await IndexedDbEngine.open(name)
  try {
    const capture=await new BoardPersistence(f.board.id,{engine:reopened}).captureWithDocuments()
    expect(capture.documents.map(doc=>doc.id)).toEqual([result.docId])
    expect(capture.content.nodes.map(node=>node.id)).toEqual([result.docId])
  } finally {reopened.close()}
})

const localPdfIdentity={id:"wave116-subject",accountId:"wave116-account",name:"Fixture"}
const firstPage="PAGE ONE DECOY",secondPage="The amber lighthouse is ready."
const parsedPdf={pages:2,page_markdown:[firstPage,secondPage],markdown:firstPage+"\n\n"+secondPage}
const fixtureFile=()=>new File(["%PDF-1.4 fixture"],"Wave116 raster.pdf",{type:"application/pdf"})
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status})
for(const {label,make} of engineCases)describe("Wave116 authenticated local PDF import "+label,()=>{
  let engine:StorageEngine,f:Awaited<ReturnType<typeof prepare>>
  const fetcher=vi.fn()
  const posts=()=>fetcher.mock.calls.filter(([,init])=>init?.method==="POST")
  const handles:Awaited<ReturnType<typeof prepareDevicePdfImport>>[]=[]
  const ready=async()=>{
    const result=await prepareDevicePdfImport({boardId:f.board.id,rootId:null,store:f.store})
    handles.push(result);return result
  }
  beforeEach(async()=>{
    engine=await make();f=await prepare(engine)
    vi.spyOn(navigator,"onLine","get").mockReturnValue(true)
    rememberVerifiedOfflineIdentity({subjectId:localPdfIdentity.id,accountId:localPdfIdentity.accountId})
    vi.mocked(currentJazzIdentity).mockReset().mockResolvedValue(localPdfIdentity)
    fetcher.mockReset().mockImplementation(async(_url,init)=>init?.method==="POST"?reply(parsedPdf):reply({provider:"mistral",available:true}))
    vi.stubGlobal("fetch",fetcher)
  })
  afterEach(()=>{for(const handle of handles.splice(0))handle.close();forgetOfflineIdentity();f.close();engine.close();vi.unstubAllGlobals();vi.restoreAllMocks()})

  it("fresh authenticated readiness required; cancellation or unavailable provider sends no bytes",async()=>{
    fetcher.mockResolvedValueOnce(reply({provider:"mistral",available:false}))
    expect(await discoverDeviceLocalPdf()).toBeNull()
    await expect(prepareDevicePdfImport({boardId:f.board.id,rootId:null,store:f.store,active:()=>false})).rejects.toThrow()
    const handle=await ready();handle.close()
    await expect(handle.parse(fixtureFile())).rejects.toThrow("origin changed")
    expect(posts()).toHaveLength(0)
    expect((await f.p.captureWithDocuments()).documents).toEqual([])
  })
  it("real shared client validates ordered pages and commits exact local document, chunk and reference",async()=>{
    const handle=await ready(),file=fixtureFile()
    const parsed=await handle.parse(file)
    expect(parsed).toEqual(parsedPdf)
    expect(posts()).toHaveLength(1)
    const [url,init]=posts()[0]
    expect(url).toBe("/patchboard-private/api/assistant-local-document-parser")
    expect(init.body).toBe(file);expect(init.redirect).toBe("error");expect(init.credentials).toBe("include")
    const headers=new Headers(init.headers)
    expect(headers.get("x-expected-account-id")).toBe(localPdfIdentity.accountId)
    expect(headers.get("x-expected-subject-id")).toBe(localPdfIdentity.id)
    expect(headers.get("x-import-id")).toMatch(/^[a-f0-9-]{36}$/)
    expect(headers.get("x-provider-key")).toBeNull()
    await handle.verify()
    const result=await ingestCanvasDocument({...f.input,...parsed,title:file.name,beforeCommit:handle.assertCurrent})
    const capture=await f.p.captureWithDocuments()
    expect(await f.local.docs.listDocuments(f.board.id)).toMatchObject([{id:result.docId,title:file.name,pages:2}])
    const parts=[{index:0,text:firstPage,page:1},{index:1,text:secondPage,page:2}]
    expect((await f.local.docs.chunksForDoc(result.docId!)).sort((a,b)=>a.index-b.index)).toMatchObject(parts.map(part=>({...part,docId:result.docId,chunkId:result.docId+"#"+part.index})))
    expect(capture.content.nodes.map(node=>node.id)).toEqual([result.docId])
    expect(capture.documents).toEqual([{id:result.docId,title:file.name,pages:2,chunks:parts}])
    const index=new DocChunkIndex()
    await rebuildDocIndex(index,f.board.id)
    expect(await makeDocSearchTool(index).run({query:"lighthouse"},{} as ToolContext)).toEqual({results:[{chunkId:result.docId+"#1",docId:result.docId,docTitle:file.name,text:secondPage,page:2}]})
  })
  it("stale verified actor and board before dispatch send no PDF bytes",async()=>{
    const handle=await ready()
    vi.mocked(currentJazzIdentity).mockResolvedValue({...localPdfIdentity,id:"other"})
    await expect(handle.parse(fixtureFile())).rejects.toThrow("account changed")
    expect(posts()).toHaveLength(0)
    vi.mocked(currentJazzIdentity).mockResolvedValue(localPdfIdentity)
    const second=await ready()
    useBoardAppStore.getState().setBoardScope({boardId:"other",rootId:null})
    useBoardAppStore.getState().setBoardScope({boardId:f.board.id,rootId:null})
    await expect(second.parse(fixtureFile())).rejects.toThrow("origin changed")
    expect(posts()).toHaveLength(0)
  })
  it("late response after account or board change is discarded; prior document intact",async()=>{
    const first=await ingestCanvasDocument(f.input)
    const before=await f.p.captureWithDocuments(),handle=await ready()
    let release!:(r:Response)=>void
    fetcher.mockImplementation(async(_url,init)=>init?.method==="POST"?new Promise(resolve=>{release=resolve}):reply({provider:"mistral",available:true}))
    const pending=handle.parse(fixtureFile())
    await vi.waitFor(()=>expect(posts()).toHaveLength(1))
    rememberVerifiedOfflineIdentity({subjectId:"other",accountId:"other"})
    release(reply(parsedPdf))
    await expect(pending).rejects.toThrow("origin changed")
    expect(await f.p.captureWithDocuments()).toEqual(before)
    expect(f.store.getNode(asNodeId(first.docId!))).toBeDefined()
  })
  it("malformed page order/content or provider failure never replaces existing text",async()=>{
    await ingestCanvasDocument(f.input);const before=await f.p.captureWithDocuments()
    const handle=await ready()
    fetcher.mockImplementation(async(_url,init)=>init?.method==="POST"?reply({...parsedPdf,page_markdown:[secondPage,firstPage]}):reply({provider:"mistral",available:true}))
    await expect(handle.parse(fixtureFile())).rejects.toThrow()
    fetcher.mockImplementation(async(_url,init)=>init?.method==="POST"?reply({error:"quota"},429):reply({provider:"mistral",available:true}))
    await expect(handle.parse(fixtureFile())).rejects.toThrow("429")
    expect(posts()).toHaveLength(2);expect(await f.p.captureWithDocuments()).toEqual(before)
  })
  it("synchronous import fence aborts atomic transaction if invalidated during a chunk write",async()=>{
    const handle=await ready(),parsed=await handle.parse(fixtureFile())
    const tx=engine.tx.bind(engine)
    engine.tx=<R>(collections:Collection[],fn:(t:Txn)=>Promise<R>):Promise<R>=>tx(collections,t=>fn({
      ...t,put:async(c,value,key)=>{await t.put(c,value,key);if(c==="chunks")handle.close()},
    }))
    try{await expect(ingestCanvasDocument({...f.input,...parsed,beforeCommit:handle.assertCurrent})).rejects.toThrow("origin changed")}
    finally{engine.tx=tx}
    expect((await f.p.captureWithDocuments()).documents).toEqual([])
    expect(f.store.getAllNodes()).toHaveLength(0)
  })
})

it("Wave117 actual IndexedDB restart preserves page-two chunk and replacement removes obsolete page/chunks",async()=>{
  const name="wave117-page-index-"+crypto.randomUUID(),engine=await IndexedDbEngine.open(name)
  const f=await prepare(engine)
  const pdfTitle="Paged.pdf",pageTwo="Unique lighthouse beacon passage",pageThree="Obsolete narwhal specimen"
  const pageText=["",pageTwo,pageThree]
  const added=await ingestCanvasDocument({...f.input,title:pdfTitle,markdown:pageText.join("\n\n"),pages:3,page_markdown:pageText})
  const docId=added.docId!
  const original=await f.p.captureWithDocuments()
  expect(original.documents).toEqual([{id:docId,title:pdfTitle,pages:3,chunks:[{index:0,text:pageTwo,page:2},{index:1,text:pageThree,page:3}]}])
  f.close();engine.close()
  const reopened=await IndexedDbEngine.open(name)
  try{
    const stores=createLocalStores(reopened);vi.mocked(getLocalStores).mockResolvedValue(stores)
    const p=new BoardPersistence(f.board.id,{engine:reopened})
    const content=await p.captureWithDocuments()
    expect(content.documents).toEqual(original.documents)
    expect(content.content.nodes.map(n=>n.id)).toEqual([docId])
    const index=new DocChunkIndex(),tool=makeDocSearchTool(index)
    await rebuildDocIndex(index,f.board.id)
    expect(await tool.run({query:"lighthouse"},{} as ToolContext)).toEqual({results:[{chunkId:docId+"#0",docId,docTitle:pdfTitle,text:pageTwo,page:2}]})
    // Malformed page count, text mismatch and empty replacement cannot erase the prior document.
    await expect(ingestDocument({boardId:f.board.id,title:pdfTitle,pages:2,markdown:pageTwo,page_markdown:[pageTwo],expectedExistingId:docId})).rejects.toThrow("Page text")
    await expect(ingestDocument({boardId:f.board.id,title:pdfTitle,pages:1,markdown:"different",page_markdown:[pageTwo],expectedExistingId:docId})).rejects.toThrow("Page text")
    expect(await ingestDocument({boardId:f.board.id,title:pdfTitle,pages:2,markdown:"\n\n",page_markdown:["",""],expectedExistingId:docId})).toMatchObject({docId:null,chunks:0})
    expect((await p.captureWithDocuments()).documents).toEqual(original.documents)
    // Use the same persisted atomic import command without creating a second node.
    const replacement="Replacement sequoia passage"
    const result=await ingestDocument({boardId:f.board.id,title:pdfTitle,pages:1,markdown:replacement,page_markdown:[replacement],expectedExistingId:docId,
      commit:(doc,chunks,existingId)=>p.commitDocumentImport(doc,chunks,existingId,null)})
    expect(result).toEqual({docId,chunks:1,replaced:true})
    expect((await p.captureWithDocuments()).documents).toEqual([{id:docId,title:pdfTitle,pages:1,chunks:[{index:0,text:replacement,page:1}]}])
    expect((await p.capture()).content.nodes.map(n=>n.id)).toEqual([docId])
    await rebuildDocIndex(index,f.board.id)
    expect(await tool.run({query:"narwhal"},{} as ToolContext)).toEqual({results:[]})
    expect(await tool.run({query:"lighthouse"},{} as ToolContext)).toEqual({results:[]})
    expect(await tool.run({query:"sequoia"},{} as ToolContext)).toEqual({results:[{chunkId:docId+"#0",docId,docTitle:pdfTitle,text:replacement,page:1}]})
    // Historical joined Markdown has no provenance, even if pages is 2.
    const older=await ingestDocument({boardId:f.board.id,title:"Older.pdf",markdown:"Legacy heliograph",pages:2})
    await rebuildDocIndex(index,f.board.id)
    expect(await tool.run({query:"heliograph"},{} as ToolContext)).toEqual({results:[{chunkId:older.docId+"#0",docId:older.docId,docTitle:"Older.pdf",text:"Legacy heliograph"}]})
    p.close()
  }finally{reopened.close()}
})

it("Wave121 actual IndexedDB reopen captures nested PDF and rejects a stale page without switching registry",async()=>{
  const name="nested-pdf-"+crypto.randomUUID(),engine=await IndexedDbEngine.open(name),f=await prepare(engine)
  const folder=createDefaultNote({boardId:f.board.id,nodeType:"folder"})
  f.store.addNode(noteToNode(folder))
  const child=createDefaultNote({boardId:f.board.id,nodeType:"rectangle"});child.parentId=folder.id;child.content={markdown:"Nested ordinary note"}
  f.store.addNode(noteToNode(child))
  await f.p.flush()
  useBoardAppStore.getState().setBoardScope({boardId:f.board.id,rootId:folder.id})
  const result=await ingestCanvasDocument({...f.input,rootId:folder.id,title:"Nested.pdf",markdown:"PAGE ONE DECOY\n\nThe amber lighthouse is ready.",pages:2,page_markdown:["PAGE ONE DECOY","The amber lighthouse is ready."]})
  const captured=await f.p.captureForAdoption()
  const frozen=jazzAdoptionPayload(captured.content,f.board.id,captured.documents)
  expect(frozen.find(row=>row.payload.id===result.docId)?.payload.parentId).toBe(folder.id)
  f.close();engine.close()
  const reopened=await IndexedDbEngine.open(name)
  try{
    const p=new BoardPersistence(f.board.id,{engine:reopened}),again=await p.captureForAdoption(),local=createLocalStores(reopened)
    expect(again.documents).toEqual(captured.documents)
    expect(jazzAdoptionPayload(again.content,f.board.id,again.documents)).toEqual(frozen)
    const parts=await local.docs.chunksForBoard(f.board.id),pageTwo=parts.find(row=>row.page===2)!
    expect(pageTwo.chunkId).toBe(result.docId+"#1")
    await reopened.put("chunks",{...pageTwo,text:"Independent late edit"})
    const opts={actorId:"acct",title:f.board.title,expectedSeq:again.seq,expectedDocuments:again.documents}
    await expect(local.boards.markJazzAdopted(f.board.id,opts)).rejects.toThrow(/documents changed/)
    expect(await local.boards.getBoard(f.board.id)).toMatchObject({kind:"local-only"})
    expect((await local.docs.chunksForBoard(f.board.id)).find(row=>row.chunkId===pageTwo.chunkId)?.text).toBe("Independent late edit")
    await reopened.put("chunks",pageTwo)
    await expect(local.boards.markJazzAdopted(f.board.id,opts)).resolves.toMatchObject({kind:"synced"})
    p.close()
  }finally{reopened.close()}
})

it("Wave122 IndexedDB freezes a nested body tail, exact retry survives reopen and a later edit defeats stale registry cutover",async()=>{
  const name="nested-pdf-body-"+crypto.randomUUID(),engine=await IndexedDbEngine.open(name),f=await prepare(engine)
  const folder=createDefaultNote({boardId:f.board.id,nodeType:"folder"});f.store.addNode(noteToNode(folder))
  const child=createDefaultNote({boardId:f.board.id,nodeType:"rectangle"});child.parentId=folder.id;child.content={markdown:"original body"}
  f.store.addNode(noteToNode(child));await f.p.flush()
  useBoardAppStore.getState().setBoardScope({boardId:f.board.id,rootId:folder.id})
  const pdf=await ingestCanvasDocument({...f.input,rootId:folder.id,title:"Nested.pdf",markdown:"first page\n\nsecond page",pages:2,page_markdown:["first page","second page"]})
  const first=await f.p.captureForAdoption()
  const initial:JazzAdoptionCommand={boardId:f.board.id,actorId:"acct",title:f.board.title,capturedSeq:first.seq,requestId:"initial",entities:jazzAdoptionPayload(first.content,f.board.id,first.documents),documents:first.documents}
  const previous=expectedAdoptionTail([],initial.entities)
  f.store.updateNode(asNodeId(child.id),{content:"edited while acknowledgement held"});await f.p.flush()
  const frozen=await f.p.captureForAdoption()
  const sent:JazzAdoptionReconcileJournal["command"][]=[]
  const deps=(e:StorageEngine,p:BoardPersistence):JazzBoardReconcileDependencies=>({
    boardId:f.board.id,actorId:"acct",hasExclusiveWriterFence:()=>true,withWriterFence:async run=>run(),flushPersistence:()=>p.flush(),capture:()=>p.captureForAdoption(),
    initial,previousCapturedSeq:first.seq,previous,requestId:()=>"frozen-tail",
    loadReconcileJournal:async()=> (await e.get<{pending:JazzAdoptionReconcileJournal}>("sync_meta",f.board.id))?.pending,
    saveReconcileJournal:async pending=>{await e.put("sync_meta",{boardId:f.board.id,syncedSeq:0,pending})},
    sendReconcile:async command=>{sent.push(structuredClone(command));if(sent.length===1)throw Error("response lost");return {receiptId:"receipt",capturedSeq:command.capturedSeq,replayed:true,snapshotHash:await adoptionSnapshotHash(expectedAdoptionTail(previous,command.entities))}},
  })
  expect((await reconcileCapturedJazzBoardTail(deps(engine,f.p))).status).toBe("failed")
  expect(sent[0].entities.find(row=>row.payload.id===child.id)?.payload.content).toEqual({markdown:"edited while acknowledgement held"})
  expect(sent[0].initial.documents).toEqual(first.documents)
  f.store.updateNode(asNodeId(child.id),{content:"newer saved body"});await f.p.flush()
  f.close();engine.close()
  const reopened=await IndexedDbEngine.open(name)
  try{
    const p=new BoardPersistence(f.board.id,{engine:reopened}),local=createLocalStores(reopened)
    const capture=vi.fn(async()=>{throw Error("Must replay frozen bytes, not recapture")})
    const after=await p.captureForAdoption()
    expect(after.seq).toBeGreaterThan(frozen.seq);expect(after.documents).toEqual(first.documents)
    expect(after.content.nodes.find(row=>row.id===child.id)?.content).toBe("newer saved body")
    expect((await reconcileCapturedJazzBoardTail({...deps(reopened,p),capture})).status).toBe("reconciled")
    expect(capture).not.toHaveBeenCalled();expect(sent).toEqual([sent[0],sent[0]])
    await expect(local.boards.markJazzAdopted(f.board.id,{actorId:"acct",title:f.board.title,expectedSeq:frozen.seq,expectedDocuments:first.documents})).rejects.toThrow(/changed during promotion/)
    expect(await local.boards.getBoard(f.board.id)).toMatchObject({kind:"local-only"})
    expect((await p.captureForAdoption()).content.nodes.find(row=>row.id===child.id)?.content).toBe("newer saved body")
    expect((await local.docs.chunksForBoard(f.board.id)).find(c=>c.page===2)?.chunkId).toBe(pdf.docId+"#1")
    const acknowledged=expectedAdoptionTail(previous,sent[0].entities)
    expect(acknowledged.find(row=>row.payload.id===child.id)?.version).toBe(2)
    const later=expectedAdoptionTail(acknowledged,jazzAdoptionPayload(after.content,f.board.id,after.documents))
    expect(later.find(row=>row.payload.id===child.id)?.version).toBe(3)
    p.close()
  }finally{reopened.close()}
})
