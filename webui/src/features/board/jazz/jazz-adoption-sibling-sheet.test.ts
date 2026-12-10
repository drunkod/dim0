import {afterEach,expect,it,vi} from "vitest"
import {asNodeId,type OpBatch} from "@canvas-harness/core"
import type {BoardContent} from "../model"
import {BoardPersistence} from "../persist/local/board-persistence"
import {BoardRegistry,newLocalBoard} from "../persist/local/board-registry"
import {IndexedDbEngine} from "../persist/local/indexeddb-engine"
import {createLocalStores,getLocalStores} from "@/features/local-stores"
import {currentJazzIdentity} from "./jazz-auth-client"
import {captureEntities,promoteLocalJazzBoard,adoptionSnapshotHash,expectedAdoptionTail} from "./promote-local-jazz-board"
import {validateProtectedAdoptionTail,type JazzAdoptionCommand,type JazzAdoptionReconcileCommand} from "./jazz-board-adoption"

vi.mock("@/features/local-stores",async original=>({
  ...(await original<typeof import("@/features/local-stores")>()),getLocalStores:vi.fn(),
}))
vi.mock("./jazz-auth-client",()=>({currentJazzIdentity:vi.fn()}))
const identity={id:crypto.randomUUID(),accountId:crypto.randomUUID(),name:"Fixture owner"}
const fixture=()=>{
  const meta=newLocalBoard("Root Sheet with two sibling leaves",1000),boardId=meta.id
  const rootId=crypto.randomUUID().replace(/-/g,""),middleId=crypto.randomUUID().replace(/-/g,""),childId=crypto.randomUUID().replace(/-/g,"")
  const make=(id:string,parentId:string|null,content:string)=>({
    id,type:"sheet",x:1,y:2,w:100,h:80,z:0,angle:0,content,style:{},groups:[],
    data:{noteType:"note",styleType:"sheet",version:1,graphUid:boardId,properties:{},parentId,label:{markdown:id}},
  }) as unknown as BoardContent["nodes"][number]
  const content:BoardContent={schemaVersion:1 as BoardContent["schemaVersion"],nodes:[
    make(rootId,null,"Root body\n\n:::page "+middleId+"\nFirst sibling\n:::\n\n:::page "+childId+"\nSecond sibling\n:::"),
    make(middleId,rootId,"Untouched sibling body"),
    make(childId,rootId,"Original local subpage body"),
  ],edges:[],groups:[]}
  return {meta,boardId,rootId,middleId,childId,content}
}
const versioned=(rows:JazzAdoptionCommand["entities"]):JazzAdoptionReconcileCommand["previous"]=>rows.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
const setup=(engine:IndexedDbEngine)=>{
  vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
  vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
  vi.stubGlobal("navigator",{locks:{request:async(_name:string,_options:unknown,run:(lock:object)=>Promise<unknown>)=>run({})}})
}
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks()})

it("admits exact converted Sheet IDs, rejects missing parent and extra participant before journal save, keeps source recoverable",async()=>{
  const dbName="wave130-adoption-sibling-sheet-admission-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(dbName)
  const {meta,boardId,rootId,middleId,childId,content}=fixture()
  let persistence=new BoardPersistence(boardId,{engine})
  try{
    await new BoardRegistry({engine}).createBoard(meta)
    await engine.put("snapshots",{content,seq:4},boardId)
    const capture=await persistence.captureForAdoption()
    const rows=captureEntities(capture.content,boardId,capture.documents)
    expect(rows.map(row=>row.payload.id)).toEqual([rootId,middleId,childId])
    expect(rows[1].payload.sheetParentId).toBe(rootId)
    expect(rows[2].payload.sheetParentId).toBe(rootId)
    expect(rows.slice(1).every(row=>!Object.hasOwn(row.payload,"parentId"))).toBe(true)
    expect(rows[2].payload.content).toMatchObject({markdown:"Original local subpage body"})
    const initial:JazzAdoptionCommand={boardId,actorId:identity.accountId,title:meta.title,requestId:"initial",capturedSeq:capture.seq,entities:rows}
    const previous=versioned(rows)
    expect(()=>validateProtectedAdoptionTail(initial,previous,rows)).not.toThrow()
    expect(()=>validateProtectedAdoptionTail(initial,previous,rows.slice().reverse())).not.toThrow()
    const bad=structuredClone(content)
    for(let i=0;i<2;i++)bad.nodes.push({...bad.nodes[1]!,id:asNodeId(crypto.randomUUID().replace(/-/g,""))})
    await engine.put("snapshots",{content:bad,seq:5},boardId)
    setup(engine)
    const send=vi.fn();vi.stubGlobal("fetch",send)
    await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow(/reconciliation slice/)
    expect(send).not.toHaveBeenCalled()
    expect(await engine.get("sync_meta",boardId)).toBeUndefined()
    expect((await new BoardRegistry({engine}).getBoard(boardId))?.kind).toBe("local-only")
    persistence.close();engine.close();engine=await IndexedDbEngine.open(dbName);persistence=new BoardPersistence(boardId,{engine})
    expect((await persistence.captureForAdoption()).content).toEqual(bad)
    expect(await engine.get("sync_meta",boardId)).toBeUndefined()
  }finally{persistence.close();engine.close()}
})

