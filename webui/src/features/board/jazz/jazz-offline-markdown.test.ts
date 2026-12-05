import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import { engineCases } from "@/test/engines"
import { createLocalStores,getLocalStores } from "@/features/local-stores"
import type { StorageEngine } from "../persist/local/engine"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import type { JazzBoardReplicaRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { JazzCanvasApiError,loadJazzCanvas,patchJazzCanvasMarkdown,formatJazzCanvasEntity,type JazzCanvasRecord,type JazzCanvasSnapshot } from "./jazz-canvas-api"
import { rememberVerifiedOfflineIdentity,forgetOfflineIdentity } from "./jazz-offline-identity"
import { JazzOfflineReplica } from "./jazz-offline-replica"
import { JazzNoteOutbox, type JazzNotePatch } from "./jazz-note-outbox"
import { eligibleOfflineMarkdown,eligibleOfflinePosition,eligibleOfflineSize,listOfflineMarkdown,saveOfflineMarkdown,saveOfflinePosition,saveOfflineSize,replayOfflineMarkdown,eligibleOfflineTitle,saveOfflineTitle,saveOfflineTitleBody } from "./jazz-offline-markdown"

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

for(const {label,make} of engineCases)describe("offline Markdown drafts ("+label+")",()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord
  beforeEach(async()=>{
    vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine)
  })
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})

  it("opening/listing alone creates no draft or network request; explicit save is immutable",async()=>{
    expect(await listOfflineMarkdown(scope)).toEqual([])
    expect(currentJazzIdentity).not.toHaveBeenCalled();expect(loadJazzCanvas).not.toHaveBeenCalled()
    const saved=await saveOfflineMarkdown(record,scope,note.id,"Exact offline draft")
    expect(saved).toMatchObject({accountId:scope.accountId,boardId:scope.boardId,entityId:note.id,expectedVersion:1,state:"pending",patch:{content_markdown:"Exact offline draft"}})
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
    expect(currentJazzIdentity).not.toHaveBeenCalled();expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    await expect(saveOfflineMarkdown(record,scope,note.id,"Second draft")).rejects.toThrow("already exists")
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
  })

  it("rejects viewer, changed identity, online, malformed/oversize and unsupported note edits",async()=>{
    await expect(saveOfflineMarkdown(record,scope,note.id,"Original body")).rejects.toThrow()
    await expect(saveOfflineMarkdown(record,scope,note.id,"x".repeat(16001))).rejects.toThrow()
    await expect(saveOfflineMarkdown(record,scope,note.id,"![x](data:image/png;base64,abc)")).rejects.toThrow()
    await expect(saveOfflineMarkdown(record,{...scope,subjectId:"other"},note.id,"Draft")).rejects.toThrow()
    setOnline(true)
    await expect(saveOfflineMarkdown(record,scope,note.id,"Draft")).rejects.toThrow()
    setOnline(false)
    const viewer=await prepare(engine,"viewer")
    await expect(saveOfflineMarkdown(viewer,scope,note.id,"Draft")).rejects.toThrow()
    await expect(saveOfflineMarkdown({...viewer,snapshot:{...viewer.snapshot,role:"member"}},scope,note.id,"Draft")).rejects.toThrow()
    expect(await new JazzNoteOutbox(engine).list(scope)).toEqual([])
  })

  it("atomically admits only one explicit draft when two saves race",async()=>{
    const result=await Promise.allSettled([
      saveOfflineMarkdown(record,scope,note.id,"Draft one"),
      saveOfflineMarkdown(record,scope,note.id,"Draft two"),
    ])
    expect(result.filter(item=>item.status==="fulfilled")).toHaveLength(1)
    expect(await listOfflineMarkdown(scope)).toHaveLength(1)
  })

  it("reconnect replays original request/version once, and acknowledges only matching receipt",async()=>{
    const saved=await saveOfflineMarkdown(record,scope,note.id,"Exact offline draft")
    setOnline(true)
    const result=await Promise.all([replayOfflineMarkdown(scope),replayOfflineMarkdown(scope)])
    expect(result.every(item=>item.synced)).toBe(true)
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledExactlyOnceWith(scope.boardId,note.id,1,saved.requestId,saved.patch)
    expect(await listOfflineMarkdown(scope)).toEqual([])
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledTimes(1)
    // Historical replica has not been silently rewritten.
    expect((await new JazzOfflineReplica(engine).read(scope))?.snapshot).toEqual(snapshot)
  })

  it("retains a stale exact draft and blocks future replays without rebasing",async()=>{
    const saved=await saveOfflineMarkdown(record,scope,note.id,"Stale local draft")
    setOnline(true)
    vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,entities:[{...note,version:2}]})
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValue(new JazzCanvasApiError(409,"patch"))
    await replayOfflineMarkdown(scope)
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledExactlyOnceWith(scope.boardId,note.id,1,saved.requestId,saved.patch)
    expect(await listOfflineMarkdown(scope)).toEqual([{...saved,state:"conflict"}])
    await replayOfflineMarkdown(scope)
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledTimes(1)
  })

  it("confirmed viewer downgrade preserves the draft without submitting a patch",async()=>{
    const saved=await saveOfflineMarkdown(record,scope,note.id,"Recoverable denied draft")
    setOnline(true);vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,role:"viewer"})
    await replayOfflineMarkdown(scope)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect(await listOfflineMarkdown(scope)).toEqual([{...saved,state:"conflict"}])
  })

  it("keeps draft after full board denial or transport failure; hides it from other accounts",async()=>{
    const saved=await saveOfflineMarkdown(record,scope,note.id,"Recoverable draft")
    setOnline(true);vi.mocked(loadJazzCanvas).mockRejectedValue(new JazzCanvasApiError(503,"load"))
    await replayOfflineMarkdown(scope);expect(await listOfflineMarkdown(scope)).toEqual([saved])
    vi.mocked(loadJazzCanvas).mockRejectedValue(new JazzCanvasApiError(403,"load"))
    await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual([{...saved,state:"conflict"}])
    rememberVerifiedOfflineIdentity({subjectId:"other",accountId:"other"})
    expect(await listOfflineMarkdown(scope)).toEqual([])
    expect((await replayOfflineMarkdown(scope)).entries).toEqual([])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect(await new JazzNoteOutbox(engine).list(scope)).toEqual([{...saved,state:"conflict"}])
  })

  it("keeps pending if identity changes before patch or receipt mismatches",async()=>{
    const saved=await saveOfflineMarkdown(record,scope,note.id,"Exact local draft")
    setOnline(true);vi.mocked(currentJazzIdentity).mockResolvedValueOnce(identity).mockResolvedValueOnce({...identity,id:"other"})
    await replayOfflineMarkdown(scope)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
    vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValue({...note,version:2,previousVersion:1,updatedBy:identity.accountId,receiptId:"wrong",eventId:"wrong",replayed:false})
    await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
  })
  it("saves a subject-bound title-only draft and replays the exact request after lost acknowledgement",async()=>{
    for(const title of ["","   ","Original title","x".repeat(2001),"blob:invalid"])
      await expect(saveOfflineTitle(record,scope,note.id,title)).rejects.toThrow()
    const saved=await saveOfflineTitle(record,scope,note.id,"Offline rename")
    expect(saved).toMatchObject({subjectId:scope.subjectId,accountId:scope.accountId,boardId:scope.boardId,entityId:note.id,expectedVersion:1,patch:{label_markdown:"Offline rename"},state:"pending"})
    expect(await new JazzNoteOutbox(engine).list({...scope,subjectId:"another"})).toEqual([])
    expect(await new JazzNoteOutbox(engine).list({accountId:scope.accountId,boardId:scope.boardId})).toEqual([])
    await expect(saveOfflineMarkdown(record,scope,note.id,"Body cannot follow title")).rejects.toThrow("already exists")
    await expect(saveOfflineSize(record,scope,note.id,{width:480,height:240})).rejects.toThrow("already exists")
    expect(currentJazzIdentity).not.toHaveBeenCalled();expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    setOnline(true)
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(new Error("lost acknowledgement"))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledTimes(2)
    for(const args of vi.mocked(patchJazzCanvasMarkdown).mock.calls)expect(args).toEqual([scope.boardId,note.id,1,saved.requestId,saved.patch,scope.accountId])
    expect(await listOfflineMarkdown(scope)).toEqual([])
    expect((await new JazzOfflineReplica(engine).read(scope))?.snapshot).toEqual(snapshot)
  })
  it("keeps the original title draft and canonical concurrent title without rebasing",async()=>{
    const saved=await saveOfflineTitle(record,scope,note.id,"Local rename")
    const canonical={...note,version:2,payload:{...note.payload,version:2,label:{markdown:"Remote rename"}}}
    setOnline(true);vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,entities:[canonical]})
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(new JazzCanvasApiError(409,"patch"))
    await replayOfflineMarkdown(scope);await replayOfflineMarkdown(scope)
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledExactlyOnceWith(scope.boardId,note.id,1,saved.requestId,saved.patch,scope.accountId)
    expect(await listOfflineMarkdown(scope)).toEqual([{...saved,state:"conflict"}])
    expect((await loadJazzCanvas(scope.boardId)).entities[0]).toEqual(canonical)
  })
  it("denies title writes after a confirmed viewer downgrade or changed subject",async()=>{
    const saved=await saveOfflineTitle(record,scope,note.id,"Local rename")
    setOnline(true);vi.mocked(currentJazzIdentity).mockResolvedValue({...identity,id:"other"})
    await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
    vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
    vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,role:"viewer"})
    await replayOfflineMarkdown(scope)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled();expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    expect(await listOfflineMarkdown(scope)).toEqual([{...saved,state:"conflict"}])
  })
  it("rejects mismatched title receipt and preserves the exact pending request",async()=>{
    const saved=await saveOfflineTitle(record,scope,note.id,"Local rename")
    setOnline(true)
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce({...note,version:2,updatedBy:identity.accountId,previousVersion:1,receiptId:"receipt",eventId:"event",replayed:false,payload:{...note.payload,version:2}})
    await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
  })
  it("rejects title save over a prior body draft, viewer or unsupported title",async()=>{
    await saveOfflineMarkdown(record,scope,note.id,"Body first")
    await expect(saveOfflineTitle(record,scope,note.id,"Cannot mix")).rejects.toThrow("already exists")
    const viewer=await prepare(engine,"viewer")
    await expect(saveOfflineTitle(viewer,scope,note.id,"Viewer")).rejects.toThrow()
    expect(eligibleOfflineTitle(note)).toBe(true)
    for(const payload of [{...note.payload,label:"bad"},{...note.payload,label:{markdown:3}},{...note.payload,style:{type:"folder"}},{...note.payload,style:{type:"rectangle",groupIds:["g"]}},{...note.payload,sheetParentId:"parent"}])
      expect(eligibleOfflineTitle({...note,payload})).toBe(false)
  })

  it("saves the atomic pair once, refuses unrelated combinations and preserves an exact lost-response retry",async()=>{
    const queue=new JazzNoteOutbox(engine),pair={label_markdown:"New title",content_markdown:"New body"}
    for(const patch of [
      {...pair,size:{width:10,height:20}},{label_markdown:"Title",position:{x:1,y:2}},
      {content_markdown:"Body",size:{width:10,height:20}},{label_markdown:1,content_markdown:"Body"},
      {label_markdown:"Title",content_markdown:null},{label_markdown:" ",content_markdown:"Body"},
      {label_markdown:"Title",content_markdown:"asset:invalid"},{label_markdown:"Title",content_markdown:"x".repeat(16001)},
      {label_markdown:"x".repeat(2001),content_markdown:"Body"},
    ])await expect(queue.enqueue({...scope,entityId:note.id,baseVersion:1,requestId:"invalid",patch:patch as JazzNotePatch})).rejects.toThrow()
    await expect(queue.enqueue({accountId:scope.accountId,boardId:scope.boardId,entityId:note.id,baseVersion:1,requestId:"no-subject",patch:pair})).rejects.toThrow()
    await expect(saveOfflineTitleBody(record,scope,note.id,"Original title","Original body")).rejects.toThrow()
    await expect(saveOfflineTitleBody(record,{...scope,subjectId:"foreign"},note.id,pair.label_markdown,pair.content_markdown)).rejects.toThrow()
    expect(await listOfflineMarkdown(scope)).toEqual([])
    const saved=await saveOfflineTitleBody(record,scope,note.id,pair.label_markdown,pair.content_markdown)
    expect(saved).toMatchObject({...scope,entityId:note.id,expectedVersion:1,state:"pending",patch:pair})
    expect(await queue.list({...scope,subjectId:"foreign"})).toEqual([])
    await expect(saveOfflineTitle(record,scope,note.id,"Title only")).rejects.toThrow("already exists")
    await expect(saveOfflineMarkdown(record,scope,note.id,"Body only")).rejects.toThrow("already exists")
    await expect(saveOfflinePosition(record,scope,note.id,{x:4,y:5})).rejects.toThrow("already exists")
    await expect(saveOfflineSize(record,scope,note.id,{width:480,height:240})).rejects.toThrow("already exists")
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled();expect(currentJazzIdentity).not.toHaveBeenCalled()
    setOnline(true)
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(Error("lost acknowledgement"))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual(Array(2).fill([scope.boardId,note.id,1,saved.requestId,pair,scope.accountId]))
    expect(await listOfflineMarkdown(scope)).toEqual([])
    expect((await new JazzOfflineReplica(engine).read(scope))?.snapshot).toEqual(snapshot)
  })
  it("keeps the complete pair until both returned fields and exact stored request match",async()=>{
    const saved=await saveOfflineTitleBody(record,scope,note.id,"New title","New body")
    const queue=new JazzNoteOutbox(engine),receipt={...note,version:2,updatedBy:identity.accountId,previousVersion:1,receiptId:"receipt",eventId:"event",replayed:true,
      payload:{...note.payload,version:2,label:{markdown:"New title"},content:{markdown:"New body"}}}
    await expect(queue.acknowledge(saved,{...receipt,payload:{...receipt.payload,content:{markdown:"wrong"}}})).rejects.toThrow()
    await expect(queue.acknowledge({...saved,patch:{content_markdown:"New body"}},receipt)).rejects.toThrow()
    await expect(queue.acknowledge({...saved,patch:{label_markdown:"Other title",content_markdown:"New body"}},{...receipt,payload:{...receipt.payload,label:{markdown:"Other title"}}})).rejects.toThrow()
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
    setOnline(true)
    for(const payload of [{...receipt.payload,label:{markdown:"wrong"}},{...receipt.payload,content:{markdown:"wrong"}},{...receipt.payload,content:undefined}]){
      vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce({...receipt,payload})
      expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
      expect(await listOfflineMarkdown(scope)).toEqual([saved])
    }
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(receipt)
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(await listOfflineMarkdown(scope)).toEqual([])
  })
  it("keeps both values on a stale concurrent pair and never writes after viewer downgrade",async()=>{
    const saved=await saveOfflineTitleBody(record,scope,note.id,"Local title","Local body")
    const canonical={...note,version:2,payload:{...note.payload,version:2,label:{markdown:"Remote title"},content:{markdown:"Remote body"}}}
    setOnline(true)
    vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,entities:[canonical]})
    vi.mocked(currentJazzIdentity).mockResolvedValue({...identity,id:"foreign"})
    await replayOfflineMarkdown(scope)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
    vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(new JazzCanvasApiError(409,"patch"))
    await replayOfflineMarkdown(scope);await replayOfflineMarkdown(scope)
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledExactlyOnceWith(scope.boardId,note.id,1,saved.requestId,saved.patch,scope.accountId)
    expect(await listOfflineMarkdown(scope)).toEqual([{...saved,state:"conflict"}])
    expect((await loadJazzCanvas(scope.boardId)).entities[0]).toEqual(canonical)
  })
  it("marks an atomic pair conflicted on confirmed viewer downgrade with no mutation",async()=>{
    const saved=await saveOfflineTitleBody(record,scope,note.id,"Local title","Local body")
    setOnline(true);vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,role:"viewer"})
    await replayOfflineMarkdown(scope)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled();expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    expect(await listOfflineMarkdown(scope)).toEqual([{...saved,state:"conflict"}])
  })
  it("cannot append a paired draft behind any established single field, and empty body is valid",async()=>{
    const queue=new JazzNoteOutbox(engine)
    const single=await saveOfflineMarkdown(record,scope,note.id,"Body first")
    await expect(saveOfflineTitleBody(record,scope,note.id,"Pair title","Pair body")).rejects.toThrow("already exists")
    expect(await queue.list(scope)).toEqual([single])
    const empty=await queue.enqueue({...scope,entityId:"empty-note",baseVersion:1,requestId:"empty",patch:{content_markdown:"",label_markdown:"Nonempty title"}})
    expect(empty.patch).toEqual({label_markdown:"Nonempty title",content_markdown:""})
  })
  it("refuses a malformed stored pair at replay without discarding it",async()=>{
    const saved=await saveOfflineTitleBody(record,scope,note.id,"New title","New body")
    const malformed={...saved,patch:{...saved.patch,size:{width:1,height:1}} as JazzNotePatch}
    await engine.put("jazz_note_outbox",malformed)
    setOnline(true)
    await replayOfflineMarkdown(scope)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled();expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    expect(await listOfflineMarkdown(scope)).toEqual([malformed])
  })

  it("journals a position-only edit, submits the exact versioned format operation and preserves the replica",async()=>{
    const saved=await saveOfflinePosition(record,scope,note.id,{x:140,y:160})
    expect(saved).toMatchObject({expectedVersion:1,patch:{position:{x:140,y:160}},state:"pending"})
    expect(currentJazzIdentity).not.toHaveBeenCalled()
    expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    await expect(saveOfflineMarkdown(record,scope,note.id,"body edit")).rejects.toThrow("already exists")
    setOnline(true)
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(formatJazzCanvasEntity).toHaveBeenCalledExactlyOnceWith(scope.boardId,{entity_id:note.id,expected_version:1,request_id:saved.requestId,patch:saved.patch})
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect(await listOfflineMarkdown(scope)).toEqual([])
    expect((await new JazzOfflineReplica(engine).read(scope))?.snapshot).toEqual(snapshot)
  })

  it("rejects no-op and invalid positions and a position behind a Markdown draft",async()=>{
    for(const position of [{x:40,y:40},{x:NaN,y:1},{x:1,y:Infinity},{x:1e6+1,y:1}]){
      await expect(saveOfflinePosition(record,scope,note.id,position)).rejects.toThrow()
    }
    const markdown=await saveOfflineMarkdown(record,scope,note.id,"body edit")
    await expect(saveOfflinePosition(record,scope,note.id,{x:1,y:2})).rejects.toThrow("already exists")
    expect(await listOfflineMarkdown(scope)).toEqual([markdown])
  })

  it("retains a lost format response, retries the original receipt request, and only then acknowledges",async()=>{
    const saved=await saveOfflinePosition(record,scope,note.id,{x:140,y:160})
    setOnline(true)
    vi.mocked(formatJazzCanvasEntity).mockRejectedValueOnce(new Error("lost response"))
    await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
    vi.mocked(formatJazzCanvasEntity).mockResolvedValueOnce({receiptId:"format-receipt",replayed:true,entities:[{id:note.id,version:2,updatedBy:identity.accountId}]})
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(formatJazzCanvasEntity).toHaveBeenCalledTimes(2)
    expect(vi.mocked(formatJazzCanvasEntity).mock.calls[0]).toEqual(vi.mocked(formatJazzCanvasEntity).mock.calls[1])
    expect(await listOfflineMarkdown(scope)).toEqual([])
  })

  it("keeps a stale position for recovery and never rebases over a remote move",async()=>{
    const saved=await saveOfflinePosition(record,scope,note.id,{x:380,y:220})
    setOnline(true)
    vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,entities:[{...note,version:2}]})
    vi.mocked(formatJazzCanvasEntity).mockRejectedValueOnce(new JazzCanvasApiError(409,"format"))
    await replayOfflineMarkdown(scope)
    expect(formatJazzCanvasEntity).toHaveBeenCalledExactlyOnceWith(scope.boardId,{entity_id:note.id,expected_version:1,request_id:saved.requestId,patch:saved.patch})
    expect(await listOfflineMarkdown(scope)).toEqual([{...saved,state:"conflict"}])
    await replayOfflineMarkdown(scope)
    expect(formatJazzCanvasEntity).toHaveBeenCalledTimes(1)
  })

  it("rejects mismatched format receipts and preserves a downgraded viewer's local position",async()=>{
    const saved=await saveOfflinePosition(record,scope,note.id,{x:140,y:160})
    setOnline(true)
    vi.mocked(formatJazzCanvasEntity).mockResolvedValueOnce({receiptId:"wrong",replayed:false,entities:[{id:note.id,version:3,updatedBy:identity.accountId}]})
    await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
    vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,role:"viewer"})
    await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual([{...saved,state:"conflict"}])
    expect(formatJazzCanvasEntity).toHaveBeenCalledTimes(1)
  })

  it("journals an exclusive size-only edit and replays its exact receipt after transport failure",async()=>{
    for(const size of [{width:320,height:180},{width:79,height:180},{width:320,height:59},{width:NaN,height:100},{width:10001,height:180},{width:320,height:Infinity}])
      await expect(saveOfflineSize(record,scope,note.id,size)).rejects.toThrow()
    const saved=await saveOfflineSize(record,scope,note.id,{width:480,height:240})
    expect(saved).toMatchObject({expectedVersion:1,patch:{size:{width:480,height:240}},state:"pending"})
    await expect(saveOfflinePosition(record,scope,note.id,{x:2,y:3})).rejects.toThrow("already exists")
    await expect(saveOfflineMarkdown(record,scope,note.id,"body edit")).rejects.toThrow("already exists")
    expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    setOnline(true)
    vi.mocked(formatJazzCanvasEntity).mockRejectedValueOnce(new Error("lost response"))
    await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(formatJazzCanvasEntity).toHaveBeenCalledTimes(2)
    expect(vi.mocked(formatJazzCanvasEntity).mock.calls[0]).toEqual([scope.boardId,{entity_id:note.id,expected_version:1,request_id:saved.requestId,patch:saved.patch}])
    expect(vi.mocked(formatJazzCanvasEntity).mock.calls[1]).toEqual(vi.mocked(formatJazzCanvasEntity).mock.calls[0])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect(await listOfflineMarkdown(scope)).toEqual([])
    expect((await new JazzOfflineReplica(engine).read(scope))?.snapshot).toEqual(snapshot)
  })
  it("retains a stale resize without rebasing",async()=>{
    const saved=await saveOfflineSize(record,scope,note.id,{width:480,height:240})
    setOnline(true)
    vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,entities:[{...note,version:2}]})
    vi.mocked(formatJazzCanvasEntity).mockRejectedValueOnce(new JazzCanvasApiError(409,"format"))
    await replayOfflineMarkdown(scope);await replayOfflineMarkdown(scope)
    expect(formatJazzCanvasEntity).toHaveBeenCalledExactlyOnceWith(scope.boardId,{entity_id:note.id,expected_version:1,request_id:saved.requestId,patch:saved.patch})
    expect(await listOfflineMarkdown(scope)).toEqual([{...saved,state:"conflict"}])
  })
  it("retains a size draft after confirmed downgrade without a write",async()=>{
    const saved=await saveOfflineSize(record,scope,note.id,{width:480,height:240})
    setOnline(true);vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,role:"viewer"})
    await replayOfflineMarkdown(scope)
    expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    expect(await listOfflineMarkdown(scope)).toEqual([{...saved,state:"conflict"}])
  })

})

