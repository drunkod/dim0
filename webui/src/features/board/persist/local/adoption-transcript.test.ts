import {afterEach,beforeEach,describe,expect,it} from "vitest"
import {engineCases} from "@/test/engines"
import {ChatRepo} from "@/features/agent/store/chat-repo"
import type {ChatMessage} from "@/features/agent/types/chat"
import type {StorageEngine} from "./engine"
import {BoardPersistence} from "./board-persistence"
import {BoardRegistry,newLocalBoard} from "./board-registry"
import {IndexedDbEngine} from "./indexeddb-engine"
import {adoptionTranscripts,stableAdoptionTranscript} from "./adoption-transcript"
import {parseAdoptionTranscriptCapture,adoptionTranscriptVerification} from "../../../../../../integrations/patchboard/packages/jazz-schema/adoption-transcript"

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
  it("rejects unsupported, streaming, incomplete, untrusted or corrupt conversations and preserves local source",async()=>{
    const other=crypto.randomUUID()
    await f.repo.saveTranscript(other,f.board.id,[{...messages[0],chatUid:other}])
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
    expect(adoptionTranscripts(again.transcript)[0]?.messages.map(m=>m.id)).toEqual(messages.map(m=>m.id))
    expect((await new ChatRepo(reopened).getMessages(sourceChatId)).map(m=>m.chatUid)).toEqual([sourceChatId,sourceChatId])
    p.close()
  }finally{reopened.close()}
})

