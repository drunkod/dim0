import { useEffect, useState } from "react"
import type { JazzBoardReplicaRecord } from "../persist/local/idb"
import { offlineAccessDeps, listOfflineBoards, openOfflineBoard } from "./jazz-offline-access"
import { offlineIdentityEvent, offlineIdentityKey, readOfflineIdentity, sameOfflineIdentity } from "./jazz-offline-identity"
import { offlineReplicaAccessLostEvent, type ReplicaIdentity, type ReplicaScope } from "./jazz-offline-replica"

type ReaderState = {
  boardId: string | null
  identity: ReplicaIdentity | null
  online: boolean
  rows: JazzBoardReplicaRecord[]
  error: boolean
}
/** Reload the canonical replica after a durable folder move receipt. */
export function useDownloadedBoards(boardId: string | null, revision = 0) {
  const [state,setState]=useState<ReaderState|null>(null)
  useEffect(()=>{
    let active=true
    let generation=0
    let retryTimer:ReturnType<typeof setTimeout>|null=null
    const clearRetry=()=>{if(retryTimer!==null){clearTimeout(retryTimer);retryTimer=null}}
    const retryDelays=[250,750,1500]
    const loadState=(quietOfflineFocus=false)=>{
      clearRetry()
      const run=++generation
      const online=navigator.onLine
      const binding=readOfflineIdentity()
      // Refocusing the same downloaded board while offline is only a local
      // read. Avoid unmounting its editor while the unchanged replica loads.
      // Route, network, identity and access-loss refreshes still clear first.
      setState(previous=>quietOfflineFocus&&!online&&boardId!==null&&
        previous?.boardId===boardId&&!previous.online&&!previous.error&&
        previous.rows[0]?.boardId===boardId&&sameOfflineIdentity(previous.identity,binding)?previous:null)
      const current=()=>active&&run===generation&&navigator.onLine===online&&
        (binding===null?readOfflineIdentity()===null:sameOfflineIdentity(binding,readOfflineIdentity()))
      const load=async(attempt:number):Promise<void>=>{
        if(!current())return
        try{
          const deps=await offlineAccessDeps()
          const rows=boardId ? [await openOfflineBoard(boardId,deps)].filter((row):row is JazzBoardReplicaRecord=>!!row) : await listOfflineBoards(deps)
          if(current())setState({boardId,identity:binding,online,rows,error:false})
        }catch{
          if(!current())return
          if(online&&binding!==null&&navigator.onLine&&sameOfflineIdentity(binding,readOfflineIdentity())&&attempt<retryDelays.length){
            retryTimer=setTimeout(()=>{retryTimer=null;void load(attempt+1)},retryDelays[attempt])
            return
          }
          setState({boardId,identity:binding,online,rows:[],error:true})
        }
      }
      void load(0)
    }
    const refresh=()=>loadState()
    const focus=()=>loadState(true)
    const storage=(event:StorageEvent)=>{if(event.key===offlineIdentityKey||event.key===null)refresh()}
    const accessLost=(event:Event)=>{
      const scope=(event as CustomEvent<ReplicaScope>).detail
      if(scope&&sameOfflineIdentity(scope,readOfflineIdentity())&&(boardId===null||boardId===scope.boardId))refresh()
    }
    window.addEventListener(offlineReplicaAccessLostEvent,accessLost)
    window.addEventListener("storage",storage)
    window.addEventListener(offlineIdentityEvent,refresh)
    window.addEventListener("online",refresh)
    window.addEventListener("offline",refresh)
    window.addEventListener("focus",focus)
    refresh()
    return ()=>{
      active=false;generation++;clearRetry()
      window.removeEventListener(offlineReplicaAccessLostEvent,accessLost)
      window.removeEventListener("storage",storage)
      window.removeEventListener(offlineIdentityEvent,refresh)
      window.removeEventListener("online",refresh)
      window.removeEventListener("offline",refresh)
      window.removeEventListener("focus",focus)
    }
  },[boardId,revision])
  if(!state||state.boardId!==boardId||state.online!==navigator.onLine) return null
  const binding=readOfflineIdentity()
  if(state.identity&&!sameOfflineIdentity(state.identity,binding))return null
  return state
}
