import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import { engineCases } from "@/test/engines"
import { createLocalStores,getLocalStores } from "@/features/local-stores"
import type { StorageEngine } from "../persist/local/engine"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import type { JazzBoardReplicaRecord,JazzNoteOutboxRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { JazzCanvasApiError,loadJazzCanvas,patchJazzCanvasMarkdown,formatJazzCanvasEntity,type JazzCanvasRecord,type JazzCanvasSnapshot } from "./jazz-canvas-api"
import { rememberVerifiedOfflineIdentity,forgetOfflineIdentity } from "./jazz-offline-identity"
import { reviewOfflineTextConflict } from "./jazz-offline-conflicts"
import { JazzOfflineReplica } from "./jazz-offline-replica"
import { JazzNoteOutbox,canAppendTitleDraft } from "./jazz-note-outbox"
import { listOfflineMarkdown,saveOfflineMarkdown,saveOfflinePosition,replayOfflineMarkdown,saveOfflineTitle,saveOfflineTitleBody,offlineSavedText } from "./jazz-offline-markdown"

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


const firstPatch={label_markdown:"First title",content_markdown:"First body"}
const secondPatch={label_markdown:"Second title",content_markdown:"Second body"}
const saveFirst=(record:JazzBoardReplicaRecord)=>saveOfflineTitleBody(record,scope,note.id,firstPatch.label_markdown,firstPatch.content_markdown)
const saveSecond=(record:JazzBoardReplicaRecord,first:JazzNoteOutboxRecord)=>saveOfflineTitleBody(record,scope,note.id,secondPatch.label_markdown,secondPatch.content_markdown,first)
const call=(row:JazzNoteOutboxRecord)=>[scope.boardId,note.id,row.expectedVersion,row.requestId,row.patch,scope.accountId]
const receipt=(row:JazzNoteOutboxRecord,replayed=false)=>({...note,version:row.expectedVersion+1,updatedBy:identity.accountId,
  previousVersion:row.expectedVersion,receiptId:"receipt-"+row.requestId,eventId:"event-"+row.requestId,replayed,
  payload:{...note.payload,version:row.expectedVersion+1,
    ...("label_markdown" in row.patch?{label:{...note.payload.label as object,markdown:row.patch.label_markdown}}:{}),
    ...("content_markdown" in row.patch?{content:{markdown:row.patch.content_markdown}}:{})}})
for(const {label,make} of engineCases)describe("Wave87 ordered title-bearing drafts ("+label+")",()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  it("appends one exact immutable successor; rejects stale predecessor, no-op, third and mixed drafts",async()=>{
    const first=await saveFirst(record),original=structuredClone(first)
    expect(canAppendTitleDraft(scope,note.id,1,first)).toBe(true)
    expect(offlineSavedText(note,[first])).toEqual({title:"First title",body:"First body"})
    await expect(saveOfflineTitleBody(record,scope,note.id,"First title","First body",first)).rejects.toThrow()
    await expect(saveOfflineTitle(record,scope,note.id,"New title",{...first,requestId:"forged"})).rejects.toThrow()
    await expect(saveSecond(record,{...first,patch:{...firstPatch,content_markdown:"forged"}})).rejects.toThrow()
    await expect(saveSecond(record,{...first,createdAt:first.createdAt+1})).rejects.toThrow()
    await expect(saveOfflineTitleBody(record,scope,note.id,"Second title","Second body")).rejects.toThrow("already exists")
    const second=await saveSecond(record,first)
    expect(second).toMatchObject({...scope,entityId:note.id,expectedVersion:2,state:"pending",patch:secondPatch})
    expect(second.requestId).not.toBe(first.requestId);expect(second.id).not.toBe(first.id)
    expect(await queue.list(scope)).toEqual([original,second])
    expect(offlineSavedText(note,[second,first])).toEqual({title:"Second title",body:"Second body"})
    expect(await queue.isPendingHead(first)).toBe(true);expect(await queue.isPendingHead(second)).toBe(false)
    await expect(queue.acknowledge(second,receipt(second))).rejects.toThrow()
    for(const append of [first,second])await expect(saveOfflineTitle(record,scope,note.id,"Third",append)).rejects.toThrow()
    await expect(saveOfflineMarkdown(record,scope,note.id,"Body")).rejects.toThrow("already exists")
    await expect(saveOfflinePosition(record,scope,note.id,{x:2,y:3})).rejects.toThrow("already exists")
    expect(await queue.list({...scope,subjectId:"foreign"})).toEqual([])
    expect(await queue.list({accountId:scope.accountId,boardId:scope.boardId})).toEqual([])
    expect(await queue.list(scope)).toEqual([original,second])
    expect(currentJazzIdentity).not.toHaveBeenCalled();expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
  })
  it("uses latest effective values for title-only/pair and permits reverting to original text",async()=>{
    const first=await saveOfflineTitle(record,scope,note.id,"First title")
    expect(offlineSavedText(note,[first])).toEqual({title:"First title",body:"Original body"})
    const second=await saveOfflineTitleBody(record,scope,note.id,"Original title","Original body",first)
    expect(second.patch).toEqual({label_markdown:"Original title",content_markdown:"Original body"})
    expect(second.expectedVersion).toBe(2);expect(await queue.list(scope)).toEqual([first,second])
  })
  it("only one of two concurrent append attempts wins atomically",async()=>{
    const first=await saveFirst(record)
    const result=await Promise.allSettled([saveSecond(record,first),saveOfflineTitle(record,scope,note.id,"Other second",first)])
    expect(result.filter(r=>r.status==="fulfilled")).toHaveLength(1)
    const rows=await queue.list(scope);expect(rows).toHaveLength(2);expect(rows[0]).toEqual(first);expect(rows[1].expectedVersion).toBe(2)
  })
  it("pair then title-only keeps latest saved body and both immutable requests",async()=>{
    const first=await saveFirst(record),second=await saveOfflineTitle(record,scope,note.id,"Second title",first)
    expect(offlineSavedText(note,[first,second])).toEqual({title:"Second title",body:"First body"})
    setOnline(true)
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(receipt(first)).mockResolvedValueOnce({...receipt(second),
      payload:{...receipt(second).payload,content:{markdown:"First body"}}})
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([call(first),call(second)])
    expect(await queue.list(scope)).toEqual([])
  })
  it("first unknown or mismatched response leaves both; exact first receipt precedes second",async()=>{
    const first=await saveFirst(record),second=await saveSecond(record,first)
    setOnline(true)
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(Error("lost first acknowledgement"))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(await queue.list(scope)).toEqual([first,second])
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce({...receipt(first,true),version:99})
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(await queue.list(scope)).toEqual([first,second])
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(receipt(first,true)).mockImplementationOnce(async()=>{
      expect(await queue.list(scope)).toEqual([second])
      return receipt(second)
    })
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([call(first),call(first),call(first),call(second)])
    expect(await queue.list(scope)).toEqual([])
    expect((await new JazzOfflineReplica(engine).read(scope))?.snapshot).toEqual(snapshot)
  })
  it("first conflict leaves second queued and both recoverable, no rebase or chain review",async()=>{
    const first=await saveFirst(record),second=await saveSecond(record,first)
    setOnline(true);vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(new JazzCanvasApiError(409,"patch"))
    await replayOfflineMarkdown(scope);await replayOfflineMarkdown(scope)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([call(first)])
    const conflicted={...first,state:"conflict" as const}
    expect(await queue.list(scope)).toEqual([conflicted,second])
    await expect(reviewOfflineTextConflict(scope,conflicted)).rejects.toThrow()
    expect(await queue.list(scope)).toEqual([conflicted,second])
  })
  it("confirmed viewer or changed subject/account prevents dispatch and retains requests",async()=>{
    const first=await saveFirst(record),second=await saveSecond(record,first)
    setOnline(true)
    vi.mocked(currentJazzIdentity).mockResolvedValue({...identity,id:"other"})
    await replayOfflineMarkdown(scope)
    expect(await queue.list(scope)).toEqual([first,second])
    vi.mocked(currentJazzIdentity).mockResolvedValue({...identity,accountId:"other"})
    await replayOfflineMarkdown(scope)
    expect(await queue.list(scope)).toEqual([first,second])
    vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
    vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,role:"viewer"})
    await replayOfflineMarkdown(scope)
    expect(await queue.list(scope)).toEqual([{...first,state:"conflict"},{...second,state:"conflict"}])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
  })
  it("checks role again after the first receipt before dispatching the second",async()=>{
    const first=await saveFirst(record),second=await saveSecond(record,first)
    setOnline(true)
    vi.mocked(patchJazzCanvasMarkdown).mockImplementationOnce(async()=>{
      vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,role:"viewer"})
      return receipt(first)
    })
    await replayOfflineMarkdown(scope)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([call(first)])
    expect(await queue.list(scope)).toEqual([{...second,state:"conflict"}])
  })
  it("competing edit after first acknowledgement rejects second at its frozen expected version",async()=>{
    const first=await saveFirst(record),second=await saveSecond(record,first)
    setOnline(true)
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(receipt(first)).mockRejectedValueOnce(new JazzCanvasApiError(409,"patch"))
    await replayOfflineMarkdown(scope)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([call(first),call(second)])
    expect(await queue.list(scope)).toEqual([{...second,state:"conflict"}])
  })
  it("a hidden subject predecessor cannot be skipped by visible later entry or appended to",async()=>{
    const first=await saveFirst(record),second=await saveSecond(record,first)
    await engine.put("jazz_note_outbox",{...first,subjectId:"foreign"})
    expect(await queue.list(scope)).toEqual([second]);expect(await queue.isPendingHead(second)).toBe(false)
    setOnline(true);await replayOfflineMarkdown(scope)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled();expect(await queue.list(scope)).toEqual([second])
    expect(await engine.get("jazz_note_outbox",first.id)).toEqual({...first,subjectId:"foreign"})
  })
  it("does not append to reviewed, conflicted, historical-body or geometry predecessors",async()=>{
    const first=await saveFirst(record)
    for(const bad of [{...first,reviewedFrom:"old"},{...first,state:"conflict" as const},
      {...first,patch:{content_markdown:"old"}},{...first,patch:{position:{x:1,y:2}}}]){
      await engine.put("jazz_note_outbox",bad)
      expect(canAppendTitleDraft(scope,note.id,1,bad)).toBe(false)
      await expect(saveSecond(record,bad)).rejects.toThrow()
      expect(await engine.get("jazz_note_outbox",first.id)).toEqual(bad)
    }
  })
})
it("Wave87 exact two-row queue survives real IndexedDB reopen and lost first acknowledgement",async()=>{
  const name="wave87-chain-"+crypto.randomUUID(),one=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(one)
  const record=await prepare(one),first=await saveFirst(record),second=await saveSecond(record,first)
  one.close()
  const two=await IndexedDbEngine.open(name)
  try{
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(two))
    expect(await listOfflineMarkdown(scope)).toEqual([first,second])
    setOnline(true);vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(Error("lost acknowledgement"))
    await replayOfflineMarkdown(scope);expect(await listOfflineMarkdown(scope)).toEqual([first,second])
  }finally{two.close()}
  const three=await IndexedDbEngine.open(name)
  try{
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(three))
    expect(await listOfflineMarkdown(scope)).toEqual([first,second])
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(receipt(first,true)).mockResolvedValueOnce(receipt(second))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([call(first),call(first),call(second)])
    expect(await listOfflineMarkdown(scope)).toEqual([])
  }finally{three.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})
