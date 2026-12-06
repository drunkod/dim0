import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import { createHash } from "node:crypto"
import { engineCases } from "@/test/engines"
import { createLocalStores,getLocalStores } from "@/features/local-stores"
import type { StorageEngine } from "../persist/local/engine"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import type { JazzBoardReplicaRecord,JazzNoteOutboxRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { JazzCanvasApiError,loadJazzCanvas,patchJazzCanvasMarkdown,formatJazzCanvasEntity,type JazzCanvasRecord,type JazzCanvasSnapshot,type JazzCanvasPatchReceipt } from "./jazz-canvas-api"
import { rememberVerifiedOfflineIdentity,forgetOfflineIdentity } from "./jazz-offline-identity"
import { JazzOfflineReplica, offlineReplicaAccessLostEvent } from "./jazz-offline-replica"
import { JazzNoteOutbox,validFolderGeometryDraft,validBoundBodyDraft } from "./jazz-note-outbox"
import { reviewOfflineGeometryConflict,resolveOfflineGeometryConflict,reviewOfflineMixedConflict,resolveOfflineMixedConflict,reviewOfflineTextConflict,resolveOfflineTextConflict } from "./jazz-offline-conflicts"
import { listOfflineMarkdown,saveOfflineTitle,saveOfflineTitleBody,saveOfflinePosition,saveOfflineSize,saveOfflineMarkdown,replayOfflineMarkdown,eligibleOfflinePosition,eligibleOfflineSize,offlineGeometryParent } from "./jazz-offline-markdown"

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
    await expect(kind==="position"?saveOfflinePosition(record,scope,note.id,{x:999,y:999},[saved]):saveOfflineSize(record,scope,note.id,{width:999,height:999},[saved])).rejects.toThrow()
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

type GeometryOrder="position-first"|"size-first"
const savePair=async(record:JazzBoardReplicaRecord,order:GeometryOrder)=>{
  const first=order==="position-first"?await saveOfflinePosition(record,scope,note.id,move.position,[]):await saveOfflineSize(record,scope,note.id,resize.size,[])
  const second=order==="position-first"?await saveOfflineSize(record,scope,note.id,resize.size,[first]):await saveOfflinePosition(record,scope,note.id,move.position,[first])
  return [first,second]
}
function folderBackend(rows:JazzNoteOutboxRecord[]){
  let current=structuredClone(note),lost:string|undefined,afterFirst:(()=>void)|undefined
  const receipts=new Map<string,ReturnType<typeof receipt>>(),calls:string[]=[]
  const update=()=>live(current)
  update()
  const compete=(parentId:string)=>{
    current={...current,version:current.version+1,updatedBy:"competing-editor",payload:{...current.payload,version:current.version+1,parentId,label:{markdown:"Peer title"}}}
    update()
  }
  vi.mocked(formatJazzCanvasEntity).mockImplementation(async(boardId,command,account)=>{
    expect([boardId,account]).toEqual([scope.boardId,scope.accountId])
    const row=rows.find(r=>r.requestId===command.request_id)!
    expect(row).toBeDefined();expect(command).toEqual(input(row));calls.push(row.requestId)
    const previous=receipts.get(row.requestId)
    if(previous)return {...previous,replayed:true}
    if(row.expectedVersion!==current.version)throw new JazzCanvasApiError(409,"folder geometry stale")
    current={...current,version:current.version+1,updatedBy:scope.accountId,payload:{...current.payload,version:current.version+1,
      properties:{...current.payload.properties as object,...("position" in row.patch?{nodePosition:{type:"position",position:row.patch.position}}:{}),
        ...("size" in row.patch?{nodeSize:{type:"size",size:row.patch.size}}:{})}}}
    const result=receipt(row);receipts.set(row.requestId,result);update()
    if(row.requestId===rows[0].requestId)afterFirst?.()
    if(lost===row.requestId){lost=undefined;throw Error("ack lost after real fixture commit")}
    return result
  })
  return {current:()=>structuredClone(current),calls,receipts,lose:(id:string)=>{lost=id},afterFirst:(fn:()=>void)=>{afterFirst=fn},compete}
}
for(const {label,make} of engineCases)describe("Wave102 same-parent move/resize pair "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  for(const order of ["position-first","size-first"] as const){
    it(order+" preserves exact predecessor, denies stale append, replays a lost first receipt once",async()=>{
      const rows=await savePair(record,order),[first,second]=rows
      expect(rows.map(r=>r.expectedVersion)).toEqual([1,2])
      expect(new Set(rows.map(r=>r.requestId)).size).toBe(2)
      expect(rows.every(r=>r.geometryParentId===parent.id&&validFolderGeometryDraft(r))).toBe(true)
      expect(first.mixedAfter).toBeUndefined();expect(second.mixedAfter).toBe(first.requestId);expect(second.mixedSize).toBe(true)
      expect(await queue.isPendingHead(first)).toBe(true);expect(await queue.isPendingHead(second)).toBe(false)
      await expect(saveOfflinePosition(record,scope,note.id,{x:999,y:999},[first])).rejects.toThrow()
      await expect(saveOfflineSize(record,scope,note.id,{width:999,height:999},rows)).rejects.toThrow()
      expect(await queue.list(scope)).toEqual(rows)
      const backend=folderBackend(rows);backend.lose(first.requestId);setOnline(true)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
      expect(await queue.list(scope)).toEqual(rows);expect(backend.current().version).toBe(2)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(backend.calls).toEqual([first.requestId,first.requestId,second.requestId])
      expect(backend.receipts.size).toBe(2)
      expect(backend.current()).toMatchObject({version:3,payload:{parentId:parent.id,properties:{nodePosition:{position:move.position},nodeSize:{size:resize.size}}}})
      expect(await queue.list(scope)).toEqual([]);expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    })
    it(order+" competing reparent after first commit denies Apply and clears only reviewed suffix",async()=>{
      const rows=await savePair(record,order),[first,second]=rows
      const unrelated=await saveOfflinePosition(record,scope,sibling.id,{x:66,y:77})
      await queue.markConflict(unrelated)
      const backend=folderBackend(rows);backend.afterFirst(()=>backend.compete(other.id));setOnline(true)
      await replayOfflineMarkdown(scope)
      const pending=(await queue.list(scope)).filter(r=>r.entityId===note.id)
      expect(pending).toEqual([{...second,state:"conflict",mixedStale:true,geometryStale:true}])
      const review=await reviewOfflineMixedConflict(scope,pending)
      expect(review.entries).toEqual(pending);expect(review.current.parentId).toBe(other.id);expect(review.canApply).toBe(false)
      expect(review.current.position!==undefined).toBe("position" in second.patch)
      expect(review.current.size!==undefined).toBe("size" in second.patch)
      await expect(resolveOfflineMixedConflict(scope,review,"apply-draft")).rejects.toThrow()
      expect((await queue.list(scope)).filter(r=>r.entityId===note.id)).toEqual(pending)
      const canonical=backend.current()
      expect(await resolveOfflineMixedConflict(scope,review,"keep-current")).toBeNull()
      expect(await queue.list(scope)).toEqual([{...unrelated,state:"conflict"}])
      expect(backend.current()).toEqual(canonical)
      expect(canonical.version).toBe(3);expect(canonical.payload.parentId).toBe(other.id)
      expect(backend.calls).toEqual([first.requestId,second.requestId]);expect(backend.receipts.size).toBe(1)
      const geometry=canonical.payload.properties as typeof note.payload.properties
      expect(geometry).toMatchObject(order==="position-first"?{nodePosition:{position:move.position},nodeSize:{size:{width:320,height:180}}}:{nodePosition:{position:{x:40,y:40}},nodeSize:{size:resize.size}})
    })
    it(order+" same-parent confirmed stale pair can replace both once, with exact parent and fresh link",async()=>{
      const rows=await savePair(record,order)
      const backend=folderBackend(rows);backend.compete(parent.id);setOnline(true)
      await replayOfflineMarkdown(scope)
      const pending=await queue.list(scope)
      expect(pending).toEqual([{...rows[0],state:"conflict",geometryStale:true,mixedStale:true},rows[1]])
      const review=await reviewOfflineMixedConflict(scope,pending)
      expect(review.canApply).toBe(true)
      const replacements=(await resolveOfflineMixedConflict(scope,review,"apply-draft"))!
      expect(replacements.map(r=>r.expectedVersion)).toEqual([2,3])
      expect(replacements.map(r=>r.reviewedFrom)).toEqual(rows.map(r=>r.requestId))
      expect(replacements.map(r=>r.patch)).toEqual(rows.map(r=>r.patch))
      expect(replacements.every(r=>r.geometryParentId===parent.id&&r.geometryStale===undefined&&r.mixedStale===undefined)).toBe(true)
      expect(replacements[1].mixedAfter).toBe(replacements[0].requestId)
      expect(await queue.list(scope)).toEqual(replacements)
      await expect(resolveOfflineMixedConflict(scope,review,"keep-current")).rejects.toThrow()
      rows.push(...replacements)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(backend.current()).toMatchObject({version:4,payload:{parentId:parent.id,label:{markdown:"Peer title"},properties:{nodePosition:{position:move.position},nodeSize:{size:resize.size}}}})
      expect(backend.receipts.size).toBe(2);expect(await queue.list(scope)).toEqual([])
    })
  }
  it("parent-bound predecessor cannot be changed by stale editor or forged acknowledgement",async()=>{
    const first=await saveOfflinePosition(record,scope,note.id,move.position)
    for(const forged of [{...first,geometryParentId:other.id},{...first,subjectId:"foreign"},{...first,patch:{position:{x:17,y:19}}}]){
      await expect(saveOfflineSize(record,scope,note.id,resize.size,[forged])).rejects.toThrow()
      expect(await queue.list(scope)).toEqual([first])
    }
    const second=await saveOfflineSize(record,scope,note.id,resize.size,[first])
    await expect(queue.acknowledge({...first,geometryParentId:other.id},{...receipt(first).entities[0],receiptId:receipt(first).receiptId,replayed:false})).rejects.toThrow()
    expect(await queue.list(scope)).toEqual([first,second])
    await engine.put("jazz_note_outbox",{...second,geometryParentId:other.id})
    expect(await queue.isPendingHead(first)).toBe(false)
    expect(await queue.isPendingHead(second)).toBe(false)
  })
})
for(const order of ["position-first","size-first"] as const)it("Wave102 "+order+" actual IndexedDB reopen before and after prefix acknowledgement",async()=>{
  const name="wave102-pair-"+crypto.randomUUID(),firstDb=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(firstDb)
  let secondDb:IndexedDbEngine|undefined,thirdDb:IndexedDbEngine|undefined
  try{
    const rows=await savePair(await prepare(firstDb),order),[first,second]=rows
    const backend=folderBackend(rows)
    firstDb.close();secondDb=await IndexedDbEngine.open(name)
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(secondDb))
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
    backend.lose(second.requestId);setOnline(true)
    await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual([second])
    expect(backend.current().version).toBe(3)
    secondDb.close();secondDb=undefined
    thirdDb=await IndexedDbEngine.open(name);vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(thirdDb))
    expect(await listOfflineMarkdown(scope)).toEqual([second])
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(backend.calls).toEqual([first.requestId,second.requestId,second.requestId])
    expect(backend.receipts.size).toBe(2);expect(backend.current().version).toBe(3)
    expect(await listOfflineMarkdown(scope)).toEqual([])
  }finally{firstDb.close();secondDb?.close();thirdDb?.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})

