import { describe,expect,it } from "vitest"
import { asNodeId,asBatchId,asClientId } from "@canvas-harness/core"
import { engineCases } from "@/test/engines"
import type { BoardContent } from "../../model"
import { IndexedDbEngine } from "./indexeddb-engine"
import { BoardPersistence } from "./board-persistence"
import { jazzAdoptionPayload,reconcileCapturedJazzBoardTail,type JazzAdoptionCommand,type JazzAdoptionReconcileJournal,type JazzBoardReconcileDependencies } from "../../jazz/jazz-board-adoption"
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

for(const {label,make} of engineCases)describe("Wave97 three local moves before frozen promotion tail "+label,()=>{
  it("commits three parent-only operations into one frozen reconciliation; stale and frozen plans are read-only",async()=>{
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
      const third=await writer.previewLocalNoteMove("folder-a","sibling-a","folder-b")
      expect(third.seq).toBe(6)
      const beforeThird=await oplog(engine)
      await engine.put("sync_meta",frozen)
      await expect(writer.commitLocalNoteMove(third,asClientId("client"),()=>{})).rejects.toThrow()
      expect(await oplog(engine)).toEqual(beforeThird)
      await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:multiJournal})
      await writer.commitLocalNoteMove(third,asClientId("client"),()=>{})
      const rows=await oplog(engine)
      expect(rows.map(r=>r.seq)).toEqual([5,6,7])
      expect(rows.map(r=>r.batch.ops.length)).toEqual([1,1,1])
      expect(rows.map(r=>r.batch.ops[0])).toEqual([
        {type:"node.update",id:asNodeId("child-a"),patch:{data:{...multi.nodes[2].data,parentId:"folder-c"}},prev:{data:multi.nodes[2].data}},
        {type:"node.update",id:asNodeId("sibling-b"),patch:{data:{...multi.nodes[4].data,parentId:"folder-a"}},prev:{data:multi.nodes[4].data}},
        {type:"node.update",id:asNodeId("sibling-a"),patch:{data:{...multi.nodes[3].data,parentId:"folder-b"}},prev:{data:multi.nodes[3].data}},
      ])
      const captured=await writer.capture()
      expect(captured.seq).toBe(7)
      const parents:Record<string,string>={"child-a":"folder-c","sibling-b":"folder-a","sibling-a":"folder-b"}
      expect(jazzAdoptionPayload(captured.content,boardId)).toEqual(multiInitial.entities.map(row=>
        parents[String(row.payload.id)]?{...row,payload:{...row.payload,parentId:parents[String(row.payload.id)]}}:row))
      await expect(writer.previewLocalNoteMove("folder-a","sibling-a","folder-b")).rejects.toThrow()
      expect(await oplog(engine)).toEqual(rows)
      expect(await engine.get("sync_meta",boardId)).toEqual({boardId,syncedSeq:0,jazzAdoption:multiJournal})
      // Freeze the exact captured three-move tail before dispatch, using the
      // existing real local storage engine and reconciliation journal.
      const sent:JazzAdoptionReconcileJournal["command"][]=[]
      type Meta={boardId:string;syncedSeq:number;jazzAdoption:typeof multiJournal&{pending?:JazzAdoptionReconcileJournal}}
      const deps:JazzBoardReconcileDependencies={boardId,actorId,initial:multiInitial,previous:multiJournal.baseline,previousCapturedSeq:4,
        hasExclusiveWriterFence:()=>true,withWriterFence:async run=>run(),flushPersistence:async()=>{},
        capture:async()=>captured,requestId:()=>"wave97-three-moves",
        loadReconcileJournal:async()=> (await engine.get<Meta>("sync_meta",boardId))?.jazzAdoption.pending,
        saveReconcileJournal:async pending=>{await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:{...multiJournal,pending}})},
        sendReconcile:async command=>{sent.push(structuredClone(command));if(sent.length===1)throw Error("lost acknowledgement");return {receiptId:"three-move-receipt",capturedSeq:7,replayed:true,snapshotHash:"a".repeat(64)}}}
      expect((await reconcileCapturedJazzBoardTail(deps)).status).toBe("failed")
      const pending=(await engine.get<Meta>("sync_meta",boardId))?.jazzAdoption.pending
      expect(pending?.state).toBe("pending");expect(pending?.command.entities).toEqual(jazzAdoptionPayload(captured.content,boardId))
      expect(pending?.command.capturedSeq).toBe(7)
      await expect(writer.previewLocalNoteMove("folder-c","sibling-c","folder-a")).rejects.toThrow()
      expect(await oplog(engine)).toEqual(rows)
      expect((await reconcileCapturedJazzBoardTail({...deps,capture:async()=>{throw Error("must replay frozen tail")}})).status).toBe("reconciled")
      expect(sent).toHaveLength(2);expect(sent[0]).toEqual(sent[1])
      expect((await engine.get<Meta>("sync_meta",boardId))?.jazzAdoption.pending?.state).toBe("confirmed")
    }finally{writer.close();engine.close()}
  })
})

