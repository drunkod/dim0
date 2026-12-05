import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
import {engineCases} from "@/test/engines"
import type {StorageEngine} from "../persist/local/engine"
import type {JazzBoardReplicaRecord} from "../persist/local/idb"
import {forgetOfflineIdentity} from "./jazz-offline-identity"
import {JazzNoteOutbox} from "./jazz-note-outbox"
import {replayOfflineMarkdown,readOfflineNoteBody} from "./jazz-offline-markdown"
import {scope,note,second,body,bodyB,setOnline,prepare,setup,saveInterleaved,backend} from "./jazz-offline-cross-note-fixture"
vi.mock("./jazz-auth-client",()=>({currentJazzIdentity:vi.fn()}))
vi.mock("./jazz-canvas-api",async original=>({
  ...(await original<typeof import("./jazz-canvas-api")>()),loadJazzCanvas:vi.fn(),patchJazzCanvasMarkdown:vi.fn(),formatJazzCanvasEntity:vi.fn(),
}))
vi.mock("@/features/local-stores",async original=>({
  ...(await original<typeof import("@/features/local-stores")>()),getLocalStores:vi.fn(),
}))

for(const {label,make} of engineCases)describe("Wave99 two-note replay "+label,()=>{
  let engine:StorageEngine,record:JazzBoardReplicaRecord,queue:JazzNoteOutbox
  beforeEach(async()=>{vi.clearAllMocks();engine=await make();setup(engine);record=await prepare(engine);queue=new JazzNoteOutbox(engine)})
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  for(const lose of [false,true])it("known conflict isolates A, unknown transport stops pass; lost ack="+lose,async()=>{
    const {a,b}=await saveInterleaved(record),server=backend([...a,b],{conflictAt:1})
    expect(await queue.list(scope)).toEqual([...a,b])
    if(lose)server.loseOnce(a[0].requestId)
    setOnline(true)
    if(lose){
      await replayOfflineMarkdown(scope)
      expect(await queue.list(scope)).toEqual([...a,b])
      expect(server.calls).toEqual([a[0].requestId])
      expect(server.current(note.id).version).toBe(3)
      expect(server.current(second.id)).toEqual(second)
    }
    await replayOfflineMarkdown(scope)
    const suffix=[{...a[1],state:"conflict",mixedStale:true},a[2]]
    expect(await queue.list(scope)).toEqual(suffix)
    expect(server.calls).toEqual([...(lose?[a[0].requestId]:[]),a[0].requestId,a[1].requestId,b.requestId])
    expect(server.current(note.id).version).toBe(3)
    expect(readOfflineNoteBody(server.current(note.id).payload)).toBe(body)
    expect(server.current(second.id).version).toBe(2)
    expect(readOfflineNoteBody(server.current(second.id).payload)).toBe(bodyB)
    expect(server.receipts.size).toBe(2)
    const calls=[...server.calls],committed=server.current(second.id)
    await replayOfflineMarkdown(scope)
    expect(await queue.list(scope)).toEqual(suffix)
    expect(server.calls).toEqual(calls);expect(server.current(second.id)).toEqual(committed)
  })
})