type BodyMoveOrder="body-first"|"move-first"
const folderBody="Wave103 saved folder body"
const bodyPatch={content_markdown:folderBody}
const saveBodyMove=async(record:JazzBoardReplicaRecord,order:BodyMoveOrder)=>{
  const first=order==="body-first"?await saveOfflineMarkdown(record,scope,note.id,folderBody,[]):await saveOfflinePosition(record,scope,note.id,move.position,[])
  const second=order==="body-first"?await saveOfflinePosition(record,scope,note.id,move.position,[first]):await saveOfflineMarkdown(record,scope,note.id,folderBody,[first])
  return [first,second]
}
// Independent implementation of the existing server patch receipt identity;
// do not derive expected values using the new production validator.
const patchUuid=(...parts:string[])=>{
  const bytes=createHash("sha256").update(parts.join("\0")).digest().subarray(0,16)
  bytes[6]=(bytes[6]&15)|0x50;bytes[8]=(bytes[8]&63)|0x80
  const h=bytes.toString("hex")
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-")
}
const patchIds=(row:JazzNoteOutboxRecord)=>{
  const receiptId=patchUuid("dim0:canvas-patch:receipt:v1",row.boardId,row.accountId,row.requestId)
  return {receiptId,eventId:patchUuid("dim0:canvas-patch:event:v1",receiptId)}
}
function bodyMoveBackend(rows:JazzNoteOutboxRecord[]){
  let current=structuredClone(note),lost:string|undefined,afterFirst:(()=>void)|undefined
  const receipts=new Map<string,JazzCanvasRecord>(),calls:string[]=[],afterCommit=new Map<string,()=>void>()
  const update=()=>live(current)
  update()
  const compete=(parentId:string)=>{
    const version=current.version+1
    current={...current,version,updatedBy:"competing-editor",payload:{...current.payload,version,parentId,label:{...current.payload.label as object,markdown:"Peer title "+version}}}
    update()
  }
  const dispatch=(row:JazzNoteOutboxRecord)=>{
    calls.push(row.requestId)
    const previous=receipts.get(row.requestId)
    if(previous)return {saved:previous,replayed:true}
    if(row.expectedVersion!==current.version)throw new JazzCanvasApiError(409,"folder body/move stale")
    expect(current.payload.parentId).toBe(row.geometryParentId)
    const version=current.version+1
    current={...current,version,updatedBy:scope.accountId,payload:{...current.payload,version,
      ...("label_markdown" in row.patch?{label:{...current.payload.label as object,markdown:row.patch.label_markdown}}:{}),
      ...("content_markdown" in row.patch?{content:{...current.payload.content as object,markdown:row.patch.content_markdown}}:{}),
      ...("position" in row.patch?{properties:{...current.payload.properties as object,nodePosition:{type:"position",position:row.patch.position}}}:{}),
      ...("size" in row.patch?{properties:{...current.payload.properties as object,nodeSize:{type:"size",size:row.patch.size}}}:{})}}
    const saved=structuredClone(current);receipts.set(row.requestId,saved);update()
    if(row.requestId===rows[0].requestId)afterFirst?.()
    afterCommit.get(row.requestId)?.()
    if(lost===row.requestId){lost=undefined;throw Error("ack lost after fixture commit")}
    return {saved,replayed:false}
  }
  vi.mocked(patchJazzCanvasMarkdown).mockImplementation(async(boardId,id,version,requestId,patch,account)=>{
    expect([boardId,account]).toEqual([scope.boardId,scope.accountId])
    const row=rows.find(r=>r.requestId===requestId)!
    expect(row).toBeDefined();expect([id,version,patch]).toEqual([row.entityId,row.expectedVersion,row.patch])
    const result=dispatch(row)
    return {...result.saved,...patchIds(row),previousVersion:row.expectedVersion,replayed:result.replayed}
  })
  vi.mocked(formatJazzCanvasEntity).mockImplementation(async(boardId,command,account)=>{
    expect([boardId,account]).toEqual([scope.boardId,scope.accountId])
    const row=rows.find(r=>r.requestId===command.request_id)!
    expect(row).toBeDefined();expect(command).toEqual(input(row))
    const result=dispatch(row)
    return receipt(row,result.replayed)
  })
  const competeBody=(parentId:string)=>{
    const version=current.version+1
    current={...current,version,updatedBy:"competing-editor",payload:{...current.payload,version,parentId,content:{...current.payload.content as object,markdown:"Peer body "+version}}}
    update()
  }
  return {current:()=>structuredClone(current),calls,receipts,lose:(id:string)=>{lost=id},afterFirst:(fn:()=>void)=>{afterFirst=fn},afterCommit:(id:string,fn:()=>void)=>{afterCommit.set(id,fn)},compete,competeBody}
}
const finalBodyMove=(version:number)=>({version,payload:{version,parentId:parent.id,content:{markdown:folderBody},
  properties:{nodePosition:{position:move.position},nodeSize:{size:{width:320,height:180}}}}})

for(const {label,make} of engineCases)describe("Wave103 folder body/move "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  for(const order of ["body-first","move-first"] as const){
    it(order+" preserves parent and exact first receipt before second dispatch",async()=>{
      const rows=await saveBodyMove(record,order),[first,second]=rows
      expect(rows.map(r=>r.patch)).toEqual(order==="body-first"?[bodyPatch,move]:[move,bodyPatch])
      expect(rows.map(r=>r.expectedVersion)).toEqual([1,2])
      expect(new Set(rows.map(r=>r.requestId)).size).toBe(2)
      expect(rows.every(r=>r.geometryParentId===parent.id&&validFolderGeometryDraft(r))).toBe(true)
      expect(rows.map(r=>r.boundBody)).toEqual(order==="body-first"?[true,undefined]:[undefined,true])
      expect(validBoundBodyDraft(rows.find(r=>"content_markdown" in r.patch)!)).toBe(true)
      expect(first.mixedAfter).toBeUndefined();expect(second.mixedAfter).toBe(first.requestId);expect(second.mixedSize).toBeUndefined()
      expect(await queue.isPendingHead(first)).toBe(true);expect(await queue.isPendingHead(second)).toBe(false)
      expect(await queue.list({...scope,subjectId:"foreign"})).toEqual([])
      await expect(saveOfflineMarkdown(record,scope,note.id,"stale editor",[first])).rejects.toThrow()
      await expect(saveOfflinePosition(record,scope,note.id,{x:999,y:999},rows)).rejects.toThrow()
      await expect(saveOfflineMarkdown(record,scope,note.id,"duplicate body",rows)).rejects.toThrow()
      expect(await queue.list(scope)).toEqual(rows)
      const backend=bodyMoveBackend(rows);backend.lose(first.requestId);setOnline(true)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
      expect(await queue.list(scope)).toEqual(rows);expect(backend.current().version).toBe(2)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(backend.calls).toEqual([first.requestId,first.requestId,second.requestId])
      expect(backend.receipts.size).toBe(2);expect(backend.current()).toMatchObject(finalBodyMove(3))
      expect(await queue.list(scope)).toEqual([])
    })
    it(order+" competing title after prefix: only pending suffix is replaced and exact retry settles once",async()=>{
      const rows=await saveBodyMove(record,order),[first,second]=rows
      const backend=bodyMoveBackend(rows);backend.afterFirst(()=>backend.compete(parent.id));setOnline(true)
      await replayOfflineMarkdown(scope)
      const pending=[{...second,state:"conflict" as const,mixedStale:true as const,geometryStale:true as const}]
      expect(await queue.list(scope)).toEqual(pending)
      const review=await reviewOfflineMixedConflict(scope,pending)
      expect(review.entries).toEqual(pending);expect(review.current.parentId).toBe(parent.id);expect(review.canApply).toBe(true)
      expect(review.current.title).toBe("Peer title 3");expect(review.current.position!==undefined).toBe("position" in second.patch)
      expect(review.current.size).toBeUndefined();expect(review.proposed.body).toBe(folderBody)
      const replacements=(await resolveOfflineMixedConflict(scope,review,"apply-draft"))!
      expect(replacements).toHaveLength(1)
      const replacement=replacements[0]
      expect(replacement).toMatchObject({reviewedFrom:second.requestId,mixedAfter:first.requestId,geometryParentId:parent.id,expectedVersion:3,patch:second.patch})
      expect(replacement.requestId).not.toBe(second.requestId)
      expect(replacement.mixedStale).toBeUndefined();expect(replacement.geometryStale).toBeUndefined()
      await expect(resolveOfflineMixedConflict(scope,review,"keep-current")).rejects.toThrow()
      rows.push(replacement);backend.lose(replacement.requestId)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(false);expect(await queue.list(scope)).toEqual([replacement])
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(backend.calls).toEqual([first.requestId,second.requestId,replacement.requestId,replacement.requestId])
      expect(backend.receipts.size).toBe(2);expect(backend.current()).toMatchObject({...finalBodyMove(4),payload:{...finalBodyMove(4).payload,label:{markdown:"Peer title 3"}}})
      expect(await queue.list(scope)).toEqual([])
    })
    it(order+" competing reparent after prefix prevents Apply even when only body remains",async()=>{
      const rows=await saveBodyMove(record,order),[first,second]=rows
      const siblingDraft=await saveOfflinePosition(record,scope,sibling.id,{x:66,y:77})
      await queue.markConflict(siblingDraft)
      const backend=bodyMoveBackend(rows);backend.afterFirst(()=>backend.compete(other.id));setOnline(true)
      await replayOfflineMarkdown(scope)
      const pending=(await queue.list(scope)).filter(r=>r.entityId===note.id)
      expect(pending).toEqual([{...second,state:"conflict",mixedStale:true,geometryStale:true}])
      const review=await reviewOfflineMixedConflict(scope,pending)
      expect(review.current.parentId).toBe(other.id);expect(review.canApply).toBe(false)
      expect(review.proposed.position!==undefined).toBe("position" in second.patch)
      await expect(resolveOfflineMixedConflict(scope,review,"apply-draft")).rejects.toThrow()
      expect((await queue.list(scope)).filter(r=>r.entityId===note.id)).toEqual(pending)
      const canonical=backend.current()
      expect(await resolveOfflineMixedConflict(scope,review,"keep-current")).toBeNull()
      expect(await queue.list(scope)).toEqual([{...siblingDraft,state:"conflict"}])
      expect(backend.current()).toEqual(canonical)
      expect(canonical).toMatchObject({version:3,payload:{parentId:other.id,
        content:{markdown:order==="body-first"?folderBody:"Original body"},
        properties:{nodePosition:{position:order==="move-first"?move.position:{x:40,y:40}}}}})
      expect(backend.calls).toEqual([first.requestId,second.requestId]);expect(backend.receipts.size).toBe(1)
    })
    it(order+" stale first full-pair review is fenced by concurrent review and canonical reparent",async()=>{
      const rows=await saveBodyMove(record,order)
      const backend=bodyMoveBackend(rows);backend.compete(parent.id);setOnline(true)
      await replayOfflineMarkdown(scope)
      const pending=await queue.list(scope)
      expect(pending).toEqual([{...rows[0],state:"conflict",mixedStale:true,geometryStale:true},rows[1]])
      const review=await reviewOfflineMixedConflict(scope,pending)
      expect(review.canApply).toBe(true)
      const stale=await reviewOfflineMixedConflict(scope,pending)
      backend.compete(other.id)
      await expect(resolveOfflineMixedConflict(scope,review,"apply-draft")).rejects.toThrow()
      await expect(resolveOfflineMixedConflict(scope,stale,"keep-current")).rejects.toThrow()
      expect(await queue.list(scope)).toEqual(pending)
      const changed=await reviewOfflineMixedConflict(scope,pending)
      expect(changed.canApply).toBe(false)
      await resolveOfflineMixedConflict(scope,changed,"keep-current")
      expect(await queue.list(scope)).toEqual([]);expect(backend.calls).toEqual([rows[0].requestId]);expect(backend.receipts.size).toBe(0)
    })
  }
  it("standalone bound body receipt rejects wrong IDs and committed parent; legacy body stays separate",async()=>{
    const first=await saveOfflineMarkdown(record,scope,note.id,folderBody,[])
    const exact:JazzCanvasPatchReceipt={...note,version:2,updatedBy:scope.accountId,payload:{...note.payload,version:2,content:{markdown:folderBody}},
      ...patchIds(first),previousVersion:1,replayed:false}
    for(const bad of [{...exact,receiptId:"different"},{...exact,eventId:"different"},{...exact,payload:{...exact.payload,parentId:other.id}}]){
      await expect(queue.acknowledge(first,bad)).rejects.toThrow()
      expect(await queue.list(scope)).toEqual([first])
    }
    await expect(saveOfflineMarkdown(record,scope,note.id,"another body",[first])).rejects.toThrow()
    await expect(saveOfflinePosition(record,scope,note.id,move.position,[{...first,geometryParentId:other.id}])).rejects.toThrow()
    await queue.acknowledge(first,exact)
    expect(await queue.list(scope)).toEqual([])
    const legacy=await saveOfflineMarkdown(record,scope,note.id,"Legacy folder body")
    expect(legacy.geometryParentId).toBeUndefined();expect(legacy.boundBody).toBeUndefined()
    expect(await queue.isPendingHead(legacy)).toBe(true)
    await expect(saveOfflinePosition(record,scope,note.id,move.position,[legacy])).rejects.toThrow()
  })
  it("standalone bound body known stale review retains original parent and receipt semantics",async()=>{
    const first=await saveOfflineMarkdown(record,scope,note.id,folderBody,[])
    const rows=[first],backend=bodyMoveBackend(rows);backend.compete(parent.id);setOnline(true)
    await replayOfflineMarkdown(scope)
    const old=(await queue.list(scope))[0],review=await reviewOfflineTextConflict(scope,old)
    expect(old).toEqual({...first,state:"conflict",geometryStale:true})
    expect(review.canApply).toBe(true);expect(review.current.parentId).toBe(parent.id)
    const replacement=(await resolveOfflineTextConflict(scope,review,"apply-draft"))!
    expect(replacement).toMatchObject({geometryParentId:parent.id,boundBody:true,reviewedFrom:first.requestId,patch:bodyPatch,expectedVersion:2})
    rows.push(replacement);await replayOfflineMarkdown(scope)
    expect(backend.current()).toMatchObject({version:3,payload:{parentId:parent.id,content:{markdown:folderBody},label:{markdown:"Peer title 2"}}})
    expect(await queue.list(scope)).toEqual([])
  })
})
for(const order of ["body-first","move-first"] as const)it("Wave103 "+order+" actual IndexedDB reopen before and after each lost acknowledgement",async()=>{
  const name="wave103-folder-pair-"+crypto.randomUUID(),firstDb=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(firstDb)
  let db:IndexedDbEngine=firstDb
  const reopen=async()=>{db.close();db=await IndexedDbEngine.open(name);vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(db))}
  try{
    const rows=await saveBodyMove(await prepare(db),order),[first,second]=rows
    const backend=bodyMoveBackend(rows)
    await reopen();expect(await listOfflineMarkdown(scope)).toEqual(rows)
    backend.lose(first.requestId);setOnline(true);await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual(rows);expect(backend.current().version).toBe(2)
    await reopen();expect(await listOfflineMarkdown(scope)).toEqual(rows)
    backend.lose(second.requestId);await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual([second]);expect(backend.current().version).toBe(3)
    await reopen();expect(await listOfflineMarkdown(scope)).toEqual([second])
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(backend.calls).toEqual([first.requestId,first.requestId,second.requestId,second.requestId])
    expect(backend.receipts.size).toBe(2);expect(backend.current()).toMatchObject(finalBodyMove(3))
    expect(await listOfflineMarkdown(scope)).toEqual([])
  }finally{db.close();firstDb.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})