for(const {label,make} of engineCases)describe("Wave104 caption and parent plan CAS "+label,()=>{
  it("stale move cannot overwrite a newer caption; fresh plan freezes exact title/body and move tail",async()=>{
    const engine=await make(),writer=new BoardPersistence(boardId,{engine})
    try{
      const styled:BoardContent={...multi,nodes:multi.nodes.map(n=>String(n.id)==="child-a"?
        {...n,data:{...n.data,label:{markdown:"Original caption",color:"#abcdef"}}}:n)} as BoardContent
      const first:JazzAdoptionCommand={...multiInitial,entities:jazzAdoptionPayload(styled,boardId)}
      const original=structuredClone(first),base={...multiJournal,initial:first,baseline:first.entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))}
      await seed(engine)
      await engine.put("snapshots",{content:styled,seq:4},boardId)
      await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:base})
      const stale=await writer.previewLocalNoteMove("folder-a","child-a","folder-c")
      const child=styled.nodes[2]
      const peer=new BoardPersistence(boardId,{engine})
      const data={...child.data,label:{markdown:"New caption",color:"#abcdef"}}
      peer.record({id:asBatchId("caption"),clientId:asClientId("peer"),ts:1,origin:"history",ops:[
        {type:"node.update",id:asNodeId("child-a"),patch:{data,content:"New body"},prev:{data:child.data,content:child.content}}]})
      await peer.flush();peer.close()
      const before=await oplog(engine)
      expect(before).toHaveLength(1)
      await expect(writer.commitLocalNoteMove(stale,asClientId("client"),()=>{})).rejects.toThrow()
      expect(await oplog(engine)).toEqual(before)
      const fresh=await writer.previewLocalNoteMove("folder-a","child-a","folder-c")
      expect(fresh).toMatchObject({seq:5,noteTitle:"New caption"})
      await writer.commitLocalNoteMove(fresh,asClientId("client"),()=>{})
      const second=await writer.previewLocalNoteMove("folder-b","sibling-b","folder-a")
      await writer.commitLocalNoteMove(second,asClientId("client"),()=>{})
      const captured=await writer.capture()
      expect(captured.seq).toBe(7)
      const expected=first.entities.map(r=>r.payload.id==="child-a"?
        {...r,payload:{...r.payload,parentId:"folder-c",label:{markdown:"New caption",color:"#abcdef"},content:{markdown:"New body"}}}:
        r.payload.id==="sibling-b"?{...r,payload:{...r.payload,parentId:"folder-a"}}:r)
      expect(jazzAdoptionPayload(captured.content,boardId)).toEqual(expected)
      type Meta={boardId:string;syncedSeq:number;jazzAdoption:typeof base&{pending?:JazzAdoptionReconcileJournal}}
      const sent:JazzAdoptionReconcileJournal["command"][]=[]
      const deps:JazzBoardReconcileDependencies={boardId,actorId,initial:first,previous:base.baseline,previousCapturedSeq:4,
        hasExclusiveWriterFence:()=>true,withWriterFence:async run=>run(),flushPersistence:()=>writer.flush(),
        capture:()=>writer.capture(),requestId:()=>"wave104-caption-move",
        loadReconcileJournal:async()=> (await engine.get<Meta>("sync_meta",boardId))?.jazzAdoption.pending,
        saveReconcileJournal:async pending=>{await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:{...base,pending}})},
        sendReconcile:async command=>{sent.push(structuredClone(command));if(sent.length===1)throw Error("lost acknowledgement");return {receiptId:"caption-move-receipt",capturedSeq:7,replayed:true,snapshotHash:"a".repeat(64)}}}
      expect((await reconcileCapturedJazzBoardTail(deps)).status).toBe("failed")
      const pending=await deps.loadReconcileJournal?.()
      expect(pending?.command).toMatchObject({initial:original,entities:expected,requestId:"wave104-caption-move",capturedSeq:7})
      const frozen=await oplog(engine)
      await expect(writer.previewLocalNoteMove("folder-c","child-a","folder-b")).rejects.toThrow()
      expect(await oplog(engine)).toEqual(frozen)
      expect((await reconcileCapturedJazzBoardTail({...deps,capture:async()=>{throw Error("must replay frozen tail")}})).status).toBe("reconciled")
      expect(sent).toHaveLength(2);expect(sent[0]).toEqual(sent[1])
      expect(first).toEqual(original)
    }finally{writer.close();engine.close()}
  })
})

