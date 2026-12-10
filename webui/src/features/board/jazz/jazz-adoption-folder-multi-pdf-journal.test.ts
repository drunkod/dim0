import { expect, it, vi } from "vitest"
import { asNodeId, type OpBatch } from "@canvas-harness/core"
import type { BoardContent } from "../model"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import { BoardPersistence } from "../persist/local/board-persistence"
import { BoardRegistry,newLocalBoard } from "../persist/local/board-registry"
import { adoptCapturedJazzBoard,type JazzAdoptionJournal,type JazzBoardAdoptionDependencies,jazzAdoptionPayload, reconcileCapturedJazzBoardTail, type JazzAdoptionCommand, type JazzAdoptionReconcileJournal, type JazzBoardReconcileDependencies } from "./jazz-board-adoption"

const boardId="wave86-local",actorId="wave86-account"
const node=(id:string,parentId:string|null,type:string,content:string)=>({
  id,type,x:1,y:2,w:100,h:80,z:0,angle:0,content,style:{},groups:[],
  data:{noteType:"note",styleType:type,version:1,graphUid:boardId,properties:{},parentId,label:{markdown:"before "+id,color:"#abcdef"}},
}) as unknown as BoardContent["nodes"][number]
for(const documentCount of [1,2])for(const count of [1,2])it("captures "+documentCount+" PDFs and "+count+" nested text participants; exact cold tail replay",async()=>{
  const dbName="wave86-adoption-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(dbName)
  const folders=[node("folder-a",null,"folder",""),node("folder-b","folder-a","folder",""),node("empty","folder-a","folder","")]
  const children=Array.from({length:4},(_,i)=>node("child-"+i,i%2?"folder-b":"folder-a","rectangle","before "+i))
  const documents=Array.from({length:documentCount},(_,i)=>({id:"scan-"+i,title:"Nested scan "+i+".pdf",pages:2,chunks:[{index:0,text:"Page one "+i,page:1},{index:1,text:"Page two "+i,page:2}]}))
  const scans=documents.map((doc,i)=>{
    const scan=node(doc.id,i?"folder-a":"folder-b","rectangle","")
    scan.data={...scan.data!,noteType:"document",label:{markdown:doc.title},properties:{status:{type:"keyword",value:"completed"}}} as typeof scan.data
    return scan
  })
  const content:BoardContent={schemaVersion:1 as BoardContent["schemaVersion"],nodes:[...folders,...children,...scans],edges:[],groups:[]}
  const indices=count===1?[0]:[0,3]
  const sent:JazzAdoptionReconcileJournal["command"][]=[]
  let persistence=new BoardPersistence(boardId,{engine})
  try{
    await engine.put("snapshots",{content,seq:4},boardId)
    for(const doc of documents.slice().reverse()){
      await engine.put("documents",{id:doc.id,boardId,title:doc.title,pages:doc.pages,createdAt:1000})
      for(const chunk of doc.chunks.slice().reverse())await engine.put("chunks",{...chunk,docId:doc.id,boardId,chunkId:doc.id+"#"+chunk.index})
    }
    const firstCapture=await persistence.captureForAdoption()
    expect(firstCapture.documents).toEqual(documents)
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
      capture:()=>persistence.captureForAdoption(),initial,previous,previousCapturedSeq:4,requestId:()=>"tail",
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
    const recovered=await persistence.captureForAdoption()
    expect(recovered.documents).toEqual(documents)
    expect(recovered.seq).toBe(4+count)
    expect(jazzAdoptionPayload(recovered.content,boardId,documents)).toEqual(pending?.command.entities)
    const capture=vi.fn(async()=>{throw Error("must not recapture")})
    expect((await reconcileCapturedJazzBoardTail({...deps(),capture})).status).toBe("reconciled")
    expect(capture).not.toHaveBeenCalled();expect(sent).toHaveLength(2);expect(sent[0]).toEqual(sent[1]);expect(JSON.stringify(sent[0])).toBe(JSON.stringify(sent[1]))
    expect(sent[0].initial.documents).toEqual(documents)
    for(const doc of documents)expect(sent[0].entities.find(row=>row.payload.id===doc.id)).toEqual(frozen.entities.find(row=>row.payload.id===doc.id))
    expect(await deps().loadReconcileJournal()).toEqual({...pending,state:"confirmed"})
    expect(initial).toEqual(frozen)
  }finally{persistence.close();engine.close()}
})

