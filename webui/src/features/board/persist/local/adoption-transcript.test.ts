import {afterEach,beforeEach,describe,expect,it} from "vitest"
import {engineCases} from "@/test/engines"
import {ChatRepo} from "@/features/agent/store/chat-repo"
import type {ChatMessage} from "@/features/agent/types/chat"
import type {StorageEngine} from "./engine"
import {BoardPersistence} from "./board-persistence"
import {BoardRegistry,newLocalBoard} from "./board-registry"
import {IndexedDbEngine} from "./indexeddb-engine"
import {stableAdoptionTranscript} from "./adoption-transcript"

const threadId="b6dff07d-51d9-4c93-b192-1196e8688098",sourceChatId=threadId.replace(/-/g,"")
const messages:ChatMessage[]=[
  {id:"local-1800000000000-9",chatUid:sourceChatId,role:"user",content:{markdown:"What is on page two?"},createdAt:"2026-12-01T10:00:00Z",properties:{context:{type:"text",text:"The selected document"}}},
  {id:"local-1800000000000-8",chatUid:sourceChatId,role:"assistant",content:{markdown:"The amber lighthouse is ready."},createdAt:"2026-12-01T10:00:01Z",streaming:false,properties:{reasoning:{type:"reasoning",reasoning:[{type:"reasoning_step",id:"r1",reasoning:"",message:"The amber lighthouse is ready."}]}}}
]
const append:ChatMessage[]=[...messages,
  {id:"local-1800000000001-9",chatUid:sourceChatId,role:"user",content:{markdown:"One more question"},properties:{}},
  {id:"local-1800000000001-8",chatUid:sourceChatId,role:"assistant",content:{markdown:"One more answer"},properties:{}}]
