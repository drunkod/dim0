import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import { engineCases } from "@/test/engines"
import { createLocalStores,getLocalStores } from "@/features/local-stores"
import type { StorageEngine } from "../persist/local/engine"
import type { JazzBoardReplicaRecord,JazzNoteOutboxRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { JazzCanvasApiError,loadJazzCanvas,patchJazzCanvasMarkdown,formatJazzCanvasEntity,type JazzCanvasRecord,type JazzCanvasSnapshot } from "./jazz-canvas-api"
import { rememberVerifiedOfflineIdentity,forgetOfflineIdentity } from "./jazz-offline-identity"
import { reviewOfflineTextConflict,reviewOfflineTextConflictChain } from "./jazz-offline-conflicts"
import { JazzOfflineReplica } from "./jazz-offline-replica"
import { JazzNoteOutbox,isTitleConflictChain } from "./jazz-note-outbox"
import { listOfflineMarkdown,replayOfflineMarkdown,saveOfflineTitleBody } from "./jazz-offline-markdown"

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


const firstPatch={label_markdown:"First title",content_markdown:"First body"}
const secondPatch={label_markdown:"Second title",content_markdown:"Second body"}
const saveFirst=(record:JazzBoardReplicaRecord)=>saveOfflineTitleBody(record,scope,note.id,firstPatch.label_markdown,firstPatch.content_markdown)
const saveSecond=(record:JazzBoardReplicaRecord,first:JazzNoteOutboxRecord)=>saveOfflineTitleBody(record,scope,note.id,secondPatch.label_markdown,secondPatch.content_markdown,first)
const call=(row:JazzNoteOutboxRecord)=>[scope.boardId,note.id,row.expectedVersion,row.requestId,row.patch,scope.accountId]

for(const {label,make} of engineCases)describe("Wave88 chain conflict admission "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  it("only the first original request dispatches; conflict retains both exact drafts, new review is read-only",async()=>{
    const first=await saveFirst(record),second=await saveSecond(record,first)
    const pending=[first,second]
    expect(isTitleConflictChain(scope,pending)).toBe(false)
    setOnline(true)
    const canonical={...note,version:2,updatedBy:"competing-account",payload:{...note.payload,version:2,label:{markdown:"Competing title",color:"blue"},content:{markdown:"Competing body"}}}
    vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,entities:[canonical]})
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValueOnce(new JazzCanvasApiError(409,"patch"))
    await replayOfflineMarkdown(scope);await replayOfflineMarkdown(scope)
    const pair=[{...first,state:"conflict" as const},second]
    expect(await listOfflineMarkdown(scope)).toEqual(pair)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([call(first)])
    expect(isTitleConflictChain(scope,pair)).toBe(true)
    expect(await queue.isPendingHead(second)).toBe(false)
    await expect(reviewOfflineTextConflict(scope,pair[0])).rejects.toThrow()
    const review=await reviewOfflineTextConflictChain(scope,pair)
    expect(review.current).toEqual({version:2,updatedBy:"competing-account",title:"Competing title",body:"Competing body"})
    expect(review.firstProposed).toEqual({title:"First title",body:"First body"})
    expect(review.proposed).toEqual({title:"Second title",body:"Second body"})
    expect(review.entries).toEqual(pair)
    expect(await queue.list(scope)).toEqual(pair)
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([call(first)])
    expect((await new JazzOfflineReplica(engine).read(scope))?.snapshot).toEqual(snapshot)
  })
  it("role denial can mark both conflicts, but only restored writable role may review",async()=>{
    const first=await saveFirst(record),second=await saveSecond(record,first)
    setOnline(true)
    vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,role:"viewer"})
    await replayOfflineMarkdown(scope)
    const pair=[{...first,state:"conflict" as const},{...second,state:"conflict" as const}]
    expect(await queue.list(scope)).toEqual(pair)
    expect(isTitleConflictChain(scope,pair)).toBe(true)
    await expect(reviewOfflineTextConflictChain(scope,pair)).rejects.toThrow()
    vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot)
    expect((await reviewOfflineTextConflictChain(scope,pair)).entries).toEqual(pair)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
  })
})
