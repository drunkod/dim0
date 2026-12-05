import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import { createHash } from "node:crypto"
import { engineCases } from "@/test/engines"
import { createLocalStores,getLocalStores } from "@/features/local-stores"
import type { StorageEngine } from "../persist/local/engine"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import type { JazzBoardReplicaRecord,JazzNoteOutboxRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { JazzCanvasApiError,loadJazzCanvas,patchJazzCanvasMarkdown,formatJazzCanvasEntity,type JazzCanvasRecord,type JazzCanvasSnapshot } from "./jazz-canvas-api"
import { rememberVerifiedOfflineIdentity,forgetOfflineIdentity } from "./jazz-offline-identity"
import { JazzOfflineReplica } from "./jazz-offline-replica"
import { JazzNoteOutbox,reviewedGeometryReceiptId,validConflictGeometryPatch } from "./jazz-note-outbox"
import { reviewOfflineGeometryConflict,resolveOfflineGeometryConflict,reviewOfflineTextConflict } from "./jazz-offline-conflicts"
import { listOfflineMarkdown,saveOfflinePosition,saveOfflineSize,replayOfflineMarkdown } from "./jazz-offline-markdown"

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



const canonical=(version:number,position={x:70,y:80},size={width:400,height:220}):JazzCanvasRecord=>({...note,version,
  payload:{...note.payload,version,properties:{nodePosition:{type:"position",position},nodeSize:{type:"size",size}}}})
const live=(row:JazzCanvasRecord,role:JazzCanvasSnapshot["role"]="member")=>vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,role,entities:[row]})
const move={position:{x:140,y:160}},resize={size:{width:520,height:280}}
const expectedId=(row:JazzNoteOutboxRecord)=>{
  const bytes=createHash("sha256").update(["dim0:canvas-batch:receipt:v1",row.boardId,row.accountId,row.requestId].join("\0")).digest().subarray(0,16)
  bytes[6]=(bytes[6]&15)|0x50;bytes[8]=(bytes[8]&63)|0x80
  const h=bytes.toString("hex")
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-")
}
const receipt=(row:JazzNoteOutboxRecord,replayed=false)=>({receiptId:expectedId(row),replayed,
  entities:[{id:row.entityId,version:row.expectedVersion+1,updatedBy:row.accountId}]})
