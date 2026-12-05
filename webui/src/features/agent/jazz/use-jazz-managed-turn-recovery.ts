import {useEffect,useState} from "react"
import {currentJazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import type {JazzChatScope} from "./jazz-chat-history"
import {managedOriginScopeKey,managedTurnRecoveryNotice,managedTurnRecoveryUnavailable,recoverManagedTurnOrigins} from "./jazz-managed-turn-origin"

/** Present only the active authorized conversation's recovery state.
 * No prompts, provider client, transcript mutation or automatic retry. */
export function useJazzManagedTurnRecovery(scope:JazzChatScope|null,enabled:boolean):string{
  const subjectId=scope?.subjectId,accountId=scope?.accountId,boardId=scope?.boardId,conversationId=scope?.conversationId
  const key=scope&&enabled?managedOriginScopeKey(scope):null
  const [result,setResult]=useState<{key:string;notice:string}|null>(null)
  useEffect(()=>{
    if(!key||!subjectId||!accountId||!boardId)return
    let alive=true
    const fixed={subjectId,accountId,boardId,conversationId}
    const verify=async()=>{
      if(!alive)throw Error("Conversation changed")
      const actual=await currentJazzIdentity()
      if(!alive||actual?.id!==subjectId||actual.accountId!==accountId)throw Error("Account changed")
    }
    void recoverManagedTurnOrigins(fixed,verify).then(rows=>{
      if(alive)setResult({key,notice:rows.some(row=>row.status==="pending")?managedTurnRecoveryNotice:""})
    }).catch(async()=>{
      // Do not display a late error or data from an old account.
      try{await verify();if(alive)setResult({key,notice:managedTurnRecoveryUnavailable})}catch{/* stale scope */}
    })
    return()=>{alive=false}
  },[key,subjectId,accountId,boardId,conversationId])
  return key&&result?.key===key?result.notice:""
}
