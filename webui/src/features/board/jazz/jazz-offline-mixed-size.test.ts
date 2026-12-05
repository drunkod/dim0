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
import { JazzNoteOutbox,reviewedGeometryReceiptId,isMixedConflictSuffix } from "./jazz-note-outbox"
import { reviewOfflineMixedConflict,resolveOfflineMixedConflict,reviewOfflineTextConflict,reviewOfflineGeometryConflict } from "./jazz-offline-conflicts"
import { listOfflineMarkdown,replayOfflineMarkdown,saveOfflineTitle,saveOfflineTitleBody,saveOfflineSize,readOfflineNoteSize,readOfflineNoteTitle,readOfflineNoteBody } from "./jazz-offline-markdown"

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

const move={width:480,height:240}
const title="Mixed saved title",body="Mixed saved body"
type Order="text-first"|"size-first"
async function savePair(record:JazzBoardReplicaRecord,order:Order){
  const first=order==="text-first"?await saveOfflineTitleBody(record,scope,note.id,title,body):
    await saveOfflineSize(record,scope,note.id,move,[])
  const second=order==="text-first"?await saveOfflineSize(record,scope,note.id,move,[first]):
    await saveOfflineTitleBody(record,scope,note.id,title,body,[first])
  return [first,second]
}
function backend(rows:JazzNoteOutboxRecord[],options:{loseFirst?:boolean;conflictSecond?:boolean;conflictFirst?:boolean;competingUntouched?:boolean}={}){
  let current=structuredClone(note),lost=false,loseId:string|undefined
  if(options.conflictFirst)current={...current,version:2,updatedBy:"other-writer",payload:{...current.payload,version:2,content:{markdown:"Competing body"}}}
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
      ...("size" in patch?{properties:{...current.payload.properties as object,nodeSize:{type:"size",size:patch.size}}}:{})}}
    const saved=structuredClone(current);receipts.set(requestId,saved)
    if(options.conflictSecond&&requestId===rows[0].requestId){
      current={...current,version:current.version+1,updatedBy:"other-writer",payload:{...current.payload,version:current.version+1,
        ...(options.competingUntouched?("size" in rows[1].patch?{content:{markdown:"Competing body"}}:
          {properties:{...current.payload.properties as object,nodeSize:{type:"size",size:{width:520,height:280}}}}):
          "size" in rows[1].patch?{properties:{...current.payload.properties as object,nodeSize:{type:"size",size:{width:520,height:280}}}}:
          {label:{...current.payload.label as object,markdown:"Remote title"}})}}
    }
    if(options.loseFirst&&!lost&&requestId===rows[0].requestId){lost=true;throw Error("lost acknowledgement after commit")}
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
for(const {label,make} of engineCases)describe("Wave94 mixed journal "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  for(const order of ["text-first","size-first"] as const){
    it(order+" preserves exact pair and blocks stale, foreign and third saves",async()=>{
      const rows=await savePair(record,order)
      expect(await queue.list(scope)).toEqual(rows)
      expect(rows.map(row=>row.expectedVersion)).toEqual([1,2])
      expect(rows.map(row=>row.subjectId)).toEqual([scope.subjectId,scope.subjectId])
      expect(rows[1].mixedAfter).toBe(rows[0].requestId)
      expect(rows[0].mixedAfter).toBeUndefined()
      expect(rows[1].mixedSize).toBe(true)
      expect(rows[0].mixedSize).toBeUndefined()
      expect(rows.find(row=>"size" in row.patch)?.boundSize).toBe(true)
      expect(rows.find(row=>"label_markdown" in row.patch)?.boundSize).toBeUndefined()
      expect(new Set(rows.map(row=>row.requestId)).size).toBe(2)
      expect(await queue.isPendingHead(rows[0])).toBe(true)
      expect(await queue.isPendingHead(rows[1])).toBe(false)
      await engine.put("jazz_note_outbox",{...rows[1],mixedSize:undefined})
      expect(await queue.isPendingHead(rows[0])).toBe(false)
      await engine.put("jazz_note_outbox",rows[1])
      await expect(saveOfflineSize(record,scope,note.id,{width:600,height:300},[])).rejects.toThrow()
      await expect(saveOfflineTitle(record,scope,note.id,"Third title",rows)).rejects.toThrow()
      await expect(saveOfflineSize(record,scope,note.id,{width:600,height:300},[rows[0]])).rejects.toThrow()
      const hidden={...rows[1],subjectId:"foreign"}
      await engine.put("jazz_note_outbox",hidden)
      expect(await queue.isPendingHead(rows[0])).toBe(false)
      await engine.put("jazz_note_outbox",rows[1])
      const position=rows.find(row=>"size" in row.patch)!
      await engine.put("jazz_note_outbox",{...position,boundSize:undefined})
      expect(await queue.isPendingHead(rows[0])).toBe(false)
      await engine.put("jazz_note_outbox",position)
      rememberVerifiedOfflineIdentity({...scope,subjectId:"foreign"})
      await expect(saveOfflineTitle(record,scope,note.id,"Wrong subject",rows)).rejects.toThrow()
      rememberVerifiedOfflineIdentity(scope)
      expect(await queue.list(scope)).toEqual(rows)
      expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled();expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    })
    it(order+" lost first acknowledgement replays original request before successor",async()=>{
      const rows=await savePair(record,order),server=backend(rows,{loseFirst:true})
      setOnline(true)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
      expect(await queue.list(scope)).toEqual(rows)
      expect(server.calls).toEqual([rows[0].requestId]);expect(server.current().version).toBe(2)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(server.calls).toEqual([rows[0].requestId,...rows.map(row=>row.requestId)])
      expect(server.receipts.size).toBe(2);expect(server.current().version).toBe(3)
      expect(readOfflineNoteTitle(server.current().payload)).toBe(title)
      expect(readOfflineNoteBody(server.current().payload)).toBe(body)
      expect(readOfflineNoteSize(server.current().payload)).toEqual(move)
      expect(await queue.list(scope)).toEqual([])
    })
    it(order+" second conflict reviews only remaining suffix; stale review denies, Keep current exact",async()=>{
      const rows=await savePair(record,order),server=backend(rows,{conflictSecond:true})
      setOnline(true);await replayOfflineMarkdown(scope);await replayOfflineMarkdown(scope)
      const suffix=[{...rows[1],state:"conflict" as const,mixedStale:true as const}]
      expect(await queue.list(scope)).toEqual(suffix)
      expect(server.calls).toEqual(rows.map(row=>row.requestId))
      expect(isMixedConflictSuffix(scope,suffix)).toBe(true)
      const current=server.current(),review=await reviewOfflineMixedConflict(scope,suffix)
      expect(review.entries).toEqual(suffix);expect(review.current.version).toBe(3);expect(review.canApply).toBe(true)
      expect(review.current.size).toEqual(readOfflineNoteSize(current.payload))
      expect(review.current.title).toBe(readOfflineNoteTitle(current.payload))
      expect(review.proposed.size).toEqual(move)
      expect(review.proposed.title).toBe(title);expect(review.proposed.body).toBe(body)
      await expect(resolveOfflineMixedConflict(scope,review,"apply-draft",()=>false)).rejects.toThrow()
      await expect(reviewOfflineTextConflict(scope,suffix[0])).rejects.toThrow()
      await expect(reviewOfflineGeometryConflict(scope,suffix[0])).rejects.toThrow()
      await expect(resolveOfflineMixedConflict(scope,review,"keep-current",()=>false)).rejects.toThrow()
      vi.mocked(loadJazzCanvas).mockResolvedValueOnce({...snapshot,entities:[{...current,version:4,payload:{...current.payload,version:4}}]})
      await expect(resolveOfflineMixedConflict(scope,review,"keep-current")).rejects.toThrow()
      expect(await queue.list(scope)).toEqual(suffix)
      vi.mocked(loadJazzCanvas).mockResolvedValueOnce({...snapshot,entities:[{...current,version:4,payload:{...current.payload,version:4}}]})
      await expect(resolveOfflineMixedConflict(scope,review,"apply-draft")).rejects.toThrow()
      expect(await queue.list(scope)).toEqual(suffix)
      expect(await resolveOfflineMixedConflict(scope,review,"keep-current")).toBeNull()
      expect(await queue.list(scope)).toEqual([]);expect(server.current()).toEqual(current)
      expect(server.calls).toEqual(rows.map(row=>row.requestId))
    })
  }
  for(const order of ["text-first","size-first"] as const){
    it("Wave94 "+order+" Apply replaces both known-stale operations and only one review wins",async()=>{
      const rows=await savePair(record,order),dispatchRows=[...rows],server=backend(dispatchRows,{conflictFirst:true})
      setOnline(true)
      await replayOfflineMarkdown(scope)
      const exact=await queue.list(scope)
      expect(exact).toEqual([{...rows[0],state:"conflict",mixedStale:true},rows[1]])
      expect(server.calls).toEqual([rows[0].requestId]);expect(server.receipts.size).toBe(0)
      const one=await reviewOfflineMixedConflict(scope,exact),two=await reviewOfflineMixedConflict(scope,exact)
      expect(one.canApply).toBe(true)
      const decisions=await Promise.allSettled([resolveOfflineMixedConflict(scope,one,"apply-draft"),resolveOfflineMixedConflict(scope,two,"apply-draft")])
      expect(decisions.filter(d=>d.status==="fulfilled")).toHaveLength(1)
      expect(decisions.filter(d=>d.status==="rejected")).toHaveLength(1)
      const replacement=await queue.list(scope)
      expect(replacement.map(r=>r.patch)).toEqual(rows.map(r=>r.patch))
      expect(replacement.map(r=>r.expectedVersion)).toEqual([2,3])
      expect(replacement.map(r=>r.reviewedFrom)).toEqual(rows.map(r=>r.requestId))
      expect(replacement.every(r=>r.state==="pending"&&!r.mixedStale&&!rows.some(old=>old.requestId===r.requestId))).toBe(true)
      expect(replacement[0].mixedAfter).toBeUndefined()
      expect(replacement[1].mixedAfter).toBe(replacement[0].requestId)
      expect(replacement[1].mixedSize).toBe(true)
      expect(await queue.isPendingHead(replacement[0])).toBe(true)
      expect(await queue.isPendingHead(replacement[1])).toBe(false)
      dispatchRows.push(...replacement);server.loseOnce(replacement[0].requestId)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
      expect(await queue.list(scope)).toEqual(replacement)
      expect(server.current().version).toBe(3)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(await queue.list(scope)).toEqual([])
      expect(server.calls).toEqual([rows[0].requestId,replacement[0].requestId,...replacement.map(r=>r.requestId)])
      expect(server.current().version).toBe(4);expect(server.receipts.size).toBe(2)
      expect(readOfflineNoteTitle(server.current().payload)).toBe(title)
      expect(readOfflineNoteBody(server.current().payload)).toBe(body)
      expect(readOfflineNoteSize(server.current().payload)).toEqual(move)
    })
    it("Wave94 "+order+" Apply replaces only the uncommitted suffix and retains untouched competing field",async()=>{
      const rows=await savePair(record,order),dispatchRows=[...rows],server=backend(dispatchRows,{conflictSecond:true,competingUntouched:true})
      setOnline(true);await replayOfflineMarkdown(scope)
      const suffix=await queue.list(scope)
      expect(suffix).toEqual([{...rows[1],state:"conflict",mixedStale:true}])
      const review=await reviewOfflineMixedConflict(scope,suffix)
      expect(review.canApply).toBe(true)
      const replacement=await resolveOfflineMixedConflict(scope,review,"apply-draft")
      expect(replacement).toHaveLength(1)
      const fresh=replacement![0]
      expect(fresh.mixedSize).toBe(true)
      expect(fresh).toMatchObject({patch:rows[1].patch,expectedVersion:3,reviewedFrom:rows[1].requestId,mixedAfter:rows[0].requestId})
      expect(fresh.requestId).not.toBe(rows[1].requestId)
      expect(await queue.list(scope)).toEqual(replacement)
      dispatchRows.push(fresh);server.loseOnce(fresh.requestId)
      await replayOfflineMarkdown(scope);expect(await queue.list(scope)).toEqual(replacement)
      await replayOfflineMarkdown(scope);expect(await queue.list(scope)).toEqual([])
      expect(server.calls).toEqual([...rows.map(r=>r.requestId),fresh.requestId,fresh.requestId])
      expect(server.receipts.size).toBe(2);expect(server.current().version).toBe(4)
      expect(readOfflineNoteTitle(server.current().payload)).toBe(title)
      expect(readOfflineNoteBody(server.current().payload)).toBe(order==="text-first"?"Competing body":body)
      expect(readOfflineNoteSize(server.current().payload)).toEqual(order==="text-first"?move:{width:520,height:280})
    })
  }
  it("historical standalone size cannot acquire a successor retroactively",async()=>{
    const row=await saveOfflineSize(record,scope,note.id,move)
    expect(row.boundSize).toBeUndefined();expect(row.subjectId).toBeUndefined()
    await expect(saveOfflineTitle(record,scope,note.id,title,[row])).rejects.toThrow()
    expect(await queue.list(scope)).toEqual([row])
  })
  it("first conflict fences both; exact mixed review keeps current only",async()=>{
    const rows=await savePair(record,"text-first")
    await queue.markConflict(rows[0])
    setOnline(true)
    const exact=[{...rows[0],state:"conflict" as const},rows[1]]
    const review=await reviewOfflineMixedConflict(scope,exact)
    expect(review.entries).toEqual(exact);expect(review.proposed).toEqual({title,body,size:move});expect(review.canApply).toBe(false)
    await expect(resolveOfflineMixedConflict(scope,review,"apply-draft")).rejects.toThrow()
    expect(await queue.list(scope)).toEqual(exact)
    const changed={...rows[1],subjectId:"foreign"}
    await engine.put("jazz_note_outbox",changed)
    await expect(resolveOfflineMixedConflict(scope,review,"keep-current")).rejects.toThrow()
    await engine.put("jazz_note_outbox",rows[1])
    expect(await resolveOfflineMixedConflict(scope,review,"keep-current")).toBeNull()
    expect(await queue.list(scope)).toEqual([])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled();expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
  })
})
for(const order of ["text-first","size-first"] as const)it("Wave94 "+order+" exact mixed pair survives actual IndexedDB reopen",async()=>{
  const name="wave94-size-"+crypto.randomUUID(),one=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(one)
  const record=await prepare(one),rows=await savePair(record,order)
  one.close()
  const two=await IndexedDbEngine.open(name)
  const server=backend(rows,{loseFirst:true})
  try{
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(two))
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
    setOnline(true);await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual(rows);expect(server.current().version).toBe(2)
  }finally{two.close()}
  const three=await IndexedDbEngine.open(name)
  try{
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(three))
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(await listOfflineMarkdown(scope)).toEqual([])
    expect(server.calls).toEqual([rows[0].requestId,...rows.map(row=>row.requestId)])
    expect(server.current().version).toBe(3)
    expect(readOfflineNoteTitle(server.current().payload)).toBe(title)
    expect(readOfflineNoteBody(server.current().payload)).toBe(body)
    expect(readOfflineNoteSize(server.current().payload)).toEqual(move)
  }finally{three.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})

