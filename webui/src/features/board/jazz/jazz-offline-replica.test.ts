import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import { engineCases } from "@/test/engines"
import type { StorageEngine } from "../persist/local/engine"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import { createHash } from "node:crypto"
import { JazzOfflineReplica, offlineAssetDataUrl, offlineReplicaIsComplete, referencedOfflineAssetIds } from "./jazz-offline-replica"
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

const imageScope={...scope,boardId:"12345678-1234-4123-8123-123456789abc"}
const makeAsset=(boardId:string,mime:"image/png"|"image/jpeg",bytes:Uint8Array)=>{
  const sha256=createHash("sha256").update(bytes).digest("hex"),hex=createHash("sha256").update("dim0.canvas-asset.v1:"+boardId+":"+sha256).digest("hex").slice(0,32).split("")
  hex[12]="5";hex[16]=((parseInt(hex[16],16)&3)|8).toString(16)
  const raw=hex.join(""),assetId=[raw.slice(0,8),raw.slice(8,12),raw.slice(12,16),raw.slice(16,20),raw.slice(20)].join("-")
  return {assetId,mime,base64:Buffer.from(bytes).toString("base64"),sha256,byteLength:bytes.length}
}
const png=makeAsset(imageScope.boardId,"image/png",Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAWJVMogAAAAASUVORK5CYII=","base64"))
const jpg=makeAsset(imageScope.boardId,"image/jpeg",new Uint8Array([255,216,255,1,2,3]))
const assets=[png,jpg].sort((a,b)=>a.assetId.localeCompare(b.assetId))
const url=(assetId:string)=>"/patchboard-private/api/assets?board_id="+imageScope.boardId+"&asset_id="+assetId
const imageRecord=(id:string,parentId:string|null,assetId:string):JazzCanvasRecord=>({
  ...node(id,parentId,"","image"),boardId:imageScope.boardId,
  payload:{id,graphUid:imageScope.boardId,type:"note",parentId,style:{type:"image"},properties:{imageUrl:{type:"image",image:{url:url(assetId)}}}},
})
const imageSnapshot:JazzCanvasSnapshot={board_id:imageScope.boardId,role:"owner",entities:[
  {...node("folder",null,"Folder","folder"),boardId:imageScope.boardId,payload:{id:"folder",graphUid:imageScope.boardId,type:"note",style:{type:"folder"}}},
  imageRecord("image-a","folder",png.assetId),imageRecord("image-b",null,jpg.assetId),imageRecord("duplicate",null,png.assetId),
  {...node("sheet",null,"","sheet"),boardId:imageScope.boardId,payload:{id:"sheet",graphUid:imageScope.boardId,type:"note",style:{type:"sheet"},content:{markdown:"![local]("+url(png.assetId)+")"}}},
]}

for(const {label,make} of engineCases)describe("Jazz offline image sidecars ("+label+")",()=>{
  let engine:StorageEngine
  beforeEach(async()=>{engine=await make()})
  afterEach(()=>{engine.close();vi.restoreAllMocks()})
  it("atomically stores unique root, nested and Markdown image bytes and scopes lookup",async()=>{
    const repo=new JazzOfflineReplica(engine)
    expect(referencedOfflineAssetIds(imageSnapshot)).toEqual(assets.map(a=>a.assetId))
    await repo.save(imageScope,"Image board",imageSnapshot,assets)
    const row=(await repo.read(imageScope))!
    expect(row.assets).toEqual(assets)
    expect(offlineReplicaIsComplete(row)).toBe(true)
    const net=vi.spyOn(globalThis,"fetch")
    expect(offlineAssetDataUrl(row,imageScope,png.assetId)).toBe("data:image/png;base64,"+png.base64)
    expect(offlineAssetDataUrl(row,{...imageScope,subjectId:"other"},png.assetId)).toBeNull()
    expect(offlineAssetDataUrl(row,{...imageScope,accountId:"other"},png.assetId)).toBeNull()
    expect(offlineAssetDataUrl(row,{...imageScope,boardId:"other"},png.assetId)).toBeNull()
    expect(await repo.read({...imageScope,subjectId:"other"})).toBeNull()
    expect(await repo.read({...imageScope,accountId:"other"})).toBeNull()
    expect(net).not.toHaveBeenCalled()
  })
  it("rejects missing, extra, malformed and corrupted sidecars without replacing the prior complete record",async()=>{
    const repo=new JazzOfflineReplica(engine)
    await repo.save(imageScope,"Original",imageSnapshot,assets)
    const previous=await repo.read(imageScope)
    const invalid=[[],[assets[0]],[...assets,assets[0]],assets.slice().reverse(),[{...assets[0],base64:"not-base64"},assets[1]],[{...assets[0],sha256:"0".repeat(64)},assets[1]],[{...assets[0],byteLength:assets[0].byteLength+1},assets[1]]]
    for(const rows of invalid){
      await expect(repo.save(imageScope,"Invalid",imageSnapshot,rows)).rejects.toThrow()
      expect(await repo.read(imageScope)).toEqual(previous)
    }
    const oversized={...imageSnapshot,entities:[...imageSnapshot.entities,{...imageRecord("huge",null,png.assetId),payload:{...imageRecord("huge",null,png.assetId).payload,content:{markdown:"x".repeat(8*1024*1024)}}}]}
    await expect(repo.save(imageScope,"Too big",oversized,assets)).rejects.toThrow("device limit")
    expect(await repo.read(imageScope)).toEqual(previous)
    const corrupt={...previous!,assets:[{...assets[0],sha256:"0".repeat(64)},assets[1]]}
    await engine.put("jazz_board_replicas",corrupt)
    expect(await repo.read(imageScope)).toBeNull()
  })
  it("reads legacy image rows without making them complete and removes only scoped bytes",async()=>{
    const repo=new JazzOfflineReplica(engine),id=JSON.stringify([imageScope.subjectId,imageScope.accountId,imageScope.boardId])
    await engine.put("jazz_board_replicas",{...imageScope,id,title:"Legacy",downloadedAt:1,snapshot:imageSnapshot})
    const old=(await repo.read(imageScope))!
    expect(offlineReplicaIsComplete(old)).toBe(false)
    expect(offlineAssetDataUrl(old,imageScope,png.assetId)).toBeNull()
    await repo.save(imageScope,"New",imageSnapshot,assets)
    await repo.save({...imageScope,subjectId:"other"},"Other",imageSnapshot,assets)
    await repo.remove(imageScope)
    expect(await repo.read(imageScope)).toBeNull()
    expect((await repo.read({...imageScope,subjectId:"other"}))?.assets).toEqual(assets)
    await repo.save(imageScope,"New",imageSnapshot,assets)
    await repo.clearIdentity(imageScope)
    expect(await repo.read(imageScope)).toBeNull()
    expect((await repo.read({...imageScope,subjectId:"other"}))?.assets).toEqual(assets)
  })
})

it("restores image bytes from a closed and reopened IndexedDB database",async()=>{
  const name="jazz-offline-images-"+crypto.randomUUID(),first=await IndexedDbEngine.open(name)
  await new JazzOfflineReplica(first).save(imageScope,"Image board",imageSnapshot,assets)
  first.close()
  const second=await IndexedDbEngine.open(name)
  try{
    const row=(await new JazzOfflineReplica(second).read(imageScope))!
    expect(row.assets).toEqual(assets)
    expect(offlineAssetDataUrl(row,imageScope,jpg.assetId)).toBe("data:image/jpeg;base64,"+jpg.base64)
  }finally{second.close()}
})
