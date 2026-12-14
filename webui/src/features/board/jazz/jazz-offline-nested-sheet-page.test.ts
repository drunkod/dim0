import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import { engineCases } from "@/test/engines"
import { createLocalStores,getLocalStores } from "@/features/local-stores"
import type { StorageEngine } from "../persist/local/engine"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import type { JazzBoardReplicaRecord,JazzNoteOutboxRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { JazzCanvasApiError,loadJazzCanvas,formatJazzCanvasEntity,patchJazzCanvasMarkdown,type JazzCanvasRecord,type JazzCanvasSnapshot } from "./jazz-canvas-api"
import { rememberVerifiedOfflineIdentity,forgetOfflineIdentity } from "./jazz-offline-identity"
import { JazzOfflineReplica } from "./jazz-offline-replica"
import { JazzNoteOutbox,validSheetBodyDraft,folderBodyReceiptIds } from "./jazz-note-outbox"
import { eligibleOfflineSheetMarkdown,offlineSheetAncestry,matchesOfflineSheetAncestry } from "./jazz-offline-sheet-page"
import { reviewOfflineTextConflict,resolveOfflineTextConflict } from "./jazz-offline-conflicts"
import { offlineLayer } from "./jazz-offline-access"
import { useDownloadedBoards } from "./use-downloaded-boards"
import { saveOfflineTitle,saveOfflinePosition,saveOfflineSize,saveOfflineMarkdown,listOfflineMarkdown,replayOfflineMarkdown } from "./jazz-offline-markdown"

vi.mock("./jazz-auth-client",()=>({currentJazzIdentity:vi.fn()}))
vi.mock("./jazz-canvas-api",async original=>({
  ...(await original<typeof import("./jazz-canvas-api")>()),loadJazzCanvas:vi.fn(),patchJazzCanvasMarkdown:vi.fn(),formatJazzCanvasEntity:vi.fn(),
}))
vi.mock("@/features/local-stores",async original=>({
  ...(await original<typeof import("@/features/local-stores")>()),getLocalStores:vi.fn(),
}))
const identity={id:"sheet-subject",accountId:"sheet-account",name:"Sheet owner"}
const scope={subjectId:identity.id,accountId:identity.accountId,boardId:"sheet-board"}
const parent:JazzCanvasRecord={id:"root-sheet",boardId:scope.boardId,kind:"node",version:1,updatedBy:identity.accountId,
  payload:{id:"root-sheet",graphUid:scope.boardId,type:"note",style:{type:"sheet"},label:{markdown:"Root Sheet",color:"blue"},content:{markdown:"Original root body"},version:1}}
const other:JazzCanvasRecord={...parent,id:"other-sheet",payload:{...parent.payload,id:"other-sheet",label:{markdown:"Other Sheet"}}}
const page:JazzCanvasRecord={...parent,id:"sheet-page",payload:{...parent.payload,id:"sheet-page",sheetParentId:parent.id,label:{markdown:"Page title",color:"green"},content:{markdown:"Original page body"}}}
const snapshot:JazzCanvasSnapshot={board_id:scope.boardId,role:"owner",entities:[parent,other,page]}
const body="One durable page body"
const setOnline=(value:boolean)=>vi.spyOn(navigator,"onLine","get").mockReturnValue(value)
function setup(engine:StorageEngine){
  const storage=new Map<string,string>()
  vi.stubGlobal("localStorage",{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value),removeItem:(key:string)=>storage.delete(key)})
  rememberVerifiedOfflineIdentity(scope)
  vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
  vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
  vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot)
  setOnline(false)
}