type BodyResizeOrder="body-first"|"resize-first"
const saveBodyResize=async(record:JazzBoardReplicaRecord,order:BodyResizeOrder)=>{
  const first=order==="body-first"?await saveOfflineMarkdown(record,scope,note.id,folderBody,[]):await saveOfflineSize(record,scope,note.id,resize.size,[])
  const second=order==="body-first"?await saveOfflineSize(record,scope,note.id,resize.size,[first]):await saveOfflineMarkdown(record,scope,note.id,folderBody,[first])
  return [first,second]
}
const finalBodyResize=(version:number)=>({version,payload:{version,parentId:parent.id,content:{markdown:folderBody},
  properties:{nodePosition:{position:{x:40,y:40}},nodeSize:{size:resize.size}}}})

for(const {label,make} of engineCases)describe("Wave104 folder body/resize "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  for(const order of ["body-first","resize-first"] as const){
    it(order+" preserves parent and exact first receipt before second dispatch",async()=>{
      const rows=await saveBodyResize(record,order),[first,second]=rows
      expect(rows.map(r=>r.patch)).toEqual(order==="body-first"?[bodyPatch,resize]:[resize,bodyPatch])
      expect(rows.map(r=>r.expectedVersion)).toEqual([1,2])
      expect(new Set(rows.map(r=>r.requestId)).size).toBe(2)
      expect(rows.every(r=>r.geometryParentId===parent.id&&validFolderGeometryDraft(r))).toBe(true)
      expect(rows.map(r=>r.boundBody)).toEqual(order==="body-first"?[true,undefined]:[undefined,true])
      expect(validBoundBodyDraft(rows.find(r=>"content_markdown" in r.patch)!)).toBe(true)
      expect(first.mixedAfter).toBeUndefined();expect(second.mixedAfter).toBe(first.requestId);expect(second.mixedSize).toBe(true)
      expect(await queue.isPendingHead(first)).toBe(true);expect(await queue.isPendingHead(second)).toBe(false)
      expect(await queue.list({...scope,subjectId:"foreign"})).toEqual([])
      await expect(saveOfflineMarkdown(record,scope,note.id,"stale editor",[first])).rejects.toThrow()
      await expect(saveOfflineMarkdown(record,scope,note.id,"duplicate body",rows)).rejects.toThrow()
      await expect(saveOfflineSize(record,scope,note.id,{width:999,height:999},rows)).rejects.toThrow()
      expect(await queue.list(scope)).toEqual(rows)
      const backend=bodyMoveBackend(rows);backend.lose(first.requestId);setOnline(true)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
      expect(await queue.list(scope)).toEqual(rows);expect(backend.current().version).toBe(2)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(backend.calls).toEqual([first.requestId,first.requestId,second.requestId])
      expect(backend.receipts.size).toBe(2);expect(backend.current()).toMatchObject(finalBodyResize(3))
      expect(await queue.list(scope)).toEqual([])
    })
    it(order+" competing title after prefix: only pending suffix is replaced and exact retry settles once",async()=>{
      const rows=await saveBodyResize(record,order),[first,second]=rows
      const backend=bodyMoveBackend(rows);backend.afterFirst(()=>backend.compete(parent.id));setOnline(true)
      await replayOfflineMarkdown(scope)
      const pending=[{...second,state:"conflict" as const,mixedStale:true as const,geometryStale:true as const}]
      expect(await queue.list(scope)).toEqual(pending)
      const review=await reviewOfflineMixedConflict(scope,pending)
      expect(review.entries).toEqual(pending);expect(review.current.parentId).toBe(parent.id);expect(review.canApply).toBe(true)
      expect(review.current.title).toBe("Peer title 3");expect(review.current.size!==undefined).toBe("size" in second.patch)
      expect(review.current.position).toBeUndefined();expect(review.proposed.body).toBe(folderBody)
      const replacements=(await resolveOfflineMixedConflict(scope,review,"apply-draft"))!
      expect(replacements).toHaveLength(1)
      const replacement=replacements[0]
      expect(replacement).toMatchObject({reviewedFrom:second.requestId,mixedAfter:first.requestId,geometryParentId:parent.id,expectedVersion:3,patch:second.patch})
      expect(replacement.requestId).not.toBe(second.requestId)
      expect(replacement.mixedSize).toBe(true);expect(replacement.mixedStale).toBeUndefined();expect(replacement.geometryStale).toBeUndefined()
      await expect(resolveOfflineMixedConflict(scope,review,"keep-current")).rejects.toThrow()
      rows.push(replacement);backend.lose(replacement.requestId)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(false);expect(await queue.list(scope)).toEqual([replacement])
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(backend.calls).toEqual([first.requestId,second.requestId,replacement.requestId,replacement.requestId])
      expect(backend.receipts.size).toBe(2);expect(backend.current()).toMatchObject({...finalBodyResize(4),payload:{...finalBodyResize(4).payload,label:{markdown:"Peer title 3"}}})
      expect(await queue.list(scope)).toEqual([])
    })
    it(order+" competing reparent after prefix prevents Apply even when only body remains",async()=>{
      const rows=await saveBodyResize(record,order),[first,second]=rows
      const siblingDraft=await saveOfflinePosition(record,scope,sibling.id,{x:66,y:77})
      await queue.markConflict(siblingDraft)
      const backend=bodyMoveBackend(rows);backend.afterFirst(()=>backend.compete(other.id));setOnline(true)
      await replayOfflineMarkdown(scope)
      const pending=(await queue.list(scope)).filter(r=>r.entityId===note.id)
      expect(pending).toEqual([{...second,state:"conflict",mixedStale:true,geometryStale:true}])
      const review=await reviewOfflineMixedConflict(scope,pending)
      expect(review.current.parentId).toBe(other.id);expect(review.canApply).toBe(false)
      expect(review.proposed.size!==undefined).toBe("size" in second.patch)
      expect(review.proposed.position).toBeUndefined()
      await expect(resolveOfflineMixedConflict(scope,review,"apply-draft")).rejects.toThrow()
      expect((await queue.list(scope)).filter(r=>r.entityId===note.id)).toEqual(pending)
      const canonical=backend.current()
      expect(await resolveOfflineMixedConflict(scope,review,"keep-current")).toBeNull()
      expect(await queue.list(scope)).toEqual([{...siblingDraft,state:"conflict"}])
      expect(backend.current()).toEqual(canonical)
      expect(canonical).toMatchObject({version:3,payload:{parentId:other.id,
        content:{markdown:order==="body-first"?folderBody:"Original body"},
        properties:{nodePosition:{position:{x:40,y:40}},nodeSize:{size:order==="resize-first"?resize.size:{width:320,height:180}}}}})
      expect(backend.calls).toEqual([first.requestId,second.requestId]);expect(backend.receipts.size).toBe(1)
    })
    it(order+" stale first full-pair review is fenced by concurrent review and canonical reparent",async()=>{
      const rows=await saveBodyResize(record,order)
      const backend=bodyMoveBackend(rows);backend.compete(parent.id);setOnline(true)
      await replayOfflineMarkdown(scope)
      const pending=await queue.list(scope)
      expect(pending).toEqual([{...rows[0],state:"conflict",mixedStale:true,geometryStale:true},rows[1]])
      const review=await reviewOfflineMixedConflict(scope,pending)
      expect(review.canApply).toBe(true)
      const stale=await reviewOfflineMixedConflict(scope,pending)
      backend.compete(other.id)
      await expect(resolveOfflineMixedConflict(scope,review,"apply-draft")).rejects.toThrow()
      await expect(resolveOfflineMixedConflict(scope,stale,"keep-current")).rejects.toThrow()
      expect(await queue.list(scope)).toEqual(pending)
      const changed=await reviewOfflineMixedConflict(scope,pending)
      expect(changed.canApply).toBe(false)
      await resolveOfflineMixedConflict(scope,changed,"keep-current")
      expect(await queue.list(scope)).toEqual([]);expect(backend.calls).toEqual([rows[0].requestId]);expect(backend.receipts.size).toBe(0)
    })
  }
})
for(const order of ["body-first","resize-first"] as const)it("Wave104 "+order+" actual IndexedDB reopen before and after each lost acknowledgement",async()=>{
  const name="wave103-folder-pair-"+crypto.randomUUID(),firstDb=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(firstDb)
  let db:IndexedDbEngine=firstDb
  const reopen=async()=>{db.close();db=await IndexedDbEngine.open(name);vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(db))}
  try{
    const rows=await saveBodyResize(await prepare(db),order),[first,second]=rows
    const backend=bodyMoveBackend(rows)
    await reopen();expect(await listOfflineMarkdown(scope)).toEqual(rows)
    backend.lose(first.requestId);setOnline(true);await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual(rows);expect(backend.current().version).toBe(2)
    await reopen();expect(await listOfflineMarkdown(scope)).toEqual(rows)
    backend.lose(second.requestId);await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual([second]);expect(backend.current().version).toBe(3)
    await reopen();expect(await listOfflineMarkdown(scope)).toEqual([second])
    expect(validFolderGeometryDraft(second)).toBe(true);expect(await new JazzNoteOutbox(db).isPendingHead(second)).toBe(true)
    if(order==="resize-first"){expect(second.boundBody).toBe(true);expect(second.mixedSize).toBe(true);expect(validBoundBodyDraft(second)).toBe(true)}
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(backend.calls).toEqual([first.requestId,first.requestId,second.requestId,second.requestId])
    expect(backend.receipts.size).toBe(2);expect(backend.current()).toMatchObject(finalBodyResize(3))
    expect(await listOfflineMarkdown(scope)).toEqual([])
  }finally{db.close();firstDb.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})

