import type {Txn} from "./engine"
import type {LocalChat,LocalMessage} from "@/features/agent/types/chat"
import {adoptionThreadId,parseAdoptionTranscript,parseAdoptionTranscriptCapture,type AdoptionTranscript,type AdoptionTranscriptCapture} from "../../../../../../integrations/patchboard/packages/jazz-schema/adoption-transcript"
export type {AdoptionTranscript,AdoptionTranscriptCapture} from "../../../../../../integrations/patchboard/packages/jazz-schema/adoption-transcript"
export {stableAdoptionTranscript,adoptionTranscripts,adoptionTranscriptVerification} from "../../../../../../integrations/patchboard/packages/jazz-schema/adoption-transcript"

const unsupported=()=>new Error("Only completed local text conversations within the message and snapshot limits can be synced; unsupported assistant transcripts remain on this device.")

/** Read the original local messages in persisted insertion order. Do not copy
 * rolling summaries or caches into the canonical message stream. The original
 * records remain recoverable and untouched by this capture or registry flip. */
export async function readAdoptionTranscript(tx:Txn,boardId:string):Promise<AdoptionTranscriptCapture|undefined>{
  const chats=await tx.list<LocalChat>("chats",{index:"by-board",range:{lower:boardId,upper:boardId}})
  const captured:AdoptionTranscript[]=[]
  let count=0,bytes=2
  for(const chat of chats){
    const messages=(await tx.list<LocalMessage>("chat_messages",{range:{lower:[chat.id,""],upper:[chat.id,"\uffff"]}})).sort((a,b)=>a.order-b.order)
    if(!messages.length)continue
    count+=messages.length
    if(count>500||chat.boardId!==boardId||chat.deletedAt!==undefined||typeof chat.id!=="string")throw unsupported()
    let threadId:string
    try{threadId=adoptionThreadId(chat.id)}catch{throw unsupported()}
    const wire=messages.map((m,index)=>{
      if(m.chatUid!==chat.id||m.order!==index||m.streaming===true||m.deletedAt!==undefined||m.isDeepResearch===true)throw unsupported()
      const {order,streaming,chatUid,...rest}=m
      void order;void streaming;void chatUid
      // IndexedDB preserves optional undefined object properties; JSON wire
      // semantics omit only these optional fields, not actual text or IDs.
      return JSON.parse(JSON.stringify({...rest,chatUid:threadId})) as unknown
    })
    try{
      const transcript=parseAdoptionTranscript({sourceChatId:chat.id,threadId,label:chat.label??"",
        createdAtEpochMs:chat.createdAt,updatedAtEpochMs:chat.updatedAt,messages:wire})
      bytes+=new TextEncoder().encode(JSON.stringify(transcript)).byteLength+(captured.length?1:0)
      if(captured.length&&bytes>2*1024*1024)throw unsupported()
      captured.push(transcript)
    }catch{throw unsupported()}
  }
  if(!captured.length)return undefined
  if(captured.length===1)return captured[0]
  captured.sort((a,b)=>a.threadId<b.threadId?-1:a.threadId>b.threadId?1:0)
  try{return parseAdoptionTranscriptCapture(captured)}catch{throw unsupported()}
}
