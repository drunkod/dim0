import {afterEach,expect,it,vi} from "vitest"
import {asNodeId,type OpBatch} from "@canvas-harness/core"
import type {BoardContent} from "../model"
import {BoardPersistence} from "../persist/local/board-persistence"
import {BoardRegistry,newLocalBoard} from "../persist/local/board-registry"
import {IndexedDbEngine} from "../persist/local/indexeddb-engine"
import {createLocalStores,getLocalStores} from "@/features/local-stores"
import {currentJazzIdentity} from "./jazz-auth-client"
import {promoteLocalJazzBoard,adoptionSnapshotHash,expectedAdoptionTail} from "./promote-local-jazz-board"
import {type JazzAdoptionCommand,type JazzAdoptionReconcileCommand} from "./jazz-board-adoption"

vi.mock("@/features/local-stores",async original=>({
  ...(await original<typeof import("@/features/local-stores")>()),getLocalStores:vi.fn(),
}))
vi.mock("./jazz-auth-client",()=>({currentJazzIdentity:vi.fn()}))
const identity={id:crypto.randomUUID(),accountId:crypto.randomUUID(),name:"Fixture owner"}
const fixture=()=>{
  const meta=newLocalBoard("Nested folder with three linked notes",1000),boardId=meta.id
  const outerId=crypto.randomUUID().replace(/-/g,""),folderId=crypto.randomUUID().replace(/-/g,""),rootId=crypto.randomUUID().replace(/-/g,""),childId=crypto.randomUUID().replace(/-/g,""),linkId=crypto.randomUUID().replace(/-/g,""),thirdId=crypto.randomUUID().replace(/-/g,""),secondLinkId=crypto.randomUUID().replace(/-/g,"")
  const make=(id:string,x:number,content:string)=>({
    id,type:"sheet",x,y:2,w:100,h:80,z:0,angle:0,content,style:{},groups:[],
    data:{noteType:"note",styleType:"sheet",version:1,graphUid:boardId,properties:{},parentId:folderId,label:{markdown:id}},
  }) as unknown as BoardContent["nodes"][number]
  const edge={id:linkId,pathStyle:"straight",z:1,source:{nodeId:rootId,localOffset:{x:100,y:40}},target:{nodeId:childId,localOffset:{x:0,y:40}},content:"Original connector",style:{strokeColor:"#abcdef"},groups:[],data:{version:1,createdAt:"2026-01-01T00:00:00.000Z",graphUid:boardId,parentId:folderId}} as unknown as BoardContent["edges"][number]
  const content:BoardContent={schemaVersion:1 as BoardContent["schemaVersion"],nodes:[
    {...make(folderId,1,""),type:"folder",data:{...make(folderId,1,"").data,styleType:"folder",parentId:outerId,label:{markdown:"Original folder"}}} as BoardContent["nodes"][number],
    {...make(outerId,1,""),type:"folder",data:{...make(outerId,1,"").data,styleType:"folder",parentId:null,label:{markdown:"Outer folder"}}} as BoardContent["nodes"][number],
    make(rootId,1,"Untouched note body"),
    make(childId,200,"Original local subpage body"),
    make(thirdId,400,"Third unchanged note"),
  ],edges:[edge,{...structuredClone(edge),id:secondLinkId as typeof edge.id,source:{nodeId:asNodeId(childId),localOffset:{x:100,y:40}},target:{nodeId:asNodeId(thirdId),localOffset:{x:0,y:40}},content:"Second connector",z:2}],groups:[]}
  return {meta,boardId,outerId,folderId,rootId,childId,linkId,thirdId,secondLinkId,content}
}

const versioned=(rows:JazzAdoptionCommand["entities"]):JazzAdoptionReconcileCommand["previous"]=>rows.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
const setup=(engine:IndexedDbEngine)=>{
  vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
  vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
  vi.stubGlobal("navigator",{locks:{request:async(_name:string,_options:unknown,run:(lock:object)=>Promise<unknown>)=>run({})}})
}
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks()})