type FolderTripleKind="body"|"position"|"size"
const tripleOrders:FolderTripleKind[][]=[
  ["body","position","size"],["body","size","position"],["position","body","size"],
  ["position","size","body"],["size","body","position"],["size","position","body"]
]
const triplePatch={body:bodyPatch,position:move,size:resize}
const saveTriple=async(record:JazzBoardReplicaRecord,order:FolderTripleKind[])=>{
  const rows:JazzNoteOutboxRecord[]=[]
  for(const kind of order){
    rows.push(await (kind==="body"?saveOfflineMarkdown(record,scope,note.id,folderBody,rows):
      kind==="position"?saveOfflinePosition(record,scope,note.id,move.position,rows):saveOfflineSize(record,scope,note.id,resize.size,rows)))
  }
  return rows
}
const finalFolderTriple=(version:number)=>({version,payload:{version,parentId:parent.id,content:{markdown:folderBody},
  properties:{nodePosition:{position:move.position},nodeSize:{size:resize.size}}}})
for(const {label,make} of engineCases)describe("Wave105 folder triple "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  for(const order of tripleOrders){
    const name=order.join("/")
    it(name+" exact original three operations and all acknowledgement boundaries",async()=>{
      const rows=await saveTriple(record,order),[first,second,third]=rows
      expect(rows.map(r=>r.patch)).toEqual(order.map(kind=>triplePatch[kind]))
      expect(rows.map(r=>r.expectedVersion)).toEqual([1,2,3])
      expect(rows.map(r=>r.mixedAfter)).toEqual([undefined,first.requestId,second.requestId])
      expect(rows.map(r=>r.mixedThird)).toEqual([undefined,undefined,true])
      expect(rows.map(r=>r.mixedSize)).toEqual([undefined,order.slice(0,2).includes("size")?true:undefined,true])
      expect(new Set(rows.map(r=>r.requestId)).size).toBe(3)
      expect(rows.every(r=>r.geometryParentId===parent.id&&validFolderGeometryDraft(r))).toBe(true)
      expect(await queue.isPendingHead(first)).toBe(true)
      expect(await queue.isPendingHead(second)).toBe(false)
      expect(await queue.isPendingHead(third)).toBe(false)
      await expect(saveOfflineMarkdown(record,scope,note.id,"stale editor",[first])).rejects.toThrow()
      await expect(saveOfflineMarkdown(record,scope,note.id,"fourth",rows)).rejects.toThrow()
      await expect(saveOfflinePosition(record,scope,note.id,{x:999,y:999},rows)).rejects.toThrow()
      await expect(saveOfflineSize(record,scope,note.id,{width:999,height:999},rows)).rejects.toThrow()
      for(const forged of [{...third,geometryParentId:other.id},{...third,subjectId:"foreign"},
        {...third,mixedAfter:first.requestId},{...third,mixedThird:undefined},{...third,mixedSize:undefined},
        {...third,patch:first.patch,boundBody:first.boundBody}]){
        await engine.put("jazz_note_outbox",forged)
        expect(await queue.isPendingHead(first)).toBe(false)
        await engine.put("jazz_note_outbox",third)
      }
      expect(await queue.list(scope)).toEqual(rows)
      const backend=bodyMoveBackend(rows);setOnline(true)
      for(const [i,row] of rows.entries()){
        backend.lose(row.requestId)
        // synced means at least one entry acknowledged in this pass.
        expect((await replayOfflineMarkdown(scope)).synced).toBe(i>0)
        expect(await queue.list(scope)).toEqual(rows.slice(i))
        expect(backend.current().version).toBe(i+2)
        expect(await queue.isPendingHead(row)).toBe(true)
      }
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(backend.calls).toEqual(rows.flatMap(r=>[r.requestId,r.requestId]))
      expect(backend.receipts.size).toBe(3);expect(backend.current()).toMatchObject(finalFolderTriple(4))
      expect(await queue.list(scope)).toEqual([])
    })
    for(const prefix of [0,1,2])it(name+" conflict after "+prefix+" commits replaces only outstanding operations, one review wins",async()=>{
      const rows=await saveTriple(record,order)
      const backend=bodyMoveBackend(rows)
      if(prefix===0)backend.compete(parent.id)
      else backend.afterCommit(rows[prefix-1].requestId,()=>backend.compete(parent.id))
      setOnline(true);await replayOfflineMarkdown(scope)
      const pending=[{...rows[prefix],state:"conflict" as const,mixedStale:true as const,geometryStale:true as const},...rows.slice(prefix+1)]
      expect(await queue.list(scope)).toEqual(pending)
      const review=await reviewOfflineMixedConflict(scope,pending)
      const stale=await reviewOfflineMixedConflict(scope,pending)
      expect(review.canApply).toBe(true);expect(review.current.parentId).toBe(parent.id)
      expect(review.current.position!==undefined).toBe(order.slice(prefix).includes("position"))
      expect(review.current.size!==undefined).toBe(order.slice(prefix).includes("size"))
      expect(review.proposed.body).toBe(folderBody)
      const results=await Promise.allSettled([resolveOfflineMixedConflict(scope,review,"apply-draft"),resolveOfflineMixedConflict(scope,stale,"apply-draft")])
      expect(results.filter(result=>result.status==="fulfilled")).toHaveLength(1)
      const accepted=results.find(result=>result.status==="fulfilled")
      if(!accepted||accepted.status!=="fulfilled"||!accepted.value)throw Error("missing replacements")
      const replacements=accepted.value
      expect(replacements.map(r=>r.expectedVersion)).toEqual(pending.map((_,i)=>prefix+2+i))
      expect(replacements.map(r=>r.patch)).toEqual(pending.map(r=>r.patch))
      expect(replacements.map(r=>r.reviewedFrom)).toEqual(pending.map(r=>r.requestId))
      expect(replacements.map(r=>r.mixedThird)).toEqual(pending.map(r=>r.mixedThird))
      expect(replacements.map(r=>r.mixedSize)).toEqual(pending.map(r=>r.mixedSize))
      expect(replacements[0].mixedAfter).toBe(pending[0].mixedAfter)
      expect(replacements.slice(1).map(r=>r.mixedAfter)).toEqual(replacements.slice(0,-1).map(r=>r.requestId))
      expect(replacements.every(r=>r.geometryParentId===parent.id&&!r.geometryStale&&!r.mixedStale&&validFolderGeometryDraft(r))).toBe(true)
      expect(new Set([...rows,...replacements].map(r=>r.requestId)).size).toBe(rows.length+replacements.length)
      await expect(resolveOfflineMixedConflict(scope,stale,"keep-current")).rejects.toThrow()
      rows.push(...replacements)
      backend.lose(replacements.at(-1)!.requestId)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(replacements.length>1)
      expect(await queue.list(scope)).toEqual([replacements.at(-1)])
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(backend.current()).toMatchObject({...finalFolderTriple(5),payload:{...finalFolderTriple(5).payload,label:{markdown:"Peer title "+(prefix+2)}}})
      expect(backend.receipts.size).toBe(3)
      expect(backend.calls).toEqual([...rows.slice(0,prefix+1).map(r=>r.requestId),...replacements.map(r=>r.requestId),replacements.at(-1)!.requestId])
      expect(await queue.list(scope)).toEqual([])
    })
    for(const prefix of [1,2])it(name+" reparent after "+prefix+" commits fences every remaining operation",async()=>{
      const rows=await saveTriple(record,order)
      const unrelated=await saveOfflinePosition(record,scope,sibling.id,{x:66,y:77})
      await queue.markConflict(unrelated)
      const backend=bodyMoveBackend(rows)
      backend.afterCommit(rows[prefix-1].requestId,()=>backend.compete(other.id))
      setOnline(true);await replayOfflineMarkdown(scope)
      const pending=[{...rows[prefix],state:"conflict" as const,mixedStale:true as const,geometryStale:true as const},...rows.slice(prefix+1)]
      expect((await queue.list(scope)).filter(r=>r.entityId===note.id)).toEqual(pending)
      const review=await reviewOfflineMixedConflict(scope,pending)
      expect(review.current.parentId).toBe(other.id);expect(review.canApply).toBe(false)
      await expect(resolveOfflineMixedConflict(scope,review,"apply-draft")).rejects.toThrow()
      expect((await queue.list(scope)).filter(r=>r.entityId===note.id)).toEqual(pending)
      const current=backend.current()
      expect(await resolveOfflineMixedConflict(scope,review,"keep-current")).toBeNull()
      expect(await queue.list(scope)).toEqual([{...unrelated,state:"conflict"}])
      expect(backend.current()).toEqual(current);expect(backend.receipts.size).toBe(prefix)
      expect(backend.calls).toEqual(rows.slice(0,prefix+1).map(r=>r.requestId))
    })
  }
})
for(const order of tripleOrders)it("Wave105 "+order.join("/")+" IndexedDB reopens through every acknowledged prefix",async()=>{
  const name="wave105-folder-triple-"+crypto.randomUUID()
  let db=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(db)
  const reopen=async()=>{db.close();db=await IndexedDbEngine.open(name);vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(db))}
  try{
    const rows=await saveTriple(await prepare(db),order)
    const backend=bodyMoveBackend(rows)
    await reopen();expect(await listOfflineMarkdown(scope)).toEqual(rows)
    setOnline(true)
    for(const [i,row] of rows.entries()){
      backend.lose(row.requestId)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(i>0)
      await reopen();expect(await listOfflineMarkdown(scope)).toEqual(rows.slice(i))
      expect(await new JazzNoteOutbox(db).isPendingHead(row)).toBe(true)
      expect(backend.current().version).toBe(i+2)
    }
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(backend.calls).toEqual(rows.flatMap(r=>[r.requestId,r.requestId]))
    expect(backend.current()).toMatchObject(finalFolderTriple(4));expect(backend.receipts.size).toBe(3)
    expect(await listOfflineMarkdown(scope)).toEqual([])
  }finally{db.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})

