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
import { JazzNoteOutbox,validFolderGeometryDraft } from "./jazz-note-outbox"
import { reviewOfflineGeometryConflict,resolveOfflineGeometryConflict } from "./jazz-offline-conflicts"
import { listOfflineMarkdown,saveOfflinePosition,saveOfflineSize,replayOfflineMarkdown,eligibleOfflinePosition,eligibleOfflineSize,offlineGeometryParent } from "./jazz-offline-markdown"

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
  payload:{id:"note-a",graphUid:scope.boardId,type:"note",parentId:"folder-a",style:{type:"rectangle"},label:{markdown:"Original title",color:"blue"},content:{markdown:"Original body"},minWidth:80,minHeight:60,properties:{nodePosition:{type:"position",position:{x:40,y:40}},nodeSize:{type:"size",size:{width:320,height:180}}},version:1}}
const folder=(id:string,parentId:string|null=null):JazzCanvasRecord=>({...note,id,payload:{...note.payload,id,parentId,style:{type:"folder"},label:{markdown:id}}})
const rootFolder=folder("outer"),parent=folder("folder-a",rootFolder.id),other=folder("folder-b")
const sibling:JazzCanvasRecord={...note,id:"sibling",payload:{...note.payload,id:"sibling",label:{markdown:"Sibling"}}}
const snapshot:JazzCanvasSnapshot={board_id:scope.boardId,role:"member",entities:[rootFolder,parent,other,note,sibling]}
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
const live=(row:JazzCanvasRecord,role:JazzCanvasSnapshot["role"]="member")=>vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,role,entities:[rootFolder,parent,other,row,sibling]})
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