it("cold IndexedDB reopen restores the exact offline Markdown entry",async()=>{
  const name="offline-markdown-"+crypto.randomUUID(),first=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(first)
  const record=await prepare(first),saved=await saveOfflineMarkdown(record,scope,note.id,"Restart draft")
  first.close()
  const second=await IndexedDbEngine.open(name)
  try{
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(second))
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
    expect(currentJazzIdentity).not.toHaveBeenCalled()
  }finally{second.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})

it("excludes documents, images, nested sheet pages, executable artifacts, and asset-bearing bodies",()=>{
  expect(eligibleOfflineMarkdown(note)).toBe(true)
  for(const style of ["image","folder","applet","widget","icon","code-sandbox"])
    expect(eligibleOfflineMarkdown({...note,payload:{...note.payload,style:{type:style}}})).toBe(false)
  expect(eligibleOfflineMarkdown({...note,payload:{...note.payload,type:"document"}})).toBe(false)
  expect(eligibleOfflineMarkdown({...note,payload:{...note.payload,sheetParentId:"parent"}})).toBe(false)
  expect(eligibleOfflineMarkdown({...note,payload:{...note.payload,content:{markdown:"![x](/patchboard-private/api/assets?board_id=x&asset_id=y)"}}})).toBe(false)
})

it("limits offline moves to ordinary ungrouped unpinned root notes with real finite coordinates",()=>{
  expect(eligibleOfflinePosition(note)).toBe(true)
  for(const payload of [{...note.payload,parentId:"folder"},{...note.payload,sheetParentId:"sheet"},{...note.payload,style:{type:"rectangle",groupIds:["group"]}},{...note.payload,properties:{...note.payload.properties as object,pinned:{type:"boolean",boolean:true}}},{...note.payload,properties:{}}]){
    expect(eligibleOfflinePosition({...note,payload})).toBe(false)
  }
})
it("cold IndexedDB reopen restores the exact immutable offline position",async()=>{
  const name="offline-position-"+crypto.randomUUID(),first=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(first)
  const record=await prepare(first),saved=await saveOfflinePosition(record,scope,note.id,{x:140,y:160})
  first.close()
  const second=await IndexedDbEngine.open(name)
  try{
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(second))
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
    expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
  }finally{second.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})