const nestedMoveContent:BoardContent={...content,nodes:[
  node("root",null,"folder",""),node("from","root","folder",""),node("to","root","folder",""),
  node("another","root","folder",""),node("child","from","sheet","Move exact body"),
  node("untouched","to","rectangle","Untouched body")
].map(n=>["root","to","another"].includes(String(n.id))?{...n,data:{...n.data,label:{markdown:String(n.id)==="root"?"Root":"Same title"}}}:n)} as BoardContent
const nestedInitial:JazzAdoptionCommand={...initial,entities:jazzAdoptionPayload(nestedMoveContent,boardId)}
const nestedJournal={...journal,initial:nestedInitial,baseline:nestedInitial.entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))}
const seedNested=async(engine:StorageEngine)=>{
  await seed(engine)
  await engine.put("snapshots",{content:nestedMoveContent,seq:4},boardId)
  await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:nestedJournal})
}
const nestedExpected=nestedInitial.entities.map(row=>row.payload.id==="child"?{...row,payload:{...row.payload,parentId:"to"}}:row)
for(const {label,make} of engineCases)describe("Wave106 nested sibling moves "+label,()=>{
  it("duplicate titles retain exact IDs, stale choice cannot write, and one selected move produces one durable update",async()=>{
    const engine=await make(),writer=new BoardPersistence(boardId,{engine})
    try{
      await seedNested(engine)
      const choices=await writer.previewLocalNoteMoves("from","child")
      expect(choices.map(c=>c.destinationId)).toEqual(["another","to"])
      expect(choices.map(c=>c.destinationPath)).toEqual([["Root","Same title"],["Root","Same title"]])
      expect(choices[0].fingerprint).toBe(choices[1].fingerprint)
      expect(await oplog(engine)).toEqual([])
      await expect(writer.previewLocalNoteMove("from","child")).rejects.toThrow()
      await expect(writer.previewLocalNoteMove("from","child","root")).rejects.toThrow()
      await expect(writer.commitLocalNoteMove({...choices[1],destinationPath:["forged"]},asClientId("client"),()=>{})).rejects.toThrow()
      expect(await oplog(engine)).toEqual([])
      await writer.commitLocalNoteMove(choices[1],asClientId("client"),()=>{})
      const operations=await oplog(engine)
      expect(operations).toHaveLength(1)
      expect(operations[0].seq).toBe(5)
      const child=nestedMoveContent.nodes.find(n=>String(n.id)==="child")!
      expect(operations[0].batch.ops).toEqual([{type:"node.update",id:asNodeId("child"),patch:{data:{...child.data,parentId:"to"}},prev:{data:child.data}}])
      expect(jazzAdoptionPayload((await writer.capture()).content,boardId)).toEqual(nestedExpected)
      await expect(writer.commitLocalNoteMove(choices[1],asClientId("client"),()=>{})).rejects.toThrow()
      expect(await oplog(engine)).toEqual(operations)
    }finally{writer.close();engine.close()}
  })
})
it("Wave106 exact nested move survives IndexedDB restart and frozen tail replay",async()=>{
  const name="wave106-nested-move-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(name),writer=new BoardPersistence(boardId,{engine})
  const sent:JazzAdoptionReconcileJournal["command"][]=[]
  type Meta={boardId:string;syncedSeq:number;jazzAdoption:typeof nestedJournal&{pending?:JazzAdoptionReconcileJournal}}
  const deps=():JazzBoardReconcileDependencies=>({boardId,actorId,initial:nestedInitial,previous:nestedJournal.baseline,previousCapturedSeq:4,
    hasExclusiveWriterFence:()=>true,withWriterFence:async run=>run(),flushPersistence:()=>writer.flush(),capture:()=>writer.capture(),
    requestId:()=>"wave106-nested-tail",
    loadReconcileJournal:async()=> (await engine.get<Meta>("sync_meta",boardId))?.jazzAdoption.pending,
    saveReconcileJournal:async pending=>{await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:{...nestedJournal,pending}})},
    sendReconcile:async command=>{sent.push(structuredClone(command));if(sent.length===1)throw Error("lost acknowledgement");
      return {receiptId:"nested-tail-receipt",capturedSeq:5,replayed:true,snapshotHash:"a".repeat(64)}}})
  const reopen=async()=>{writer.close();engine.close();engine=await IndexedDbEngine.open(name);writer=new BoardPersistence(boardId,{engine})}
  try{
    await seedNested(engine)
    const plan=await writer.previewLocalNoteMove("from","child","to")
    await writer.commitLocalNoteMove(plan,asClientId("client"),()=>{})
    const captured=await writer.capture(),operations=await oplog(engine)
    await reopen()
    expect(await writer.capture()).toEqual(captured)
    expect(await oplog(engine)).toEqual(operations)
    expect((await reconcileCapturedJazzBoardTail(deps())).status).toBe("failed")
    const frozen=await deps().loadReconcileJournal?.()
    expect(frozen?.command).toMatchObject({initial:nestedInitial,entities:nestedExpected,requestId:"wave106-nested-tail",capturedSeq:5})
    await reopen()
    expect(await deps().loadReconcileJournal?.()).toEqual(frozen)
    await expect(writer.previewLocalNoteMove("to","child","from")).rejects.toThrow()
    expect(await oplog(engine)).toEqual(operations)
    expect((await reconcileCapturedJazzBoardTail({...deps(),capture:async()=>{throw Error("must replay frozen tail")}})).status).toBe("reconciled")
    expect(sent).toEqual([frozen!.command,frozen!.command])
    expect(jazzAdoptionPayload((await writer.capture()).content,boardId)).toEqual(nestedExpected)
  }finally{writer.close();engine.close()}
})