it("production linked folder two body edits: exact frozen initial/tail and all-seven cutover fence",async()=>{
  const edited=true
  const dbName="wave136-adoption-nested-linked-replay-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(dbName)
  const {meta,boardId,outerId,folderId,rootId,childId,linkId,thirdId,secondLinkId,content}=fixture()
  let persistence=new BoardPersistence(boardId,{engine})
  let first:JazzAdoptionCommand|undefined,tail:JazzAdoptionReconcileCommand|undefined
  let canonical:ReturnType<typeof versioned>=[],tailHash:string|undefined,canonicalReads=0
  const initialBytes:string[]=[],tailBytes:string[]=[],verifyCalls:string[]=[]
  const registry=()=>new BoardRegistry({engine})
  const checkLocal=async()=>expect((await registry().getBoard(boardId))?.kind).toBe("local-only")
  const send=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
    const url=String(input),body=init?.body as string
    if(url.endsWith("/boards/adopt")){
      const command=JSON.parse(body) as JazzAdoptionCommand
      initialBytes.push(body)
      if(!first){
        first=structuredClone(command);canonical=versioned(first.entities)
        expect(first.entities).toHaveLength(7)
        expect(first.entities.find(r=>r.payload.id===outerId)?.payload.parentId).toBeNull()
        expect(first.entities.find(r=>r.payload.id===folderId)?.payload.parentId).toBe(outerId)
        const batch={id:crypto.randomUUID(),clientId:"second-local-tab",ts:1001,origin:"history",
          ops:[{type:"node.update",id:asNodeId(childId),patch:{content:"Edited while acknowledgement held"},prev:{content:"Original local subpage body"}},
            {type:"node.update",id:asNodeId(rootId),patch:{content:"Second note saved while held"},prev:{content:"Untouched note body"}}]} as OpBatch
        persistence.record(batch);await persistence.flush()
        throw Error("Lost initial acknowledgement")
      }
      expect(body).toBe(initialBytes[0]);expect(command).toEqual(first)
      return Response.json({boardId,adopted:true,replayed:true,capturedSeq:first.capturedSeq,entityCount:7})
    }
    if(url.endsWith("/boards/adopt/reconcile")){
      expect(edited).toBe(true)
      const command=JSON.parse(body) as JazzAdoptionReconcileCommand
      tailBytes.push(body)
      if(!tail){
        tail=structuredClone(command)
        expect(tail.initial).toEqual(first);expect(tail.previous).toEqual(canonical)
        for(const id of [outerId,folderId,linkId,thirdId,secondLinkId])expect(tail.entities.find(r=>r.payload.id===id)).toEqual(first!.entities.find(r=>r.payload.id===id))
        for(const [id,body] of [[childId,"Edited while acknowledgement held"],[rootId,"Second note saved while held"]]){
          const original=first!.entities.find(r=>r.payload.id===id)!
          const after=tail.entities.find(r=>r.payload.id===id)!
          expect(after.payload.parentId).toBe(folderId)
          expect({...after,payload:{...after.payload,version:original.payload.version,content:original.payload.content}}).toEqual(original)
          expect(after.payload.content).toMatchObject({markdown:body})
        }
        canonical=expectedAdoptionTail(canonical,tail.entities);tailHash=await adoptionSnapshotHash(canonical)
        throw Error("Lost tail acknowledgement")
      }
      expect(body).toBe(tailBytes[0]);expect(command).toEqual(tail)
      return Response.json({replayed:true,receiptId:"tail-receipt",capturedSeq:tail.capturedSeq,snapshotHash:tailHash})
    }
    if(url.endsWith("/boards/adopt/verify-capture")){
      await checkLocal()
      expect(body).toBe(initialBytes[0]);verifyCalls.push(body)
      const headers=new Headers(init?.headers)
      expect(headers.get("x-adoption-captured-seq")).toBe(edited?String(tail!.capturedSeq):null)
      expect(headers.get("x-adoption-snapshot-hash")).toBe(edited?tailHash:null)
      // One explicitly failed verifier after commit cannot switch authority.
      if(verifyCalls.length===1)return Response.json({error:"Canvas version conflict"},{status:409})
      return Response.json({boardId,verified:true,documentCount:0})
    }
    if(url.includes("/canvas?board_id=")){
      await checkLocal()
      expect(url.endsWith(boardId)).toBe(true)
      canonicalReads++
      // Every one of the seven rows participates in the cutover fence.
      const corruptId=[outerId,folderId,rootId,childId,linkId,thirdId,secondLinkId][canonicalReads-1]
      const rows=corruptId?canonical.map(row=>row.payload.id===corruptId?{...row,payload:{...row.payload,label:{markdown:"Independent change"}}}:row):canonical
      return Response.json({board_id:boardId,role:"owner",entities:rows.map(row=>({...row,id:row.payload.id,boardId,updatedBy:identity.accountId}))})
    }
    throw Error("Unexpected route "+url)
  })
  const reopen=async()=>{
    persistence.close();engine.close();engine=await IndexedDbEngine.open(dbName);persistence=new BoardPersistence(boardId,{engine});setup(engine)
  }
  try{
    await registry().createBoard(meta);await engine.put("snapshots",{content,seq:4},boardId)
    setup(engine);vi.stubGlobal("fetch",send)
    await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow("Lost initial acknowledgement")
    const firstJournal=await engine.get("sync_meta",boardId);expect(firstJournal).toMatchObject({jazzAdoption:{initial:first}})
    await checkLocal();await reopen();expect(await engine.get("sync_meta",boardId)).toEqual(firstJournal)
    if(edited){
      await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow("Lost tail acknowledgement")
      const pending=await engine.get("sync_meta",boardId)
      expect(pending).toMatchObject({jazzAdoption:{initial:first,pending:{command:tail,state:"pending"}}})
      await checkLocal();await reopen();expect(await engine.get("sync_meta",boardId)).toEqual(pending)
    }
    await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow(/HTTP 409/)
    const retained=await engine.get("sync_meta",boardId)
    await checkLocal();await reopen();expect(await engine.get("sync_meta",boardId)).toEqual(retained)
    for(let i=0;i<7;i++){
      await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow("The Jazz board changed independently.")
      const unchanged=await engine.get("sync_meta",boardId)
      await checkLocal();await reopen();expect(await engine.get("sync_meta",boardId)).toEqual(unchanged)
    }
    const result=await promoteLocalJazzBoard(boardId,identity)
    expect(result).toEqual({boardId,capturedSeq:edited?5:4})
    expect((await registry().getBoard(boardId))).toMatchObject({id:boardId,kind:"synced",jazzAdoptedAccountId:identity.accountId})
    expect(new Set(initialBytes).size).toBe(1);expect(initialBytes).toHaveLength(edited?11:10)
    expect(tailBytes).toHaveLength(edited?2:0);if(edited)expect(tailBytes[0]).toBe(tailBytes[1])
    expect(verifyCalls).toEqual(Array(9).fill(initialBytes[0]));expect(canonicalReads).toBe(8)
    for(const id of [outerId,folderId,linkId,thirdId,secondLinkId])expect(canonical.find(r=>r.payload.id===id)).toEqual(versioned(first!.entities).find(r=>r.payload.id===id))
    expect(canonical.find(r=>r.payload.id===childId)).toMatchObject({version:edited?2:1,payload:{parentId:folderId,content:{markdown:edited?"Edited while acknowledgement held":"Original local subpage body"}}})
    expect(canonical.find(r=>r.payload.id===rootId)).toMatchObject({version:2,payload:{parentId:folderId,content:{markdown:"Second note saved while held"}}})
    const local=await persistence.captureForAdoption()
    expect(local.content.nodes.find(n=>n.id===childId)?.content).toBe("Edited while acknowledgement held")
    expect(local.content.nodes.find(n=>n.id===rootId)?.content).toBe("Second note saved while held")
  }finally{persistence.close();engine.close()}
})
