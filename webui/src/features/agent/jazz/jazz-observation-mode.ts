import {useState,useSyncExternalStore} from "react"
import type {JazzChatScope} from "./jazz-chat-history"

export type JazzAssistantMode="embedded"|"observe_external_mcp"
export const isJazzObservationEnabled=()=>import.meta.env.VITE_SASHAI_MCP_OBSERVE==="1"
export const jazzObservationScopeKey=(scope:JazzChatScope)=>JSON.stringify([scope.subjectId,scope.accountId,scope.boardId])

/** Local viewing preference, not an authorization or mutation guard. Only an
 * explicit choice for the currently visible authenticated board enters mode. */
export function createJazzObservationMode(enabled:boolean){
  let selected:string|null=null
  const listeners=new Set<()=>void>()
  const publish=(next:string|null)=>{
    if(next===selected)return
    selected=next
    for(const listener of listeners)listener()
  }
  const isObserving=(scope:string|null)=>enabled&&scope!==null&&scope===selected
  return {
    subscribe:(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener)}},
    getSnapshot:()=>selected,
    isObserving,
    change:(scope:string|null,next:JazzAssistantMode,busy:boolean)=>{
      if(!enabled||!scope||busy)return false
      publish(next==="observe_external_mcp"?scope:null)
      return true
    },
    reset:()=>publish(null),
  }
}

export function useJazzObservationMode(){
  const [controller]=useState(()=>createJazzObservationMode(isJazzObservationEnabled()))
  const selected=useSyncExternalStore(controller.subscribe,controller.getSnapshot,()=>null)
  return {controller,selected}
}