for(const edited of [false,true])it("production sibling frozen initial and tail replay, receipt-bound cutover, leaf edited="+edited,async()=>{
  const dbName="wave130-adoption-sibling-sheet-replay-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(dbName)
  const {meta,boardId,rootId,middleId,childId,content}=fixture()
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
        if(edited){
          const batch={id:crypto.randomUUID(),clientId:"second-local-tab",ts:1001,origin:"history",
            ops:[{type:"node.update",id:asNodeId(childId),patch:{content:"Edited while acknowledgement held"},prev:{content:"Original local subpage body"}}]} as OpBatch
          persistence.record(batch);await persistence.flush()
        }
        throw Error("Lost initial acknowledgement")
      }
      expect(body).toBe(initialBytes[0]);expect(command).toEqual(first)
      return Response.json({boardId,adopted:true,replayed:true,capturedSeq:first.capturedSeq,entityCount:3})
    }
    if(url.endsWith("/boards/adopt/reconcile")){
      expect(edited).toBe(true)
      const command=JSON.parse(body) as JazzAdoptionReconcileCommand
      tailBytes.push(body)
      if(!tail){
        tail=structuredClone(command)
        expect(tail.initial).toEqual(first);expect(tail.previous).toEqual(canonical)
        expect(tail.entities.find(r=>r.payload.id===childId)?.payload.sheetParentId).toBe(rootId)
        expect(tail.entities.find(r=>r.payload.id===middleId)?.payload.sheetParentId).toBe(rootId)
        for(const id of [rootId,middleId])expect(tail.entities.find(r=>r.payload.id===id)).toEqual(first!.entities.find(r=>r.payload.id===id))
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
      const rows=canonicalReads===1?canonical.map(row=>row.payload.id===middleId?{...row,payload:{...row.payload,sheetParentId:childId}}:row):canonical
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
    await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow("The Jazz board changed independently.")
    const unchanged=await engine.get("sync_meta",boardId)
    await checkLocal();await reopen();expect(await engine.get("sync_meta",boardId)).toEqual(unchanged)
    const result=await promoteLocalJazzBoard(boardId,identity)
    expect(result).toEqual({boardId,capturedSeq:edited?5:4})
    expect((await registry().getBoard(boardId))).toMatchObject({id:boardId,kind:"synced",jazzAdoptedAccountId:identity.accountId})
    expect(new Set(initialBytes).size).toBe(1);expect(initialBytes).toHaveLength(edited?5:4)
    expect(tailBytes).toHaveLength(edited?2:0);if(edited)expect(tailBytes[0]).toBe(tailBytes[1])
    expect(verifyCalls).toEqual(Array(3).fill(initialBytes[0]));expect(canonicalReads).toBe(2)
    for(const id of [rootId,middleId])expect(canonical.find(r=>r.payload.id===id)).toEqual(versioned(first!.entities).find(r=>r.payload.id===id))
    expect(canonical.find(r=>r.payload.id===childId)).toMatchObject({version:edited?2:1,payload:{sheetParentId:rootId,content:{markdown:edited?"Edited while acknowledgement held":"Original local subpage body"}}})
    expect((await persistence.captureForAdoption()).content.nodes.find(n=>n.id===childId)?.content).toBe(edited?"Edited while acknowledgement held":"Original local subpage body")
  }finally{persistence.close();engine.close()}
})


