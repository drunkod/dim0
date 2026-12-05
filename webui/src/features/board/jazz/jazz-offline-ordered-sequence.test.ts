import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import { engineCases } from "@/test/engines"
import { createLocalStores,getLocalStores } from "@/features/local-stores"
import type { StorageEngine } from "../persist/local/engine"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import type { JazzBoardReplicaRecord,JazzNoteOutboxRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { JazzCanvasApiError,loadJazzCanvas,patchJazzCanvasMarkdown,formatJazzCanvasEntity,type JazzCanvasRecord,type JazzCanvasSnapshot } from "./jazz-canvas-api"
import { rememberVerifiedOfflineIdentity,forgetOfflineIdentity } from "./jazz-offline-identity"
import { JazzOfflineReplica } from "./jazz-offline-replica"
import { JazzNoteOutbox,isTitleConflictChain,composeTitleConflictChain,canAppendTitleDrafts,MAX_PENDING_TITLE_DRAFTS } from "./jazz-note-outbox"
import { reviewOfflineTextConflictChain,resolveOfflineTextConflictChain } from "./jazz-offline-conflicts"
import { listOfflineMarkdown,replayOfflineMarkdown,saveOfflineTitle,saveOfflineTitleBody,offlineSavedText } from "./jazz-offline-markdown"

vi.mock("./jazz-auth-client",()=>({currentJazzIdentity:vi.fn()}))
vi.mock("./jazz-canvas-api",async original=>({
  ...(await original<typeof import("./jazz-canvas-api")>()),loadJazzCanvas:vi.fn(),patchJazzCanvasMarkdown:vi.fn(),formatJazzCanvasEntity:vi.fn(),
}))
vi.mock("@/features/local-stores",async original=>({
  ...(await original<typeof import("@/features/local-stores")>()),getLocalStores:vi.fn(),
}))
const identity={id:"subject-a",accountId:"account-a",name:"Account A"}
const scope={subjectId:identity.id,accountId:identity.accountId,boardId:"board-a"}
const note:JazzCanvasRecord={id:"note-a",boardId:scope.boardId,kind:"node",version:1,updatedBy:"owner",
  payload:{id:"note-a",graphUid:scope.boardId,type:"note",style:{type:"rectangle"},label:{markdown:"Original title",color:"blue"},content:{markdown:"Original body"},minWidth:80,minHeight:60,properties:{nodePosition:{type:"position",position:{x:40,y:40}},nodeSize:{type:"size",size:{width:320,height:180}}},version:1}}
const snapshot:JazzCanvasSnapshot={board_id:scope.boardId,role:"member",entities:[note]}
const setOnline=(value:boolean)=>vi.spyOn(navigator,"onLine","get").mockReturnValue(value)
const prepare=async(engine:StorageEngine,role:JazzCanvasSnapshot["role"]="member")=>{
  const replica=new JazzOfflineReplica(engine)
  await replica.save(scope,"Offline edit fixture",{...snapshot,role})
  return (await replica.read(scope))!
}
function setup(engine:StorageEngine){
  const storage=new Map<string,string>()
  vi.stubGlobal("localStorage",{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value),removeItem:(key:string)=>storage.delete(key)})
  rememberVerifiedOfflineIdentity(scope)
  vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
  vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
  vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot)
  vi.mocked(patchJazzCanvasMarkdown).mockImplementation(async(boardId,id,version,_requestId,patch)=>({
    ...note,boardId,id,version:version+1,updatedBy:identity.accountId,receiptId:"receipt",eventId:"event",previousVersion:version,replayed:false,
    payload:{...note.payload,version:version+1,...("label_markdown" in patch?{label:{...note.payload.label as object,markdown:patch.label_markdown}}:{}),...("content_markdown" in patch?{content:{markdown:patch.content_markdown}}:{})},
  }))
  vi.mocked(formatJazzCanvasEntity).mockImplementation(async(_board,input)=>({
    receiptId:"format-receipt",replayed:false,entities:[{id:String(input.entity_id),version:Number(input.expected_version)+1,updatedBy:identity.accountId}],
  }))
  setOnline(false)
}


