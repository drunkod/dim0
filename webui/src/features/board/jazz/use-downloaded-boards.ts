import { useEffect, useRef, useState } from "react"
import type { JazzBoardReplicaRecord } from "../persist/local/idb"
import { offlineAccessDeps, listOfflineBoards, openOfflineBoard } from "./jazz-offline-access"
import { offlineIdentityEvent, offlineIdentityKey, readOfflineIdentity, sameOfflineIdentity } from "./jazz-offline-identity"
import { offlineReplicaAccessLostEvent, type ReplicaIdentity, type ReplicaScope } from "./jazz-offline-replica"
import { sameMarkdownBase, type UnsavedMarkdown } from "./jazz-offline-markdown-session"

type ReaderState = {
  restore?: UnsavedMarkdown | null
  editEpoch?: number
  boardId: string | null
  identity: ReplicaIdentity | null
  online: boolean
  rows: JazzBoardReplicaRecord[]
  error: boolean
}
export function useDownloadedBoards(boardId: string | null) {
  const [state,setState]=useState<ReaderState|null>(null)
  // Keep one explicit, unsubmitted edit across the loading screen without
  // re-rendering the entire canvas on each keystroke.
  const held = useRef<UnsavedMarkdown | null>(null)
  const remember = (edit: UnsavedMarkdown | null) => {
    held.current = edit
    if (!edit) setState(previous => previous?.restore ? { ...previous, restore: null } : previous)
  }
  // A finished save must not clear a draft that replaced the one it submitted.
  const captureSave = (scope: ReplicaScope, noteId: string, text: string) => {
    const edit = held.current
    return () => {
      if (!edit || held.current !== edit || edit.boardId !== scope.boardId ||
          edit.noteId !== noteId || edit.text !== text || !sameOfflineIdentity(edit, scope)) return
      held.current = null
      setState(previous => previous?.restore === edit ? { ...previous, restore: null } : previous)
    }
  }
  useEffect(()=>{
    let active=true
    let generation=0
    let verifying = false
    let editEpoch = 0
    // Also reset the mounted editor if a quiet reload replaced its base
    // without changing the download timestamp.
    const discard = () => {
      held.current = null
      verifying = false
      editEpoch++
    }
    let retryTimer:ReturnType<typeof setTimeout>|null=null
    const clearRetry=()=>{if(retryTimer!==null){clearTimeout(retryTimer);retryTimer=null}}
    const retryDelays=[250,750,1500]
    const loadState=(quietOfflineFocus=false)=>{
      clearRetry()
      const run=++generation
      const online=navigator.onLine
      const binding=readOfflineIdentity()
      if (held.current && (held.current.boardId !== boardId || !sameOfflineIdentity(held.current, binding))) discard()
      if (online && held.current) verifying = true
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
          const edit = held.current
          let verified = false
          if (online && edit) deps.onVerified = live => { verified = sameMarkdownBase(edit, live) }
          const rows=boardId ? [await openOfflineBoard(boardId,deps)].filter((row):row is JazzBoardReplicaRecord=>!!row) : await listOfflineBoards(deps)
          if (!current()) return
          if (online) verifying = false
          const draft = held.current
          if (draft && (!rows[0] || !sameOfflineIdentity(draft, rows[0]) || !sameMarkdownBase(draft, rows[0].snapshot) ||
              (online && (draft !== edit || !verified)))) discard()
          setState({boardId,identity:binding,online,rows,error:false,editEpoch,restore:verifying ? null : held.current})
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
    const invalidate = () => { discard(); refresh() }
    const storage=(event:StorageEvent)=>{if(event.key===offlineIdentityKey||event.key===null)invalidate()}
    const accessLost=(event:Event)=>{
      const scope=(event as CustomEvent<ReplicaScope>).detail
      if(scope&&sameOfflineIdentity(scope,readOfflineIdentity())&&(boardId===null||boardId===scope.boardId))invalidate()
    }
    window.addEventListener(offlineReplicaAccessLostEvent,accessLost)
    window.addEventListener("storage",storage)
    window.addEventListener(offlineIdentityEvent,invalidate)
    window.addEventListener("online",refresh)
    window.addEventListener("offline",refresh)
    window.addEventListener("focus",focus)
    refresh()
    return ()=>{
      active=false;generation++;clearRetry()
      window.removeEventListener(offlineReplicaAccessLostEvent,accessLost)
      window.removeEventListener("storage",storage)
      window.removeEventListener(offlineIdentityEvent,invalidate)
      window.removeEventListener("online",refresh)
      window.removeEventListener("offline",refresh)
      window.removeEventListener("focus",focus)
    }
  },[boardId])
  if(!state||state.boardId!==boardId||state.online!==navigator.onLine) return null
  const binding=readOfflineIdentity()
  if(state.identity&&!sameOfflineIdentity(state.identity,binding))return null
  return { ...state, remember, captureSave }
}
