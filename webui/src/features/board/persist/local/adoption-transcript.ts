import type {Txn} from "./engine"
import type {LocalChat,LocalMessage} from "@/features/agent/types/chat"
import {adoptionThreadId,parseAdoptionTranscript,type AdoptionTranscript} from "../../../../../../integrations/patchboard/packages/jazz-schema/adoption-transcript"
export type {AdoptionTranscript} from "../../../../../../integrations/patchboard/packages/jazz-schema/adoption-transcript"
export {stableAdoptionTranscript} from "../../../../../../integrations/patchboard/packages/jazz-schema/adoption-transcript"

const unsupported=()=>new Error("Only one completed, bounded local text conversation can be synced; unsupported assistant transcripts remain on this device.")

/** Read the original local messages in persisted insertion order. Do not copy
 * rolling summaries or caches into the canonical message stream. The original
 * records remain recoverable and untouched by this capture or registry flip. */
export async function readAdoptionTranscript(tx:Txn,boardId:string):Promise<AdoptionTranscript|undefined>{
  const chats=await tx.list<LocalChat>("chats",{index:"by-board",range:{lower:boardId,upper:boardId}})
  let captured:AdoptionTranscript|undefined
  for(const chat of chats){
    const messages=(await tx.list<LocalMessage>("chat_messages",{range:{lower:[chat.id,""],upper:[chat.id,"\uffff"]}})).sort((a,b)=>a.order-b.order)
    if(!messages.length)continue
    if(captured||chat.boardId!==boardId||chat.deletedAt!==undefined||typeof chat.id!=="string")throw unsupported()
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
      captured=parseAdoptionTranscript({sourceChatId:chat.id,threadId,label:chat.label??"",
        createdAtEpochMs:chat.createdAt,updatedAtEpochMs:chat.updatedAt,messages:wire})
    }catch{throw unsupported()}
  }
  return captured
}