it("limits offline resizing to valid ordinary root note size and preserves its journal on cold reopen",async()=>{
  expect(eligibleOfflineSize(note)).toBe(true)
  for(const payload of [{...note.payload,minWidth:321},{...note.payload,minHeight:NaN},{...note.payload,parentId:"folder"},{...note.payload,style:{type:"rectangle",groupIds:["g"]}},{...note.payload,properties:{...note.payload.properties as object,pinned:{boolean:true}}}])
    expect(eligibleOfflineSize({...note,payload})).toBe(false)
  const name="offline-size-"+crypto.randomUUID(),first=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(first)
  const record=await prepare(first),saved=await saveOfflineSize(record,scope,note.id,{width:480,height:240})
  first.close()
  const second=await IndexedDbEngine.open(name)
  try {
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(second))
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
    expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
  } finally {second.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})

it("cold IndexedDB reopen preserves original subject, title, version and request beside legacy body row",async()=>{
  const name="offline-title-"+crypto.randomUUID(),first=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(first)
  const record=await prepare(first),saved=await saveOfflineTitle(record,scope,note.id,"Restart title")
  const old=await new JazzNoteOutbox(first).enqueue({accountId:scope.accountId,boardId:scope.boardId,entityId:"legacy-note",baseVersion:2,requestId:"old-body",patch:{content_markdown:"Older row"}})
  expect(old.subjectId).toBeUndefined()
  first.close()
  const second=await IndexedDbEngine.open(name)
  try{
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(second))
    expect(await listOfflineMarkdown(scope)).toEqual([old,saved])
    expect(await new JazzNoteOutbox(second).list({accountId:scope.accountId,boardId:scope.boardId})).toEqual([old])
    expect(currentJazzIdentity).not.toHaveBeenCalled()
  }finally{second.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})

it("cold IndexedDB reopen preserves paired values and older single-field entries",async()=>{
  const name="offline-title-body-"+crypto.randomUUID(),first=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(first)
  const record=await prepare(first),saved=await saveOfflineTitleBody(record,scope,note.id,"Restart title","Restart body")
  const queue=new JazzNoteOutbox(first)
  const old=await queue.enqueue({accountId:scope.accountId,boardId:scope.boardId,entityId:"legacy-note",baseVersion:2,requestId:"old-body",patch:{content_markdown:"Older row"}})
  const oldTitle=await queue.enqueue({...scope,entityId:"legacy-title",baseVersion:3,requestId:"old-title",patch:{label_markdown:"Old title"}})
  first.close()
  const second=await IndexedDbEngine.open(name)
  try{
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(second))
    expect(await listOfflineMarkdown(scope)).toEqual([old,oldTitle,saved])
    expect(await new JazzNoteOutbox(second).list({accountId:scope.accountId,boardId:scope.boardId})).toEqual([old])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
  }finally{second.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})
