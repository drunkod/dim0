import { expect, it, vi } from "vitest"
import { asNodeId, type OpBatch } from "@canvas-harness/core"
import type { BoardContent } from "../model"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import { BoardPersistence } from "../persist/local/board-persistence"
import { jazzAdoptionPayload, reconcileCapturedJazzBoardTail, type JazzAdoptionCommand, type JazzAdoptionReconcileJournal, type JazzBoardReconcileDependencies } from "./jazz-board-adoption"

const boardId="wave87-local",actorId="wave87-account"
const node=(id:string,parentId:string|null,type:string,content:string)=>({
  id,type,x:1,y:2,w:100,h:80,z:0,angle:0,content,style:{},groups:[],
  data:{noteType:"note",styleType:type,version:1,graphUid:boardId,properties:{},parentId},
}) as unknown as BoardContent["nodes"][number]
it("captures one parent-only move with immutable siblings and replays the frozen journal after IndexedDB reopen",async()=>{
  const dbName="wave87-adoption-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(dbName)
  const folders=[node("folder-a",null,"folder",""),node("folder-b",null,"folder","")]
  const children=Array.from({length:4},(_,i)=>node("child-"+i,i%2?"folder-b":"folder-a","rectangle","before "+i))
  const content:BoardContent={schemaVersion:1 as BoardContent["schemaVersion"],nodes:[...folders,...children],edges:[],groups:[]}
  const sent:JazzAdoptionReconcileJournal["command"][]=[]
  let persistence=new BoardPersistence(boardId,{engine})
  try{
    await engine.put("snapshots",{content,seq:4},boardId)
    const firstCapture=await persistence.capture()
    const initial:JazzAdoptionCommand={boardId,actorId,title:"Nested folders",capturedSeq:4,requestId:"initial",entities:jazzAdoptionPayload(firstCapture.content,boardId)}
    const frozen=structuredClone(initial)
    const previous=initial.entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
    // Actual persisted oplog batch and materializer; retain all siblings.
    const child=children[0]
    const batch={id:crypto.randomUUID(),clientId:"second-local-tab",ts:Date.now(),origin:"history",
      ops:[{type:"node.update",id:asNodeId("child-0"),patch:{data:{...child.data,parentId:"folder-b"}},prev:{data:child.data}}]} as OpBatch
    persistence.record(batch)
    await persistence.flush()
    const deps=():JazzBoardReconcileDependencies=>({
      boardId,actorId,hasExclusiveWriterFence:()=>true,withWriterFence:async run=>run(),flushPersistence:()=>persistence.flush(),
      capture:()=>persistence.capture(),initial,previous,previousCapturedSeq:4,requestId:()=>"tail",
      loadReconcileJournal:async()=>(await engine.get<{jazzAdoption:JazzAdoptionReconcileJournal}>("sync_meta",boardId))?.jazzAdoption,
      saveReconcileJournal:async row=>engine.put("sync_meta",{boardId,syncedSeq:4,jazzAdoption:row}),
      sendReconcile:async command=>{sent.push(structuredClone(command));if(sent.length===1)throw Error("lost acknowledgement");return {receiptId:"tail-receipt",capturedSeq:command.capturedSeq,replayed:true,snapshotHash:"a".repeat(64)}},
    })
    expect((await reconcileCapturedJazzBoardTail(deps())).status).toBe("failed")
    const pending=await deps().loadReconcileJournal()
    expect(pending?.state).toBe("pending");expect(pending?.command.initial).toEqual(frozen)
    expect(pending?.command.entities.map(row=>row.payload.id)).toEqual(initial.entities.map(row=>row.payload.id))
    expect(pending?.command.capturedSeq).toBe(5)
    expect(pending?.command.requestId).toBe("tail")
    expect(pending?.command.entities).toEqual(initial.entities.map(row=>row.payload.id==="child-0"?
      {...row,payload:{...row.payload,parentId:"folder-b"}}:row))
    expect(pending?.command.previous).toEqual(previous)
    expect(frozen.entities.find(row=>row.payload.id==="child-0")?.payload.parentId).toBe("folder-a")
    persistence.close();engine.close()
    engine=await IndexedDbEngine.open(dbName)
    persistence=new BoardPersistence(boardId,{engine})
    expect(await deps().loadReconcileJournal()).toEqual(pending)
    const recovered=await persistence.capture()
    expect(recovered.seq).toBe(5)
    expect(jazzAdoptionPayload(recovered.content,boardId)).toEqual(pending?.command.entities)
    const capture=vi.fn(async()=>{throw Error("must not recapture")})
    expect((await reconcileCapturedJazzBoardTail({...deps(),capture})).status).toBe("reconciled")
    expect(capture).not.toHaveBeenCalled();expect(sent).toHaveLength(2);expect(sent[0]).toEqual(sent[1])
    expect(await deps().loadReconcileJournal()).toEqual({...pending,state:"confirmed"})
    expect(initial).toEqual(frozen)
  }finally{persistence.close();engine.close()}
})
