import { describe,expect,it } from "vitest"
import { asNodeId,asBatchId,asClientId } from "@canvas-harness/core"
import { engineCases } from "@/test/engines"
import type { BoardContent } from "../../model"
import { IndexedDbEngine } from "./indexeddb-engine"
import { BoardPersistence } from "./board-persistence"
import { jazzAdoptionPayload,type JazzAdoptionCommand } from "../../jazz/jazz-board-adoption"
import { planLocalNoteMove,planLocalNoteMoves } from "./local-note-move-plan"
import type {StorageEngine} from "./engine"
import type {OplogRecord} from "./idb"

const boardId="wave87-local",actorId="wave87-account"
const node=(id:string,parentId:string|null,type:string,content:string)=>({
  id,type,x:1,y:2,w:100,h:80,z:0,angle:0,content,style:{},groups:[],
  data:{noteType:"note",styleType:type,version:1,graphUid:boardId,properties:{},parentId},
}) as unknown as BoardContent["nodes"][number]

const content:BoardContent={schemaVersion:1 as BoardContent["schemaVersion"],nodes:[
  node("folder-a",null,"folder",""),node("folder-b",null,"folder",""),
  node("child-a","folder-a","rectangle","body A"),node("sibling-a","folder-a","rectangle","body sibling A"),node("sibling-b","folder-b","rectangle","body B")],edges:[],groups:[]}
const initial:JazzAdoptionCommand={boardId,actorId,title:"Move board",requestId:"initial",capturedSeq:4,entities:jazzAdoptionPayload(content,boardId)}
const journal={initial,acknowledgedSeq:4,baseline:initial.entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))}
const seed=async(engine:StorageEngine)=>{
  await engine.put("boards",{id:boardId,kind:"local-only",title:"Move board"})
  await engine.put("snapshots",{content,seq:4},boardId)
  await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:journal})
}
const oplog=(engine:StorageEngine)=>engine.list<OplogRecord>("oplog",{range:{lower:[boardId,0],upper:[boardId,Number.MAX_SAFE_INTEGER]}})
for(const {label,make} of engineCases)describe("Wave88 local folder move "+label,()=>{
  it("preview/cancel is read-only; confirmed move commits only one op and retains every other node",async()=>{
    const engine=await make(),writer=new BoardPersistence(boardId,{engine})
    try{
      await seed(engine)
      const plan=await writer.previewLocalNoteMove("folder-a","child-a")
      expect(plan).toMatchObject({boardId,sourceId:"folder-a",destinationId:"folder-b",noteId:"child-a",seq:4})
      expect(await oplog(engine)).toEqual([])
      await expect(writer.commitLocalNoteMove(plan,asClientId("local-client"),()=>{throw Error("cancelled")})).rejects.toThrow("cancelled")
      expect(await oplog(engine)).toEqual([])
      await writer.commitLocalNoteMove(plan,asClientId("local-client"),()=>{})
      const [row]=await oplog(engine)
      expect(await oplog(engine)).toHaveLength(1);expect(row.seq).toBe(5);expect(row.batch.origin).toBe("history")
      expect(row.batch.ops).toEqual([{type:"node.update",id:asNodeId("child-a"),patch:{data:{...content.nodes[2].data,parentId:"folder-b"}},prev:{data:content.nodes[2].data}}])
      const captured=await writer.capture()
      expect(captured.seq).toBe(5)
      expect(jazzAdoptionPayload(captured.content,boardId)).toEqual(initial.entities.map(row=>row.payload.id==="child-a"?{...row,payload:{...row.payload,parentId:"folder-b"}}:row))
      expect(await engine.get("sync_meta",boardId)).toEqual({boardId,syncedSeq:0,jazzAdoption:journal})
      await expect(writer.commitLocalNoteMove(plan,asClientId("local-client"),()=>{})).rejects.toThrow()
      expect(await oplog(engine)).toEqual([row])
    }finally{writer.close();engine.close()}
  })
  it("rejects stale sequence, forged destination, adopted board and frozen tail, with no move write",async()=>{
    const engine=await make(),writer=new BoardPersistence(boardId,{engine})
    try{
      await seed(engine)
      const plan=await writer.previewLocalNoteMove("folder-a","child-a")
      await expect(writer.commitLocalNoteMove({...plan,destinationId:"unknown"},asClientId("local-client"),()=>{})).rejects.toThrow()
      expect(await oplog(engine)).toEqual([])
      const peer=new BoardPersistence(boardId,{engine})
      peer.record({id:asBatchId("independent"),clientId:asClientId("peer"),ts:1,origin:"history",ops:[
        {type:"node.update",id:asNodeId("sibling-a"),patch:{content:"changed sibling"},prev:{content:"body sibling A"}}]})
      await peer.flush();peer.close()
      const before=await oplog(engine)
      await expect(writer.commitLocalNoteMove(plan,asClientId("local-client"),()=>{})).rejects.toThrow()
      expect(await oplog(engine)).toEqual(before)
      await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:{...journal,pending:{state:"pending"}}})
      await expect(writer.previewLocalNoteMove("folder-a","child-a")).rejects.toThrow()
      await engine.put("boards",{id:boardId,kind:"synced",jazzAdoptedAccountId:actorId,title:"Move board"})
      await expect(writer.commitLocalNoteMove(plan,asClientId("local-client"),()=>{})).rejects.toThrow()
      expect(await oplog(engine)).toEqual(before)
    }finally{writer.close();engine.close()}
  })
})
it("Wave88 exact durable parent move survives IndexedDB close/reopen",async()=>{
  const name="wave88-move-"+crypto.randomUUID(),one=await IndexedDbEngine.open(name)
  const writer=new BoardPersistence(boardId,{engine:one})
  await seed(one)
  const plan=await writer.previewLocalNoteMove("folder-a","child-a")
  await writer.commitLocalNoteMove(plan,asClientId("client"),()=>{})
  const before=await writer.capture()
  writer.close();one.close()
  const two=await IndexedDbEngine.open(name),reopened=new BoardPersistence(boardId,{engine:two})
  try{expect(await reopened.capture()).toEqual(before);expect(await oplog(two)).toHaveLength(1)}
  finally{reopened.close();two.close()}
})
it("Wave93 pure move rejects invalid source and unsupported layout; two distinct children now permitted",()=>{
  expect(()=>planLocalNoteMove(content,boardId,"folder-b","child-a",4,journal)).toThrow()
  expect(()=>planLocalNoteMove(content,boardId,"folder-a","folder-b",4,journal)).toThrow()
  expect(()=>planLocalNoteMove({...content,nodes:[...content.nodes,node("third",null,"folder","")]},boardId,"folder-a","child-a",4)).toThrow()
  expect(planLocalNoteMove({...content,nodes:content.nodes.map(n=>String(n.id)==="sibling-a"&&n.data?{...n,data:{...n.data,parentId:"folder-b"}}:n)},boardId,"folder-a","child-a",5,journal)).toMatchObject({noteId:"child-a",destinationId:"folder-b",seq:5})
})