const leaf:JazzCanvasRecord={...page,id:"nested-leaf",payload:{...page.payload,id:"nested-leaf",sheetParentId:page.id,label:{markdown:"Leaf title"},content:{markdown:"Original leaf"}}}
const nested:JazzCanvasSnapshot={...snapshot,entities:[parent,other,page,leaf]}
const ancestry=[{id:page.id,version:1},{id:parent.id,version:1}]
const newerLeaf={...leaf,version:2,payload:{...leaf.payload,version:2,content:{markdown:body}}}
const nestedLive=(row:JazzCanvasRecord=leaf,ancestors:JazzCanvasRecord[]=[parent,other,page],role:JazzCanvasSnapshot["role"]="owner")=>vi.mocked(loadJazzCanvas).mockResolvedValue({...nested,role,entities:[...ancestors,row]})
const nestedReceipt=async(row:JazzNoteOutboxRecord,replayed=false)=>({...newerLeaf,...await folderBodyReceiptIds(row),previousVersion:1,replayed})
async function prepareNested(engine:StorageEngine){
  const replica=new JazzOfflineReplica(engine);await replica.save(scope,"Nested Sheet",nested);return (await replica.read(scope))!
}
for(const {label,make} of engineCases)describe("nested Sheet leaf ("+label+")",()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepareNested(engine);queue=new JazzNoteOutbox(engine);nestedLive()})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  it("navigates unique root to subpage to leaf; non-leaf, deeper, cyclic and ambiguous rows are ineligible",()=>{
    expect(offlineLayer(record,null)?.nodes.map(row=>row.id)).toEqual([parent.id,other.id])
    expect(offlineLayer(record,parent.id)).toMatchObject({nodes:[page.payload],sheetPages:true,parentId:null})
    expect(offlineLayer(record,page.id)).toMatchObject({nodes:[leaf.payload],sheetPages:true,parentId:parent.id})
    expect(offlineLayer(record,leaf.id)).toBeNull()
    expect(offlineSheetAncestry(leaf,nested)).toEqual(ancestry)
    expect(eligibleOfflineSheetMarkdown(page,nested)).toBe(false);expect(eligibleOfflineSheetMarkdown(leaf,nested)).toBe(true)
    const tooDeep={...leaf,id:"deep",payload:{...leaf.payload,id:"deep",sheetParentId:leaf.id}}
    expect(offlineSheetAncestry(tooDeep,{...nested,entities:[...nested.entities,tooDeep]})).toBeUndefined()
    for(const entities of [[...nested.entities,page],[...nested.entities,parent],[other,page,leaf],[parent,other,leaf],
      [parent,other,{...page,payload:{...page.payload,sheetParentId:leaf.id}},leaf],
      [{...parent,payload:{...parent.payload,parentId:"folder"}},other,page,leaf],
      [parent,other,{...page,boardId:"foreign"},leaf],[parent,other,{...page,payload:{...page.payload,style:{type:"rectangle"}}},leaf]]){
      const corrupt={...nested,entities}
      expect(offlineSheetAncestry(leaf,corrupt)).toBeUndefined();expect(eligibleOfflineSheetMarkdown(leaf,corrupt)).toBe(false)
    }
  })
  it("captures full ancestry, fences stale replica and preserves direct historical shape",async()=>{
    const row=await saveOfflineMarkdown(record,scope,leaf.id,body)
    expect(row).toMatchObject({...scope,entityId:leaf.id,expectedVersion:1,sheetParentId:page.id,sheetAncestry:ancestry,sheetAncestryGuard:true,boundBody:true,patch:{content_markdown:body}})
    expect(validSheetBodyDraft(row)).toBe(true)
    for(const path of [[],[ancestry[0]],ancestry.slice().reverse(),[ancestry[0],ancestry[0]],[ancestry[0],{id:leaf.id,version:1}],[ancestry[0],{id:parent.id,version:0}]]){
      expect(validSheetBodyDraft({...row,sheetAncestry:path})).toBe(false)
      expect(await queue.isPendingHead({...row,sheetAncestry:path})).toBe(false)
    }
    expect(validSheetBodyDraft({...row,sheetParentId:undefined})).toBe(false)
    expect(await queue.isPendingHead({...row,sheetAncestry:undefined})).toBe(false)
    expect(await queue.isPendingHead({...row,sheetAncestryGuard:undefined})).toBe(false)
    expect(validSheetBodyDraft({...row,sheetAncestry:undefined})).toBe(false)
    expect(matchesOfflineSheetAncestry(leaf,nested,page.id)).toBe(false)
    await expect(saveOfflineMarkdown(record,scope,leaf.id,"Second")).rejects.toThrow()
    await expect(saveOfflineMarkdown(record,scope,page.id,"Non-leaf")).rejects.toThrow()
    await expect(saveOfflineTitle(record,scope,leaf.id,"Renamed")).rejects.toThrow()
    await expect(saveOfflinePosition(record,scope,leaf.id,{x:10,y:20})).rejects.toThrow()
    await expect(saveOfflineSize(record,scope,leaf.id,{width:200,height:200})).rejects.toThrow()
    const changed={...parent,version:2,payload:{...parent.payload,version:2}}
    await new JazzOfflineReplica(engine).save(scope,"Nested Sheet",{...nested,entities:[changed,other,page,leaf]})
    await expect(queue.enqueue({...scope,entityId:leaf.id,baseVersion:1,requestId:"stale",patch:{content_markdown:body},requireEmpty:true,sheetCapture:{parentId:page.id,ancestry,record}})).rejects.toThrow()
    expect(await queue.list(scope)).toEqual([row]);expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
  })
  it("changed ancestor path/version blocks dispatch, retains draft, and cannot Apply",async()=>{
    const row=await saveOfflineMarkdown(record,scope,leaf.id,body);setOnline(true)
    const changed={...page,version:2,payload:{...page.payload,version:2,sheetParentId:other.id}}
    nestedLive(newerLeaf,[parent,other,changed])
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    const conflict={...row,state:"conflict" as const}
    expect(await queue.list(scope)).toEqual([conflict])
    const review=await reviewOfflineTextConflict(scope,conflict)
    expect(review.current.sheetAncestry).toEqual([{id:page.id,version:2},{id:other.id,version:1}])
    expect(review.canApply).toBe(false)
    await expect(resolveOfflineTextConflict(scope,review,"apply-draft")).rejects.toThrow()
    expect(await queue.list(scope)).toEqual([conflict])
  })
  it("confirmed stale review can Apply only if original ancestor versions still match",async()=>{
    const row=await saveOfflineMarkdown(record,scope,leaf.id,body);setOnline(true)
    nestedLive({...newerLeaf,payload:{...newerLeaf.payload,content:{markdown:"Competing"}}})
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(new JazzCanvasApiError(409,"patch","Canvas version conflict"))
    await replayOfflineMarkdown(scope)
    const conflict={...row,state:"conflict" as const,sheetStale:true as const}
    expect(await queue.list(scope)).toEqual([conflict])
    const review=await reviewOfflineTextConflict(scope,conflict);expect(review.canApply).toBe(true)
    const changedRoot={...parent,version:2,payload:{...parent.payload,version:2}}
    nestedLive({...newerLeaf,payload:{...newerLeaf.payload,content:{markdown:"Competing"}}},[changedRoot,other,page])
    await expect(resolveOfflineTextConflict(scope,review,"apply-draft")).rejects.toThrow()
    const changedReview=await reviewOfflineTextConflict(scope,conflict);expect(changedReview.canApply).toBe(false)
    await expect(resolveOfflineTextConflict(scope,changedReview,"apply-draft")).rejects.toThrow()
    expect(await queue.list(scope)).toEqual([conflict])
    nestedLive({...newerLeaf,payload:{...newerLeaf.payload,content:{markdown:"Competing"}}})
    const replacement=await resolveOfflineTextConflict(scope,await reviewOfflineTextConflict(scope,conflict),"apply-draft")
    expect(replacement).toMatchObject({sheetParentId:page.id,sheetAncestry:ancestry,sheetAncestryGuard:true,reviewedFrom:row.requestId,expectedVersion:2,state:"pending"})
    expect(validSheetBodyDraft(replacement!)).toBe(true)
  })
  it("lost response and post-receipt ancestor change preserve exact immutable journal",async()=>{
    const row=await saveOfflineMarkdown(record,scope,leaf.id,body);setOnline(true)
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(Error("lost acknowledgement"))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false);expect(await queue.list(scope)).toEqual([row])
    nestedLive(newerLeaf)
    const changed={...parent,version:2,payload:{...parent.payload,version:2}}
    vi.mocked(patchJazzCanvasMarkdown).mockImplementationOnce(async()=>{nestedLive(newerLeaf,[changed,other,page]);return nestedReceipt(row,true)})
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false);expect(await queue.list(scope)).toEqual([row])
    nestedLive(newerLeaf);vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(await nestedReceipt(row,true))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true);expect(await queue.list(scope)).toEqual([])
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual(Array(3).fill([scope.boardId,leaf.id,1,row.requestId,row.patch,scope.accountId,ancestry]))
  })
})
it("nested Sheet cold IndexedDB reopen and one matching receipt",async()=>{
  vi.clearAllMocks();const name="wave126-sheet-"+crypto.randomUUID();let engine=await IndexedDbEngine.open(name)
  try{
    setup(engine);const record=await prepareNested(engine),row=await saveOfflineMarkdown(record,scope,leaf.id,body)
    engine.close();engine=await IndexedDbEngine.open(name);vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
    expect(await new JazzNoteOutbox(engine).list(scope)).toEqual([row])
    expect((await new JazzOfflineReplica(engine).read(scope))?.snapshot).toEqual(nested)
    expect(await new JazzNoteOutbox(engine).list({...scope,subjectId:"foreign"})).toEqual([])
    setOnline(true);nestedLive(leaf,[parent,other,page],"viewer")
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false);expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect(await new JazzNoteOutbox(engine).list(scope)).toEqual([row])
    nestedLive();vi.mocked(patchJazzCanvasMarkdown).mockImplementationOnce(async()=>{nestedLive(newerLeaf);return nestedReceipt(row)})
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledExactlyOnceWith(scope.boardId,leaf.id,1,row.requestId,row.patch,scope.accountId,ancestry)
    expect(await new JazzNoteOutbox(engine).list(scope)).toEqual([])
  }finally{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()}
})


