import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import { engineCases } from "@/test/engines"
import { createLocalStores,getLocalStores } from "@/features/local-stores"
import type { StorageEngine } from "../persist/local/engine"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import type { JazzBoardReplicaRecord,JazzNoteOutboxRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { JazzCanvasApiError,loadJazzCanvas,patchJazzCanvasMarkdown,formatJazzCanvasEntity,type JazzCanvasRecord,type JazzCanvasSnapshot,type JazzCanvasPatchReceipt } from "./jazz-canvas-api"
import { rememberVerifiedOfflineIdentity,forgetOfflineIdentity } from "./jazz-offline-identity"
import { JazzOfflineReplica } from "./jazz-offline-replica"
import { JazzNoteOutbox,validSheetBodyDraft,folderBodyReceiptIds } from "./jazz-note-outbox"
import { eligibleOfflineSheetMarkdown,offlineSheetParent,validOfflineSheetBody } from "./jazz-offline-sheet-page"
import { offlineLayer } from "./jazz-offline-access"
import { listOfflineMarkdown,saveOfflineTitle,saveOfflinePosition,saveOfflineSize,saveOfflineMarkdown,replayOfflineMarkdown,eligibleOfflineMarkdown } from "./jazz-offline-markdown"

vi.mock("./jazz-auth-client",()=>({currentJazzIdentity:vi.fn()}))
vi.mock("./jazz-canvas-api",async original=>({
  ...(await original<typeof import("./jazz-canvas-api")>()),loadJazzCanvas:vi.fn(),patchJazzCanvasMarkdown:vi.fn(),formatJazzCanvasEntity:vi.fn(),
}))
vi.mock("@/features/local-stores",async original=>({
  ...(await original<typeof import("@/features/local-stores")>()),getLocalStores:vi.fn(),
}))
const identity={id:"sheet-subject",accountId:"sheet-account",name:"Sheet owner"}
const scope={subjectId:identity.id,accountId:identity.accountId,boardId:"sheet-board"}
const parent:JazzCanvasRecord={id:"root-sheet",boardId:scope.boardId,kind:"node",version:1,updatedBy:identity.accountId,
  payload:{id:"root-sheet",graphUid:scope.boardId,type:"note",style:{type:"sheet"},label:{markdown:"Root Sheet",color:"blue"},content:{markdown:"Original root body"},version:1}}
const other:JazzCanvasRecord={...parent,id:"other-sheet",payload:{...parent.payload,id:"other-sheet",label:{markdown:"Other Sheet"}}}
const page:JazzCanvasRecord={...parent,id:"sheet-page",payload:{...parent.payload,id:"sheet-page",sheetParentId:parent.id,label:{markdown:"Page title",color:"green"},content:{markdown:"Original page body"}}}
const snapshot:JazzCanvasSnapshot={board_id:scope.boardId,role:"owner",entities:[parent,other,page]}
const body="One durable page body"
const setOnline=(value:boolean)=>vi.spyOn(navigator,"onLine","get").mockReturnValue(value)
const live=(row:JazzCanvasRecord,role:JazzCanvasSnapshot["role"]="owner")=>vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,role,entities:[parent,other,row]})
const committed={...page,version:2,payload:{...page.payload,version:2,content:{markdown:body}}}
async function receipt(row:JazzNoteOutboxRecord,replayed=false):Promise<JazzCanvasPatchReceipt>{
  return {...committed,...await folderBodyReceiptIds(row),previousVersion:1,replayed}
}
async function prepare(engine:StorageEngine){
  const replica=new JazzOfflineReplica(engine)
  await replica.save(scope,"Offline Sheet",snapshot)
  return (await replica.read(scope))!
}
function setup(engine:StorageEngine){
  const storage=new Map<string,string>()
  vi.stubGlobal("localStorage",{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value),removeItem:(key:string)=>storage.delete(key)})
  rememberVerifiedOfflineIdentity(scope)
  vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
  vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
  vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot)
  setOnline(false)
}
for(const {label,make} of engineCases)describe("standalone offline Sheet page ("+label+")",()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  it("navigates only the downloaded direct page and keeps it off the board canvas",()=>{
    expect(offlineLayer(record,null)?.nodes.map(row=>row.id)).toEqual([parent.id,other.id])
    const layer=offlineLayer(record,parent.id)!
    expect(layer.sheetPages).toBe(true);expect(layer.nodes).toEqual([page.payload]);expect(layer.graph.nodes).toEqual([])
    expect(layer.title).toBe("Root Sheet");expect(offlineLayer(record,other.id)).toBeNull()
    expect(eligibleOfflineMarkdown(page)).toBe(false);expect(eligibleOfflineSheetMarkdown(page,snapshot)).toBe(true)
    expect(offlineSheetParent(page,snapshot)).toBe(parent.id);expect(loadJazzCanvas).not.toHaveBeenCalled()
  })
  it("rejects malformed, missing, foreign, ambiguous, cyclic, non-leaf, and non-Sheet relationships",()=>{
    const wrong=(payload:Record<string,unknown>)=>({...page,payload:{...page.payload,...payload}})
    for(const row of [wrong({sheetParentId:page.id}),wrong({parentId:"folder"}),wrong({style:{type:"rectangle"}}),wrong({graphUid:"foreign"}),wrong({sheetParentId:"missing"}),wrong({version:2})]){
      expect(eligibleOfflineSheetMarkdown(row,{...snapshot,entities:[parent,other,row]})).toBe(false)
    }
    for(const entities of [[page,other],[parent,parent,page],[{...parent,boardId:"foreign"},page],[{...parent,payload:{...parent.payload,style:{type:"folder"}}},page],[parent,page,page]]){
      expect(eligibleOfflineSheetMarkdown(page,{...snapshot,entities})).toBe(false)
    }
    const grandchild={...page,id:"grandchild",payload:{...page.payload,id:"grandchild",sheetParentId:page.id}}
    expect(eligibleOfflineSheetMarkdown(page,{...snapshot,entities:[parent,page,grandchild]})).toBe(false)
    for(const invalid of ["x".repeat(16001),"asset:secret",":::page other","hello\n  :::page other"])expect(validOfflineSheetBody(invalid)).toBe(false)
  })
  it("admits one exact body only; no network, extra edit, geometry or other identity",async()=>{
    const row=await saveOfflineMarkdown(record,scope,page.id,body)
    expect(row).toMatchObject({...scope,entityId:page.id,sheetParentId:parent.id,boundBody:true,expectedVersion:1,patch:{content_markdown:body},state:"pending"})
    expect(validSheetBodyDraft(row)).toBe(true);expect(row.geometryParentId).toBeUndefined()
    expect(await queue.isPendingHead({...row,sheetParentId:other.id})).toBe(false)
    await expect(saveOfflineMarkdown(record,scope,page.id,"Second")).rejects.toThrow()
    await expect(saveOfflineMarkdown(record,scope,page.id,"Second",[row])).rejects.toThrow()
    await expect(saveOfflineTitle(record,scope,page.id,"Renamed")).rejects.toThrow()
    await expect(saveOfflinePosition(record,scope,page.id,{x:10,y:20})).rejects.toThrow()
    await expect(saveOfflineSize(record,scope,page.id,{width:200,height:200})).rejects.toThrow()
    expect(await queue.list({...scope,subjectId:"foreign"})).toEqual([])
    expect(await queue.list({...scope,accountId:"foreign"})).toEqual([])
    expect(await queue.list(scope)).toEqual([row]);expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect(loadJazzCanvas).not.toHaveBeenCalled();expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
  })
  it("atomically checks the captured snapshot before journaling",async()=>{
    const replica=new JazzOfflineReplica(engine)
    await replica.save(scope,"Offline Sheet",{...snapshot,entities:[parent,other,{...page,payload:{...page.payload,sheetParentId:other.id}}]})
    await expect(queue.enqueue({...scope,entityId:page.id,baseVersion:1,requestId:"stale",patch:{content_markdown:body},requireEmpty:true,sheetCapture:{parentId:parent.id,record}})).rejects.toThrow()
    expect(await queue.list(scope)).toEqual([])
    await expect(saveOfflineMarkdown(record,scope,page.id,body)).rejects.toThrow()
  })
  it("retries the identical request after a lost acknowledgement",async()=>{
    const row=await saveOfflineMarkdown(record,scope,page.id,body)
    setOnline(true)
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(Error("lost acknowledgement"))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false);expect(await queue.list(scope)).toEqual([row])
    live(committed);vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(await receipt(row,true))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual(Array(2).fill([scope.boardId,page.id,1,row.requestId,row.patch,scope.accountId]))
    expect(await queue.list(scope)).toEqual([])
    expect((await new JazzOfflineReplica(engine).read(scope))?.snapshot).toEqual(snapshot)
  })
  it("changed live Sheet relationship blocks even a replay at a newer version",async()=>{
    const row=await saveOfflineMarkdown(record,scope,page.id,body);setOnline(true)
    live({...committed,payload:{...committed.payload,sheetParentId:other.id}})
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect(await queue.list(scope)).toEqual([{...row,state:"conflict"}])
  })
  it("wrong receipt relationship cannot acknowledge the draft",async()=>{
    const row=await saveOfflineMarkdown(record,scope,page.id,body);setOnline(true)
    const good=await receipt(row)
    vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce({...good,payload:{...good.payload,sheetParentId:other.id}})
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(await queue.list(scope)).toEqual([row])
  })
  it("access loss and Viewer downgrade preserve the original pending request for authorized recovery",async()=>{
    const row=await saveOfflineMarkdown(record,scope,page.id,body);setOnline(true)
    live(page,"viewer");expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(await queue.list(scope)).toEqual([row]);expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    vi.mocked(loadJazzCanvas).mockRejectedValueOnce(new JazzCanvasApiError(403,"revoked"))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(await new JazzOfflineReplica(engine).read(scope)).toBeNull();expect(await queue.list(scope)).toEqual([row])
    rememberVerifiedOfflineIdentity({...scope,subjectId:"other-subject"})
    expect(await listOfflineMarkdown(scope)).toEqual([]);expect((await replayOfflineMarkdown(scope)).synced).toBe(false)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    rememberVerifiedOfflineIdentity(scope);live(page);vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(await receipt(row))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true);expect(await queue.list(scope)).toEqual([])
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledExactlyOnceWith(scope.boardId,page.id,1,row.requestId,row.patch,scope.accountId)
  })
})
it("cold IndexedDB reopen retains the exact subject-bound Sheet request",async()=>{
  vi.clearAllMocks();const name="wave124-sheet-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(name)
  try{
    setup(engine);const record=await prepare(engine),row=await saveOfflineMarkdown(record,scope,page.id,body)
    engine.close();engine=await IndexedDbEngine.open(name)
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
    expect(await new JazzNoteOutbox(engine).list(scope)).toEqual([row])
    expect((await new JazzOfflineReplica(engine).read(scope))?.snapshot).toEqual(snapshot)
    setOnline(true);vi.mocked(patchJazzCanvasMarkdown).mockResolvedValueOnce(await receipt(row))
    expect((await replayOfflineMarkdown(scope)).synced).toBe(true)
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledExactlyOnceWith(scope.boardId,page.id,1,row.requestId,row.patch,scope.accountId)
    expect(await new JazzNoteOutbox(engine).list(scope)).toEqual([])
  }finally{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()}
})
