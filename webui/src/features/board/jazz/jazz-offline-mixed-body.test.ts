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
import { listOfflineMarkdown,replayOfflineMarkdown,saveOfflineTitle,saveOfflineMarkdown,saveOfflinePosition,saveOfflineSize,readOfflineNotePosition,readOfflineNoteTitle,readOfflineNoteBody } from "./jazz-offline-markdown"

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

const move={x:140,y:160}
const title="Original title",body="Mixed saved body"
type Order="text-first"|"position-first"
async function savePair(record:JazzBoardReplicaRecord,order:Order){
  const first=order==="text-first"?await saveOfflineMarkdown(record,scope,note.id,body,[]):
    await saveOfflinePosition(record,scope,note.id,move,[])
  const second=order==="text-first"?await saveOfflinePosition(record,scope,note.id,move,[first]):
    await saveOfflineMarkdown(record,scope,note.id,body,[first])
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
      ...("position" in patch?{properties:{...current.payload.properties as object,nodePosition:{type:"position",position:patch.position}}}:{})}}
    const saved=structuredClone(current);receipts.set(requestId,saved)
    if(options.conflictSecond&&requestId===rows[0].requestId){
      current={...current,version:current.version+1,updatedBy:"other-writer",payload:{...current.payload,version:current.version+1,
        ...(options.competingUntouched?("position" in rows[1].patch?{label:{...current.payload.label as object,markdown:"Remote title"}}:
          {properties:{...current.payload.properties as object,nodePosition:{type:"position",position:{x:70,y:80}}}}):
          "position" in rows[1].patch?{properties:{...current.payload.properties as object,nodePosition:{type:"position",position:{x:70,y:80}}}}:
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

for(const {label,make} of engineCases)describe("Wave95 body and position "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  for(const order of ["text-first","position-first"] as const){
    it(order+" preserves exact pair and rejects forged, stale or foreign predecessors",async()=>{
      const rows=await savePair(record,order)
      expect(await queue.list(scope)).toEqual(rows)
      expect(rows.map(r=>r.expectedVersion)).toEqual([1,2])
      expect(rows.map(r=>r.subjectId)).toEqual([scope.subjectId,scope.subjectId])
      const text=rows.find(r=>"content_markdown" in r.patch)!
      expect(text.patch).toEqual({content_markdown:body});expect(text.boundBody).toBe(true)
      expect(rows[1].mixedAfter).toBe(rows[0].requestId);expect(rows[0].mixedAfter).toBeUndefined()
      expect(await queue.isPendingHead(rows[0])).toBe(true);expect(await queue.isPendingHead(rows[1])).toBe(false)
      await expect(saveOfflineMarkdown(record,scope,note.id,"Third body",rows)).rejects.toThrow()
      await expect(saveOfflineTitle(record,scope,note.id,"Third title",rows)).rejects.toThrow()
      await expect(saveOfflinePosition(record,scope,note.id,{x:200,y:300},[])).rejects.toThrow()
      await engine.put("jazz_note_outbox",{...text,boundBody:undefined})
      expect(await queue.isPendingHead(rows[0])).toBe(false)
      await engine.put("jazz_note_outbox",text)
      await engine.put("jazz_note_outbox",{...rows[1],subjectId:"foreign"})
      expect(await queue.isPendingHead(rows[0])).toBe(false)
      await engine.put("jazz_note_outbox",rows[1])
      rememberVerifiedOfflineIdentity({...scope,subjectId:"foreign"})
      await expect(saveOfflineMarkdown(record,scope,note.id,"Wrong subject",rows)).rejects.toThrow()
      rememberVerifiedOfflineIdentity(scope)
      expect(await queue.list(scope)).toEqual(rows)
      expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled();expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    })
    it(order+" lost first acknowledgement replays the original request",async()=>{
      const rows=await savePair(record,order),server=backend(rows,{loseFirst:true})
      setOnline(true);expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
      expect(await queue.list(scope)).toEqual(rows);expect(server.current().version).toBe(2)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(server.calls).toEqual([rows[0].requestId,...rows.map(r=>r.requestId)])
      expect(server.receipts.size).toBe(2);expect(server.current().version).toBe(3)
      expect(readOfflineNoteTitle(server.current().payload)).toBe(title)
      expect(readOfflineNoteBody(server.current().payload)).toBe(body)
      expect(readOfflineNotePosition(server.current().payload)).toEqual(move)
      expect(await queue.list(scope)).toEqual([])
    })
    it(order+" known stale suffix replaces only uncommitted field and preserves competing field",async()=>{
      const rows=await savePair(record,order),dispatchRows=[...rows],server=backend(dispatchRows,{conflictSecond:true,competingUntouched:true})
      setOnline(true);await replayOfflineMarkdown(scope)
      const suffix=await queue.list(scope)
      expect(suffix).toEqual([{...rows[1],state:"conflict",mixedStale:true}])
      expect(isMixedConflictSuffix(scope,suffix)).toBe(true)
      const current=server.current(),review=await reviewOfflineMixedConflict(scope,suffix)
      expect(review.canApply).toBe(true);expect(review.proposed.title).toBe(readOfflineNoteTitle(current.payload))
      expect(review.proposed.body).toBe(body)
      await expect(reviewOfflineTextConflict(scope,suffix[0])).rejects.toThrow()
      await expect(reviewOfflineGeometryConflict(scope,suffix[0])).rejects.toThrow()
      const replacement=(await resolveOfflineMixedConflict(scope,review,"apply-draft"))!
      expect(replacement).toHaveLength(1)
      const fresh=replacement[0]
      expect(fresh).toMatchObject({patch:rows[1].patch,expectedVersion:3,reviewedFrom:rows[1].requestId,mixedAfter:rows[0].requestId})
      expect(fresh.boundBody).toBe(rows[1].boundBody)
      expect(fresh.requestId).not.toBe(rows[1].requestId)
      dispatchRows.push(fresh);server.loseOnce(fresh.requestId)
      await replayOfflineMarkdown(scope);expect(await queue.list(scope)).toEqual(replacement)
      await replayOfflineMarkdown(scope);expect(await queue.list(scope)).toEqual([])
      expect(server.calls).toEqual([...rows.map(r=>r.requestId),fresh.requestId,fresh.requestId])
      expect(server.current().version).toBe(4);expect(server.receipts.size).toBe(2)
      expect(readOfflineNoteTitle(server.current().payload)).toBe(order==="text-first"?"Remote title":title)
      expect(readOfflineNoteBody(server.current().payload)).toBe(body)
      expect(readOfflineNotePosition(server.current().payload)).toEqual(order==="text-first"?move:{x:70,y:80})
    })
  }
  it("legacy body cannot be retroactively paired; new body cannot pair with resize",async()=>{
    const row=await saveOfflineMarkdown(record,scope,note.id,body)
    expect(row.boundBody).toBeUndefined();expect(row.subjectId).toBeUndefined()
    expect(await queue.list(scope)).toEqual([row])
    await expect(saveOfflinePosition(record,scope,note.id,move,[row])).rejects.toThrow()
    await engine.delete("jazz_note_outbox",row.id)
    const bound=await saveOfflineMarkdown(record,scope,note.id,body,[])
    await expect(saveOfflineSize(record,scope,note.id,{width:480,height:240},[bound])).rejects.toThrow()
    expect(await queue.list(scope)).toEqual([bound])
  })
  it("uncertain first outcome cannot be explicitly reapplied",async()=>{
    const rows=await savePair(record,"text-first");await queue.markConflict(rows[0]);setOnline(true)
    const exact=await queue.list(scope),review=await reviewOfflineMixedConflict(scope,exact)
    expect(review.canApply).toBe(false);expect(review.proposed).toEqual({title,body,position:move})
    await expect(resolveOfflineMixedConflict(scope,review,"apply-draft")).rejects.toThrow()
    expect(await queue.list(scope)).toEqual(exact)
    expect(await resolveOfflineMixedConflict(scope,review,"keep-current")).toBeNull()
    expect(await queue.list(scope)).toEqual([])
  })
})
for(const order of ["text-first","position-first"] as const)it("Wave95 "+order+" exact mixed pair survives actual IndexedDB reopen",async()=>{
  const name="wave95-body-"+crypto.randomUUID(),one=await IndexedDbEngine.open(name)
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
    expect(readOfflineNotePosition(server.current().payload)).toEqual(move)
  }finally{three.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})
