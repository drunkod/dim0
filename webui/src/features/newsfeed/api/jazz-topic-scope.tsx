import {useEffect,useState,type ReactNode} from "react"
import {currentJazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {offlineIdentityEvent,offlineIdentityKey} from "@/features/board/jazz/jazz-offline-identity"

import {checking,TopicScopeContext,type TopicScope} from "./jazz-topic-context"

/** One verified identity for the topic page and sidebar. The local identity
 * event is an invalidation hint only; never grant access from local storage. */
export function JazzTopicScopeProvider({active,children}:{active:boolean;children:ReactNode}){
  const [scope,setScope]=useState<TopicScope>(checking)
  useEffect(()=>{
    if(!active)return
    let alive=true,generation=0
    const refresh=async(clear=false)=>{
      const current=++generation
      if(clear)setScope(checking)
      try{
        const identity=await currentJazzIdentity()
        if(alive&&current===generation)setScope(identity?{identity,status:"ready"}:{identity:null,status:"signed-out"})
      }catch{if(alive&&current===generation)setScope({identity:null,status:"unavailable"})}
    }
    const invalidate=()=>void refresh(true)
    const storage=(event:StorageEvent)=>{if(event.key===offlineIdentityKey||event.key===null)invalidate()}
    const visible=()=>{if(document.visibilityState==="visible")void refresh()}
    void refresh(true)
    window.addEventListener(offlineIdentityEvent,invalidate)
    window.addEventListener("storage",storage)
    window.addEventListener("focus",visible)
    document.addEventListener("visibilitychange",visible)
    const timer=window.setInterval(visible,10000)
    return ()=>{
      alive=false;generation++;window.clearInterval(timer)
      window.removeEventListener(offlineIdentityEvent,invalidate)
      window.removeEventListener("storage",storage)
      window.removeEventListener("focus",visible)
      document.removeEventListener("visibilitychange",visible)
      setScope(checking)
    }
  },[active])
  return <TopicScopeContext.Provider value={active?scope:checking}>{children}</TopicScopeContext.Provider>
}
