import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import { asNodeId } from "@canvas-harness/core"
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
import { jazzAdoptionPayload } from "@/features/board/jazz/jazz-board-adoption"
import { ingestDocument } from "./ingest-doc"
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
    // captureWithDocuments is intentionally an adoption-only, single-page
    // text/Markdown contract. Read the actual local document/chunk collections
    // and materialized canvas instead; do not broaden the sync contract here.
    const capture=await f.p.capture()
    expect(await f.local.docs.listDocuments(f.board.id)).toMatchObject([{id:result.docId,title:file.name,pages:2}])
    expect(await f.local.docs.chunksForDoc(result.docId!)).toMatchObject([{index:0,text:parsedPdf.markdown,docId:result.docId,chunkId:result.docId+"#0"}])
    expect(capture.content.nodes.map(node=>node.id)).toEqual([result.docId])
    await expect(f.p.captureWithDocuments()).rejects.toThrow("Only single-page text or Markdown documents can be synced")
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
