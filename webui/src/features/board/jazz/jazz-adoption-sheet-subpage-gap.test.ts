import {expect,it} from "vitest"
import type {BoardContent} from "../model"
import {BoardPersistence} from "../persist/local/board-persistence"
import {BoardRegistry,newLocalBoard} from "../persist/local/board-registry"
import {IndexedDbEngine} from "../persist/local/indexeddb-engine"
import {jazzAdoptionPayload,validateProtectedAdoptionTail,type JazzAdoptionCommand} from "./jazz-board-adoption"

it("Wave127 original root Sheet and one subpage are converted losslessly but production admission rejects; local data survive reopen",async()=>{
  const dbName="wave127-adoption-subpage-gap-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(dbName)
  const meta=newLocalBoard("Root Sheet with one page",1000),boardId=meta.id
  const rootId=crypto.randomUUID(),childId=crypto.randomUUID()
  const make=(id:string,parentId:string|null,content:string)=>({
    id,type:"sheet",x:1,y:2,w:100,h:80,z:0,angle:0,content,style:{},groups:[],
    data:{noteType:"note",styleType:"sheet",version:1,graphUid:boardId,properties:{},parentId,label:{markdown:id}},
  }) as unknown as BoardContent["nodes"][number]
  const content:BoardContent={schemaVersion:1 as BoardContent["schemaVersion"],nodes:[
    make(rootId,null,"Root body\n\n:::page "+childId+"\nExisting page\n:::"),
    make(childId,rootId,"Original local subpage body"),
  ],edges:[],groups:[]}
  let persistence=new BoardPersistence(boardId,{engine})
  try{
    await new BoardRegistry({engine}).createBoard(meta)
    await engine.put("snapshots",{content,seq:4},boardId)
    const capture=await persistence.captureForAdoption()
    const rows=jazzAdoptionPayload(capture.content,boardId,capture.documents)
    expect(rows.map(row=>row.payload.id)).toEqual([rootId,childId])
    expect(rows[1].payload.sheetParentId).toBe(rootId);expect(Object.hasOwn(rows[1].payload,"parentId")).toBe(false)
    expect(rows[1].payload.content).toMatchObject({markdown:"Original local subpage body"})
    const initial:JazzAdoptionCommand={boardId,actorId:"fixture-owner",title:meta.title,requestId:"initial",capturedSeq:capture.seq,entities:rows}
    const previous=rows.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
    // Same shared validator as production captureEntities prior to saving the
    // initial promotion journal (asset-free non-root ordinary shape).
    expect(()=>validateProtectedAdoptionTail(initial,previous,rows)).toThrow(/reconciliation slice/)
    expect(await engine.get("sync_meta",boardId)).toBeUndefined()
    expect((await new BoardRegistry({engine}).getBoard(boardId))?.kind).toBe("local-only")
    persistence.close();engine.close();engine=await IndexedDbEngine.open(dbName);persistence=new BoardPersistence(boardId,{engine})
    expect(await persistence.captureForAdoption()).toEqual(capture)
    expect((await new BoardRegistry({engine}).getBoard(boardId))?.kind).toBe("local-only")
    expect(await engine.get("sync_meta",boardId)).toBeUndefined()
  }finally{persistence.close();engine.close()}
})