for(const code of [403,404])it("Wave106 denied board access preserves exact folder triple through cold restart and re-invitation: "+code,async()=>{
  const name="wave106-access-"+crypto.randomUUID()
  let db=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(db)
  const lost=vi.fn()
  window.addEventListener(offlineReplicaAccessLostEvent,lost)
  const reopen=async()=>{db.close();db=await IndexedDbEngine.open(name);vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(db))}
  try{
    const rows=await saveTriple(await prepare(db),["body","position","size"])
    const backend=bodyMoveBackend(rows)
    backend.lose(rows[0].requestId);setOnline(true)
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(backend.current().version).toBe(2)
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
    vi.mocked(loadJazzCanvas).mockRejectedValue(new JazzCanvasApiError(code,"load"))
    const initialCalls=backend.calls.slice()
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(backend.calls).toEqual(initialCalls)
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
    expect(await new JazzOfflineReplica(db).read(scope)).toBeNull()
    expect(lost).toHaveBeenCalledTimes(1)
    expect((lost.mock.calls[0][0] as CustomEvent).detail).toEqual(scope)
    await reopen()
    expect(await new JazzOfflineReplica(db).read(scope)).toBeNull()
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(backend.calls).toEqual(initialCalls)
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
    expect(lost).toHaveBeenCalledTimes(1)
    rememberVerifiedOfflineIdentity({subjectId:"foreign",accountId:"foreign"})
    expect(await listOfflineMarkdown(scope)).toEqual([])
    expect((await replayOfflineMarkdown(scope)).entries).toEqual([])
    expect(backend.calls).toEqual(initialCalls)
    rememberVerifiedOfflineIdentity(scope)
    live(backend.current())
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(backend.calls).toEqual([rows[0].requestId,...rows.map(r=>r.requestId)])
    expect(backend.receipts.size).toBe(3)
    expect(backend.current()).toMatchObject(finalFolderTriple(4))
    expect(await listOfflineMarkdown(scope)).toEqual([])
    expect(await new JazzOfflineReplica(db).read(scope)).toBeNull()
  }finally{window.removeEventListener(offlineReplicaAccessLostEvent,lost);db.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})
for(const {label,make} of engineCases)describe("Wave106 access removal during dispatch "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  it("stops a suffix when authorization vanishes after the first commit",async()=>{
    const rows=await saveTriple(record,["position","body","size"])
    const backend=bodyMoveBackend(rows)
    backend.afterFirst(()=>vi.mocked(loadJazzCanvas).mockRejectedValue(new JazzCanvasApiError(403,"load")))
    setOnline(true)
    const result=await replayOfflineMarkdown(scope)
    expect(result.synced).toBe(true)
    expect(await listOfflineMarkdown(scope)).toEqual(rows.slice(1))
    expect(backend.calls).toEqual([rows[0].requestId])
    expect(backend.current().version).toBe(2)
    expect(await new JazzOfflineReplica(engine).read(scope)).toBeNull()
    live(backend.current())
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(backend.calls).toEqual(rows.map(r=>r.requestId))
    expect(backend.current()).toMatchObject(finalFolderTriple(4))
    expect(await listOfflineMarkdown(scope)).toEqual([])
  })
  it("retains a pending sequence without writes during unavailable authorization recheck",async()=>{
    const rows=await saveTriple(record,["body","position","size"])
    const backend=bodyMoveBackend(rows)
    vi.mocked(patchJazzCanvasMarkdown).mockImplementationOnce(async()=>{
      vi.mocked(loadJazzCanvas).mockRejectedValue(Error("access recheck unavailable"))
      throw new JazzCanvasApiError(403,"patch")
    })
    setOnline(true)
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
    expect(backend.calls).toEqual([])
    expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    live(backend.current())
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(backend.calls).toEqual(rows.map(r=>r.requestId))
    expect(backend.current()).toMatchObject(finalFolderTriple(4))
    expect(await listOfflineMarkdown(scope)).toEqual([])
  })
  it("after re-invitation still rejects stale reparent and preserves the exact suffix",async()=>{
    const rows=await saveTriple(record,["body","position","size"])
    const backend=bodyMoveBackend(rows)
    backend.lose(rows[0].requestId);setOnline(true);await replayOfflineMarkdown(scope)
    vi.mocked(loadJazzCanvas).mockRejectedValue(new JazzCanvasApiError(403,"load"))
    await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual(rows)
    backend.compete(other.id)
    await replayOfflineMarkdown(scope)
    expect(backend.calls).toEqual([rows[0].requestId,rows[0].requestId,rows[1].requestId])
    const pending=[{...rows[1],state:"conflict" as const,mixedStale:true as const,geometryStale:true as const},rows[2]]
    expect(await listOfflineMarkdown(scope)).toEqual(pending)
    expect(backend.current().payload.parentId).toBe(other.id)
    expect(backend.current().version).toBe(3)
    expect(backend.receipts.size).toBe(1)
    expect((await reviewOfflineMixedConflict(scope,pending)).canApply).toBe(false)
  })
})

const caption="Wave110 saved caption",captionPatch={label_markdown:caption}
type CaptionOrder="title-first"|"move-first"
const saveCaptionMove=async(record:JazzBoardReplicaRecord,order:CaptionOrder)=>{
  const first=order==="title-first"?await saveOfflineTitle(record,scope,note.id,caption,[]):await saveOfflinePosition(record,scope,note.id,move.position,[])
  const second=order==="title-first"?await saveOfflinePosition(record,scope,note.id,move.position,[first]):await saveOfflineTitle(record,scope,note.id,caption,[first])
  return [first,second]
}
const finalCaption=(version:number,body="Original body")=>({version,payload:{version,parentId:parent.id,label:{...note.payload.label as object,markdown:caption},
  content:{markdown:body},properties:{nodePosition:{position:move.position},nodeSize:{size:{width:320,height:180}}}}})