const nestedTwoExpected=nestedExpected.map(row=>row.payload.id==="untouched"?{...row,payload:{...row.payload,parentId:"from"}}:row)
for(const {label,make} of engineCases)it("Wave107 two moves preserve exact IDs and stale plan fence "+label,async()=>{
  const engine=await make(),writer=new BoardPersistence(boardId,{engine})
  try{
    await seedNested(engine)
    const first=await writer.previewLocalNoteMove("from","child","to")
    const stale=await writer.previewLocalNoteMove("to","untouched","from")
    await writer.commitLocalNoteMove(first,asClientId("client"),()=>{})
    const one=await oplog(engine)
    await expect(writer.commitLocalNoteMove(stale,asClientId("client"),()=>{})).rejects.toThrow()
    expect(await oplog(engine)).toEqual(one)
    const second=await writer.previewLocalNoteMove("to","untouched","from")
    await writer.commitLocalNoteMove(second,asClientId("client"),()=>{})
    const ops=await oplog(engine)
    expect(ops.slice(0,1)).toEqual(one)
    expect(ops.map(op=>op.seq)).toEqual([5,6])
    const child=nestedMoveContent.nodes.find(n=>String(n.id)==="untouched")!
    expect(ops[1].batch.ops).toEqual([{type:"node.update",id:asNodeId("untouched"),patch:{data:{...child.data,parentId:"from"}},prev:{data:child.data}}])
    expect(jazzAdoptionPayload((await writer.capture()).content,boardId)).toEqual(nestedTwoExpected)
    await expect(writer.commitLocalNoteMove(second,asClientId("client"),()=>{})).rejects.toThrow()
    expect(await oplog(engine)).toEqual(ops)
  }finally{writer.close();engine.close()}
})
it("Wave107 both moves survive IndexedDB reopen and one frozen reconciliation",async()=>{
  const name="wave107-nested-two-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(name),writer=new BoardPersistence(boardId,{engine})
  const sent:JazzAdoptionReconcileJournal["command"][]=[]
  type Meta={boardId:string;syncedSeq:number;jazzAdoption:typeof nestedJournal&{pending?:JazzAdoptionReconcileJournal}}
  const deps=():JazzBoardReconcileDependencies=>({boardId,actorId,initial:nestedInitial,previous:nestedJournal.baseline,previousCapturedSeq:4,
    hasExclusiveWriterFence:()=>true,withWriterFence:async run=>run(),flushPersistence:()=>writer.flush(),capture:()=>writer.capture(),
    requestId:()=>"wave107-nested-tail",
    loadReconcileJournal:async()=> (await engine.get<Meta>("sync_meta",boardId))?.jazzAdoption.pending,
    saveReconcileJournal:async pending=>{await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:{...nestedJournal,pending}})},
    sendReconcile:async command=>{sent.push(structuredClone(command));if(sent.length===1)throw Error("lost acknowledgement");
      return {receiptId:"two-nested-tail-receipt",capturedSeq:6,replayed:true,snapshotHash:"b".repeat(64)}}})
  const reopen=async()=>{writer.close();engine.close();engine=await IndexedDbEngine.open(name);writer=new BoardPersistence(boardId,{engine})}
  try{
    await seedNested(engine)
    await writer.commitLocalNoteMove(await writer.previewLocalNoteMove("from","child","to"),asClientId("client"),()=>{})
    await reopen()
    await writer.commitLocalNoteMove(await writer.previewLocalNoteMove("to","untouched","from"),asClientId("client"),()=>{})
    const captured=await writer.capture(),operations=await oplog(engine)
    expect(operations.map(r=>r.seq)).toEqual([5,6])
    await reopen()
    expect(await writer.capture()).toEqual(captured)
    expect(await oplog(engine)).toEqual(operations)
    expect((await reconcileCapturedJazzBoardTail(deps())).status).toBe("failed")
    const frozen=await deps().loadReconcileJournal?.()
    expect(frozen?.command).toMatchObject({initial:nestedInitial,entities:nestedTwoExpected,requestId:"wave107-nested-tail",capturedSeq:6})
    await reopen()
    expect(await deps().loadReconcileJournal?.()).toEqual(frozen)
    await expect(writer.previewLocalNoteMove("to","child","from")).rejects.toThrow()
    await expect(writer.previewLocalNoteMove("from","untouched","to")).rejects.toThrow()
    expect(await oplog(engine)).toEqual(operations)
    expect((await reconcileCapturedJazzBoardTail({...deps(),capture:async()=>{throw Error("must replay frozen tail")}})).status).toBe("reconciled")
    expect(sent).toEqual([frozen!.command,frozen!.command])
    expect(jazzAdoptionPayload((await writer.capture()).content,boardId)).toEqual(nestedTwoExpected)
  }finally{writer.close();engine.close()}
})

