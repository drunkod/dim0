import {afterEach,expect,it,vi} from "vitest"
import {asNodeId,type OpBatch} from "@canvas-harness/core"
import type {BoardContent} from "../model"
import {BoardPersistence} from "../persist/local/board-persistence"
import {BoardRegistry,newLocalBoard} from "../persist/local/board-registry"
import {IndexedDbEngine} from "../persist/local/indexeddb-engine"
import {createLocalStores,getLocalStores} from "@/features/local-stores"
import {currentJazzIdentity} from "./jazz-auth-client"
import {captureEntities,promoteLocalJazzBoard,expectedAdoptionTail,adoptionSnapshotHash} from "./promote-local-jazz-board"
import {type JazzAdoptionCommand,type JazzAdoptionReconcileCommand} from "./jazz-board-adoption"

vi.mock("@/features/local-stores",async original=>({
  ...(await original<typeof import("@/features/local-stores")>()),getLocalStores:vi.fn(),
}))
vi.mock("./jazz-auth-client",()=>({currentJazzIdentity:vi.fn()}))
const identity={id:crypto.randomUUID(),accountId:crypto.randomUUID(),name:"Fixture owner"}
const fixture=()=>{
  const meta=newLocalBoard("Root folder with three linked notes",1000),boardId=meta.id
  const folderId=crypto.randomUUID().replace(/-/g,""),rootId=crypto.randomUUID().replace(/-/g,""),childId=crypto.randomUUID().replace(/-/g,""),linkId=crypto.randomUUID().replace(/-/g,""),thirdId=crypto.randomUUID().replace(/-/g,""),secondLinkId=crypto.randomUUID().replace(/-/g,"")
  const make=(id:string,x:number,content:string)=>({
    id,type:"sheet",x,y:2,w:100,h:80,z:0,angle:0,content,style:{},groups:[],
    data:{noteType:"note",styleType:"sheet",version:1,graphUid:boardId,properties:{},parentId:folderId,label:{markdown:id}},
  }) as unknown as BoardContent["nodes"][number]
  const edge={id:linkId,pathStyle:"straight",z:1,source:{nodeId:rootId,localOffset:{x:100,y:40}},target:{nodeId:childId,localOffset:{x:0,y:40}},content:"Original connector",style:{strokeColor:"#abcdef"},groups:[],data:{version:1,createdAt:"2026-01-01T00:00:00.000Z",graphUid:boardId,parentId:folderId}} as unknown as BoardContent["edges"][number]
  const content:BoardContent={schemaVersion:1 as BoardContent["schemaVersion"],nodes:[
    {...make(folderId,1,""),type:"folder",data:{...make(folderId,1,"").data,styleType:"folder",parentId:null,label:{markdown:"Original folder"}}} as BoardContent["nodes"][number],
    make(rootId,1,"Untouched note body"),
    make(childId,200,"Original local subpage body"),
    make(thirdId,400,"Third unchanged note"),
  ],edges:[edge,{...structuredClone(edge),id:secondLinkId as typeof edge.id,source:{nodeId:asNodeId(childId),localOffset:{x:100,y:40}},target:{nodeId:asNodeId(thirdId),localOffset:{x:0,y:40}},content:"Second connector",z:2}],groups:[]}
  return {meta,boardId,folderId,rootId,childId,linkId,thirdId,secondLinkId,content}
}

const versioned=(rows:JazzAdoptionCommand["entities"]):JazzAdoptionReconcileCommand["previous"]=>rows.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
const setup=(engine:IndexedDbEngine)=>{
  vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
  vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
  vi.stubGlobal("navigator",{locks:{request:async(_name:string,_options:unknown,run:(lock:object)=>Promise<unknown>)=>run({})}})
}
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks()})

// A pre-upgrade one-note pending command must be sent exactly as frozen.
it("replays a frozen one-note tail before rejecting a newer second participant, preserving both local bodies",async()=>{
  const name="wave135-frozen-one-participant-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(name)
  const {meta,boardId,rootId,childId,content}=fixture()
  let persistence=new BoardPersistence(boardId,{engine})
  const entities=captureEntities(content,boardId)
  const initial:JazzAdoptionCommand={boardId,actorId:identity.accountId,title:meta.title,requestId:"initial",capturedSeq:4,entities}
  const previous=versioned(entities)
  const changed=structuredClone(content)
  changed.nodes.find(n=>n.id===childId)!.content="Frozen first edit"
  const firstTail:JazzAdoptionReconcileCommand={initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"old-single-note-tail",entities:captureEntities(changed,boardId)}
  const baseline=expectedAdoptionTail(previous,firstTail.entities)
  const hash=await adoptionSnapshotHash(baseline)
  const journal={initial,acknowledgedSeq:4,baseline:previous,pending:{state:"pending",command:firstTail}}
  const sent:string[]=[]
  const send=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
    const url=String(input),body=init?.body as string
    sent.push(url)
    if(url.endsWith("/boards/adopt")){
      expect(body).toBe(JSON.stringify(initial))
      return Response.json({boardId,adopted:true,replayed:true,capturedSeq:4,entityCount:6})
    }
    if(url.endsWith("/boards/adopt/reconcile")){
      expect(body).toBe(JSON.stringify(firstTail))
      return Response.json({replayed:true,receiptId:"old-single-note-receipt",capturedSeq:5,snapshotHash:hash})
    }
    throw Error("Unexpected route "+url)
  })
  const reopen=async()=>{
    persistence.close();engine.close();engine=await IndexedDbEngine.open(name);persistence=new BoardPersistence(boardId,{engine});setup(engine)
  }
  try{
    await new BoardRegistry({engine}).createBoard(meta)
    await engine.put("snapshots",{content:changed,seq:5},boardId)
    await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:journal})
    const batch={id:crypto.randomUUID(),clientId:"late-local-tab",ts:1001,origin:"history",
      ops:[{type:"node.update",id:asNodeId(rootId),patch:{content:"Late second edit"},prev:{content:"Untouched note body"}}]} as OpBatch
    persistence.record(batch);await persistence.flush()
    await reopen()
    expect(await engine.get("sync_meta",boardId)).toMatchObject({jazzAdoption:journal})
    vi.stubGlobal("fetch",send)
    await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow(/reconciliation slice/)
    expect(sent).toEqual(["/patchboard-private/api/boards/adopt","/patchboard-private/api/boards/adopt/reconcile"])
    const acknowledged=await engine.get("sync_meta",boardId)
    expect(acknowledged).toMatchObject({jazzAdoption:{initial,acknowledgedSeq:5,baseline}})
    expect(acknowledged).not.toHaveProperty("jazzAdoption.pending")
    expect((await new BoardRegistry({engine}).getBoard(boardId))?.kind).toBe("local-only")
    await reopen()
    expect(await engine.get("sync_meta",boardId)).toEqual(acknowledged)
    const recovered=await persistence.captureForAdoption()
    expect(recovered.seq).toBe(6)
    expect(recovered.content.nodes.find(n=>n.id===childId)?.content).toBe("Frozen first edit")
    expect(recovered.content.nodes.find(n=>n.id===rootId)?.content).toBe("Late second edit")
    expect(recovered.content.edges).toEqual(content.edges)
    await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow(/reconciliation slice/)
    expect(sent.slice(2)).toEqual(["/patchboard-private/api/boards/adopt"])
    expect(await engine.get("sync_meta",boardId)).toEqual(acknowledged)
  }finally{persistence.close();engine.close()}
})