it.each([403, 404])("nested Sheet access ends (%i): cold reader retains only the local draft", async code => {
  vi.clearAllMocks()
  const name = "nested-sheet-ended-" + crypto.randomUUID()
  let engine = await IndexedDbEngine.open(name)
  try {
    setup(engine)
    const record = await prepareNested(engine)
    const reader = renderHook(() => useDownloadedBoards(scope.boardId))
    await waitFor(() => expect(reader.result.current?.rows).toEqual([record]))
    expect(offlineLayer(record, page.id)?.nodes).toEqual([leaf.payload])
    const saved = structuredClone(await saveOfflineMarkdown(record, scope, leaf.id, body))
    expect(saved).toMatchObject({
      ...scope, entityId: leaf.id, state: "pending", expectedVersion: 1,
      sheetParentId: page.id, sheetAncestry: ancestry, sheetAncestryGuard: true,
      boundBody: true, patch: { content_markdown: body },
    })
    expect(saved.requestId).toBeTruthy()

    // The denial must invalidate the mounted reader, not just future opens.
    setOnline(true)
    vi.mocked(loadJazzCanvas).mockRejectedValue(new JazzCanvasApiError(code, "load"))
    await act(async () => { expect((await replayOfflineMarkdown(scope)).synced).toBe(false) })
    await waitFor(() => expect(reader.result.current).toMatchObject({ online: true, rows: [], error: false }))
    expect(await new JazzOfflineReplica(engine).read(scope)).toBeNull()
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
    reader.unmount()

    setOnline(false)
    engine.close()
    engine = await IndexedDbEngine.open(name)
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
    const cold = renderHook(() => useDownloadedBoards(scope.boardId))
    const directory = renderHook(() => useDownloadedBoards(null))
    await waitFor(() => expect(cold.result.current).toMatchObject({
      online: false, rows: [], error: false,
      identity: { subjectId: scope.subjectId, accountId: scope.accountId },
    }))
    await waitFor(() => expect(directory.result.current).toMatchObject({ rows: [], error: false }))
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
    expect(loadJazzCanvas).toHaveBeenCalledTimes(1)

    setOnline(true)
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(loadJazzCanvas).toHaveBeenCalledTimes(2)
    expect(await new JazzNoteOutbox(engine).list(scope)).toEqual([saved])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
  } finally {
    cleanup()
    forgetOfflineIdentity()
    engine.close()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})


it("Wave126 pending nested request retries original unguarded bytes; new guard denial never enables Apply",async()=>{
  vi.clearAllMocks();const name="wave127-wire-"+crypto.randomUUID();const engine=await IndexedDbEngine.open(name)
  try{
    setup(engine);const record=await prepareNested(engine),fresh=await saveOfflineMarkdown(record,scope,leaf.id,body)
    // This is the exact historical Wave126 row shape, not an upgrade of a
    // possibly dispatched request. Persisted replay must not add wire fields.
    const {sheetAncestryGuard,...legacy}=fresh
    expect(sheetAncestryGuard).toBe(true)
    await engine.put("jazz_note_outbox",legacy)
    setOnline(true);nestedLive(newerLeaf)
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(await nestedReceipt(legacy,true))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledExactlyOnceWith(scope.boardId,leaf.id,1,legacy.requestId,legacy.patch,scope.accountId)
    setOnline(false);nestedLive();const guarded=await saveOfflineMarkdown(record,scope,leaf.id,body)
    vi.mocked(patchJazzCanvasMarkdown).mockClear();setOnline(true)
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(new JazzCanvasApiError(409,"patch","SHEET_ANCESTRY_CHANGED"))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    const conflict={...guarded,state:"conflict" as const}
    expect(await new JazzNoteOutbox(engine).list(scope)).toEqual([conflict])
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledExactlyOnceWith(scope.boardId,leaf.id,1,guarded.requestId,guarded.patch,scope.accountId,ancestry)
    expect((await reviewOfflineTextConflict(scope,conflict)).canApply).toBe(false)
  }finally{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()}
})


it("a parent moved during cold restart cannot redirect the pending leaf draft (#113)", async () => {
  vi.clearAllMocks()
  const name = "dim0-sheet-move-" + crypto.randomUUID()
  let engine = await IndexedDbEngine.open(name)
  try {
    setup(engine)
    const record = await prepareNested(engine)
    const row = await saveOfflineMarkdown(record, scope, leaf.id, body)
    engine.close()
    engine = await IndexedDbEngine.open(name)
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
    setOnline(true)
    const moved = { ...page, version: 2, payload: { ...page.payload, version: 2, sheetParentId: other.id } }
    nestedLive(leaf, [parent, other, moved])
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()

    engine.close()
    engine = await IndexedDbEngine.open(name)
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
    const conflict = { ...row, state: "conflict" as const }
    expect(await new JazzNoteOutbox(engine).list(scope)).toEqual([conflict])
    const review = await reviewOfflineTextConflict(scope, conflict)
    expect(review.canApply).toBe(false)
    expect(review.current.sheetAncestry).toEqual([{ id: page.id, version: 2 }, { id: other.id, version: 1 }])
    await expect(resolveOfflineTextConflict(scope, review, "apply-draft")).rejects.toThrow()
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect(await new JazzNoteOutbox(engine).list(scope)).toEqual([conflict])
  } finally {
    forgetOfflineIdentity()
    engine.close()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
