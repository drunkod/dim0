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
import { JazzNoteOutbox } from "./jazz-note-outbox"
import { reviewOfflineTextConflict,resolveOfflineTextConflict } from "./jazz-offline-conflicts"
import { listOfflineMarkdown,saveOfflineMarkdown,saveOfflinePosition,replayOfflineMarkdown,saveOfflineTitle,saveOfflineTitleBody } from "./jazz-offline-markdown"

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
const pair={label_markdown:"Saved title",content_markdown:"Saved body"}
const receipt=(version:number,patch:{label_markdown?:string;content_markdown?:string})=>{
  const row=canonical(version+1,patch.label_markdown??"Canonical title",patch.content_markdown??"Canonical body")
  return {...row,updatedBy:identity.accountId,receiptId:"receipt",eventId:"event",previousVersion:version,replayed:false}
}
for(const {label,make} of engineCases)describe("explicit offline text conflict ("+label+")",()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{
    vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)
  })
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  const conflict=async(kind:"pair"|"title"|"body"="pair")=>{
    const saved=kind==="pair"?await saveOfflineTitleBody(record,scope,note.id,pair.label_markdown,pair.content_markdown):
      kind==="title"?await saveOfflineTitle(record,scope,note.id,pair.label_markdown):await saveOfflineMarkdown(record,scope,note.id,pair.content_markdown)
    await queue.markConflict(saved);setOnline(true);live(canonical(2))
    return {...saved,state:"conflict" as const}
  }
  it("reviews exact current values, cancellation changes nothing; keep-current clears only the reviewed conflict",async()=>{
    const old=await conflict()
    const other=await queue.enqueue({...scope,entityId:"other-note",baseVersion:1,requestId:"other",patch:{content_markdown:"other body"}})
    await queue.markConflict(other)
    const review=await reviewOfflineTextConflict(scope,old)
    expect(review.current).toEqual({title:"Canonical title",body:"Canonical body",version:2,updatedBy:"owner"})
    expect(review.proposed).toEqual({title:pair.label_markdown,body:pair.content_markdown})
    expect(review.canApply).toBe(true)
    expect(await listOfflineMarkdown(scope)).toEqual([old,{...other,state:"conflict"}])
    expect(loadJazzCanvas).toHaveBeenCalledWith(scope.boardId,scope.accountId)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    // Cancel is no decision. A lifecycle change before committing is also no decision.
    await expect(resolveOfflineTextConflict(scope,review,"keep-current",()=>false)).rejects.toThrow()
    expect(await listOfflineMarkdown(scope)).toEqual([old,{...other,state:"conflict"}])
    expect(await resolveOfflineTextConflict(scope,review,"keep-current")).toBeNull()
    expect(await listOfflineMarkdown(scope)).toEqual([{...other,state:"conflict"}])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled();expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    expect((await new JazzOfflineReplica(engine).read(scope))?.snapshot).toEqual(snapshot)
    await expect(resolveOfflineTextConflict(scope,review,"keep-current")).rejects.toThrow()
  })
  for(const kind of ["pair","title","body"] as const)it("explicit "+kind+" replacement is exact and subject-bound; lost receipt retries same request",async()=>{
    const old=await conflict(kind)
    const review=await reviewOfflineTextConflict(scope,old)
    expect(review.proposed).toEqual({title:kind==="body"?"Canonical title":pair.label_markdown,body:kind==="title"?"Canonical body":pair.content_markdown})
    const replacement=(await resolveOfflineTextConflict(scope,review,"apply-draft"))!
    expect(replacement).toMatchObject({...scope,entityId:note.id,expectedVersion:2,reviewedFrom:old.requestId,state:"pending",patch:old.patch})
    expect(replacement.id).not.toBe(old.id);expect(replacement.requestId).not.toBe(old.requestId)
    expect(await listOfflineMarkdown(scope)).toEqual([replacement])
    expect(await queue.list({...scope,subjectId:"foreign"})).toEqual([])
    expect(await queue.list({accountId:scope.accountId,boardId:scope.boardId})).toEqual([])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    await expect(queue.enqueue({...scope,entityId:note.id,baseVersion:2,requestId:"second",patch:{content_markdown:"extra"}})).rejects.toThrow("already exists")
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(Error("lost acknowledgement"))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(await listOfflineMarkdown(scope)).toEqual([replacement])
    // Canonical already advanced; exact retry MUST retain reviewed base and request.
    const committed=receipt(2,old.patch as typeof pair)
    live(committed)
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce({...committed,replayed:true})
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual(Array(2).fill([scope.boardId,note.id,2,replacement.requestId,replacement.patch,scope.accountId]))
    expect(await listOfflineMarkdown(scope)).toEqual([])
  })
  it("a newer competing version before a decision requires a fresh review, and after decision conflicts again",async()=>{
    const old=await conflict()
    const review=await reviewOfflineTextConflict(scope,old)
    live(canonical(3,"Newer title","Newer body"))
    await expect(resolveOfflineTextConflict(scope,review,"keep-current")).rejects.toThrow()
    await expect(resolveOfflineTextConflict(scope,review,"apply-draft")).rejects.toThrow()
    expect(await listOfflineMarkdown(scope)).toEqual([old]);expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    const renewed=await reviewOfflineTextConflict(scope,old)
    const next=(await resolveOfflineTextConflict(scope,renewed,"apply-draft"))!
    expect(next.expectedVersion).toBe(3)
    const newer=canonical(4,"Even newer","Even newer body");live(newer)
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(new JazzCanvasApiError(409,"patch"))
    await replayOfflineMarkdown(scope);await replayOfflineMarkdown(scope)
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledExactlyOnceWith(scope.boardId,note.id,3,next.requestId,next.patch,scope.accountId)
    const retained={...next,state:"conflict" as const}
    expect(await listOfflineMarkdown(scope)).toEqual([retained])
    const again=await reviewOfflineTextConflict(scope,retained)
    expect(again.current).toMatchObject({version:4,title:"Even newer",body:"Even newer body"})
    expect(again.proposed).toEqual(review.proposed)
    const final=(await resolveOfflineTextConflict(scope,again,"apply-draft"))!
    expect(final.requestId).not.toBe(next.requestId);expect(final.reviewedFrom).toBe(next.requestId);expect(final.expectedVersion).toBe(4)
    expect(final.patch).toEqual(old.patch)
  })
  it("blocks offline, changed identity, role, public read, missing/foreign note and unsupported records",async()=>{
    const old=await conflict()
    const review=await reviewOfflineTextConflict(scope,old)
    setOnline(false)
    await expect(reviewOfflineTextConflict(scope,old)).rejects.toThrow()
    await expect(resolveOfflineTextConflict(scope,review,"apply-draft")).rejects.toThrow()
    setOnline(true)
    vi.mocked(currentJazzIdentity).mockResolvedValue({...identity,id:"foreign"})
    await expect(reviewOfflineTextConflict(scope,old)).rejects.toThrow()
    await expect(resolveOfflineTextConflict(scope,review,"keep-current")).rejects.toThrow()
    vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
    rememberVerifiedOfflineIdentity({...scope,accountId:"other"})
    await expect(resolveOfflineTextConflict(scope,review,"apply-draft")).rejects.toThrow()
    rememberVerifiedOfflineIdentity(scope)
    live(canonical(2),"viewer")
    await expect(reviewOfflineTextConflict(scope,old)).rejects.toThrow()
    await expect(resolveOfflineTextConflict(scope,review,"keep-current")).rejects.toThrow()
    for(const bad of [{...snapshot,public_read:true},{...snapshot,board_id:"foreign"},{...snapshot,entities:[]},
      {...snapshot,entities:[{...canonical(2),boardId:"foreign"}]},{...snapshot,entities:[{...canonical(2),payload:{...canonical(2).payload,style:{type:"folder"}}}]}]){
      vi.mocked(loadJazzCanvas).mockResolvedValue(bad)
      await expect(reviewOfflineTextConflict(scope,old)).rejects.toThrow()
    }
    expect(await listOfflineMarkdown(scope)).toEqual([old]);expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
  })
  it("viewer downgrade or account change after replacement prevents dispatch and retains values",async()=>{
    const old=await conflict("body")
    const next=(await resolveOfflineTextConflict(scope,await reviewOfflineTextConflict(scope,old),"apply-draft"))!
    vi.mocked(currentJazzIdentity).mockResolvedValue({...identity,accountId:"other"})
    await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual([next])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
    // Initial replay read permits, but the reviewed entry's fresh read denies.
    vi.mocked(loadJazzCanvas).mockResolvedValueOnce({...snapshot,entities:[canonical(2)]})
      .mockResolvedValueOnce({...snapshot,role:"viewer",entities:[canonical(2)]})
    await replayOfflineMarkdown(scope)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled();expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    expect(await listOfflineMarkdown(scope)).toEqual([{...next,state:"conflict"}])
  })
  it("wrong reviewed receipt, partial fields, or wrong provenance cannot settle a new pending request",async()=>{
    const old=await conflict()
    const next=(await resolveOfflineTextConflict(scope,await reviewOfflineTextConflict(scope,old),"apply-draft"))!
    const good=receipt(2,pair)
    for(const bad of [{...good,previousVersion:1},{...good,updatedBy:"foreign"},{...good,payload:{...good.payload,content:{markdown:"wrong"}}},
      {...good,payload:{...good.payload,label:{markdown:"wrong"}}},{...good,eventId:""}]){
      vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(bad)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
      expect(await listOfflineMarkdown(scope)).toEqual([next])
    }
    await expect(queue.acknowledge({...next,reviewedFrom:"forged"},good)).rejects.toThrow()
    await expect(queue.acknowledge(next,{...good,payload:{...good.payload,content:{markdown:"wrong"}}})).rejects.toThrow()
    expect(await listOfflineMarkdown(scope)).toEqual([next])
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(good)
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(await listOfflineMarkdown(scope)).toEqual([])
  })
  it("does not resolve geometry, pending entries or a conflict with queued successors",async()=>{
    const first=await saveOfflineMarkdown(record,scope,note.id,"first")
    const second=await queue.enqueue({...scope,entityId:note.id,baseVersion:1,requestId:"chain",patch:{content_markdown:"second"}})
    await queue.markConflict(first)
    setOnline(true);live(canonical(2))
    await expect(reviewOfflineTextConflict(scope,{...first,state:"conflict"})).rejects.toThrow()
    await expect(reviewOfflineTextConflict(scope,second)).rejects.toThrow()
    await expect(queue.resolveTextConflict(scope,{...first,state:"conflict"},2,"keep-current",undefined,()=>{})).rejects.toThrow()
    expect(await queue.list(scope)).toEqual([{...first,state:"conflict"},second])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
  })
  it("retains geometry conflict for existing manual recovery",async()=>{
    const saved=await saveOfflinePosition(record,scope,note.id,{x:200,y:100})
    await queue.markConflict(saved);setOnline(true)
    await expect(reviewOfflineTextConflict(scope,{...saved,state:"conflict"})).rejects.toThrow()
    expect(await queue.list(scope)).toEqual([{...saved,state:"conflict"}])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
  })
  it("keeps historical pending format and request identity unchanged",async()=>{
    const old=await saveOfflineMarkdown(record,scope,note.id,"Legacy pending body")
    expect(old.subjectId).toBeUndefined();expect(old.reviewedFrom).toBeUndefined()
    setOnline(true)
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledExactlyOnceWith(scope.boardId,note.id,1,old.requestId,old.patch)
  })
})
it("atomic reviewed replacement and exact request survive IndexedDB close/reopen, stale decision cannot erase it",async()=>{
  const name="wave85-review-"+crypto.randomUUID(),first=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(first)
  const record=await prepare(first),queue=new JazzNoteOutbox(first)
  const saved=await saveOfflineTitleBody(record,scope,note.id,pair.label_markdown,pair.content_markdown)
  await queue.markConflict(saved);setOnline(true);live(canonical(2))
  const review=await reviewOfflineTextConflict(scope,{...saved,state:"conflict"})
  const replacement=(await resolveOfflineTextConflict(scope,review,"apply-draft"))!
  first.close()
  const second=await IndexedDbEngine.open(name)
  try{
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(second))
    expect(await listOfflineMarkdown(scope)).toEqual([replacement])
    await expect(resolveOfflineTextConflict(scope,review,"keep-current")).rejects.toThrow()
    expect(await listOfflineMarkdown(scope)).toEqual([replacement])
    expect(await new JazzNoteOutbox(second).list({...scope,subjectId:"foreign"})).toEqual([])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(receipt(2,pair))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledExactlyOnceWith(scope.boardId,note.id,2,replacement.requestId,pair,scope.accountId)
  }finally{second.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})