for(const {label,make} of engineCases)describe("Wave110 folder caption/move "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  for(const order of ["title-first","move-first"] as const){
    it(order+" preserves exact parent and validates only two ordered operations",async()=>{
      const rows=await saveCaptionMove(record,order),[first,second]=rows
      expect(rows.map(r=>r.patch)).toEqual(order==="title-first"?[captionPatch,move]:[move,captionPatch])
      expect(rows.map(r=>r.expectedVersion)).toEqual([1,2])
      expect(new Set(rows.map(r=>r.requestId)).size).toBe(2)
      expect(rows.every(r=>r.geometryParentId===parent.id&&validFolderGeometryDraft(r)&&r.boundBody===undefined)).toBe(true)
      expect(second.mixedAfter).toBe(first.requestId);expect(second.mixedSize).toBeUndefined()
      expect(await queue.isPendingHead(first)).toBe(true);expect(await queue.isPendingHead(second)).toBe(false)
      expect(await queue.list({...scope,subjectId:"foreign"})).toEqual([])
      await expect(saveOfflineTitle(record,scope,note.id,"stale caption",[first])).rejects.toThrow()
      await expect(saveOfflineMarkdown(record,scope,note.id,"third body",rows)).rejects.toThrow()
      await expect(saveOfflineTitle(record,scope,note.id,"duplicate caption",rows)).rejects.toThrow()
      await expect(saveOfflinePosition(record,scope,note.id,{x:999,y:999},rows)).rejects.toThrow()
      expect(await queue.list(scope)).toEqual(rows)
      const backend=bodyMoveBackend(rows);backend.lose(first.requestId);setOnline(true)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
      expect(await queue.list(scope)).toEqual(rows);expect(backend.current().version).toBe(2)
      backend.lose(second.requestId)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(await queue.list(scope)).toEqual([second]);expect(backend.current().version).toBe(3)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(backend.calls).toEqual([first.requestId,first.requestId,second.requestId,second.requestId])
      expect(backend.receipts.size).toBe(2);expect(backend.current()).toMatchObject(finalCaption(3))
      expect(await queue.list(scope)).toEqual([])
    })
    it(order+" competing body after prefix replaces only the pending field",async()=>{
      const rows=await saveCaptionMove(record,order),[first,second]=rows
      const backend=bodyMoveBackend(rows);backend.afterFirst(()=>backend.competeBody(parent.id));setOnline(true)
      await replayOfflineMarkdown(scope)
      const pending=[{...second,state:"conflict" as const,mixedStale:true as const,geometryStale:true as const}]
      expect(await queue.list(scope)).toEqual(pending)
      const review=await reviewOfflineMixedConflict(scope,pending)
      expect(review.current.body).toBe("Peer body 3")
      expect(review.proposed.body).toBe("Peer body 3")
      expect(review.proposed.title).toBe(caption)
      expect(review.current.position!==undefined).toBe("position" in second.patch)
      expect(review.current.parentId).toBe(parent.id);expect(review.canApply).toBe(true)
      const [replacement]=(await resolveOfflineMixedConflict(scope,review,"apply-draft"))!
      expect(replacement).toMatchObject({reviewedFrom:second.requestId,mixedAfter:first.requestId,geometryParentId:parent.id,expectedVersion:3,patch:second.patch})
      expect(replacement.requestId).not.toBe(second.requestId)
      await expect(resolveOfflineMixedConflict(scope,review,"keep-current")).rejects.toThrow()
      rows.push(replacement);backend.lose(replacement.requestId)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
      expect(await queue.list(scope)).toEqual([replacement])
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(backend.calls).toEqual([first.requestId,second.requestId,replacement.requestId,replacement.requestId])
      expect(backend.receipts.size).toBe(2);expect(backend.current()).toMatchObject(finalCaption(4,"Peer body 3"))
      expect(await queue.list(scope)).toEqual([])
    })
    it(order+" changed parent disables Apply and Keep retains unrelated draft",async()=>{
      const rows=await saveCaptionMove(record,order)
      const unrelated=await saveOfflinePosition(record,scope,sibling.id,{x:66,y:77})
      await queue.markConflict(unrelated)
      const backend=bodyMoveBackend(rows);backend.afterFirst(()=>backend.competeBody(other.id));setOnline(true)
      await replayOfflineMarkdown(scope)
      const pending=(await queue.list(scope)).filter(row=>row.entityId===note.id)
      expect(pending).toEqual([{...rows[1],state:"conflict",mixedStale:true,geometryStale:true}])
      const review=await reviewOfflineMixedConflict(scope,pending)
      expect(review.current.parentId).toBe(other.id);expect(review.canApply).toBe(false)
      await expect(resolveOfflineMixedConflict(scope,review,"apply-draft")).rejects.toThrow()
      const before=backend.current()
      await resolveOfflineMixedConflict(scope,review,"keep-current")
      expect(await queue.list(scope)).toEqual([{...unrelated,state:"conflict"}])
      expect(backend.current()).toEqual(before);expect(backend.calls).toEqual(rows.map(row=>row.requestId))
    })
  }
  it("rejects foreign/malformed caption receipt and incompatible title successors",async()=>{
    const first=await saveOfflineTitle(record,scope,note.id,caption,[])
    const exact:JazzCanvasPatchReceipt={...note,version:2,updatedBy:scope.accountId,payload:{...note.payload,version:2,label:{...note.payload.label as object,markdown:caption}},
      ...patchIds(first),previousVersion:1,replayed:false}
    for(const bad of [{...exact,receiptId:"bad"},{...exact,eventId:"bad"},{...exact,payload:{...exact.payload,parentId:other.id}},
      {...exact,payload:{...exact.payload,label:{markdown:"Wrong"}}},{...exact,updatedBy:"foreign"},{...exact,previousVersion:0}]){
      await expect(queue.acknowledge(first,bad)).rejects.toThrow()
      expect(await queue.list(scope)).toEqual([first])
    }
    await expect(saveOfflineMarkdown(record,scope,note.id,"body",[first])).rejects.toThrow()
    await expect(saveOfflineTitle(record,scope,note.id,"title again",[first])).rejects.toThrow()
    await expect(saveOfflinePosition(record,scope,note.id,move.position,[{...first,geometryParentId:other.id}])).rejects.toThrow()
    await queue.acknowledge(first,exact)
    expect(await queue.list(scope)).toEqual([])
  })
})
for(const order of ["title-first","move-first"] as const)it("Wave110 "+order+" actual IndexedDB restart before and after each lost acknowledgement",async()=>{
  const name="wave110-caption-pair-"+crypto.randomUUID(),firstDb=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(firstDb)
  let db:IndexedDbEngine=firstDb
  const reopen=async()=>{db.close();db=await IndexedDbEngine.open(name);vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(db))}
  try{
    const rows=await saveCaptionMove(await prepare(db),order),[first,second]=rows
    const backend=bodyMoveBackend(rows)
    await reopen();expect(await listOfflineMarkdown(scope)).toEqual(rows)
    backend.lose(first.requestId);setOnline(true);await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual(rows);expect(backend.current().version).toBe(2)
    await reopen();expect(await listOfflineMarkdown(scope)).toEqual(rows)
    backend.lose(second.requestId);await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual([second]);expect(backend.current().version).toBe(3)
    await reopen();expect(await listOfflineMarkdown(scope)).toEqual([second])
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(backend.calls).toEqual([first.requestId,first.requestId,second.requestId,second.requestId])
    expect(backend.receipts.size).toBe(2);expect(backend.current()).toMatchObject(finalCaption(3))
    expect(await listOfflineMarkdown(scope)).toEqual([])
  }finally{db.close();firstDb.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})

const captionResize="Wave111 saved resize caption",captionResizePatch={label_markdown:captionResize}
type CaptionResizeOrder="title-first"|"resize-first"
const saveCaptionResize=async(record:JazzBoardReplicaRecord,order:CaptionResizeOrder)=>{
  const first=order==="title-first"?await saveOfflineTitle(record,scope,note.id,captionResize,[]):await saveOfflineSize(record,scope,note.id,resize.size,[])
  const second=order==="title-first"?await saveOfflineSize(record,scope,note.id,resize.size,[first]):await saveOfflineTitle(record,scope,note.id,captionResize,[first])
  return [first,second]
}
const finalCaptionResize=(version:number,body="Original body")=>({version,payload:{version,parentId:parent.id,label:{...note.payload.label as object,markdown:captionResize},
  content:{markdown:body},properties:{nodePosition:{position:{x:40,y:40}},nodeSize:{size:resize.size}}}})

for(const {label,make} of engineCases)describe("Wave111 folder caption/resize "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  for(const order of ["title-first","resize-first"] as const){
    it(order+" preserves exact parent and validates only two ordered operations",async()=>{
      const rows=await saveCaptionResize(record,order),[first,second]=rows
      expect(rows.map(r=>r.patch)).toEqual(order==="title-first"?[captionResizePatch,resize]:[resize,captionResizePatch])
      expect(rows.map(r=>r.expectedVersion)).toEqual([1,2])
      expect(new Set(rows.map(r=>r.requestId)).size).toBe(2)
      expect(rows.every(r=>r.geometryParentId===parent.id&&validFolderGeometryDraft(r)&&r.boundBody===undefined)).toBe(true)
      expect(second.mixedAfter).toBe(first.requestId);expect(second.mixedSize).toBe(true)
      expect(await queue.isPendingHead(first)).toBe(true);expect(await queue.isPendingHead(second)).toBe(false)
      expect(await queue.list({...scope,subjectId:"foreign"})).toEqual([])
      await expect(saveOfflineTitle(record,scope,note.id,"stale caption",[first])).rejects.toThrow()
      await expect(saveOfflineMarkdown(record,scope,note.id,"third body",rows)).rejects.toThrow()
      await expect(saveOfflineSize(record,scope,note.id,resize.size,rows)).rejects.toThrow()
      await expect(saveOfflineTitle(record,scope,note.id,"duplicate caption",rows)).rejects.toThrow()
      expect(await queue.list(scope)).toEqual(rows)
      const backend=bodyMoveBackend(rows);backend.lose(first.requestId);setOnline(true)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
      expect(await queue.list(scope)).toEqual(rows);expect(backend.current().version).toBe(2)
      backend.lose(second.requestId)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(await queue.list(scope)).toEqual([second]);expect(backend.current().version).toBe(3)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(backend.calls).toEqual([first.requestId,first.requestId,second.requestId,second.requestId])
      expect(backend.receipts.size).toBe(2);expect(backend.current()).toMatchObject(finalCaptionResize(3))
      expect(await queue.list(scope)).toEqual([])
    })
    it(order+" competing body after prefix replaces only the pending field",async()=>{
      const rows=await saveCaptionResize(record,order),[first,second]=rows
      const backend=bodyMoveBackend(rows);backend.afterFirst(()=>backend.competeBody(parent.id));setOnline(true)
      await replayOfflineMarkdown(scope)
      const pending=[{...second,state:"conflict" as const,mixedStale:true as const,geometryStale:true as const}]
      expect(await queue.list(scope)).toEqual(pending)
      const review=await reviewOfflineMixedConflict(scope,pending)
      expect(review.current.body).toBe("Peer body 3")
      expect(review.proposed.body).toBe("Peer body 3")
      expect(review.proposed.title).toBe(captionResize)
      expect(review.current.size!==undefined).toBe("size" in second.patch)
      expect(review.current.parentId).toBe(parent.id);expect(review.canApply).toBe(true)
      const [replacement]=(await resolveOfflineMixedConflict(scope,review,"apply-draft"))!
      expect(replacement).toMatchObject({reviewedFrom:second.requestId,mixedAfter:first.requestId,geometryParentId:parent.id,expectedVersion:3,mixedSize:true,patch:second.patch})
      expect(replacement.requestId).not.toBe(second.requestId)
      await expect(resolveOfflineMixedConflict(scope,review,"keep-current")).rejects.toThrow()
      rows.push(replacement);backend.lose(replacement.requestId)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
      expect(await queue.list(scope)).toEqual([replacement])
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(backend.calls).toEqual([first.requestId,second.requestId,replacement.requestId,replacement.requestId])
      expect(backend.receipts.size).toBe(2);expect(backend.current()).toMatchObject(finalCaptionResize(4,"Peer body 3"))
      expect(await queue.list(scope)).toEqual([])
    })
    it(order+" changed parent disables Apply and Keep retains unrelated draft",async()=>{
      const rows=await saveCaptionResize(record,order)
      const unrelated=await saveOfflinePosition(record,scope,sibling.id,{x:66,y:77})
      await queue.markConflict(unrelated)
      const backend=bodyMoveBackend(rows);backend.afterFirst(()=>backend.competeBody(other.id));setOnline(true)
      await replayOfflineMarkdown(scope)
      const pending=(await queue.list(scope)).filter(row=>row.entityId===note.id)
      expect(pending).toEqual([{...rows[1],state:"conflict",mixedStale:true,geometryStale:true}])
      const review=await reviewOfflineMixedConflict(scope,pending)
      expect(review.current.parentId).toBe(other.id);expect(review.canApply).toBe(false)
      await expect(resolveOfflineMixedConflict(scope,review,"apply-draft")).rejects.toThrow()
      const before=backend.current()
      await resolveOfflineMixedConflict(scope,review,"keep-current")
      expect(await queue.list(scope)).toEqual([{...unrelated,state:"conflict"}])
      expect(backend.current()).toEqual(before);expect(backend.calls).toEqual(rows.map(row=>row.requestId))
    })
  }

})
for(const order of ["title-first","resize-first"] as const)it("Wave111 "+order+" actual IndexedDB restart before and after each lost acknowledgement",async()=>{
  const name="wave111-caption-resize-pair-"+crypto.randomUUID(),firstDb=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(firstDb)
  let db:IndexedDbEngine=firstDb
  const reopen=async()=>{db.close();db=await IndexedDbEngine.open(name);vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(db))}
  try{
    const rows=await saveCaptionResize(await prepare(db),order),[first,second]=rows
    const backend=bodyMoveBackend(rows)
    await reopen();expect(await listOfflineMarkdown(scope)).toEqual(rows)
    backend.lose(first.requestId);setOnline(true);await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual(rows);expect(backend.current().version).toBe(2)
    await reopen();expect(await listOfflineMarkdown(scope)).toEqual(rows)
    backend.lose(second.requestId);await replayOfflineMarkdown(scope)
    expect(await listOfflineMarkdown(scope)).toEqual([second]);expect(backend.current().version).toBe(3)
    await reopen();expect(await listOfflineMarkdown(scope)).toEqual([second])
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(backend.calls).toEqual([first.requestId,first.requestId,second.requestId,second.requestId])
    expect(backend.receipts.size).toBe(2);expect(backend.current()).toMatchObject(finalCaptionResize(3))
    expect(await listOfflineMarkdown(scope)).toEqual([])
  }finally{db.close();firstDb.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})