const lower="a6dff07d-51d9-4c93-b192-1196e8688098",lowerSource=lower.replace(/-/g,"")
const lowerMessages=messages.map((m,i)=>({...m,chatUid:lowerSource,content:{markdown:i===0?"Other conversation question":"Other conversation answer"},properties:{}}))
async function addLower(f:Awaited<ReturnType<typeof setup>>){
  await f.repo.saveTranscript(lowerSource,f.board.id,lowerMessages,"Other chat",2000)
}
for(const {label,make} of engineCases)describe("Wave119 two-conversation capture "+label,()=>{
  let engine:StorageEngine,f:Awaited<ReturnType<typeof setup>>
  beforeEach(async()=>{engine=await make();f=await setup(engine);await addLower(f)})
  afterEach(()=>{f.p.close();engine.close()})
  it("uses a stable UUID-ordered pair, keeping per-thread IDs, order and metadata",async()=>{
    const capture=await f.p.captureForAdoption(),pair=adoptionTranscripts(capture.transcript)
    expect(Array.isArray(capture.transcript)).toBe(true)
    expect(pair.map(t=>t.threadId)).toEqual([lower,threadId])
    expect(pair[0]).toEqual({sourceChatId:lowerSource,threadId:lower,label:"Other chat",createdAtEpochMs:2000,updatedAtEpochMs:2000,
      messages:lowerMessages.map(({streaming,...m})=>{void streaming;return{...m,chatUid:lower}})})
    expect(pair[1]).toEqual({sourceChatId,threadId,label:"Research",createdAtEpochMs:1000,updatedAtEpochMs:1000,messages:expected})
    expect(pair[0].messages.map(m=>m.id)).toEqual(pair[1].messages.map(m=>m.id))
    expect(parseAdoptionTranscriptCapture(capture.transcript)).toEqual(capture.transcript)
    expect(adoptionTranscriptVerification(capture.transcript)).toEqual({threadIds:[lower,threadId]})
    expect(adoptionTranscriptVerification(pair[1])).toEqual({threadId})
    const before=await Promise.all([f.repo.getMessages(lowerSource),f.repo.getMessages(sourceChatId)])
    await expect(f.reg.markJazzAdopted(f.board.id,{actorId:"owner",title:f.board.title,expectedSeq:capture.seq,expectedDocuments:[],expectedTranscript:capture.transcript})).resolves.toMatchObject({kind:"synced"})
    expect(await Promise.all([f.repo.getMessages(lowerSource),f.repo.getMessages(sourceChatId)])).toEqual(before)
  })
  for(const [name,id,rows] of [["first",lowerSource,lowerMessages],["second",sourceChatId,messages]] as const)it("late append to "+name+" blocks cutover without changing either source",async()=>{
    const capture=await f.p.captureForAdoption()
    const changed=[...rows,...append.slice(2).map(m=>({...m,chatUid:id}))]
    await f.repo.saveTranscript(id,f.board.id,changed,undefined,3000)
    const before=await Promise.all([f.repo.getMessages(lowerSource),f.repo.getMessages(sourceChatId)])
    await expect(f.reg.markJazzAdopted(f.board.id,{actorId:"owner",title:f.board.title,expectedSeq:capture.seq,expectedDocuments:[],expectedTranscript:capture.transcript})).rejects.toThrow("transcripts changed")
    expect(await f.reg.getBoard(f.board.id)).toMatchObject({kind:"local-only"})
    expect(await Promise.all([f.repo.getMessages(lowerSource),f.repo.getMessages(sourceChatId)])).toEqual(before)
  })
  it("rejects normalization aliases and a single-object frozen request when a second chat exists",async()=>{
    const capture=await f.p.captureForAdoption(),pair=adoptionTranscripts(capture.transcript)
    await expect(f.reg.markJazzAdopted(f.board.id,{actorId:"owner",title:f.board.title,expectedSeq:capture.seq,expectedDocuments:[],expectedTranscript:pair[1]})).rejects.toThrow("transcripts changed")
    await f.repo.deleteChat(lowerSource)
    await f.repo.saveTranscript(threadId,f.board.id,messages.map(m=>({...m,chatUid:threadId})))
    await expect(f.p.captureForAdoption()).rejects.toThrow("transcripts")
    expect(await f.reg.getBoard(f.board.id)).toMatchObject({kind:"local-only"})
    expect(await f.repo.getMessages(sourceChatId)).toHaveLength(2)
    expect(await f.repo.getMessages(threadId)).toHaveLength(2)
  })
  it("rejects noncanonical pair shape, duplicates and aggregate limit",async()=>{
    const pair=adoptionTranscripts((await f.p.captureForAdoption()).transcript)
    for(const invalid of [[pair[0]],[pair[1],pair[0]],[pair[0],pair[0]],[...pair,pair[0]],null]){
      expect(()=>parseAdoptionTranscriptCapture(invalid)).toThrow()
    }
    const many=pair.map(t=>({...t,messages:Array.from({length:252},(_,i)=>({...t.messages[i%2],id:"local-1800000000000-"+i}))}))
    expect(()=>parseAdoptionTranscriptCapture(many)).toThrow()
    const huge=pair.map(t=>({...t,messages:t.messages.map(m=>({...m,content:{markdown:"x".repeat(600000)}}))}))
    expect(()=>parseAdoptionTranscriptCapture(huge)).toThrow()
    expect(parseAdoptionTranscriptCapture(pair[1])).toEqual(pair[1])
    expect(adoptionTranscriptVerification(undefined)).toEqual({})
  })
})
it("Wave119 real IndexedDB reopen retains the exact UUID-sorted pair and its original source rows",async()=>{
  const name="wave119-transcript-"+crypto.randomUUID(),engine=await IndexedDbEngine.open(name)
  const f=await setup(engine);await addLower(f);const captured=await f.p.captureForAdoption()
  const original=await Promise.all([f.repo.getMessages(lowerSource),f.repo.getMessages(sourceChatId)])
  f.p.close();engine.close()
  const reopened=await IndexedDbEngine.open(name)
  try{
    const p=new BoardPersistence(f.board.id,{engine:reopened}),again=await p.captureForAdoption(),repo=new ChatRepo(reopened)
    expect(JSON.stringify(again.transcript)).toBe(JSON.stringify(captured.transcript))
    expect(await Promise.all([repo.getMessages(lowerSource),repo.getMessages(sourceChatId)])).toEqual(original)
    p.close()
  }finally{reopened.close()}
})

