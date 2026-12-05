import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
import {engineCases} from "@/test/engines"
import type {StorageEngine} from "../persist/local/engine"
import type {JazzBoardReplicaRecord} from "../persist/local/idb"
import {forgetOfflineIdentity} from "./jazz-offline-identity"
import {JazzNoteOutbox} from "./jazz-note-outbox"
import {replayOfflineMarkdown,readOfflineNoteBody} from "./jazz-offline-markdown"
import {scope,note,second,body,bodyB,move,resize,setOnline,prepare,setup,saveInterleaved,backend} from "./jazz-offline-cross-note-fixture"
import {reviewOfflineMixedConflict,resolveOfflineMixedConflict} from "./jazz-offline-conflicts"
vi.mock("./jazz-auth-client",()=>({currentJazzIdentity:vi.fn()}))
vi.mock("./jazz-canvas-api",async original=>({
  ...(await original<typeof import("./jazz-canvas-api")>()),loadJazzCanvas:vi.fn(),patchJazzCanvasMarkdown:vi.fn(),formatJazzCanvasEntity:vi.fn(),
}))
vi.mock("@/features/local-stores",async original=>({
  ...(await original<typeof import("@/features/local-stores")>()),getLocalStores:vi.fn(),
}))

for(const {label,make} of engineCases)describe("Wave99 two-note conflict review "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  for(const decision of ["keep-current","apply-draft"] as const)it(decision+" consumes only A and leaves committed B exact",async()=>{
    const {a,b}=await saveInterleaved(record),rows=[...a,b],server=backend(rows,{conflictAt:1})
    setOnline(true);await replayOfflineMarkdown(scope)
    const suffix=await queue.list(scope),savedB=server.current(second.id)
    expect(suffix).toEqual([{...a[1],state:"conflict",mixedStale:true},a[2]])
    expect(savedB.version).toBe(2);expect(readOfflineNoteBody(savedB.payload)).toBe(bodyB)
    const review=await reviewOfflineMixedConflict(scope,suffix)
    expect(review.entries.every(row=>row.entityId===note.id)).toBe(true)
    expect(review.current).toMatchObject({version:3,title:"Remote A title",body,position:{x:40,y:40},size:{width:320,height:180}})
    expect(review.proposed).toEqual({title:"Remote A title",body,position:move,size:resize})
    // Cancel is no resolution call, just discard the review and reopen.
    expect(await queue.list(scope)).toEqual(suffix)
    const reopened=await reviewOfflineMixedConflict(scope,suffix)
    expect(reopened).toEqual(review)
    const calls=[...server.calls]
    const replacement=await resolveOfflineMixedConflict(scope,reopened,decision)
    if(decision==="keep-current"){
      expect(replacement).toBeNull();expect(await queue.list(scope)).toEqual([])
      await replayOfflineMarkdown(scope);expect(server.calls).toEqual(calls)
      expect(server.current(note.id).version).toBe(3)
    }else{
      expect(replacement?.map(r=>r.patch)).toEqual([a[1].patch,a[2].patch])
      expect(replacement?.map(r=>r.expectedVersion)).toEqual([3,4])
      rows.push(...replacement!)
      await replayOfflineMarkdown(scope);expect(await queue.list(scope)).toEqual([])
      expect(server.calls).toEqual([...calls,...replacement!.map(r=>r.requestId)])
      expect(server.current(note.id).version).toBe(5)
    }
    await expect(resolveOfflineMixedConflict(scope,review,"keep-current")).rejects.toThrow()
    expect(server.current(second.id)).toEqual(savedB)
    expect(server.calls.filter(id=>id===b.requestId)).toHaveLength(1)
  })
})