const multi:BoardContent={...content,nodes:[...content.nodes,node("folder-c",null,"folder",""),node("sibling-c","folder-c","rectangle","body C")]}
const multiInitial={...initial,entities:jazzAdoptionPayload(multi,boardId)}
const multiJournal={...journal,initial:multiInitial,baseline:multiInitial.entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))}
it("Wave89 lists exact alternatives including duplicate/empty titles, and requires explicit ID when ambiguous",()=>{
  const plans=planLocalNoteMoves(multi,boardId,"folder-a","child-a",4,multiJournal)
  expect(plans.map(p=>p.destinationId)).toEqual(["folder-b","folder-c"])
  expect(plans[0].destinationTitle).toBe(plans[1].destinationTitle)
  expect(plans[0].fingerprint).toBe(plans[1].fingerprint)
  expect(planLocalNoteMove(multi,boardId,"folder-a","child-a",4,multiJournal,"folder-c")).toEqual(plans[1])
  for(const target of [undefined,"folder-a","child-a","unknown"])
    expect(()=>planLocalNoteMove(multi,boardId,"folder-a","child-a",4,multiJournal,target)).toThrow()
  expect(()=>planLocalNoteMoves({...multi,nodes:multi.nodes.filter(n=>String(n.id)!=="folder-c")},boardId,"folder-a","child-a",4,multiJournal)).toThrow()
})
for(const {label,make} of engineCases)describe("Wave89 explicit destination "+label,()=>{
  const seedMulti=async(engine:StorageEngine)=>{
    await seed(engine)
    await engine.put("snapshots",{content:multi,seq:4},boardId)
    await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:multiJournal})
  }
  it("all choices share one frozen plan, cancellation is read-only and selected C alone commits",async()=>{
    const engine=await make(),writer=new BoardPersistence(boardId,{engine})
    try{
      await seedMulti(engine)
      const choices=await writer.previewLocalNoteMoves("folder-a","child-a")
      expect(choices.map(row=>row.destinationId)).toEqual(["folder-b","folder-c"])
      expect(await oplog(engine)).toEqual([])
      await expect(writer.commitLocalNoteMove(choices[0],asClientId("client"),()=>{throw Error("cancelled")})).rejects.toThrow("cancelled")
      expect(await oplog(engine)).toEqual([])
      await writer.commitLocalNoteMove(choices[1],asClientId("client"),()=>{})
      const rows=await oplog(engine);expect(rows).toHaveLength(1)
      expect(rows[0].batch.ops).toEqual([{type:"node.update",id:asNodeId("child-a"),patch:{data:{...multi.nodes[2].data,parentId:"folder-c"}},prev:{data:multi.nodes[2].data}}])
      const fresh=new BoardPersistence(boardId,{engine})
      try{
        expect(jazzAdoptionPayload((await fresh.capture()).content,boardId)).toEqual(multiInitial.entities.map(row=>row.payload.id==="child-a"?{...row,payload:{...row.payload,parentId:"folder-c"}}:row))
      }finally{fresh.close()}
      expect(await engine.get("sync_meta",boardId)).toEqual({boardId,syncedSeq:0,jazzAdoption:multiJournal})
    }finally{writer.close();engine.close()}
  })
  for(const change of ["remove","unrelated"] as const)it("stale "+change+" cannot commit the chosen plan",async()=>{
    const engine=await make(),writer=new BoardPersistence(boardId,{engine})
    try{
      await seedMulti(engine)
      const plan=await writer.previewLocalNoteMove("folder-a","child-a","folder-c")
      const peer=new BoardPersistence(boardId,{engine})
      if(change==="remove"){
        // Removing the actual folder from the durable snapshot invalidates both
        // the plan and the pending promotion's immutable identity set.
        await engine.put("snapshots",{content:{...multi,nodes:multi.nodes.filter(n=>String(n.id)!=="folder-c")},seq:4},boardId)
      }else{
        peer.record({id:asBatchId("independent"),clientId:asClientId("peer"),ts:1,origin:"history",ops:[
          {type:"node.update",id:asNodeId("sibling-b"),patch:{content:"changed sibling"},prev:{content:"body B"}}]})
        await peer.flush()
      }
      peer.close()
      const before=await oplog(engine)
      await expect(writer.commitLocalNoteMove(plan,asClientId("client"),()=>{})).rejects.toThrow()
      expect(await oplog(engine)).toEqual(before)
    }finally{writer.close();engine.close()}
  })
})