const upper="f6dff07d-51d9-4c93-b192-1196e8688098",upperSource=upper.replace(/-/g,"")
const upperMessages=messages.map((m,i)=>({...m,chatUid:upperSource,content:{markdown:i===0?"Third conversation question":"Third conversation answer"},properties:{}}))
for(const {label,make} of engineCases)describe("Wave120 full transcript batch "+label,()=>{
  let engine:StorageEngine,f:Awaited<ReturnType<typeof setup>>
  beforeEach(async()=>{engine=await make();f=await setup(engine);await addLower(f);await f.repo.saveTranscript(upperSource,f.board.id,upperMessages,"Third",3000)})
  afterEach(()=>{f.p.close();engine.close()})
  it("captures three in normalized order; late append to last blocks cutover and preserves all original rows",async()=>{
    const capture=await f.p.captureForAdoption(),all=adoptionTranscripts(capture.transcript)
    expect(all.map(t=>t.threadId)).toEqual([lower,threadId,upper])
    expect(adoptionTranscriptVerification(capture.transcript)).toEqual({threadIds:[lower,threadId,upper]})
    expect(parseAdoptionTranscriptCapture(capture.transcript)).toEqual(capture.transcript)
    const changed=[...upperMessages,...append.slice(2).map(m=>({...m,chatUid:upperSource}))]
    await f.repo.saveTranscript(upperSource,f.board.id,changed,"Third",4000)
    const before=await Promise.all([lowerSource,sourceChatId,upperSource].map(id=>f.repo.getMessages(id)))
    await expect(f.reg.markJazzAdopted(f.board.id,{actorId:"owner",title:f.board.title,expectedSeq:capture.seq,expectedDocuments:[],expectedTranscript:capture.transcript})).rejects.toThrow("transcripts changed")
    expect(await f.reg.getBoard(f.board.id)).toMatchObject({kind:"local-only"})
    expect(await Promise.all([lowerSource,sourceChatId,upperSource].map(id=>f.repo.getMessages(id)))).toEqual(before)
    expect(before.map(m=>m.length)).toEqual([2,2,4])
    const final=await f.p.captureForAdoption()
    await expect(f.reg.markJazzAdopted(f.board.id,{actorId:"owner",title:f.board.title,expectedSeq:final.seq,expectedDocuments:[],expectedTranscript:final.transcript})).resolves.toMatchObject({kind:"synced"})
    expect(await Promise.all([lowerSource,sourceChatId,upperSource].map(id=>f.repo.getMessages(id)))).toEqual(before)
  })
  it("admits 250 two-message conversations but rejects 251 and third-thread alias or overflow",async()=>{
    const one=adoptionTranscripts((await f.p.captureForAdoption()).transcript)[0]
    const create=(i:number)=>{
      const id="a6dff07d-51d9-4c93-b192-"+i.toString(16).padStart(12,"0")
      return {...one,threadId:id,sourceChatId:id.replace(/-/g,""),messages:one.messages.map(m=>({...m,chatUid:id}))}
    }
    const rows=Array.from({length:250},(_,i)=>create(i))
    expect(adoptionTranscripts(parseAdoptionTranscriptCapture(rows))).toHaveLength(250)
    expect(()=>parseAdoptionTranscriptCapture([...rows,create(250)])).toThrow()
    expect(()=>parseAdoptionTranscriptCapture([...rows.slice(0,249),{...rows[249],messages:[...rows[249].messages,...rows[249].messages.map((m,i)=>({...m,id:"local-1800000000002-"+i}))]}])).toThrow()
    expect(()=>parseAdoptionTranscriptCapture([rows[0],rows[1],rows[1]])).toThrow()
  })
})
it("Wave120 actual IndexedDB reopen retains all three transcripts",async()=>{
  const name="wave120-transcript-"+crypto.randomUUID(),engine=await IndexedDbEngine.open(name)
  const f=await setup(engine);await addLower(f);await f.repo.saveTranscript(upperSource,f.board.id,upperMessages,"Third",3000)
  const captured=await f.p.captureForAdoption()
  f.p.close();engine.close()
  const reopened=await IndexedDbEngine.open(name)
  try{
    const p=new BoardPersistence(f.board.id,{engine:reopened})
    const again=await p.captureForAdoption()
    expect(JSON.stringify(again.transcript)).toBe(JSON.stringify(captured.transcript))
    expect(adoptionTranscripts(again.transcript).map(t=>t.threadId)).toEqual([lower,threadId,upper])
    p.close()
  }finally{reopened.close()}
})