const expected=messages.map(({streaming,...m})=>{void streaming;return{...m,chatUid:threadId}})
async function setup(engine:StorageEngine){
  const reg=new BoardRegistry({engine}),repo=new ChatRepo(engine),board=newLocalBoard("Saved text conversation",1000)
  await reg.createBoard(board);await repo.saveTranscript(sourceChatId,board.id,messages,"Research",1000)
  const p=new BoardPersistence(board.id,{engine})
  return{reg,repo,board,p}
}
for(const {label,make} of engineCases)describe("Wave118 transcript adoption "+label,()=>{
  let engine:StorageEngine,f:Awaited<ReturnType<typeof setup>>
  beforeEach(async()=>{engine=await make();f=await setup(engine)})
  afterEach(()=>{f.p.close();engine.close()})
  it("captures insertion order, exact original message IDs, and PDF page sidecars in the same frozen transaction",async()=>{
    await engine.put("documents",{id:"pdf",boardId:f.board.id,title:"fixture.pdf",pages:2,createdAt:1000})
    await engine.put("chunks",{chunkId:"pdf#0",docId:"pdf",boardId:f.board.id,index:0,text:"Page two",page:2})
    const before=await f.repo.getMessages(sourceChatId),capture=await f.p.captureForAdoption()
    expect(capture.transcript).toEqual({sourceChatId,threadId,label:"Research",createdAtEpochMs:1000,updatedAtEpochMs:1000,messages:expected})
    expect(capture.documents).toEqual([{id:"pdf",title:"fixture.pdf",pages:2,chunks:[{index:0,text:"Page two",page:2}]}])
    expect(await f.p.captureWithDocuments()).not.toHaveProperty("transcript")
    const opts={actorId:"owner",title:f.board.title,expectedSeq:capture.seq,expectedDocuments:capture.documents,expectedTranscript:capture.transcript}
    await expect(f.reg.markJazzAdopted(f.board.id,opts)).resolves.toMatchObject({kind:"synced",jazzAdoptedAccountId:"owner"})
    expect(await f.repo.getMessages(sourceChatId)).toEqual(before)
    await expect(f.repo.saveTranscript(sourceChatId,f.board.id,append)).rejects.toThrow("promoted")
    expect(await f.repo.getMessages(sourceChatId)).toEqual(before)
  })
  it("late append blocks registry switch without losing any of the original or new messages",async()=>{
    const capture=await f.p.captureForAdoption()
    await f.repo.saveTranscript(sourceChatId,f.board.id,append,"Research",2000)
    const changed=await f.repo.getMessages(sourceChatId)
    await expect(f.reg.markJazzAdopted(f.board.id,{actorId:"owner",title:f.board.title,expectedSeq:capture.seq,expectedDocuments:[],expectedTranscript:capture.transcript})).rejects.toThrow("transcripts changed")
    expect(await f.reg.getBoard(f.board.id)).toMatchObject({kind:"local-only"})
    expect(await f.repo.getMessages(sourceChatId)).toEqual(changed)
    expect(changed.map(m=>m.id)).toEqual(append.map(m=>m.id))
    expect(await f.p.captureForAdoption()).toMatchObject({transcript:{messages:append.map(({streaming,...m})=>{void streaming;return{...m,chatUid:threadId}})}})
  })
  it("rejects multiple, streaming, incomplete, untrusted or corrupt conversations and preserves local source",async()=>{
    const other=crypto.randomUUID()
    await f.repo.saveTranscript(other,f.board.id,messages.map(m=>({...m,chatUid:other})))
    await expect(f.p.captureForAdoption()).rejects.toThrow("transcripts")
    await f.repo.deleteChat(other)
    const invalid=[
      [{...messages[0]}, {...messages[1],streaming:true}],
      [messages[0]],
      [messages[0],{...messages[1],id:"forged"}],
      [messages[0],{...messages[1],content:{markdown:"data:image/png;base64,abc"}}],
      [messages[0],{...messages[1],isDeepResearch:true}],
    ]
    for(const rows of invalid){
      await f.repo.saveTranscript(sourceChatId,f.board.id,rows)
      const before=await f.repo.getMessages(sourceChatId)
      await expect(f.p.captureForAdoption()).rejects.toThrow("transcripts")
      expect(await f.repo.getMessages(sourceChatId)).toEqual(before)
    }
    await f.repo.saveTranscript(sourceChatId,f.board.id,messages)
    const original=(await f.repo.getMessages(sourceChatId))[1]
    await engine.put("chat_messages",{...original,order:7})
    await expect(f.p.captureForAdoption()).rejects.toThrow("transcripts")
    expect(await f.reg.getBoard(f.board.id)).toMatchObject({kind:"local-only"})
  })
  it("allows empty local conversations and absent transcript with original no-transcript document behavior",async()=>{
    await f.repo.deleteChat(sourceChatId)
    await f.repo.saveTranscript("empty-chat",f.board.id,[])
    const capture=await f.p.captureForAdoption()
    expect(capture.transcript).toBeUndefined()
    expect(capture.documents).toEqual([])
    await expect(f.reg.markJazzAdopted(f.board.id,{actorId:"owner",title:f.board.title,expectedSeq:capture.seq,expectedDocuments:[]})).resolves.toMatchObject({kind:"synced"})
  })
})
it("actual IndexedDB reopen preserves exact frozen source and message order",async()=>{
  const name="wave118-transcript-"+crypto.randomUUID(),engine=await IndexedDbEngine.open(name)
  const f=await setup(engine),capture=await f.p.captureForAdoption()
  f.p.close();engine.close()
  const reopened=await IndexedDbEngine.open(name)
  try{
    const p=new BoardPersistence(f.board.id,{engine:reopened})
    const again=await p.captureForAdoption()
    expect(stableAdoptionTranscript(again.transcript)).toBe(stableAdoptionTranscript(capture.transcript))
    expect(again.transcript?.messages.map(m=>m.id)).toEqual(messages.map(m=>m.id))
    expect((await new ChatRepo(reopened).getMessages(sourceChatId)).map(m=>m.chatUid)).toEqual([sourceChatId,sourceChatId])
    p.close()
  }finally{reopened.close()}
})