const canonical=(version:number,title="Canonical title",body="Canonical body"):JazzCanvasRecord=>({...note,version,
  payload:{...note.payload,version,label:{markdown:title,color:"blue"},content:{markdown:body}}})
const live=(row:JazzCanvasRecord,role:JazzCanvasSnapshot["role"]="member")=>vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,role,entities:[row]})

const firstPatch={label_markdown:"First title",content_markdown:"First body"}
const finalPatch={label_markdown:"Third title",content_markdown:"Second body"}
const call=(row:JazzNoteOutboxRecord)=>[scope.boardId,note.id,row.expectedVersion,row.requestId,row.patch,scope.accountId]
const receipt=(row:JazzNoteOutboxRecord,replayed=false)=>({...canonical(row.expectedVersion+1,
  "label_markdown" in row.patch?row.patch.label_markdown:"Canonical title",
  "content_markdown" in row.patch?row.patch.content_markdown:"Canonical body"),updatedBy:identity.accountId,
  previousVersion:row.expectedVersion,receiptId:"receipt-"+row.requestId,eventId:"event-"+row.requestId,replayed})

async function saveThree(record:JazzBoardReplicaRecord){
  const first=await saveOfflineTitleBody(record,scope,note.id,firstPatch.label_markdown,firstPatch.content_markdown)
  const second=await saveOfflineTitleBody(record,scope,note.id,"Second title","Second body",[first])
  const third=await saveOfflineTitle(record,scope,note.id,"Third title",[first,second])
  return [first,second,third]
}
for(const {label,make} of engineCases)describe("Wave89 ordered text sequence "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  it("appends three and four exact saves; incomplete, reordered, changed, hidden and duplicate predecessors fail",async()=>{
    const rows=await saveThree(record)
    expect(await queue.list(scope)).toEqual(rows)
    expect(rows.map(row=>row.expectedVersion)).toEqual([1,2,3])
    expect(new Set(rows.map(row=>row.requestId)).size).toBe(3)
    expect(offlineSavedText(note,rows)).toEqual({title:"Third title",body:"Second body"})
    for(const invalid of [rows.slice(1),rows.slice(0,2),[...rows].reverse(),[rows[0],rows[0],rows[2]],[rows[0],{...rows[1],patch:{label_markdown:"Changed"}},rows[2]]])
      await expect(saveOfflineTitle(record,scope,note.id,"Fourth title",invalid)).rejects.toThrow()
    await expect(saveOfflineTitleBody(record,scope,note.id,"Third title","Second body",rows)).rejects.toThrow()
    const hidden={...rows[1],subjectId:"foreign"}
    await engine.put("jazz_note_outbox",hidden)
    await expect(saveOfflineTitle(record,scope,note.id,"Fourth title",[rows[0],rows[2]])).rejects.toThrow()
    expect(await queue.isPendingHead(rows[0])).toBe(false)
    await engine.put("jazz_note_outbox",rows[1])
    const attempts=await Promise.allSettled([saveOfflineTitle(record,scope,note.id,"Fourth title",rows),saveOfflineTitle(record,scope,note.id,"Other fourth",rows)])
    expect(attempts.filter(x=>x.status==="fulfilled")).toHaveLength(1)
    const all=await queue.list(scope);expect(all).toHaveLength(4);expect(all.slice(0,3)).toEqual(rows)
    expect(all[3].expectedVersion).toBe(4)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
  })
  it("admits bounded sequence through 32 then fails closed without truncation",async()=>{
    const rows=await saveThree(record)
    for(let i=4;i<=MAX_PENDING_TITLE_DRAFTS;i++)rows.push(await saveOfflineTitle(record,scope,note.id,"Title "+i,rows))
    expect(await queue.list(scope)).toEqual(rows)
    expect(rows.at(-1)?.expectedVersion).toBe(32)
    expect(canAppendTitleDrafts(scope,note.id,1,rows)).toBe(false)
    expect(canAppendTitleDrafts(scope,note.id,Number.MAX_SAFE_INTEGER-1,[{...rows[0],expectedVersion:Number.MAX_SAFE_INTEGER-1}])).toBe(false)
    await expect(saveOfflineTitle(record,scope,note.id,"33",rows)).rejects.toThrow()
    expect(await queue.list(scope)).toEqual(rows)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    await queue.markConflict(rows[0]);setOnline(true);live(canonical(2))
    const conflicts=[{...rows[0],state:"conflict" as const},...rows.slice(1)]
    const review=await reviewOfflineTextConflictChain(scope,conflicts)
    expect(review.entries).toEqual(conflicts)
    expect(review.proposed).toEqual({title:"Title 32",body:"Second body"})
    expect(await resolveOfflineTextConflictChain(scope,review,"keep-current")).toBeNull()
    expect(await queue.list(scope)).toEqual([])
  })
  it("first lost acknowledgement retains all; replay exact head, then successors at their frozen versions",async()=>{
    const rows=await saveThree(record)
    setOnline(true)
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(Error("lost ack"))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(await queue.list(scope)).toEqual(rows)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([call(rows[0])])
    vi.mocked(patchJazzCanvasMarkdown).mockImplementationOnce(async()=>{
      expect(await queue.list(scope)).toEqual(rows);return receipt(rows[0],true)
    }).mockImplementationOnce(async()=>{
      expect(await queue.list(scope)).toEqual(rows.slice(1));return receipt(rows[1])
    }).mockImplementationOnce(async()=>{
      expect(await queue.list(scope)).toEqual(rows.slice(2));return receipt(rows[2])
    })
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([call(rows[0]),...rows.map(call)])
    expect(await queue.list(scope)).toEqual([])
  })
  it("competing edit after first receipt blocks remaining suffix; explicitly review suffix only",async()=>{
    const rows=await saveThree(record)
    setOnline(true)
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(receipt(rows[0])).mockRejectedValueOnce(new JazzCanvasApiError(409,"patch"))
    await replayOfflineMarkdown(scope);await replayOfflineMarkdown(scope)
    const conflicts=[{...rows[1],state:"conflict" as const},rows[2]]
    expect(await queue.list(scope)).toEqual(conflicts)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual(rows.slice(0,2).map(call))
    live(canonical(3))
    const review=await reviewOfflineTextConflictChain(scope,conflicts)
    expect(review.proposed).toEqual({title:"Third title",body:"Second body"})
    expect(review.current.version).toBe(3)
    const replacement=(await resolveOfflineTextConflictChain(scope,review,"apply-draft"))!
    expect(replacement).toMatchObject({expectedVersion:3,patch:finalPatch,reviewedFrom:rows[1].requestId})
    expect(await queue.list(scope)).toEqual([replacement])
  })
  it("first 409 blocks both successors, review exact three and compose latest saved body; stale/cancel/role checks retain all",async()=>{
    const rows=await saveThree(record)
    setOnline(true);live(canonical(2))
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(new JazzCanvasApiError(409,"patch"))
    await replayOfflineMarkdown(scope);await replayOfflineMarkdown(scope)
    const conflicts=[{...rows[0],state:"conflict" as const},...rows.slice(1)]
    expect(await queue.list(scope)).toEqual(conflicts)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([call(rows[0])])
    expect(isTitleConflictChain(scope,conflicts)).toBe(true)
    expect(composeTitleConflictChain(scope,conflicts)).toEqual(finalPatch)
    const review=await reviewOfflineTextConflictChain(scope,conflicts)
    expect(review.entries).toEqual(conflicts)
    expect(review.proposed).toEqual({title:"Third title",body:"Second body"})
    expect(review.firstProposed).toEqual({title:"First title",body:"First body"})
    await expect(reviewOfflineTextConflictChain(scope,conflicts.slice(0,2))).rejects.toThrow()
    const extra={...rows[2],id:JSON.stringify([scope.accountId,scope.boardId,note.id,"extra"]),requestId:"extra",expectedVersion:4}
    await engine.put("jazz_note_outbox",extra)
    await expect(resolveOfflineTextConflictChain(scope,review,"keep-current")).rejects.toThrow()
    await engine.delete("jazz_note_outbox",extra.id)
    const hidden={...rows[2],subjectId:"foreign"}
    await engine.put("jazz_note_outbox",hidden)
    await expect(reviewOfflineTextConflictChain(scope,conflicts)).rejects.toThrow()
    await engine.put("jazz_note_outbox",rows[2])
    await expect(resolveOfflineTextConflictChain(scope,review,"apply-draft",()=>false)).rejects.toThrow()
    live(canonical(3));await expect(resolveOfflineTextConflictChain(scope,review,"apply-draft")).rejects.toThrow()
    live(canonical(2),"viewer");await expect(resolveOfflineTextConflictChain(scope,review,"keep-current")).rejects.toThrow()
    live(canonical(2))
    vi.mocked(currentJazzIdentity).mockResolvedValue({...identity,id:"other"})
    await expect(resolveOfflineTextConflictChain(scope,review,"apply-draft")).rejects.toThrow()
    vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
    expect(await queue.list(scope)).toEqual(conflicts)
    const attempts=await Promise.allSettled([resolveOfflineTextConflictChain(scope,review,"apply-draft"),resolveOfflineTextConflictChain(scope,review,"apply-draft")])
    expect(attempts.filter(x=>x.status==="fulfilled")).toHaveLength(1)
    const [replacement]=await queue.list(scope)
    expect(replacement).toMatchObject({expectedVersion:2,patch:finalPatch,reviewedFrom:rows[0].requestId})
    expect(rows.map(row=>row.requestId)).not.toContain(replacement.requestId)
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(Error("lost replacement acknowledgement"))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(await queue.list(scope)).toEqual([replacement])
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(receipt(replacement,true))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([call(rows[0]),call(replacement),call(replacement)])
    expect(await queue.list(scope)).toEqual([])
  })
  it("keep current removes exactly reviewed three and leaves unrelated draft untouched",async()=>{
    const rows=await saveThree(record)
    const other=await queue.enqueue({...scope,entityId:"other",baseVersion:1,requestId:"other",patch:{content_markdown:"other"}})
    await queue.markConflict(rows[0]);setOnline(true);live(canonical(2))
    const review=await reviewOfflineTextConflictChain(scope,[{...rows[0],state:"conflict"},...rows.slice(1)])
    expect(await resolveOfflineTextConflictChain(scope,review,"keep-current")).toBeNull()
    expect(await queue.list(scope)).toEqual([other])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
  })
})
it("Wave89 three actual IndexedDB entries survive cold reopen; replay retains exact head on lost ack",async()=>{
  const name="wave89-sequence-"+crypto.randomUUID(),one=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(one)
  const record=await prepare(one),rows=await saveThree(record)
  one.close()
  const two=await IndexedDbEngine.open(name)
  try{
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(two))
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
    setOnline(true)
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(Error("lost acknowledgement"))
    await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
  }finally{two.close()}
  const three=await IndexedDbEngine.open(name)
  try{
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(three))
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(receipt(rows[0],true))
      .mockResolvedValueOnce(receipt(rows[1])).mockResolvedValueOnce(receipt(rows[2]))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([call(rows[0]),...rows.map(call)])
    expect(await listOfflineMarkdown(scope)).toEqual([])
  }finally{three.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})