for(const {label,make} of engineCases)describe("folder-relative standalone geometry ("+label+")",()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  for(const kind of ["position","size"] as const)it("saves "+kind+" with immutable direct parent; exact replay commits once",async()=>{
    expect(eligibleOfflinePosition(note)).toBe(false)
    expect(eligibleOfflinePosition(note,snapshot)).toBe(true)
    expect(eligibleOfflineSize(note,snapshot)).toBe(true)
    expect(offlineGeometryParent(note,snapshot)).toBe(parent.id)
    const saved=kind==="position"?await saveOfflinePosition(record,scope,note.id,move.position,[]):await saveOfflineSize(record,scope,note.id,resize.size,[])
    expect(saved).toMatchObject({...scope,entityId:note.id,geometryParentId:parent.id,expectedVersion:1,state:"pending"})
    expect(saved.patch).toEqual(kind==="position"?move:resize)
    expect(validFolderGeometryDraft(saved)).toBe(true)
    expect(saved.boundPosition).toBeUndefined();expect(saved.boundSize).toBeUndefined()
    expect(await queue.list({...scope,subjectId:"foreign"})).toEqual([])
    await expect(saveOfflinePosition(record,scope,note.id,{x:999,y:999},[saved])).rejects.toThrow()
    expect(await queue.list(scope)).toEqual([saved])
    expect(await queue.isPendingHead({...saved,geometryParentId:other.id})).toBe(false)
    setOnline(true)
    vi.mocked(formatJazzCanvasEntity).mockRejectedValueOnce(Error("lost acknowledgement"))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(await queue.list(scope)).toEqual([saved])
    // After commit, a later reparent may have advanced the row. Retry exact
    // old request; receipt-first server may return original success, never rebase.
    live({...canonical(3),payload:{...canonical(3).payload,parentId:other.id}})
    vi.mocked(formatJazzCanvasEntity).mockResolvedValueOnce(receipt(saved,true))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(vi.mocked(formatJazzCanvasEntity).mock.calls).toEqual(Array(2).fill([scope.boardId,input(saved),scope.accountId]))
    expect(await queue.list(scope)).toEqual([])
    expect((await new JazzOfflineReplica(engine).read(scope))?.snapshot).toEqual(snapshot)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
  })
  it("missing, ambiguous, foreign or cyclic parent, pinned/grouped/Sheet child and stale display deny save",async()=>{
    const wrong={...note,payload:{...note.payload,parentId:other.id}}
    const badSnapshots=[
      {...snapshot,entities:snapshot.entities.filter(r=>r.id!==parent.id)},
      {...snapshot,entities:[...snapshot.entities,parent]},
      {...snapshot,entities:snapshot.entities.map(r=>r.id===parent.id?{...r,boardId:"foreign"}:r)},
      {...snapshot,entities:snapshot.entities.map(r=>r.id===rootFolder.id?{...r,payload:{...r.payload,parentId:parent.id}}:r)},
      {...snapshot,entities:snapshot.entities.map(r=>r.id===parent.id?{...r,payload:{...r.payload,style:{type:"sheet"}}}:r)},
      {...snapshot,entities:[...snapshot.entities,note]}
    ]
    for(const bad of badSnapshots){expect(eligibleOfflinePosition(note,bad)).toBe(false);expect(eligibleOfflineSize(note,bad)).toBe(false)}
    for(const payload of [{...note.payload,sheetParentId:"sheet"},{...note.payload,style:{type:"rectangle",groupIds:["group"]}},{...note.payload,properties:{...note.payload.properties as object,pinned:{boolean:true}}}]){
      const ineligible={...note,payload}
      const displayed={...snapshot,entities:snapshot.entities.map(r=>r.id===note.id?ineligible:r)}
      expect(eligibleOfflinePosition(ineligible,displayed)).toBe(false)
      expect(eligibleOfflineSize(ineligible,displayed)).toBe(false)
    }
    for(const bad of [...badSnapshots,{...snapshot,entities:snapshot.entities.map(r=>r.id===note.id?wrong:r)}]){
      await expect(saveOfflinePosition({...record,snapshot:bad},scope,note.id,move.position)).rejects.toThrow()
      await expect(saveOfflineSize({...record,snapshot:bad},scope,note.id,resize.size)).rejects.toThrow()
    }
    expect(await queue.list(scope)).toEqual([])
  })
  it("same version but different live parent blocks dispatch and cannot apply in new folder",async()=>{
    const saved=await saveOfflinePosition(record,scope,note.id,move.position)
    setOnline(true)
    live({...note,payload:{...note.payload,parentId:other.id}})
    await replayOfflineMarkdown(scope)
    expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    const old=(await queue.list(scope))[0]
    expect(old).toEqual({...saved,state:"conflict",geometryStale:true});expect(old.geometryStale).toBe(true)
    const review=await reviewOfflineGeometryConflict(scope,old)
    expect(review.current.parentId).toBe(other.id);expect(review.canApply).toBe(false)
    await expect(resolveOfflineGeometryConflict(scope,review,"apply-draft")).rejects.toThrow()
    expect(await queue.list(scope)).toEqual([old])
  })
  for(const kind of ["position","size"] as const)it("same-parent confirmed 409 permits only "+kind+" replacement; competing reparent invalidates review",async()=>{
    const saved=kind==="position"?await saveOfflinePosition(record,scope,note.id,move.position):await saveOfflineSize(record,scope,note.id,resize.size)
    const siblingDraft=await saveOfflinePosition(record,scope,sibling.id,{x:66,y:77})
    // Isolate sibling as an existing conflict; resolution must not touch it.
    await queue.markConflict(siblingDraft)
    setOnline(true);live(canonical(2))
    vi.mocked(formatJazzCanvasEntity).mockRejectedValueOnce(new JazzCanvasApiError(409,"format"))
    await replayOfflineMarkdown(scope)
    const old=(await queue.list(scope)).find(r=>r.entityId===note.id)!
    expect(old).toEqual({...saved,state:"conflict",geometryStale:true})
    const review=await reviewOfflineGeometryConflict(scope,old)
    expect(review.current.parentId).toBe(parent.id);expect(review.canApply).toBe(true)
    live({...canonical(3),payload:{...canonical(3).payload,parentId:other.id}})
    await expect(resolveOfflineGeometryConflict(scope,review,"apply-draft")).rejects.toThrow()
    const changed=await reviewOfflineGeometryConflict(scope,old)
    expect(changed.current.parentId).toBe(other.id);expect(changed.canApply).toBe(false)
    await expect(resolveOfflineGeometryConflict(scope,changed,"apply-draft")).rejects.toThrow()
    expect((await queue.list(scope)).find(r=>r.entityId===note.id)).toEqual(old)
    // Keep current removes only the reviewed child and makes no write.
    expect(await resolveOfflineGeometryConflict(scope,changed,"keep-current")).toBeNull()
    expect(await queue.list(scope)).toEqual([{...siblingDraft,state:"conflict"}])
    expect(formatJazzCanvasEntity).toHaveBeenCalledExactlyOnceWith(scope.boardId,input(saved),scope.accountId)
  })
  it("known stale same-parent Apply preserves parent and exact geometry in new request",async()=>{
    const saved=await saveOfflineSize(record,scope,note.id,resize.size)
    await queue.markConflict(saved,true);setOnline(true);live(canonical(2))
    const old=(await queue.list(scope))[0],review=await reviewOfflineGeometryConflict(scope,old)
    expect(review.canApply).toBe(true)
    const next=(await resolveOfflineGeometryConflict(scope,review,"apply-draft"))!
    expect(next).toMatchObject({geometryParentId:parent.id,reviewedFrom:saved.requestId,expectedVersion:2,patch:resize})
    expect(next.geometryStale).toBeUndefined();expect(next.requestId).not.toBe(saved.requestId)
    vi.mocked(formatJazzCanvasEntity).mockResolvedValueOnce(receipt(next))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(await queue.list(scope)).toEqual([])
    expect(formatJazzCanvasEntity).toHaveBeenCalledExactlyOnceWith(scope.boardId,input(next),scope.accountId)
  })
  it("uncertain access outcome disables Apply; explicit discard and legacy root draft remain valid",async()=>{
    const saved=await saveOfflinePosition(record,scope,note.id,move.position)
    await queue.markConflict(saved);setOnline(true);live(canonical(2))
    const old=(await queue.list(scope))[0],review=await reviewOfflineGeometryConflict(scope,old)
    expect(old.geometryStale).toBeUndefined();expect(review.canApply).toBe(false)
    await expect(resolveOfflineGeometryConflict(scope,review,"apply-draft")).rejects.toThrow()
    expect(await resolveOfflineGeometryConflict(scope,review,"keep-current")).toBeNull()
    expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    const root=await queue.enqueue({...scope,entityId:"legacy-root",baseVersion:1,requestId:"old-root",patch:move,requireEmpty:true})
    expect(root.geometryParentId).toBeUndefined();expect(root.subjectId).toBeUndefined()
    expect(await queue.isPendingHead(root)).toBe(true)
  })
})
it("folder geometry journal survives real IndexedDB close/reopen before and after lost acknowledgement",async()=>{
  const name="wave101-folder-"+crypto.randomUUID(),first=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(first)
  let second:IndexedDbEngine|undefined,third:IndexedDbEngine|undefined
  try{
    const record=await prepare(first),saved=await saveOfflinePosition(record,scope,note.id,move.position)
    first.close()
    second=await IndexedDbEngine.open(name)
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(second))
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
    setOnline(true);vi.mocked(formatJazzCanvasEntity).mockRejectedValueOnce(Error("ack lost"))
    await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual([saved])
    second.close();second=undefined
    third=await IndexedDbEngine.open(name);vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(third))
    expect(await listOfflineMarkdown(scope)).toEqual([saved]);live(canonical(2))
    vi.mocked(formatJazzCanvasEntity).mockResolvedValueOnce(receipt(saved,true))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(await listOfflineMarkdown(scope)).toEqual([])
    expect(vi.mocked(formatJazzCanvasEntity).mock.calls).toEqual(Array(2).fill([scope.boardId,input(saved),scope.accountId]))
  }finally{first.close();second?.close();third?.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})