for(const count of [1,2])it("freezes "+count+" PDF sidecars, blocks changed final capture, replays identical initial bytes after reopen",async()=>{
  const name="wave126-pdf-initial-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(name)
  const local=newLocalBoard("Frozen PDFs",1000),id=local.id
  let persistence=new BoardPersistence(id,{engine})
  const docs=Array.from({length:count},(_,i)=>({id:"pdf-"+i,title:"Frozen "+i+".pdf",pages:2,chunks:[{index:0,text:"First "+i,page:1},{index:1,text:"Second "+i,page:2}]}))
  const folder=node("folder",null,"folder","")
  const scans=docs.map(doc=>{const scan=node(doc.id,"folder","rectangle","");scan.data={...scan.data!,noteType:"document",label:{markdown:doc.title},properties:{status:{type:"keyword",value:"completed"}}} as typeof scan.data;return scan})
  const content:BoardContent={schemaVersion:1 as BoardContent["schemaVersion"],nodes:[folder,...scans],edges:[],groups:[]}
  const sent:string[]=[]
  let flips=0
  const deps=():JazzBoardAdoptionDependencies=>({
    boardId:id,actorId,title:local.title,hasExclusiveWriterFence:()=>true,withWriterFence:async run=>run(),flushPersistence:()=>persistence.flush(),
    capture:()=>persistence.captureForAdoption(),current:()=>persistence.captureForAdoption(),requestId:()=>"initial",
    loadJournal:async()=>(await engine.get<{jazzAdoption:JazzAdoptionJournal}>("sync_meta",id))?.jazzAdoption,
    saveJournal:async journal=>engine.put("sync_meta",{boardId:id,syncedSeq:0,jazzAdoption:journal}),
    send:async command=>{sent.push(JSON.stringify(command));if(sent.length===1)throw Error("lost acknowledgement");return {boardId:id,capturedSeq:command.capturedSeq,entityCount:command.entities.length,adopted:true}},
    confirmRegistryFlip:async receipt=>{const journal=(await deps().loadJournal())!;await new BoardRegistry({engine}).markJazzAdopted(id,{actorId,title:local.title,expectedSeq:receipt.capturedSeq,expectedDocuments:journal.command.documents});flips++},
  })
  try{
    await new BoardRegistry({engine}).createBoard(local)
    await engine.put("snapshots",{content,seq:0},id)
    for(const doc of docs.slice().reverse()){
      await engine.put("documents",{id:doc.id,boardId:id,title:doc.title,pages:doc.pages,createdAt:1000})
      for(const chunk of doc.chunks.slice().reverse())await engine.put("chunks",{...chunk,docId:doc.id,boardId:id,chunkId:doc.id+"#"+chunk.index})
    }
    expect((await adoptCapturedJazzBoard(deps())).status).toBe("failed")
    const frozen=(await deps().loadJournal())!
    expect(frozen.command.documents).toEqual(docs);expect(frozen.state).toBe("pending");expect(flips).toBe(0)
    persistence.close();engine.close();engine=await IndexedDbEngine.open(name);persistence=new BoardPersistence(id,{engine})
    expect(await deps().loadJournal()).toEqual(frozen)
    const capture=vi.fn(async()=>{throw Error("must not recapture")})
    const doc=docs.at(-1)!,chunk={...doc.chunks[1],docId:doc.id,boardId:id,chunkId:doc.id+"#1"}
    await engine.put("chunks",{...chunk,text:"Late local change"})
    expect(await adoptCapturedJazzBoard({...deps(),capture})).toMatchObject({status:"blocked",reason:"newer-local-edits"})
    expect(await deps().loadJournal()).toEqual(frozen)
    expect((await new BoardRegistry({engine}).getBoard(id))?.kind).toBe("local-only")
    expect((await persistence.captureForAdoption()).documents.at(-1)?.chunks[1].text).toBe("Late local change")
    expect(flips).toBe(0)
    await engine.put("chunks",chunk)
    expect(await adoptCapturedJazzBoard({...deps(),capture})).toMatchObject({status:"adopted"})
    expect(capture).not.toHaveBeenCalled();expect(sent).toEqual(Array(3).fill(JSON.stringify(frozen.command)))
    expect(flips).toBe(1);expect((await new BoardRegistry({engine}).getBoard(id))?.kind).toBe("synced")
  }finally{persistence.close();engine.close()}
})
