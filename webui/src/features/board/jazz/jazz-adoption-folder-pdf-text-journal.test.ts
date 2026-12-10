import { expect, it, vi } from "vitest"
import { asNodeId, type OpBatch } from "@canvas-harness/core"
import type { BoardContent } from "../model"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import { BoardPersistence } from "../persist/local/board-persistence"
import { jazzAdoptionPayload, reconcileCapturedJazzBoardTail, type JazzAdoptionCommand, type JazzAdoptionReconcileJournal, type JazzBoardReconcileDependencies } from "./jazz-board-adoption"

const boardId="wave86-local",actorId="wave86-account"
const node=(id:string,parentId:string|null,type:string,content:string)=>({
  id,type,x:1,y:2,w:100,h:80,z:0,angle:0,content,style:{},groups:[],
  data:{noteType:"note",styleType:type,version:1,graphUid:boardId,properties:{},parentId,label:{markdown:"before "+id,color:"#abcdef"}},
}) as unknown as BoardContent["nodes"][number]
for(const count of [1,2])it("captures "+count+" nested PDF text participants and replays frozen journal bytes after IndexedDB reopen",async()=>{
  const dbName="wave86-adoption-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(dbName)
  const folders=[node("folder-a",null,"folder",""),node("folder-b","folder-a","folder",""),node("empty","folder-a","folder","")]
  const children=Array.from({length:4},(_,i)=>node("child-"+i,i%2?"folder-b":"folder-a","rectangle","before "+i))
  const documents=[{id:"scan",title:"Nested scan.pdf",pages:2,chunks:[{index:0,text:"Page one",page:1},{index:1,text:"Page two",page:2}]}]
  const scan=node("scan","folder-b","rectangle","")
  scan.data={...scan.data!,noteType:"document",label:{markdown:documents[0].title},properties:{status:{type:"keyword",value:"completed"}}} as typeof scan.data
  const content:BoardContent={schemaVersion:1 as BoardContent["schemaVersion"],nodes:[...folders,...children,scan],edges:[],groups:[]}
  const indices=count===1?[0]:[0,3]
  const sent:JazzAdoptionReconcileJournal["command"][]=[]
  let persistence=new BoardPersistence(boardId,{engine})
  try{
    await engine.put("snapshots",{content,seq:4},boardId)
    const firstCapture=await persistence.capture()
    const initial:JazzAdoptionCommand={boardId,actorId,title:"Nested folders",capturedSeq:4,requestId:"initial",entities:jazzAdoptionPayload(firstCapture.content,boardId,documents),documents}
    const frozen=structuredClone(initial)
    const previous=initial.entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
    // Actual persisted oplog batches and materializer; no rewrite of the frozen capture.
    for(const i of indices){
      const before=children[i]
      const data={...before.data,label:{...before.data?.label as object,markdown:"renamed child-"+i}}
      const patch=i===0?{data}:{data,content:"after "+i}
      const prev=i===0?{data:before.data}:{data:before.data,content:"before "+i}
      const batch={id:crypto.randomUUID(),clientId:"second-local-tab",ts:Date.now(),origin:"history",
        ops:[{type:"node.update",id:asNodeId("child-"+i),patch,prev}]} as OpBatch
      persistence.record(batch)
    }
    await persistence.flush()
    const deps=():JazzBoardReconcileDependencies=>({
      boardId,actorId,hasExclusiveWriterFence:()=>true,withWriterFence:async run=>run(),flushPersistence:()=>persistence.flush(),
      capture:async()=>({...await persistence.capture(),documents}),initial,previous,previousCapturedSeq:4,requestId:()=>"tail",
      loadReconcileJournal:async()=>(await engine.get<{jazzAdoption:JazzAdoptionReconcileJournal}>("sync_meta",boardId))?.jazzAdoption,
      saveReconcileJournal:async row=>engine.put("sync_meta",{boardId,syncedSeq:4,jazzAdoption:row}),
      sendReconcile:async command=>{sent.push(structuredClone(command));if(sent.length===1)throw Error("lost acknowledgement");return {receiptId:"tail-receipt",capturedSeq:command.capturedSeq,replayed:true,snapshotHash:"a".repeat(64)}},
    })
    expect((await reconcileCapturedJazzBoardTail(deps())).status).toBe("failed")
    const pending=await deps().loadReconcileJournal()
    expect(pending?.state).toBe("pending");expect(pending?.command.initial).toEqual(frozen)
    expect(pending?.command.entities.map(row=>row.payload.id)).toEqual(initial.entities.map(row=>row.payload.id))
    expect(pending?.command.capturedSeq).toBe(4+count)
    expect(pending?.command.requestId).toBe("tail")
    expect(pending?.command.entities.map(row=>[row.payload.id,row.payload.parentId]))
      .toEqual(initial.entities.map(row=>[row.payload.id,row.payload.parentId]))
    expect(pending?.command.entities.find(row=>row.payload.id==="folder-b")?.payload.parentId).toBe("folder-a")
    expect(pending?.command.entities.find(row=>row.payload.id==="child-3")?.payload.parentId).toBe("folder-b")
    for(const i of indices){
      const old=frozen.entities.find(row=>row.payload.id==="child-"+i)!
      const next=pending?.command.entities.find(row=>row.payload.id==="child-"+i)
      expect(old.payload.label).toEqual({markdown:"before child-"+i,color:"#abcdef"})
      expect(next?.payload.label).toEqual({markdown:"renamed child-"+i,color:"#abcdef"})
      expect(next?.payload.content).toEqual({markdown:(i===0?"before ":"after ")+i})
    }
    persistence.close();engine.close()
    engine=await IndexedDbEngine.open(dbName)
    persistence=new BoardPersistence(boardId,{engine})
    expect(await deps().loadReconcileJournal()).toEqual(pending)
    const recovered=await persistence.capture()
    expect(recovered.seq).toBe(4+count)
    expect(jazzAdoptionPayload(recovered.content,boardId,documents)).toEqual(pending?.command.entities)
    const capture=vi.fn(async()=>{throw Error("must not recapture")})
    expect((await reconcileCapturedJazzBoardTail({...deps(),capture})).status).toBe("reconciled")
    expect(capture).not.toHaveBeenCalled();expect(sent).toHaveLength(2);expect(sent[0]).toEqual(sent[1]);expect(JSON.stringify(sent[0])).toBe(JSON.stringify(sent[1]))
    expect(sent[0].initial.documents).toEqual(documents)
    expect(sent[0].entities.find(row=>row.payload.id==="scan")).toEqual(frozen.entities.find(row=>row.payload.id==="scan"))
    expect(await deps().loadReconcileJournal()).toEqual({...pending,state:"confirmed"})
    expect(initial).toEqual(frozen)
  }finally{persistence.close();engine.close()}
})