for(const {label,make} of engineCases)describe("Wave93 two local moves before frozen promotion tail "+label,()=>{
  it("commits two exclusive parent-only oplog operations; stale second and frozen/third plans are read-only",async()=>{
    const engine=await make(),writer=new BoardPersistence(boardId,{engine})
    try{
      await seed(engine)
      await engine.put("snapshots",{content:multi,seq:4},boardId)
      await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:multiJournal})
      const first=await writer.previewLocalNoteMove("folder-a","child-a","folder-c")
      const stale=await writer.previewLocalNoteMove("folder-b","sibling-b","folder-a")
      await writer.commitLocalNoteMove(first,asClientId("client"),()=>{})
      const afterFirst=await oplog(engine)
      await expect(writer.commitLocalNoteMove(stale,asClientId("client"),()=>{})).rejects.toThrow()
      expect(await oplog(engine)).toEqual(afterFirst)
      const second=await writer.previewLocalNoteMove("folder-b","sibling-b","folder-a")
      expect(second.seq).toBe(5)
      const frozen={boardId,syncedSeq:0,jazzAdoption:{...multiJournal,pending:{command:"frozen"}}}
      await engine.put("sync_meta",frozen)
      await expect(writer.commitLocalNoteMove(second,asClientId("client"),()=>{})).rejects.toThrow()
      expect(await oplog(engine)).toEqual(afterFirst)
      expect(await engine.get("sync_meta",boardId)).toEqual(frozen)
      await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:multiJournal})
      await writer.commitLocalNoteMove(second,asClientId("client"),()=>{})
      const rows=await oplog(engine)
      expect(rows.map(r=>r.seq)).toEqual([5,6])
      expect(rows.map(r=>r.batch.ops.length)).toEqual([1,1])
      expect(rows.map(r=>r.batch.ops[0])).toEqual([
        {type:"node.update",id:asNodeId("child-a"),patch:{data:{...multi.nodes[2].data,parentId:"folder-c"}},prev:{data:multi.nodes[2].data}},
        {type:"node.update",id:asNodeId("sibling-b"),patch:{data:{...multi.nodes[4].data,parentId:"folder-a"}},prev:{data:multi.nodes[4].data}},
      ])
      const captured=await writer.capture()
      expect(captured.seq).toBe(6)
      const parents:Record<string,string>={"child-a":"folder-c","sibling-b":"folder-a"}
      expect(jazzAdoptionPayload(captured.content,boardId)).toEqual(multiInitial.entities.map(row=>
        parents[String(row.payload.id)]?{...row,payload:{...row.payload,parentId:parents[String(row.payload.id)]}}:row))
      await expect(writer.previewLocalNoteMove("folder-a","sibling-a","folder-b")).rejects.toThrow()
      expect(await oplog(engine)).toEqual(rows)
      expect(await engine.get("sync_meta",boardId)).toEqual({boardId,syncedSeq:0,jazzAdoption:multiJournal})
    }finally{writer.close();engine.close()}
  })
})