it("does not widen an already frozen two-record command when a sibling is added",async()=>{
  const name="wave130-frozen-pair-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(name)
  const {meta,boardId,rootId,middleId,childId,content}=fixture()
  const pair=structuredClone(content)
  pair.nodes=pair.nodes.filter(n=>n.id!==childId)
  pair.nodes[1]!.content="Original direct page"
  const first:JazzAdoptionCommand={boardId,actorId:identity.accountId,title:meta.title,requestId:"old-pair-request",capturedSeq:4,entities:captureEntities(pair,boardId)}
  const journal={initial:first,acknowledgedSeq:4,baseline:versioned(first.entities)}
  const frozen=JSON.stringify(first)
  let calls=0
  const send=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
    expect(String(input)).toBe("/patchboard-private/api/boards/adopt")
    expect(init?.body).toBe(frozen);calls++
    return Response.json({boardId,adopted:true,replayed:true,capturedSeq:4,entityCount:2})
  })
  let persistence=new BoardPersistence(boardId,{engine})
  try{
    await new BoardRegistry({engine}).createBoard(meta)
    await engine.put("snapshots",{content:pair,seq:4},boardId)
    await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:journal})
    // Model a legitimate newer local sibling page captured after the older
    // pair command froze; the old request must not gain a new participant.
    await engine.put("snapshots",{content,seq:5},boardId)
    persistence.close();engine.close();engine=await IndexedDbEngine.open(name);persistence=new BoardPersistence(boardId,{engine})
    setup(engine);vi.stubGlobal("fetch",send)
    await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow(/reconciliation slice/)
    expect(calls).toBe(1)
    expect(await engine.get("sync_meta",boardId)).toEqual({boardId,syncedSeq:0,jazzAdoption:journal})
    expect((await new BoardRegistry({engine}).getBoard(boardId))?.kind).toBe("local-only")
    const recovered=await persistence.captureForAdoption()
    expect(recovered.content).toEqual(content)
    const rows=captureEntities(recovered.content,boardId)
    expect(rows.find(r=>r.payload.id===middleId)?.payload.sheetParentId).toBe(rootId)
    expect(rows.find(r=>r.payload.id===childId)?.payload.sheetParentId).toBe(rootId)
  }finally{persistence.close();engine.close()}
})

it("retains a frozen straight-chain triple when a later local snapshot changes to siblings",async()=>{
  const name="wave130-frozen-chain-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(name)
  const {meta,boardId,rootId,middleId,childId,content}=fixture()
  const chain=structuredClone(content)
  chain.nodes[0]!.content="Root body\n\n:::page "+middleId+"\nFirst page\n:::"
  chain.nodes[1]!.content="Middle body\n\n:::page "+childId+"\nLeaf\n:::"
  chain.nodes[2]!.data={...chain.nodes[2]!.data!,parentId:middleId}
  const first:JazzAdoptionCommand={boardId,actorId:identity.accountId,title:meta.title,requestId:"old-chain-request",capturedSeq:4,entities:captureEntities(chain,boardId)}
  const journal={initial:first,acknowledgedSeq:4,baseline:versioned(first.entities)}
  const frozen=JSON.stringify(first)
  let calls=0
  const send=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
    expect(String(input)).toBe("/patchboard-private/api/boards/adopt")
    expect(init?.body).toBe(frozen);calls++
    return Response.json({boardId,adopted:true,replayed:true,capturedSeq:4,entityCount:3})
  })
  let persistence=new BoardPersistence(boardId,{engine})
  try{
    await new BoardRegistry({engine}).createBoard(meta)
    await engine.put("snapshots",{content:chain,seq:4},boardId)
    await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:journal})
    await engine.put("snapshots",{content,seq:5},boardId)
    persistence.close();engine.close();engine=await IndexedDbEngine.open(name);persistence=new BoardPersistence(boardId,{engine})
    setup(engine);vi.stubGlobal("fetch",send)
    await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow(/reconciliation slice/)
    expect(calls).toBe(1)
    expect(await engine.get("sync_meta",boardId)).toEqual({boardId,syncedSeq:0,jazzAdoption:journal})
    expect((await new BoardRegistry({engine}).getBoard(boardId))?.kind).toBe("local-only")
    expect((await persistence.captureForAdoption()).content).toEqual(content)
    expect(first.entities.find(r=>r.payload.id===childId)?.payload.sheetParentId).toBe(middleId)
    expect(captureEntities(content,boardId).find(r=>r.payload.id===childId)?.payload.sheetParentId).toBe(rootId)
  }finally{persistence.close();engine.close()}
})
