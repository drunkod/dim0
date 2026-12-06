import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import { engineCases } from "@/test/engines"
import { createLocalStores,getLocalStores } from "@/features/local-stores"
import type { StorageEngine } from "../persist/local/engine"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import type { JazzBoardReplicaRecord,JazzNoteOutboxRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { JazzCanvasApiError,loadJazzCanvas,patchJazzCanvasMarkdown,formatJazzCanvasEntity,type JazzCanvasRecord,type JazzCanvasSnapshot } from "./jazz-canvas-api"
import { rememberVerifiedOfflineIdentity,forgetOfflineIdentity } from "./jazz-offline-identity"
import { JazzOfflineReplica, offlineReplicaAccessLostEvent } from "./jazz-offline-replica"
import { JazzNoteOutbox,reviewedGeometryReceiptId,isMixedConflictSuffix } from "./jazz-note-outbox"
import { reviewOfflineMixedConflict,resolveOfflineMixedConflict,reviewOfflineTextConflict,reviewOfflineGeometryConflict } from "./jazz-offline-conflicts"
import { listOfflineMarkdown,replayOfflineMarkdown,saveOfflineTitle,saveOfflineMarkdown,saveOfflinePosition,saveOfflineSize,readOfflineNotePosition,readOfflineNoteSize,readOfflineNoteTitle,readOfflineNoteBody } from "./jazz-offline-markdown"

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

const resize={width:480,height:240},move={x:140,y:160}
const title="Original title",body="Triple saved body"
type Op="text"|"position"|"size"
const orders:Op[][]=[["text","position","size"],["text","size","position"],["position","text","size"],["position","size","text"],["size","text","position"],["size","position","text"]]
async function saveTriple(record:JazzBoardReplicaRecord,order:Op[]){
  const rows:JazzNoteOutboxRecord[]=[]
  for(const kind of order){
    const row=kind==="text"?await saveOfflineMarkdown(record,scope,note.id,body,rows):
      kind==="position"?await saveOfflinePosition(record,scope,note.id,move,rows):
      await saveOfflineSize(record,scope,note.id,resize,rows)
    rows.push(row)
  }
  return rows
}
function backend(rows:JazzNoteOutboxRecord[],options:{conflictAt?:number;afterCommit?:(row:JazzNoteOutboxRecord)=>void}={}){
  let current=structuredClone(note),loseId:string|undefined
  if(options.conflictAt===0)current={...current,version:2,updatedBy:"other-writer",payload:{...current.payload,version:2,label:{...current.payload.label as object,markdown:"Remote title"}}}
  const receipts=new Map<string,JazzCanvasRecord>(),calls:string[]=[]
  const dispatch=async(requestId:string,version:number,patch:JazzNoteOutboxRecord["patch"])=>{
    const row=rows.find(item=>item.requestId===requestId)!
    expect(row).toBeDefined();expect(version).toBe(row.expectedVersion);expect(patch).toEqual(row.patch)
    calls.push(requestId)
    const prior=receipts.get(requestId)
    if(prior)return {row,saved:prior,replayed:true}
    if(version!==current.version)throw new JazzCanvasApiError(409,"mixed stale")
    current={...current,version:version+1,updatedBy:identity.accountId,payload:{...current.payload,version:version+1,
      ...("label_markdown" in patch?{label:{...current.payload.label as object,markdown:patch.label_markdown}}:{}),
      ...("content_markdown" in patch?{content:{markdown:patch.content_markdown}}:{}),
      ...("size" in patch?{properties:{...current.payload.properties as object,nodeSize:{type:"size",size:patch.size}}}:{}),
      ...("position" in patch?{properties:{...current.payload.properties as object,nodePosition:{type:"position",position:patch.position}}}:{})}}
    const saved=structuredClone(current);receipts.set(requestId,saved)
    if(options.conflictAt!==undefined&&options.conflictAt>0&&requestId===rows[options.conflictAt-1].requestId){
      current={...current,version:current.version+1,updatedBy:"other-writer",payload:{...current.payload,version:current.version+1,
        label:{...current.payload.label as object,markdown:"Remote title"}}}
    }
    options.afterCommit?.(row)
    if(loseId===requestId){loseId=undefined;throw Error("lost replacement acknowledgement after commit")}
    return {row,saved,replayed:false}
  }
  vi.mocked(loadJazzCanvas).mockImplementation(async()=>({...snapshot,entities:[structuredClone(current)]}))
  vi.mocked(patchJazzCanvasMarkdown).mockImplementation(async(boardId,id,version,requestId,patch,account)=>{
    expect([boardId,id,account]).toEqual([scope.boardId,note.id,scope.accountId])
    const r=await dispatch(requestId,version,patch as JazzNoteOutboxRecord["patch"])
    return {...r.saved,previousVersion:version,receiptId:"receipt-"+requestId,eventId:"event-"+requestId,replayed:r.replayed}
  })
  vi.mocked(formatJazzCanvasEntity).mockImplementation(async(boardId,input,account)=>{
    expect([boardId,input.entity_id,account]).toEqual([scope.boardId,note.id,scope.accountId])
    const r=await dispatch(String(input.request_id),Number(input.expected_version),input.patch as JazzNoteOutboxRecord["patch"])
    return {receiptId:await reviewedGeometryReceiptId(r.row),replayed:r.replayed,entities:[{id:r.saved.id,version:r.saved.version,updatedBy:r.saved.updatedBy}]}
  })
  return {calls,current:()=>structuredClone(current),receipts,loseOnce:(id:string)=>{loseId=id}}
}



for(const {label,make} of engineCases)describe("Wave98 triple "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  for(const order of orders){
    it(order.join("/")+" admits exactly three immutable operations",async()=>{
      const rows=await saveTriple(record,order)
      expect(await queue.list(scope)).toEqual(rows)
      expect(rows.map(r=>r.expectedVersion)).toEqual([1,2,3])
      expect(new Set(rows.map(r=>r.requestId)).size).toBe(3)
      expect(rows.map(r=>r.subjectId)).toEqual([scope.subjectId,scope.subjectId,scope.subjectId])
      expect(rows[2]).toMatchObject({mixedAfter:rows[1].requestId,mixedThird:true,mixedSize:true})
      expect(rows[0].mixedThird).toBeUndefined();expect(rows[1].mixedThird).toBeUndefined()
      await expect(saveOfflineTitle(record,scope,note.id,"Fourth title",rows)).rejects.toThrow()
      await expect(saveOfflinePosition(record,scope,note.id,{x:200,y:300},rows.slice(0,2))).rejects.toThrow()
      for(const bad of [{...rows[2],mixedThird:undefined},{...rows[2],subjectId:"foreign"},{...rows[2],mixedAfter:"forged"}]){
        await engine.put("jazz_note_outbox",bad)
        expect(await queue.isPendingHead(rows[0])).toBe(false)
      }
      await engine.put("jazz_note_outbox",rows[2]);expect(await queue.list(scope)).toEqual(rows)
      expect(await queue.isPendingHead(rows[0])).toBe(true)
      expect(formatJazzCanvasEntity).not.toHaveBeenCalled();expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    })
    for(const boundary of [0,1,2])it(order.join("/")+" stale at "+boundary+" reviews only outstanding operations",async()=>{
      const rows=await saveTriple(record,order),dispatchRows=[...rows],server=backend(dispatchRows,{conflictAt:boundary})
      setOnline(true);await replayOfflineMarkdown(scope)
      const suffix=await queue.list(scope)
      expect(suffix).toEqual([{...rows[boundary],state:"conflict",mixedStale:true},...rows.slice(boundary+1)])
      expect(isMixedConflictSuffix(scope,suffix)).toBe(true)
      if(boundary>0){
        await expect(reviewOfflineTextConflict(scope,suffix[0])).rejects.toThrow()
        await expect(reviewOfflineGeometryConflict(scope,suffix[0])).rejects.toThrow()
      }
      const review=await reviewOfflineMixedConflict(scope,suffix),other=await reviewOfflineMixedConflict(scope,suffix)
      expect(review.proposed.title).toBe("Remote title")
      expect(review.proposed.body).toBe(body)
      expect(review.proposed.position).toEqual(order.slice(boundary).includes("position")?move:undefined)
      expect(review.proposed.size).toEqual(order.slice(boundary).includes("size")?resize:undefined)
      const replacement=(await resolveOfflineMixedConflict(scope,review,"apply-draft"))!
      await expect(resolveOfflineMixedConflict(scope,other,"keep-current")).rejects.toThrow()
      expect(replacement.map(r=>r.patch)).toEqual(rows.slice(boundary).map(r=>r.patch))
      expect(replacement.map(r=>r.expectedVersion)).toEqual(rows.slice(boundary).map(r=>r.expectedVersion+1))
      dispatchRows.push(...replacement);server.loseOnce(replacement[0].requestId)
      await replayOfflineMarkdown(scope);expect(await queue.list(scope)).toEqual(replacement)
      await replayOfflineMarkdown(scope);expect(await queue.list(scope)).toEqual([])
      expect(server.current().version).toBe(5);expect(server.receipts.size).toBe(3)
      expect(readOfflineNoteTitle(server.current().payload)).toBe("Remote title")
      expect(readOfflineNoteBody(server.current().payload)).toBe(body)
      expect(readOfflineNotePosition(server.current().payload)).toEqual(move)
      expect(readOfflineNoteSize(server.current().payload)).toEqual(resize)
      expect(server.calls).toEqual([...rows.slice(0,boundary+1).map(r=>r.requestId),replacement[0].requestId,...replacement.map(r=>r.requestId)])
    })
  }
  it("uncertain triple cannot Apply and Keep current consumes only the exact reviewed queue",async()=>{
    const rows=await saveTriple(record,orders[0])
    await queue.markConflict(rows[0]);setOnline(true)
    const saved=await queue.list(scope),review=await reviewOfflineMixedConflict(scope,saved)
    expect(review.canApply).toBe(false)
    expect(review.proposed).toEqual({title,body,position:move,size:resize})
    await expect(resolveOfflineMixedConflict(scope,review,"apply-draft")).rejects.toThrow()
    expect(await queue.list(scope)).toEqual(saved)
    await expect(resolveOfflineMixedConflict(scope,review,"keep-current")).resolves.toBeNull()
    expect(await queue.list(scope)).toEqual([])
  })
})
// Actual IDB reopen before replay and after each server-committed lost ack.
// The next attempt must retain the exact ID even if the server is ahead.
for(const order of orders)it("Wave98 "+order.join("/")+" survives every IDB acknowledgement boundary",async()=>{
  const name="wave98-triple-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(engine)
  try{
    const rows=await saveTriple(await prepare(engine),order),server=backend(rows)
    const reopen=async()=>{engine.close();engine=await IndexedDbEngine.open(name);vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))}
    await reopen();expect(await listOfflineMarkdown(scope)).toEqual(rows)
    setOnline(true)
    for(let i=0;i<rows.length;i++){
      server.loseOnce(rows[i].requestId)
      await replayOfflineMarkdown(scope)
      expect(await listOfflineMarkdown(scope)).toEqual(rows.slice(i))
      expect(server.current().version).toBe(i+2)
      await reopen();expect(await listOfflineMarkdown(scope)).toEqual(rows.slice(i))
    }
    await replayOfflineMarkdown(scope);expect(await listOfflineMarkdown(scope)).toEqual([])
    expect(server.calls).toEqual(rows.flatMap(r=>[r.requestId,r.requestId]))
    expect(server.current().version).toBe(4);expect(server.receipts.size).toBe(3)
    expect(readOfflineNoteBody(server.current().payload)).toBe(body)
    expect(readOfflineNotePosition(server.current().payload)).toEqual(move)
    expect(readOfflineNoteSize(server.current().payload)).toEqual(resize)
  }finally{engine.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})