const folderCaptionTriple="Wave114 saved folder caption"
const captionTriplePatchValue={label_markdown:folderCaptionTriple}
type FolderCaptionTripleKind="title"|"position"|"size"
const captionTripleOrders:FolderCaptionTripleKind[][]=[
  ["title","position","size"],["title","size","position"],["position","title","size"],
  ["position","size","title"],["size","title","position"],["size","position","title"]
]
const captionTriplePatch={title:captionTriplePatchValue,position:move,size:resize}
const saveCaptionTriple=async(record:JazzBoardReplicaRecord,order:FolderCaptionTripleKind[])=>{
  const rows:JazzNoteOutboxRecord[]=[]
  for(const kind of order){
    rows.push(await (kind==="title"?saveOfflineTitle(record,scope,note.id,folderCaptionTriple,rows):
      kind==="position"?saveOfflinePosition(record,scope,note.id,move.position,rows):saveOfflineSize(record,scope,note.id,resize.size,rows)))
  }
  return rows
}
const finalFolderCaptionTriple=(version:number,body="Original body")=>({version,payload:{version,parentId:parent.id,content:{markdown:body},label:{...note.payload.label as object,markdown:folderCaptionTriple},
  properties:{nodePosition:{position:move.position},nodeSize:{size:resize.size}}}})
for(const {label,make} of engineCases)describe("Wave114 folder caption triple "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  for(const order of captionTripleOrders){
    const name=order.join("/")
    it(name+" exact original three operations and all acknowledgement boundaries",async()=>{
      const rows=await saveCaptionTriple(record,order),[first,second,third]=rows
      expect(rows.map(r=>r.patch)).toEqual(order.map(kind=>captionTriplePatch[kind]))
      expect(rows.map(r=>r.expectedVersion)).toEqual([1,2,3])
      expect(rows.map(r=>r.mixedAfter)).toEqual([undefined,first.requestId,second.requestId])
      expect(rows.map(r=>r.mixedThird)).toEqual([undefined,undefined,true])
      expect(rows.map(r=>r.mixedSize)).toEqual([undefined,order.slice(0,2).includes("size")?true:undefined,true])
      expect(new Set(rows.map(r=>r.requestId)).size).toBe(3)
      expect(rows.every(r=>r.geometryParentId===parent.id&&validFolderGeometryDraft(r))).toBe(true)
      expect(await queue.isPendingHead(first)).toBe(true)
      expect(await queue.isPendingHead(second)).toBe(false)
      expect(await queue.isPendingHead(third)).toBe(false)
      await expect(saveOfflineTitle(record,scope,note.id,"stale editor",[first])).rejects.toThrow()
      await expect(saveOfflineTitle(record,scope,note.id,"fourth",rows)).rejects.toThrow()
      await expect(saveOfflineMarkdown(record,scope,note.id,"fourth body",rows)).rejects.toThrow()
      await expect(saveOfflinePosition(record,scope,note.id,{x:999,y:999},rows)).rejects.toThrow()
      await expect(saveOfflineSize(record,scope,note.id,{width:999,height:999},rows)).rejects.toThrow()
      for(const forged of [{...third,geometryParentId:other.id},{...third,subjectId:"foreign"},
        {...third,mixedAfter:first.requestId},{...third,mixedThird:undefined},{...third,mixedSize:undefined},
        {...third,patch:first.patch,boundBody:first.boundBody}]){
        await engine.put("jazz_note_outbox",forged)
        expect(await queue.isPendingHead(first)).toBe(false)
        await engine.put("jazz_note_outbox",third)
      }
      expect(await queue.list(scope)).toEqual(rows)
      const backend=bodyMoveBackend(rows);setOnline(true)
      for(const [i,row] of rows.entries()){
        backend.lose(row.requestId)
        // synced means at least one entry acknowledged in this pass.
        expect((await replayOfflineMarkdown(scope)).synced).toBe(i>0)
        expect(await queue.list(scope)).toEqual(rows.slice(i))
        expect(backend.current().version).toBe(i+2)
        expect(await queue.isPendingHead(row)).toBe(true)
      }
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(backend.calls).toEqual(rows.flatMap(r=>[r.requestId,r.requestId]))
      expect(backend.receipts.size).toBe(3);expect(backend.current()).toMatchObject(finalFolderCaptionTriple(4))
      expect(await queue.list(scope)).toEqual([])
    })
    for(const prefix of [0,1,2])it(name+" conflict after "+prefix+" commits replaces only outstanding operations, one review wins",async()=>{
      const rows=await saveCaptionTriple(record,order)
      const backend=bodyMoveBackend(rows)
      if(prefix===0)backend.competeBody(parent.id)
      else backend.afterCommit(rows[prefix-1].requestId,()=>backend.competeBody(parent.id))
      setOnline(true);await replayOfflineMarkdown(scope)
      const pending=[{...rows[prefix],state:"conflict" as const,mixedStale:true as const,geometryStale:true as const},...rows.slice(prefix+1)]
      expect(await queue.list(scope)).toEqual(pending)
      const review=await reviewOfflineMixedConflict(scope,pending)
      const stale=await reviewOfflineMixedConflict(scope,pending)
      expect(review.canApply).toBe(true);expect(review.current.parentId).toBe(parent.id)
      expect(review.current.position!==undefined).toBe(order.slice(prefix).includes("position"))
      expect(review.current.size!==undefined).toBe(order.slice(prefix).includes("size"))
      expect(review.proposed.title).toBe(folderCaptionTriple)
      expect(review.proposed.body).toBe("Peer body "+(prefix+2))
      const results=await Promise.allSettled([resolveOfflineMixedConflict(scope,review,"apply-draft"),resolveOfflineMixedConflict(scope,stale,"apply-draft")])
      expect(results.filter(result=>result.status==="fulfilled")).toHaveLength(1)
      const accepted=results.find(result=>result.status==="fulfilled")
      if(!accepted||accepted.status!=="fulfilled"||!accepted.value)throw Error("missing replacements")
      const replacements=accepted.value
      expect(replacements.map(r=>r.expectedVersion)).toEqual(pending.map((_,i)=>prefix+2+i))
      expect(replacements.map(r=>r.patch)).toEqual(pending.map(r=>r.patch))
      expect(replacements.map(r=>r.reviewedFrom)).toEqual(pending.map(r=>r.requestId))
      expect(replacements.map(r=>r.mixedThird)).toEqual(pending.map(r=>r.mixedThird))
      expect(replacements.map(r=>r.mixedSize)).toEqual(pending.map(r=>r.mixedSize))
      expect(replacements[0].mixedAfter).toBe(pending[0].mixedAfter)
      expect(replacements.slice(1).map(r=>r.mixedAfter)).toEqual(replacements.slice(0,-1).map(r=>r.requestId))
      expect(replacements.every(r=>r.geometryParentId===parent.id&&!r.geometryStale&&!r.mixedStale&&validFolderGeometryDraft(r))).toBe(true)
      expect(new Set([...rows,...replacements].map(r=>r.requestId)).size).toBe(rows.length+replacements.length)
      await expect(resolveOfflineMixedConflict(scope,stale,"keep-current")).rejects.toThrow()
      rows.push(...replacements)
      backend.lose(replacements.at(-1)!.requestId)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(replacements.length>1)
      expect(await queue.list(scope)).toEqual([replacements.at(-1)])
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(backend.current()).toMatchObject(finalFolderCaptionTriple(5,"Peer body "+(prefix+2)))
      expect(backend.receipts.size).toBe(3)
      expect(backend.calls).toEqual([...rows.slice(0,prefix+1).map(r=>r.requestId),...replacements.map(r=>r.requestId),replacements.at(-1)!.requestId])
      expect(await queue.list(scope)).toEqual([])
    })
    for(const prefix of [1,2])it(name+" reparent after "+prefix+" commits fences every remaining operation",async()=>{
      const rows=await saveCaptionTriple(record,order)
      const unrelated=await saveOfflinePosition(record,scope,sibling.id,{x:66,y:77})
      await queue.markConflict(unrelated)
      const backend=bodyMoveBackend(rows)
      backend.afterCommit(rows[prefix-1].requestId,()=>backend.competeBody(other.id))
      setOnline(true);await replayOfflineMarkdown(scope)
      const pending=[{...rows[prefix],state:"conflict" as const,mixedStale:true as const,geometryStale:true as const},...rows.slice(prefix+1)]
      expect((await queue.list(scope)).filter(r=>r.entityId===note.id)).toEqual(pending)
      const review=await reviewOfflineMixedConflict(scope,pending)
      expect(review.current.parentId).toBe(other.id);expect(review.canApply).toBe(false)
      await expect(resolveOfflineMixedConflict(scope,review,"apply-draft")).rejects.toThrow()
      expect((await queue.list(scope)).filter(r=>r.entityId===note.id)).toEqual(pending)
      const current=backend.current()
      expect(await resolveOfflineMixedConflict(scope,review,"keep-current")).toBeNull()
      expect(await queue.list(scope)).toEqual([{...unrelated,state:"conflict"}])
      expect(backend.current()).toEqual(current);expect(backend.receipts.size).toBe(prefix)
      expect(backend.calls).toEqual(rows.slice(0,prefix+1).map(r=>r.requestId))
    })
  }
})
for(const order of captionTripleOrders)it("Wave114 "+order.join("/")+" IndexedDB reopens through every acknowledged prefix",async()=>{
  const name="wave114-folder-caption-triple-"+crypto.randomUUID()
  let db=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(db)
  const reopen=async()=>{db.close();db=await IndexedDbEngine.open(name);vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(db))}
  try{
    const rows=await saveCaptionTriple(await prepare(db),order)
    const backend=bodyMoveBackend(rows)
    await reopen();expect(await listOfflineMarkdown(scope)).toEqual(rows)
    setOnline(true)
    for(const [i,row] of rows.entries()){
      backend.lose(row.requestId)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(i>0)
      await reopen();expect(await listOfflineMarkdown(scope)).toEqual(rows.slice(i))
      expect(await new JazzNoteOutbox(db).isPendingHead(row)).toBe(true)
      expect(backend.current().version).toBe(i+2)
    }
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(backend.calls).toEqual(rows.flatMap(r=>[r.requestId,r.requestId]))
    expect(backend.current()).toMatchObject(finalFolderCaptionTriple(4));expect(backend.receipts.size).toBe(3)
    expect(await listOfflineMarkdown(scope)).toEqual([])
  }finally{db.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})