for(const {label,make} of engineCases)describe("Wave108 nested caption and parent plan CAS "+label,()=>{
  it("stale move cannot overwrite a newer caption; fresh plan freezes exact title/body and move tail",async()=>{
    const engine=await make(),writer=new BoardPersistence(boardId,{engine})
    try{
      const styled:BoardContent={...nestedMoveContent,nodes:nestedMoveContent.nodes.map(n=>String(n.id)==="child"?
        {...n,data:{...n.data,label:{markdown:"Original caption",color:"#abcdef"}}}:n)} as BoardContent
      const first:JazzAdoptionCommand={...nestedInitial,entities:jazzAdoptionPayload(styled,boardId)}
      const original=structuredClone(first),base={...nestedJournal,initial:first,baseline:first.entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))}
      await seed(engine)
      await engine.put("snapshots",{content:styled,seq:4},boardId)
      await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:base})
      const stale=await writer.previewLocalNoteMove("from","child","to")
      const child=styled.nodes.find(n=>String(n.id)==="child")!
      const peer=new BoardPersistence(boardId,{engine})
      const data={...child.data,label:{markdown:"New caption",color:"#abcdef"}}
      peer.record({id:asBatchId("caption"),clientId:asClientId("peer"),ts:1,origin:"history",ops:[
        {type:"node.update",id:asNodeId("child"),patch:{data,content:"New body"},prev:{data:child.data,content:child.content}}]})
      await peer.flush();peer.close()
      const before=await oplog(engine)
      expect(before).toHaveLength(1)
      await expect(writer.commitLocalNoteMove(stale,asClientId("client"),()=>{})).rejects.toThrow()
      expect(await oplog(engine)).toEqual(before)
      const fresh=await writer.previewLocalNoteMove("from","child","to")
      expect(fresh).toMatchObject({seq:5,noteTitle:"New caption"})
      await writer.commitLocalNoteMove(fresh,asClientId("client"),()=>{})
      const second=await writer.previewLocalNoteMove("to","untouched","from")
      await writer.commitLocalNoteMove(second,asClientId("client"),()=>{})
      const captured=await writer.capture()
      expect(captured.seq).toBe(7)
      const expected=first.entities.map(r=>r.payload.id==="child"?
        {...r,payload:{...r.payload,parentId:"to",label:{markdown:"New caption",color:"#abcdef"},content:{markdown:"New body"}}}:
        r.payload.id==="untouched"?{...r,payload:{...r.payload,parentId:"from"}}:r)
      expect(jazzAdoptionPayload(captured.content,boardId)).toEqual(expected)
      type Meta={boardId:string;syncedSeq:number;jazzAdoption:typeof base&{pending?:JazzAdoptionReconcileJournal}}
      const sent:JazzAdoptionReconcileJournal["command"][]=[]
      const deps:JazzBoardReconcileDependencies={boardId,actorId,initial:first,previous:base.baseline,previousCapturedSeq:4,
        hasExclusiveWriterFence:()=>true,withWriterFence:async run=>run(),flushPersistence:()=>writer.flush(),
        capture:()=>writer.capture(),requestId:()=>"wave108-caption-move",
        loadReconcileJournal:async()=> (await engine.get<Meta>("sync_meta",boardId))?.jazzAdoption.pending,
        saveReconcileJournal:async pending=>{await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:{...base,pending}})},
        sendReconcile:async command=>{sent.push(structuredClone(command));if(sent.length===1)throw Error("lost acknowledgement");return {receiptId:"caption-move-receipt",capturedSeq:7,replayed:true,snapshotHash:"a".repeat(64)}}}
      expect((await reconcileCapturedJazzBoardTail(deps)).status).toBe("failed")
      const pending=await deps.loadReconcileJournal?.()
      expect(pending?.command).toMatchObject({initial:original,entities:expected,requestId:"wave108-caption-move",capturedSeq:7})
      const frozen=await oplog(engine)
      await expect(writer.previewLocalNoteMove("to","child","from")).rejects.toThrow()
      expect(await oplog(engine)).toEqual(frozen)
      expect((await reconcileCapturedJazzBoardTail({...deps,capture:async()=>{throw Error("must replay frozen tail")}})).status).toBe("reconciled")
      expect(sent).toHaveLength(2);expect(sent[0]).toEqual(sent[1])
      expect(first).toEqual(original)
    }finally{writer.close();engine.close()}
  })
})