it("Wave94 confirmed-stale replacement survives real IndexedDB restart and exact replay",async()=>{
  const name="wave94-size-apply-"+crypto.randomUUID(),one=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(one)
  const record=await prepare(one),rows=await savePair(record,"text-first"),dispatchRows=[...rows]
  const server=backend(dispatchRows,{conflictSecond:true,competingUntouched:true})
  setOnline(true);await replayOfflineMarkdown(scope)
  const suffix=await listOfflineMarkdown(scope),review=await reviewOfflineMixedConflict(scope,suffix)
  const replacement=(await resolveOfflineMixedConflict(scope,review,"apply-draft"))!
  dispatchRows.push(...replacement);server.loseOnce(replacement[0].requestId)
  one.close()
  const two=await IndexedDbEngine.open(name)
  try{
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(two))
    expect(await listOfflineMarkdown(scope)).toEqual(replacement)
    await replayOfflineMarkdown(scope);expect(await listOfflineMarkdown(scope)).toEqual(replacement)
    expect(server.current().version).toBe(4)
  }finally{two.close()}
  const three=await IndexedDbEngine.open(name)
  try{
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(three))
    expect(await listOfflineMarkdown(scope)).toEqual(replacement)
    await replayOfflineMarkdown(scope);expect(await listOfflineMarkdown(scope)).toEqual([])
    expect(server.calls).toEqual([...rows.map(r=>r.requestId),replacement[0].requestId,replacement[0].requestId])
    expect(server.current().version).toBe(4);expect(server.receipts.size).toBe(2)
    expect(readOfflineNoteBody(server.current().payload)).toBe("Competing body")
    expect(readOfflineNoteSize(server.current().payload)).toEqual(move)
  }finally{three.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})