const input=(row:JazzNoteOutboxRecord)=>({entity_id:row.entityId,expected_version:row.expectedVersion,request_id:row.requestId,patch:row.patch})
for(const {label,make} of engineCases)describe("explicit offline geometry conflict ("+label+")",()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{
    vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)
  })
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  const conflict=async(kind:"position"|"size"="position")=>{
    const saved=kind==="position"?await saveOfflinePosition(record,scope,note.id,move.position):await saveOfflineSize(record,scope,note.id,resize.size)
    await queue.markConflict(saved);setOnline(true);live(canonical(2))
    return {...saved,state:"conflict" as const}
  }
  it("reviews exact geometry, cancel retains old conflict, keep-current clears only it and never writes",async()=>{
    const old=await conflict("size")
    const other=await queue.enqueue({...scope,entityId:"other-note",baseVersion:1,requestId:"other",patch:{content_markdown:"other draft"}})
    await queue.markConflict(other)
    const review=await reviewOfflineGeometryConflict(scope,old)
    expect(review.current).toEqual({kind:"size",width:400,height:220,version:2,updatedBy:"owner"})
    expect(review.proposed).toEqual({kind:"size",...resize.size});expect(review.canApply).toBe(true)
    expect(loadJazzCanvas).toHaveBeenCalledWith(scope.boardId,scope.accountId)
    await expect(resolveOfflineGeometryConflict(scope,review,"keep-current",()=>false)).rejects.toThrow()
    expect(await queue.list(scope)).toEqual([old,{...other,state:"conflict"}])
    expect(await resolveOfflineGeometryConflict(scope,review,"keep-current")).toBeNull()
    expect(await queue.list(scope)).toEqual([{...other,state:"conflict"}])
    expect(formatJazzCanvasEntity).not.toHaveBeenCalled();expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect((await new JazzOfflineReplica(engine).read(scope))?.snapshot).toEqual(snapshot)
    await expect(resolveOfflineGeometryConflict(scope,review,"keep-current")).rejects.toThrow()
  })
  for(const kind of ["position","size"] as const)it("reviewed "+kind+" replacement is exact and subject-bound; receipt retry uses original request",async()=>{
    const old=await conflict(kind)
    const review=await reviewOfflineGeometryConflict(scope,old)
    expect(review.current).toEqual(kind==="position"?{kind,x:70,y:80,version:2,updatedBy:"owner"}:{kind,width:400,height:220,version:2,updatedBy:"owner"})
    expect(review.proposed).toEqual(kind==="position"?{kind,...move.position}:{kind,...resize.size})
    const replacement=(await resolveOfflineGeometryConflict(scope,review,"apply-draft"))!
    expect(replacement).toMatchObject({...scope,entityId:note.id,expectedVersion:2,reviewedFrom:old.requestId,state:"pending",patch:old.patch})
    expect(replacement.id).not.toBe(old.id);expect(replacement.requestId).not.toBe(old.requestId)
    expect(await queue.list({...scope,subjectId:"foreign"})).toEqual([])
    expect(await queue.list({accountId:scope.accountId,boardId:scope.boardId})).toEqual([])
    expect(await queue.list(scope)).toEqual([replacement]);expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    expect(await reviewedGeometryReceiptId(replacement)).toBe(expectedId(replacement))
    await expect(queue.enqueue({...scope,entityId:note.id,baseVersion:2,requestId:"extra",patch:{content_markdown:"other"}})).rejects.toThrow()
    vi.mocked(formatJazzCanvasEntity).mockRejectedValueOnce(Error("lost acknowledgement"))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(await queue.list(scope)).toEqual([replacement])
    // Even if a later edit exists, exact receipt recovery cannot rebase or
    // require the current geometry to match the original committed receipt.
    live(canonical(4,{x:999,y:1000},{width:900,height:800}))
    vi.mocked(formatJazzCanvasEntity).mockResolvedValueOnce(receipt(replacement,true))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(vi.mocked(formatJazzCanvasEntity).mock.calls).toEqual(Array(2).fill([scope.boardId,input(replacement),scope.accountId]))
    expect(await queue.list(scope)).toEqual([]);expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
  })
  it("stale reviewed canonical version rejects decisions; later edit yields conflict and fresh review",async()=>{
    const old=await conflict(),review=await reviewOfflineGeometryConflict(scope,old)
    live(canonical(3,{x:90,y:100}))
    await expect(resolveOfflineGeometryConflict(scope,review,"keep-current")).rejects.toThrow()
    await expect(resolveOfflineGeometryConflict(scope,review,"apply-draft")).rejects.toThrow()
    expect(await queue.list(scope)).toEqual([old]);expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    const next=(await resolveOfflineGeometryConflict(scope,await reviewOfflineGeometryConflict(scope,old),"apply-draft"))!
    expect(next.expectedVersion).toBe(3)
    live(canonical(4,{x:200,y:300}))
    vi.mocked(formatJazzCanvasEntity).mockRejectedValueOnce(new JazzCanvasApiError(409,"format"))
    await replayOfflineMarkdown(scope);await replayOfflineMarkdown(scope)
    expect(formatJazzCanvasEntity).toHaveBeenCalledExactlyOnceWith(scope.boardId,input(next),scope.accountId)
    const retained={...next,state:"conflict" as const}
    expect(await queue.list(scope)).toEqual([retained])
    const refreshed=await reviewOfflineGeometryConflict(scope,retained)
    expect(refreshed.current).toMatchObject({version:4,x:200,y:300})
    const final=(await resolveOfflineGeometryConflict(scope,refreshed,"apply-draft"))!
    expect(final.requestId).not.toBe(next.requestId);expect(final.reviewedFrom).toBe(next.requestId)
    expect(final.expectedVersion).toBe(4);expect(final.patch).toEqual(old.patch)
  })
  it("blocks offline, changed account/subject, confirmed viewer downgrade, public read, missing and ineligible geometry",async()=>{
    const old=await conflict("size"),review=await reviewOfflineGeometryConflict(scope,old)
    setOnline(false)
    await expect(reviewOfflineGeometryConflict(scope,old)).rejects.toThrow()
    setOnline(true)
    vi.mocked(currentJazzIdentity).mockResolvedValue({...identity,id:"other"})
    await expect(resolveOfflineGeometryConflict(scope,review,"apply-draft")).rejects.toThrow()
    vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
    rememberVerifiedOfflineIdentity({...scope,accountId:"other"})
    await expect(reviewOfflineGeometryConflict(scope,old)).rejects.toThrow()
    rememberVerifiedOfflineIdentity(scope)
    live(canonical(2),"viewer")
    await expect(resolveOfflineGeometryConflict(scope,review,"keep-current")).rejects.toThrow()
    const row=canonical(2)
    for(const bad of [
      {...snapshot,public_read:true},{...snapshot,board_id:"foreign"},{...snapshot,entities:[]},
      {...snapshot,entities:[{...row,boardId:"foreign"}]},
      ...[{parentId:"folder"},{sheetParentId:"sheet"},{style:{type:"rectangle",groupIds:["g"]}},
          {style:{type:"folder"}},{properties:{...row.payload.properties as object,pinned:{type:"boolean",boolean:true}}},
          {minWidth:600},{label:{markdown:"blob:asset"}}].map(patch=>({...snapshot,entities:[{...row,payload:{...row.payload,...patch}}]}))
    ]){
      vi.mocked(loadJazzCanvas).mockResolvedValue(bad)
      await expect(reviewOfflineGeometryConflict(scope,old)).rejects.toThrow()
    }
    expect(await queue.list(scope)).toEqual([old]);expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
  })
  it("rechecks live board and subject at dispatch; downgrade and account change send zero writes",async()=>{
    const old=await conflict(),next=(await resolveOfflineGeometryConflict(scope,await reviewOfflineGeometryConflict(scope,old),"apply-draft"))!
    vi.mocked(currentJazzIdentity).mockResolvedValue({...identity,accountId:"other"})
    await replayOfflineMarkdown(scope)
    expect(await queue.list(scope)).toEqual([next]);expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
    vi.mocked(loadJazzCanvas).mockResolvedValueOnce({...snapshot,entities:[canonical(2)]})
      .mockResolvedValueOnce({...snapshot,role:"viewer",entities:[canonical(2)]})
    await replayOfflineMarkdown(scope)
    expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    expect(await queue.list(scope)).toEqual([{...next,state:"conflict"}])
  })
  it("wrong deterministic receipt, wrong writer/version, or wrong stored provenance retains pending",async()=>{
    const old=await conflict(),next=(await resolveOfflineGeometryConflict(scope,await reviewOfflineGeometryConflict(scope,old),"apply-draft"))!
    const good=receipt(next)
    for(const bad of [{...good,receiptId:"different-receipt"}, {...good,entities:[]},
      {...good,entities:[{...good.entities[0],updatedBy:"foreign"}]}, {...good,entities:[{...good.entities[0],version:99}]}]){
      vi.mocked(formatJazzCanvasEntity).mockResolvedValueOnce(bad)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
      expect(await queue.list(scope)).toEqual([next])
    }
    await expect(queue.acknowledge(next,{...good.entities[0],receiptId:"wrong",replayed:false})).rejects.toThrow()
    await expect(queue.acknowledge({...next,reviewedFrom:"forged"},{...good.entities[0],receiptId:good.receiptId,replayed:false})).rejects.toThrow()
    expect(await queue.list(scope)).toEqual([next])
    vi.mocked(formatJazzCanvasEntity).mockResolvedValueOnce(good)
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(await queue.list(scope)).toEqual([])
  })
  it("rejects malformed, combined or chained drafts and keeps text-review API separate",async()=>{
    const old=await conflict()
    for(const bad of [{position:{x:Infinity,y:0}},{position:{x:1000001,y:0}},{position:{x:1,y:2,z:3}},
      {size:{width:0,height:1}},{size:{width:10001,height:1}},{...move,...resize},{...move,content_markdown:"text"}])
      expect(validConflictGeometryPatch(bad)).toBe(false)
    await expect(reviewOfflineTextConflict(scope,old)).rejects.toThrow()
    await expect(reviewOfflineGeometryConflict(scope,{...old,state:"pending"})).rejects.toThrow()
    // Synthetic existing chained row, including a foreign-subject row the
    // visible list would omit. Transaction must never erase the old draft.
    const extra={...old,id:JSON.stringify([scope.accountId,scope.boardId,note.id,"chain"]),requestId:"chain",subjectId:"other",expectedVersion:2,state:"pending" as const}
    const review=await reviewOfflineGeometryConflict(scope,old)
    await engine.put("jazz_note_outbox",extra)
    await expect(resolveOfflineGeometryConflict(scope,review,"keep-current")).rejects.toThrow()
    expect(await engine.get("jazz_note_outbox",old.id)).toEqual(old)
    expect(await engine.get("jazz_note_outbox",extra.id)).toEqual(extra)
    expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
  })
  it("keeps historical pending geometry format and exact call arity unchanged",async()=>{
    const old=await saveOfflinePosition(record,scope,note.id,move.position)
    expect(old.subjectId).toBeUndefined();expect(old.reviewedFrom).toBeUndefined()
    setOnline(true)
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(formatJazzCanvasEntity).toHaveBeenCalledExactlyOnceWith(scope.boardId,input(old))
  })
})
it("reviewed geometry replacement survives real IndexedDB close/reopen and exact receipt settles once",async()=>{
  const name="wave86-geometry-"+crypto.randomUUID(),first=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(first)
  const record=await prepare(first),queue=new JazzNoteOutbox(first)
  const saved=await saveOfflinePosition(record,scope,note.id,move.position)
  await queue.markConflict(saved);setOnline(true);live(canonical(2))
  const review=await reviewOfflineGeometryConflict(scope,{...saved,state:"conflict"})
  const replacement=(await resolveOfflineGeometryConflict(scope,review,"apply-draft"))!
  first.close()
  const second=await IndexedDbEngine.open(name)
  try{
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(second))
    expect(await listOfflineMarkdown(scope)).toEqual([replacement])
    await expect(resolveOfflineGeometryConflict(scope,review,"keep-current")).rejects.toThrow()
    expect(await listOfflineMarkdown(scope)).toEqual([replacement])
    expect(await new JazzNoteOutbox(second).list({...scope,subjectId:"foreign"})).toEqual([])
    expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    vi.mocked(formatJazzCanvasEntity).mockResolvedValueOnce(receipt(replacement,true))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(formatJazzCanvasEntity).toHaveBeenCalledExactlyOnceWith(scope.boardId,input(replacement),scope.accountId)
    expect(await listOfflineMarkdown(scope)).toEqual([])
  }finally{second.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})