for(const code of [403,404])for(const order of [orders[0],orders[4]])it("Wave107 root "+order.join("/")+" access removal "+code+" and exact recovery",async()=>{
  const name="wave107-root-access-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(engine)
  const lost=vi.fn()
  window.addEventListener(offlineReplicaAccessLostEvent,lost)
  const reopen=async()=>{engine.close();engine=await IndexedDbEngine.open(name);vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))}
  try{
    const rows=await saveTriple(await prepare(engine),order),server=backend(rows)
    const allowed=vi.mocked(loadJazzCanvas).getMockImplementation()!
    server.loseOnce(rows[0].requestId);setOnline(true)
    await replayOfflineMarkdown(scope)
    expect(server.current().version).toBe(2)
    expect(server.calls).toEqual([rows[0].requestId])
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
    vi.mocked(loadJazzCanvas).mockRejectedValue(new JazzCanvasApiError(code,"load"))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(server.calls).toEqual([rows[0].requestId])
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
    expect(await new JazzOfflineReplica(engine).read(scope)).toBeNull()
    expect(lost).toHaveBeenCalledTimes(1)
    expect((lost.mock.calls[0][0] as CustomEvent).detail).toEqual(scope)
    await reopen()
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
    expect(await new JazzOfflineReplica(engine).read(scope)).toBeNull()
    await replayOfflineMarkdown(scope)
    expect(server.calls).toEqual([rows[0].requestId])
    expect(lost).toHaveBeenCalledTimes(1)
    rememberVerifiedOfflineIdentity({subjectId:"foreign",accountId:"foreign"})
    expect(await listOfflineMarkdown(scope)).toEqual([])
    expect((await replayOfflineMarkdown(scope)).entries).toEqual([])
    rememberVerifiedOfflineIdentity(scope)
    vi.mocked(loadJazzCanvas).mockImplementation(allowed)
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(server.calls).toEqual([rows[0].requestId,...rows.map(r=>r.requestId)])
    expect(server.current().version).toBe(4)
    expect(server.receipts.size).toBe(3)
    expect(readOfflineNoteTitle(server.current().payload)).toBe(title)
    expect(readOfflineNoteBody(server.current().payload)).toBe(body)
    expect(readOfflineNotePosition(server.current().payload)).toEqual(move)
    expect(readOfflineNoteSize(server.current().payload)).toEqual(resize)
    expect(await listOfflineMarkdown(scope)).toEqual([])
    expect(await new JazzOfflineReplica(engine).read(scope)).toBeNull()
  }finally{window.removeEventListener(offlineReplicaAccessLostEvent,lost);engine.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})