const folderPairTriple="Wave116 saved folder caption"
const folderPairBody="Wave116 saved folder body"
const pairTriplePatchValue={label_markdown:folderPairTriple,content_markdown:folderPairBody}
type FolderPairTripleKind="title"|"position"|"size"
const pairTripleOrders:FolderPairTripleKind[][]=[
  ["title","position","size"],["title","size","position"],["position","title","size"],
  ["position","size","title"],["size","title","position"],["size","position","title"]
]
const pairTriplePatch={title:pairTriplePatchValue,position:move,size:resize}
const savePairTriple=async(record:JazzBoardReplicaRecord,order:FolderPairTripleKind[])=>{
  const rows:JazzNoteOutboxRecord[]=[]
  for(const kind of order){
    rows.push(await (kind==="title"?saveOfflineTitleBody(record,scope,note.id,folderPairTriple,folderPairBody,rows):
      kind==="position"?saveOfflinePosition(record,scope,note.id,move.position,rows):saveOfflineSize(record,scope,note.id,resize.size,rows)))
  }
  return rows
}
const finalFolderPairTriple=(version:number,body=folderPairBody)=>({version,payload:{version,parentId:parent.id,content:{markdown:body},label:{...note.payload.label as object,markdown:folderPairTriple},
  properties:{nodePosition:{position:move.position},nodeSize:{size:resize.size}}}})
for(const {label,make} of engineCases)describe("Wave116 folder caption triple "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  for(const order of pairTripleOrders){
    const name=order.join("/")
    it(name+" exact original three operations and all acknowledgement boundaries",async()=>{
      const rows=await savePairTriple(record,order),[first,second,third]=rows
      expect(rows.map(r=>r.patch)).toEqual(order.map(kind=>pairTriplePatch[kind]))
      expect(rows.map(r=>r.expectedVersion)).toEqual([1,2,3])
      expect(rows.map(r=>r.mixedAfter)).toEqual([undefined,first.requestId,second.requestId])
      expect(rows.map(r=>r.mixedThird)).toEqual([undefined,undefined,true])
      expect(rows.map(r=>r.mixedSize)).toEqual([undefined,order.slice(0,2).includes("size")?true:undefined,true])
      expect(new Set(rows.map(r=>r.requestId)).size).toBe(3)
      expect(rows.every(r=>r.geometryParentId===parent.id&&validFolderGeometryDraft(r))).toBe(true)
      expect(await queue.isPendingHead(first)).toBe(true)
      expect(await queue.isPendingHead(second)).toBe(false)
      expect(await queue.isPendingHead(third)).toBe(false)
      await expect(saveOfflineTitleBody(record,scope,note.id,"stale editor","stale body",[first])).rejects.toThrow()
      await expect(saveOfflineTitle(record,scope,note.id,"fourth",rows)).rejects.toThrow()
      await expect(saveOfflineTitleBody(record,scope,note.id,"fourth","fourth body",rows)).rejects.toThrow()
      await expect(saveOfflineMarkdown(record,scope,note.id,"fourth body",rows)).rejects.toThrow()
      await expect(saveOfflinePosition(record,scope,note.id,{x:999,y:999},rows)).rejects.toThrow()
      await expect(saveOfflineSize(record,scope,note.id,{width:999,height:999},rows)).rejects.toThrow()
      for(const forged of [{...third,geometryParentId:other.id},{...third,subjectId:"foreign"},
        {...third,mixedAfter:first.requestId},{...third,mixedThird:undefined},{...third,mixedSize:undefined},
        {...third,patch:first.patch,boundBody:first.boundBody}]){
        await engine.put("jazz_note_outbox",forged)
        expect(await queue.isPendingHead(first)).toBe(false)
        await engine.put("jazz_note_outbox",third)
      }
      expect(await queue.list(scope)).toEqual(rows)
      const text=rows.find(row=>"label_markdown" in row.patch)!
      // The exact receipt must carry both fields; a partial/foreign result cannot acknowledge this operation.
      const bad={...note,id:text.entityId,boardId:text.boardId,kind:"node",version:text.expectedVersion+1,
        updatedBy:text.accountId,previousVersion:text.expectedVersion,...patchIds(text),replayed:false,
        payload:{...note.payload,version:text.expectedVersion+1,label:{markdown:folderPairTriple},content:{markdown:"wrong body"}}}
      await expect(queue.acknowledge(text,bad)).rejects.toThrow()
      expect(await queue.list(scope)).toEqual(rows)
      const backend=bodyMoveBackend(rows);setOnline(true)
      for(const [i,row] of rows.entries()){
        backend.lose(row.requestId)
        // synced means at least one entry acknowledged in this pass.
        expect((await replayOfflineMarkdown(scope)).synced).toBe(i>0)
        expect(await queue.list(scope)).toEqual(rows.slice(i))
        expect(backend.current().version).toBe(i+2)
        expect(await queue.isPendingHead(row)).toBe(true)
      }
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(backend.calls).toEqual(rows.flatMap(r=>[r.requestId,r.requestId]))
      expect(backend.receipts.size).toBe(3);expect(backend.current()).toMatchObject(finalFolderPairTriple(4))
      expect(await queue.list(scope)).toEqual([])
    })
    for(const prefix of [0,1,2])it(name+" conflict after "+prefix+" commits replaces only outstanding operations, one review wins",async()=>{
      const rows=await savePairTriple(record,order)
      const backend=bodyMoveBackend(rows)
      if(prefix===0)backend.competeBody(parent.id)
      else backend.afterCommit(rows[prefix-1].requestId,()=>backend.competeBody(parent.id))
      setOnline(true);await replayOfflineMarkdown(scope)
      const pending=[{...rows[prefix],state:"conflict" as const,mixedStale:true as const,geometryStale:true as const},...rows.slice(prefix+1)]
      expect(await queue.list(scope)).toEqual(pending)
      const review=await reviewOfflineMixedConflict(scope,pending)
      const stale=await reviewOfflineMixedConflict(scope,pending)
      expect(review.canApply).toBe(true);expect(review.current.parentId).toBe(parent.id)
      expect(review.current.position!==undefined).toBe(order.slice(prefix).includes("position"))
      expect(review.current.size!==undefined).toBe(order.slice(prefix).includes("size"))
      expect(review.proposed.title).toBe(folderPairTriple)
      expect(review.proposed.body).toBe(order.slice(prefix).includes("title")?folderPairBody:"Peer body "+(prefix+2))
      const results=await Promise.allSettled([resolveOfflineMixedConflict(scope,review,"apply-draft"),resolveOfflineMixedConflict(scope,stale,"apply-draft")])
      expect(results.filter(result=>result.status==="fulfilled")).toHaveLength(1)
      const accepted=results.find(result=>result.status==="fulfilled")
      if(!accepted||accepted.status!=="fulfilled"||!accepted.value)throw Error("missing replacements")
      const replacements=accepted.value
      expect(replacements.map(r=>r.expectedVersion)).toEqual(pending.map((_,i)=>prefix+2+i))
      expect(replacements.map(r=>r.patch)).toEqual(pending.map(r=>r.patch))
      expect(replacements.map(r=>r.reviewedFrom)).toEqual(pending.map(r=>r.requestId))
      expect(replacements.map(r=>r.mixedThird)).toEqual(pending.map(r=>r.mixedThird))
      expect(replacements.map(r=>r.mixedSize)).toEqual(pending.map(r=>r.mixedSize))
      expect(replacements[0].mixedAfter).toBe(pending[0].mixedAfter)
      expect(replacements.slice(1).map(r=>r.mixedAfter)).toEqual(replacements.slice(0,-1).map(r=>r.requestId))
      expect(replacements.every(r=>r.geometryParentId===parent.id&&!r.geometryStale&&!r.mixedStale&&validFolderGeometryDraft(r))).toBe(true)
      expect(new Set([...rows,...replacements].map(r=>r.requestId)).size).toBe(rows.length+replacements.length)
      await expect(resolveOfflineMixedConflict(scope,stale,"keep-current")).rejects.toThrow()
      rows.push(...replacements)
      backend.lose(replacements.at(-1)!.requestId)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(replacements.length>1)
      expect(await queue.list(scope)).toEqual([replacements.at(-1)])
      expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
      expect(backend.current()).toMatchObject(finalFolderPairTriple(5,order.slice(prefix).includes("title")?folderPairBody:"Peer body "+(prefix+2)))
      expect(backend.receipts.size).toBe(3)
      expect(backend.calls).toEqual([...rows.slice(0,prefix+1).map(r=>r.requestId),...replacements.map(r=>r.requestId),replacements.at(-1)!.requestId])
      expect(await queue.list(scope)).toEqual([])
    })
    for(const prefix of [1,2])it(name+" reparent after "+prefix+" commits fences every remaining operation",async()=>{
      const rows=await savePairTriple(record,order)
      const unrelated=await saveOfflinePosition(record,scope,sibling.id,{x:66,y:77})
      await queue.markConflict(unrelated)
      const backend=bodyMoveBackend(rows)
      backend.afterCommit(rows[prefix-1].requestId,()=>backend.competeBody(other.id))
      setOnline(true);await replayOfflineMarkdown(scope)
      const pending=[{...rows[prefix],state:"conflict" as const,mixedStale:true as const,geometryStale:true as const},...rows.slice(prefix+1)]
      expect((await queue.list(scope)).filter(r=>r.entityId===note.id)).toEqual(pending)
      const review=await reviewOfflineMixedConflict(scope,pending)
      expect(review.current.parentId).toBe(other.id);expect(review.canApply).toBe(false)
      await expect(resolveOfflineMixedConflict(scope,review,"apply-draft")).rejects.toThrow()
      expect((await queue.list(scope)).filter(r=>r.entityId===note.id)).toEqual(pending)
      const current=backend.current()
      expect(await resolveOfflineMixedConflict(scope,review,"keep-current")).toBeNull()
      expect(await queue.list(scope)).toEqual([{...unrelated,state:"conflict"}])
      expect(backend.current()).toEqual(current);expect(backend.receipts.size).toBe(prefix)
      expect(backend.calls).toEqual(rows.slice(0,prefix+1).map(r=>r.requestId))
    })
  }
})
for(const order of pairTripleOrders)it("Wave116 "+order.join("/")+" IndexedDB reopens through every acknowledged prefix",async()=>{
  const name="wave116-folder-pair-triple-"+crypto.randomUUID()
  let db=await IndexedDbEngine.open(name)
  vi.clearAllMocks();setup(db)
  const reopen=async()=>{db.close();db=await IndexedDbEngine.open(name);vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(db))}
  try{
    const rows=await savePairTriple(await prepare(db),order)
    const backend=bodyMoveBackend(rows)
    await reopen();expect(await listOfflineMarkdown(scope)).toEqual(rows)
    setOnline(true)
    for(const [i,row] of rows.entries()){
      backend.lose(row.requestId)
      expect((await replayOfflineMarkdown(scope)).synced).toBe(i>0)
      await reopen();expect(await listOfflineMarkdown(scope)).toEqual(rows.slice(i))
      expect(await new JazzNoteOutbox(db).isPendingHead(row)).toBe(true)
      expect(backend.current().version).toBe(i+2)
    }
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(backend.calls).toEqual(rows.flatMap(r=>[r.requestId,r.requestId]))
    expect(backend.current()).toMatchObject(finalFolderPairTriple(4));expect(backend.receipts.size).toBe(3)
    expect(await listOfflineMarkdown(scope)).toEqual([])
  }finally{db.close();forgetOfflineIdentity();vi.restoreAllMocks();vi.unstubAllGlobals()}
})
