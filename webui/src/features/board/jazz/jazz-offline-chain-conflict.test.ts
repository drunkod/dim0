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
import { JazzNoteOutbox,isTitleConflictChain,composeTitleConflictChain } from "./jazz-note-outbox"
import { reviewOfflineTextConflictChain,resolveOfflineTextConflictChain } from "./jazz-offline-conflicts"
import { listOfflineMarkdown,replayOfflineMarkdown,saveOfflineTitle,saveOfflineTitleBody } from "./jazz-offline-markdown"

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
const finalPatch={label_markdown:"Final title",content_markdown:"First body"}
const call=(row:JazzNoteOutboxRecord)=>[scope.boardId,note.id,row.expectedVersion,row.requestId,row.patch,scope.accountId]
const receipt=(row:JazzNoteOutboxRecord,replayed=false)=>({...canonical(row.expectedVersion+1,
  "label_markdown" in row.patch?row.patch.label_markdown:"Canonical title",
  "content_markdown" in row.patch?row.patch.content_markdown:"Canonical body"),updatedBy:identity.accountId,
  previousVersion:row.expectedVersion,receiptId:"receipt-"+row.requestId,eventId:"event-"+row.requestId,replayed})
const conflicted=async(record:JazzBoardReplicaRecord,queue:JazzNoteOutbox,firstBody=true,secondBody=false)=>{
  const first=firstBody?await saveOfflineTitleBody(record,scope,note.id,firstPatch.label_markdown,firstPatch.content_markdown):
    await saveOfflineTitle(record,scope,note.id,firstPatch.label_markdown)
  const second=secondBody?await saveOfflineTitleBody(record,scope,note.id,"Final title","Final body",first):
    await saveOfflineTitle(record,scope,note.id,"Final title",first)
  await queue.markConflict(first);setOnline(true);live(canonical(2))
  return [{...first,state:"conflict" as const},second]
}
for(const {label,make} of engineCases)describe("Wave88 explicit two-save conflict "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  for(const [firstBody,secondBody,body] of [[true,false,"First body"],[true,true,"Final body"],[false,false,"Canonical body"],[false,true,"Final body"]] as const)
    it("composes only saved fields: first body "+firstBody+", second body "+secondBody,async()=>{
      const pair=await conflicted(record,queue,firstBody,secondBody)
      const review=await reviewOfflineTextConflictChain(scope,pair)
      expect(review.entries).toEqual(pair)
      expect(review.current).toEqual({version:2,updatedBy:"owner",title:"Canonical title",body:"Canonical body"})
      expect(review.firstProposed).toEqual({title:"First title",body:firstBody?"First body":"Canonical body"})
      expect(review.proposed).toEqual({title:"Final title",body})
      expect(review.patch).toEqual(firstBody||secondBody?{label_markdown:"Final title",content_markdown:body}:{label_markdown:"Final title"})
      expect(review.canApply).toBe(true)
      expect(await queue.list(scope)).toEqual(pair);expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
      const replacement=(await resolveOfflineTextConflictChain(scope,review,"apply-draft"))!
      expect(replacement).toMatchObject({...scope,entityId:note.id,expectedVersion:2,state:"pending",reviewedFrom:pair[0].requestId,patch:review.patch})
      expect(pair.map(row=>row.requestId)).not.toContain(replacement.requestId)
      expect(await queue.list(scope)).toEqual([replacement])
      expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    })
  it("cancel/stale lifecycle leaves both; keep-current deletes exactly pair and preserves unrelated conflict",async()=>{
    const pair=await conflicted(record,queue)
    const other=await queue.enqueue({...scope,entityId:"other-note",baseVersion:1,requestId:"other",patch:{content_markdown:"other"}})
    await queue.markConflict(other)
    const review=await reviewOfflineTextConflictChain(scope,pair)
    const before=await queue.list(scope)
    await expect(resolveOfflineTextConflictChain(scope,review,"keep-current",()=>false)).rejects.toThrow()
    expect(await queue.list(scope)).toEqual(before)
    expect(await resolveOfflineTextConflictChain(scope,review,"keep-current")).toBeNull()
    expect(await queue.list(scope)).toEqual([{...other,state:"conflict"}])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect((await new JazzOfflineReplica(engine).read(scope))?.snapshot).toEqual(snapshot)
    await expect(resolveOfflineTextConflictChain(scope,review,"apply-draft")).rejects.toThrow()
  })
  it("lost response retains replacement; exact first retry returns receipt, no original dispatch",async()=>{
    const pair=await conflicted(record,queue)
    const review=await reviewOfflineTextConflictChain(scope,pair)
    const replacement=(await resolveOfflineTextConflictChain(scope,review,"apply-draft"))!
    expect(replacement.patch).toEqual(finalPatch)
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(Error("lost acknowledgement"))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(await queue.list(scope)).toEqual([replacement])
    const committed=receipt(replacement,true);live(committed)
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce({...committed,payload:{...committed.payload,content:{markdown:"wrong"}}})
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(await queue.list(scope)).toEqual([replacement])
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(committed)
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([call(replacement),call(replacement),call(replacement)])
    expect(await queue.list(scope)).toEqual([])
  })
  it("stale canonical version, writer, or values requires another review; later server race conflicts replacement",async()=>{
    const pair=await conflicted(record,queue),review=await reviewOfflineTextConflictChain(scope,pair)
    for(const row of [canonical(3),{...canonical(2),updatedBy:"other"},canonical(2,"Changed","Canonical body")]){
      live(row)
      await expect(resolveOfflineTextConflictChain(scope,review,"apply-draft")).rejects.toThrow()
      await expect(resolveOfflineTextConflictChain(scope,review,"keep-current")).rejects.toThrow()
      expect(await queue.list(scope)).toEqual(pair)
    }
    live(canonical(3,"Newer title","Newer body"))
    const renewed=await reviewOfflineTextConflictChain(scope,pair)
    const replacement=(await resolveOfflineTextConflictChain(scope,renewed,"apply-draft"))!
    expect(replacement.expectedVersion).toBe(3)
    live(canonical(4,"Even newer","Even newer body"))
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(new JazzCanvasApiError(409,"patch"))
    await replayOfflineMarkdown(scope);await replayOfflineMarkdown(scope)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([call(replacement)])
    expect(await queue.list(scope)).toEqual([{...replacement,state:"conflict"}])
  })
  it("changed durable pair, extra/hidden row, wrong subject, wrong version and fresh ID reuse are refused",async()=>{
    const pair=await conflicted(record,queue),review=await reviewOfflineTextConflictChain(scope,pair)
    const [first,second]=pair
    for(const bad of [{...second,expectedVersion:3},{...second,subjectId:"foreign"},{...second,reviewedFrom:"old"},
      {...second,patch:{content_markdown:"legacy"}},{...second,patch:{position:{x:1,y:2}}}]){
      await engine.put("jazz_note_outbox",bad)
      expect(isTitleConflictChain(scope,[first,bad])).toBe(false)
      await expect(reviewOfflineTextConflictChain(scope,pair)).rejects.toThrow()
      await expect(resolveOfflineTextConflictChain(scope,review,"keep-current")).rejects.toThrow()
      expect(await engine.get("jazz_note_outbox",first.id)).toEqual(first)
      expect(await engine.get("jazz_note_outbox",second.id)).toEqual(bad)
    }
    await engine.put("jazz_note_outbox",second)
    const hidden={...second,id:JSON.stringify([scope.accountId,scope.boardId,note.id,"hidden"]),requestId:"hidden",subjectId:"foreign",expectedVersion:3}
    await engine.put("jazz_note_outbox",hidden)
    expect(await queue.list(scope)).toEqual(pair)
    await expect(reviewOfflineTextConflictChain(scope,pair)).rejects.toThrow()
    await expect(queue.resolveTextConflictChain(scope,pair,2,"keep-current",undefined,()=>{})).rejects.toThrow()
    await engine.delete("jazz_note_outbox",hidden.id)
    const changed={...second,patch:{label_markdown:"Different"}}
    await engine.put("jazz_note_outbox",changed)
    await expect(resolveOfflineTextConflictChain(scope,review,"apply-draft")).rejects.toThrow()
    await engine.put("jazz_note_outbox",second)
    for(const old of pair)await expect(queue.resolveTextConflictChain(scope,pair,2,"apply-draft",old.requestId,()=>{})).rejects.toThrow()
    await expect(queue.resolveTextConflictChain(scope,pair,2,"apply-draft","new",()=>{throw Error("cancelled")})).rejects.toThrow()
    expect(await queue.list(scope)).toEqual(pair);expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
  })
  it("refuses account/subject switch, viewer/public read, offline or inaccessible note before decision",async()=>{
    const pair=await conflicted(record,queue),review=await reviewOfflineTextConflictChain(scope,pair)
    for(const who of [{...identity,id:"other"},{...identity,accountId:"other"}]){
      vi.mocked(currentJazzIdentity).mockResolvedValue(who)
      await expect(resolveOfflineTextConflictChain(scope,review,"apply-draft")).rejects.toThrow()
      expect(await queue.list(scope)).toEqual(pair)
    }
    vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
    setOnline(false);await expect(resolveOfflineTextConflictChain(scope,review,"keep-current")).rejects.toThrow()
    setOnline(true)
    for(const bad of [{...snapshot,role:"viewer" as const,entities:[canonical(2)]},{...snapshot,public_read:true},
      {...snapshot,entities:[]},{...snapshot,board_id:"other"},{...snapshot,entities:[{...canonical(2),boardId:"other"}]}]){
      vi.mocked(loadJazzCanvas).mockResolvedValue(bad)
      await expect(reviewOfflineTextConflictChain(scope,pair)).rejects.toThrow()
      await expect(resolveOfflineTextConflictChain(scope,review,"keep-current")).rejects.toThrow()
    }
    expect(await queue.list(scope)).toEqual(pair);expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
  })
  it("after explicit decision account switch or role downgrade prevents replacement dispatch",async()=>{
    const pair=await conflicted(record,queue)
    const replacement=(await resolveOfflineTextConflictChain(scope,await reviewOfflineTextConflictChain(scope,pair),"apply-draft"))!
    vi.mocked(currentJazzIdentity).mockResolvedValue({...identity,id:"other"})
    await replayOfflineMarkdown(scope);expect(await queue.list(scope)).toEqual([replacement])
    vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
    vi.mocked(loadJazzCanvas).mockResolvedValueOnce({...snapshot,entities:[canonical(2)]})
      .mockResolvedValueOnce({...snapshot,role:"viewer",entities:[canonical(2)]})
    await replayOfflineMarkdown(scope)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect(await queue.list(scope)).toEqual([{...replacement,state:"conflict"}])
  })
  it("two competing decisions have exactly one winner and one replacement",async()=>{
    const pair=await conflicted(record,queue),review=await reviewOfflineTextConflictChain(scope,pair)
    const results=await Promise.allSettled([resolveOfflineTextConflictChain(scope,review,"apply-draft"),resolveOfflineTextConflictChain(scope,review,"apply-draft")])
    expect(results.filter(x=>x.status==="fulfilled")).toHaveLength(1)
    const rows=await queue.list(scope);expect(rows).toHaveLength(1);expect(rows[0].patch).toEqual(finalPatch)
    expect(rows[0].expectedVersion).toBe(2);expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
  })
  it("final values already canonical disable Apply and allow explicit Keep current",async()=>{
    const pair=await conflicted(record,queue)
    live(canonical(2,"Final title","First body"))
    const review=await reviewOfflineTextConflictChain(scope,pair)
    expect(review.canApply).toBe(false);expect(review.patch).toEqual(finalPatch)
    await expect(resolveOfflineTextConflictChain(scope,review,"apply-draft")).rejects.toThrow()
    expect(await queue.list(scope)).toEqual(pair)
    expect(await resolveOfflineTextConflictChain(scope,review,"keep-current")).toBeNull()
    expect(await queue.list(scope)).toEqual([])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
  })
})
it("Wave88 exact chain and explicit replacement survive real IndexedDB reopen and lost ack",async()=>{
  const name="wave88-chain-"+crypto.randomUUID(),one=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(one)
  const record=await prepare(one),pair=await conflicted(record,new JazzNoteOutbox(one))
  expect(composeTitleConflictChain(scope,pair)).toEqual(finalPatch)
  one.close()
  const two=await IndexedDbEngine.open(name)
  let replacement:JazzNoteOutboxRecord
  try{
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(two))
    expect(await listOfflineMarkdown(scope)).toEqual(pair)
    replacement=(await resolveOfflineTextConflictChain(scope,await reviewOfflineTextConflictChain(scope,pair),"apply-draft"))!
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(Error("lost acknowledgement"))
    await replayOfflineMarkdown(scope);expect(await listOfflineMarkdown(scope)).toEqual([replacement])
  }finally{two.close()}
  const three=await IndexedDbEngine.open(name)
  try{
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(three))
    expect(await listOfflineMarkdown(scope)).toEqual([replacement!])
    await expect(reviewOfflineTextConflictChain(scope,pair)).rejects.toThrow()
    const committed=receipt(replacement!,true);live(committed)
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(committed)
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([call(replacement!),call(replacement!)])
    expect(await listOfflineMarkdown(scope)).toEqual([])
  }finally{three.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})
