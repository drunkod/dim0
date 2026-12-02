import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { InMemoryEngine } from "../persist/local/in-memory-engine"
import { JazzOfflineReplica } from "./jazz-offline-replica"
import { listOfflineBoards, openOfflineBoard, offlineLayer } from "./jazz-offline-access"
import { JazzCanvasApiError, type JazzCanvasSnapshot } from "./jazz-canvas-api"
import { rememberVerifiedOfflineIdentity, readOfflineIdentity, forgetOfflineIdentity } from "./jazz-offline-identity"

const actor={id:"subject-a",accountId:"account-a",name:"A"}
const scope={subjectId:actor.id,accountId:actor.accountId,boardId:"board-a"}
const node=(id:string,parentId:string|null,type:string)=>({id,boardId:scope.boardId,kind:"node" as const,version:1,updatedBy:actor.accountId,
  payload:{id,graphUid:scope.boardId,type:"note",parentId,style:{type},label:{markdown:id},content:{markdown:id+" body"}}})
const snapshot:JazzCanvasSnapshot={board_id:scope.boardId,role:"owner",entities:[node("folder",null,"folder"),node("root",null,"rectangle"),node("child","folder","sheet")]}

describe("explicit offline access",()=>{
  let engine:InMemoryEngine,repo:JazzOfflineReplica
  let online:boolean
  const identity=vi.fn(async()=>actor)
  const directory=vi.fn(async()=>[{board_id:scope.boardId,title:"Board A",role:"owner"}])
  const getSnapshot=vi.fn(async()=>snapshot)
  const deps=()=>({repository:repo,online:()=>online,boundIdentity:readOfflineIdentity,identity,directory,snapshot:getSnapshot})
  beforeEach(async()=>{
    const storage = new Map<string,string>()
    vi.stubGlobal("localStorage", {
      getItem: (key:string)=>storage.get(key)??null,
      setItem: (key:string,value:string)=>storage.set(key,value),
      removeItem: (key:string)=>storage.delete(key),
    })
    engine=new InMemoryEngine();repo=new JazzOfflineReplica(engine);online=false
    vi.clearAllMocks();rememberVerifiedOfflineIdentity(scope)
    await repo.save(scope,"Board A",snapshot)
  })
  afterEach(()=>{forgetOfflineIdentity();engine.close();vi.restoreAllMocks();vi.unstubAllGlobals()})
  it("reads exact root and nested layers without an online identity call",async()=>{
    expect((await listOfflineBoards(deps())).map(row=>row.boardId)).toEqual([scope.boardId])
    const row=(await openOfflineBoard(scope.boardId,deps()))!
    expect(offlineLayer(row,null)?.nodes.map(n=>n.id)).toEqual(["folder","root"])
    expect(offlineLayer(row,"folder")?.nodes.map(n=>n.id)).toEqual(["child"])
    expect(offlineLayer(row,"root")).toBeNull()
    expect(offlineLayer(row,"unknown")).toBeNull()
    expect(identity).not.toHaveBeenCalled();expect(directory).not.toHaveBeenCalled();expect(getSnapshot).not.toHaveBeenCalled()
  })
  it("does not list or read another account or signed-out identity",async()=>{
    rememberVerifiedOfflineIdentity({subjectId:"subject-b",accountId:"account-b"})
    expect(await listOfflineBoards(deps())).toEqual([])
    expect(await openOfflineBoard(scope.boardId,deps())).toBeNull()
    forgetOfflineIdentity()
    expect(await listOfflineBoards(deps())).toEqual([])
    expect(await repo.read(scope)).not.toBeNull()
  })
  it("does not fall back on online identity or authorization errors",async()=>{
    online=true
    identity.mockRejectedValueOnce(new Error("network down"))
    await expect(listOfflineBoards(deps())).rejects.toThrow("network down")
    getSnapshot.mockRejectedValueOnce(new JazzCanvasApiError(403,"load"))
    expect(await openOfflineBoard(scope.boardId,deps())).toBeNull()
    expect(await repo.read(scope)).toBeNull()
  })
  it("removes revoked rows from the verified directory",async()=>{
    online=true
    directory.mockResolvedValueOnce([])
    expect(await listOfflineBoards(deps())).toEqual([])
    expect(await repo.read(scope)).toBeNull()
  })
  it("rejects a response delivered after the binding changes",async()=>{
    online=true
    getSnapshot.mockImplementationOnce(async()=>{
      rememberVerifiedOfflineIdentity({subjectId:"subject-b",accountId:"account-b"})
      return snapshot
    })
    expect(await openOfflineBoard(scope.boardId,deps())).toBeNull()
  })
})
