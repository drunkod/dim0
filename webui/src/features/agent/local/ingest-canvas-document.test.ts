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
