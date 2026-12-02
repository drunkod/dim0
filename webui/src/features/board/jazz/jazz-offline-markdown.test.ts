import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import { engineCases } from "@/test/engines"
import { createLocalStores,getLocalStores } from "@/features/local-stores"
import type { StorageEngine } from "../persist/local/engine"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import type { JazzBoardReplicaRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { JazzCanvasApiError,loadJazzCanvas,patchJazzCanvasMarkdown,type JazzCanvasRecord,type JazzCanvasSnapshot } from "./jazz-canvas-api"
import { rememberVerifiedOfflineIdentity,forgetOfflineIdentity } from "./jazz-offline-identity"
import { JazzOfflineReplica } from "./jazz-offline-replica"
import { JazzNoteOutbox } from "./jazz-note-outbox"
import { eligibleOfflineMarkdown,listOfflineMarkdown,saveOfflineMarkdown,replayOfflineMarkdown } from "./jazz-offline-markdown"

vi.mock("./jazz-auth-client",()=>({currentJazzIdentity:vi.fn()}))
vi.mock("./jazz-canvas-api",async original=>({
  ...(await original<typeof import("./jazz-canvas-api")>()),loadJazzCanvas:vi.fn(),patchJazzCanvasMarkdown:vi.fn(),
}))
vi.mock("@/features/local-stores",async original=>({
  ...(await original<typeof import("@/features/local-stores")>()),getLocalStores:vi.fn(),
}))
const identity={id:"subject-a",accountId:"account-a",name:"Account A"}
const scope={subjectId:identity.id,accountId:identity.accountId,boardId:"board-a"}
const note:JazzCanvasRecord={id:"note-a",boardId:scope.boardId,kind:"node",version:1,updatedBy:"owner",
  payload:{id:"note-a",graphUid:scope.boardId,type:"note",style:{type:"rectangle"},content:{markdown:"Original body"},version:1}}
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
    payload:{...note.payload,version:version+1,content:{markdown:"content_markdown" in patch?patch.content_markdown:"unexpected"}},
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
