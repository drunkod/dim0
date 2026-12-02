import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import { engineCases } from "@/test/engines"
import type { StorageEngine } from "../persist/local/engine"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import { JazzOfflineReplica } from "./jazz-offline-replica"
import { JazzNoteOutbox } from "./jazz-note-outbox"
import type { JazzCanvasRecord,JazzCanvasSnapshot } from "./jazz-canvas-api"

const scope={subjectId:"subject-a",accountId:"account-a",boardId:"board-a"}
const other={...scope,subjectId:"subject-b"}
const otherAccount={...scope,accountId:"account-b"}
const node=(id:string,parentId:string|null,markdown:string,style:string):JazzCanvasRecord=>({
  id,boardId:scope.boardId,kind:"node",version:2,updatedBy:scope.accountId,
  payload:{id,graphUid:scope.boardId,type:"note",parentId,style:{type:style},label:{markdown:id},content:{markdown}},
})
const snapshot:JazzCanvasSnapshot={board_id:scope.boardId,role:"owner",entities:[
  node("folder",null,"Folder","folder"),
  node("root",null,"Root note","rectangle"),
  node("nested","folder","Nested note","sheet"),
]}

for(const {label,make} of engineCases)describe("JazzOfflineReplica ("+label+")",()=>{
  let engine:StorageEngine
  beforeEach(async()=>{engine=await make()})
  afterEach(()=>{engine.close();vi.restoreAllMocks()})
  it("preserves all layers and isolates account, subject and board",async()=>{
    const repo=new JazzOfflineReplica(engine)
    await repo.save(scope,"Fixture board",snapshot)
    const result=await repo.read(scope)
    expect(result?.snapshot).toEqual(snapshot)
    expect(result?.snapshot.entities.find(e=>e.id==="nested")?.payload.parentId).toBe("folder")
    expect(await repo.read(other)).toBeNull()
    expect(await repo.read(otherAccount)).toBeNull()
    expect(await repo.read({...scope,boardId:"board-b"})).toBeNull()
    expect(await repo.list(other)).toEqual([])
    expect(await repo.list(scope)).toHaveLength(1)
    result!.snapshot.entities.length=0
    expect((await repo.read(scope))?.snapshot).toEqual(snapshot)
  })
  it("rejects foreign, duplicate, malformed and partial role snapshots before replacing",async()=>{
    const repo=new JazzOfflineReplica(engine)
    await repo.save(scope,"Fixture board",snapshot)
    for(const invalid of [{...snapshot,board_id:"foreign"},{...snapshot,role:undefined},
      {...snapshot,entities:[...snapshot.entities,snapshot.entities[0]]},
      {...snapshot,entities:[{...snapshot.entities[0],boardId:"foreign"}]},
      {...snapshot,entities:[{...snapshot.entities[0],version:0}]}]){
      await expect(repo.save(scope,"Invalid",invalid)).rejects.toThrow()
    }
    expect((await repo.read(scope))?.title).toBe("Fixture board")
    expect((await repo.read(scope))?.snapshot).toEqual(snapshot)
  })
  it("removes only the specified identity and board",async()=>{
    const repo=new JazzOfflineReplica(engine)
    await repo.save(scope,"Fixture board",snapshot)
    await repo.save(other,"Other subject",snapshot)
    await repo.save(otherAccount,"Other account",snapshot)
    await repo.remove(scope)
    expect(await repo.read(scope)).toBeNull()
    await repo.save(scope,"Fixture board",snapshot)
    await repo.clearIdentity(scope)
    expect(await repo.read(scope)).toBeNull()
    expect(await repo.read(other)).not.toBeNull()
    expect(await repo.read(otherAccount)).not.toBeNull()
  })
  it("reading never changes queued edits or accesses network",async()=>{
    const repo=new JazzOfflineReplica(engine)
    const outbox=new JazzNoteOutbox(engine)
    await repo.save(scope,"Fixture board",snapshot)
    const entry=await outbox.enqueue({...scope,entityId:"root",baseVersion:2,requestId:"draft",patch:{content_markdown:"Draft"}})
    const net=vi.spyOn(globalThis,"fetch")
    await repo.read(scope);await repo.list(scope)
    expect(net).not.toHaveBeenCalled()
    expect(await outbox.list(scope)).toEqual([entry])
  })
  it("does not return corrupt stored rows",async()=>{
    const repo=new JazzOfflineReplica(engine)
    await repo.save(scope,"Fixture board",snapshot)
    const row=(await repo.read(scope))!
    await engine.put("jazz_board_replicas",{...row,subjectId:"other"})
    expect(await repo.read(scope)).toBeNull()
    expect(await repo.list(scope)).toEqual([])
  })
})
describe("JazzOfflineReplica restart",()=>{
  it("restores exact board layers after reopening IndexedDB",async()=>{
    const name="jazz-board-replica-"+crypto.randomUUID()
    const first=await IndexedDbEngine.open(name)
    await new JazzOfflineReplica(first).save(scope,"Fixture board",snapshot)
    first.close()
    const second=await IndexedDbEngine.open(name)
    try{
      const repo=new JazzOfflineReplica(second)
      expect((await repo.read(scope))?.snapshot).toEqual(snapshot)
      expect(await repo.read(other)).toBeNull()
    }finally{second.close()}
  })
})