for(const {label,make} of engineCases)describe("Wave107 root access loss "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  it("removal after first ack preserves only the outstanding suffix and stops dispatch",async()=>{
    const rows=await saveTriple(record,orders[0]),server=backend(rows,{afterCommit:row=>{
      if(row.requestId===rows[0].requestId)vi.mocked(loadJazzCanvas).mockRejectedValue(new JazzCanvasApiError(403,"load"))
    }})
    setOnline(true)
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(server.calls).toEqual([rows[0].requestId])
    expect(await listOfflineMarkdown(scope)).toEqual(rows.slice(1))
    expect(await new JazzOfflineReplica(engine).read(scope)).toBeNull()
    vi.mocked(loadJazzCanvas).mockImplementation(async()=>({...snapshot,entities:[server.current()]}))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(server.calls).toEqual(rows.map(r=>r.requestId))
    expect(server.current().version).toBe(4);expect(server.receipts.size).toBe(3)
    expect(await listOfflineMarkdown(scope)).toEqual([])
  })
  it("public-only access is loss; authorized Viewer downgrade remains conflict",async()=>{
    const rows=await saveTriple(record,orders[0]),server=backend(rows)
    setOnline(true)
    vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,role:"viewer",public_read:true})
    await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
    expect(await new JazzOfflineReplica(engine).read(scope)).toBeNull()
    expect(server.calls).toEqual([])
    vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,role:"viewer"})
    await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual(rows.map(row=>({...row,state:"conflict"})))
    expect(server.calls).toEqual([])
  })
  it("re-invited same subject still faces exact canonical CAS",async()=>{
    const rows=await saveTriple(record,orders[0]),server=backend(rows,{conflictAt:1})
    const allowed=vi.mocked(loadJazzCanvas).getMockImplementation()!
    setOnline(true);server.loseOnce(rows[0].requestId);await replayOfflineMarkdown(scope)
    expect(server.current().version).toBe(3)
    vi.mocked(loadJazzCanvas).mockRejectedValue(new JazzCanvasApiError(403,"load"))
    await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
    expect(server.calls).toEqual([rows[0].requestId])
    vi.mocked(loadJazzCanvas).mockImplementation(allowed)
    await replayOfflineMarkdown(scope)
    expect(server.calls).toEqual([rows[0].requestId,rows[0].requestId,rows[1].requestId])
    const suffix=[{...rows[1],state:"conflict" as const,mixedStale:true as const},rows[2]]
    expect(await listOfflineMarkdown(scope)).toEqual(suffix)
    expect(server.current().version).toBe(3)
    expect(server.receipts.size).toBe(1)
    expect((await reviewOfflineMixedConflict(scope,suffix)).canApply).toBe(true)
  })
  it("unknown authorization recheck after refusal retains pending requests and stops suffix",async()=>{
    const rows=await saveTriple(record,orders[0]),server=backend(rows)
    vi.mocked(patchJazzCanvasMarkdown).mockImplementationOnce(async()=>{
      vi.mocked(loadJazzCanvas).mockRejectedValue(Error("unavailable"))
      throw new JazzCanvasApiError(403,"patch")
    })
    setOnline(true);await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
    expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    expect(server.calls).toEqual([])
    vi.mocked(loadJazzCanvas).mockImplementation(async()=>({...snapshot,entities:[server.current()]}))
    await replayOfflineMarkdown(scope)
    expect(server.calls).toEqual(rows.map(r=>r.requestId));expect(await listOfflineMarkdown(scope)).toEqual([])
  })
})
