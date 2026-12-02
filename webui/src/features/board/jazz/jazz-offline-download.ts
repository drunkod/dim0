import { createElement, useEffect, useRef, useState } from "react"
import { CloudArrowDownIcon, CloudCheckIcon } from "@/components/icons"
import { getLocalStores } from "@/features/local-stores"
import { useCopy } from "@/i18n"
import { currentJazzIdentity } from "./jazz-auth-client"
import { JazzCanvasApiError, loadJazzCanvas } from "./jazz-canvas-api"
import { JazzBoardTitleError, getJazzBoardTitle } from "./jazz-board-title"
import { JazzOfflineReplica } from "./jazz-offline-replica"
import { offlineIdentityEvent, offlineIdentityKey, readOfflineIdentity, sameOfflineIdentity } from "./jazz-offline-identity"
import type { JazzBoardReplicaRecord } from "../persist/local/idb"
import type { ReplicaIdentity } from "./jazz-offline-replica"

type Identity = NonNullable<Awaited<ReturnType<typeof currentJazzIdentity>>>
const scopeOf = (actor:Identity) => ({subjectId:actor.id,accountId:actor.accountId})
const denied = (error:unknown) => (error instanceof JazzCanvasApiError||error instanceof JazzBoardTitleError)&&
  [401,403,404].includes(error.status)

/** Fetch the whole authorized board, independent of the currently displayed folder.
 * Failed refreshes never replace a usable prior download. */
export async function downloadJazzOfflineBoard(boardId: string): Promise<JazzBoardReplicaRecord> {
  const identity=await currentJazzIdentity()
  if(!identity)throw new Error("Sign in to download this board")
  const scope={...scopeOf(identity),boardId}
  const {engine}=await getLocalStores()
  const replica=new JazzOfflineReplica(engine)
  try {
    const snapshot=await loadJazzCanvas(boardId)
    const title=await getJazzBoardTitle(boardId)
    const confirmed=await currentJazzIdentity()
    if(!confirmed||!sameOfflineIdentity(scope,scopeOf(confirmed)))throw new Error("Jazz identity changed during offline download")
    if(snapshot.board_id!==boardId||title.board_id!==boardId)throw new Error("Jazz snapshot board mismatch")
    if(!sameOfflineIdentity(scope,readOfflineIdentity()))throw new Error("Jazz identity changed during offline download")
    await replica.save(scope,title.title,snapshot)
    const record=await replica.read(scope)
    if(!record||!sameOfflineIdentity(scope,readOfflineIdentity()))throw new Error("Jazz identity changed during offline download")
    return record
  } catch(error) {
    if(denied(error))await replica.remove(scope)
    throw error
  }
}

/** Account-scoped native control, with a truthful status after reload and failed refresh. */
export function JazzOfflineDownloadControl({boardId}:{boardId:string}) {
  const {t}=useCopy()
  const [state,setState]=useState<{identity:ReplicaIdentity;boardId:string;saved:boolean}|null>(null)
  const [pending,setPending]=useState(false)
  const [error,setError]=useState(false)
  const generation=useRef(0)
  const busy=useRef(false)
  useEffect(()=>{
    let active=true
    const refresh=()=>{
      const run=++generation.current
      busy.current=false;setPending(false);setError(false);setState(null)
      void (async()=>{
        const actor=await currentJazzIdentity()
        if(!actor)return
        const identity=scopeOf(actor),{engine}=await getLocalStores()
        const row=await new JazzOfflineReplica(engine).read({...identity,boardId})
        if(active&&run===generation.current&&sameOfflineIdentity(identity,readOfflineIdentity()))
          setState({identity,boardId,saved:!!row})
      })().catch(()=>{})
    }
    const storage=(event:StorageEvent)=>{if(event.key===offlineIdentityKey||event.key===null)refresh()}
    window.addEventListener("storage",storage)
    window.addEventListener(offlineIdentityEvent,refresh)
    refresh()
    return()=>{active=false;generation.current++;window.removeEventListener("storage",storage);window.removeEventListener(offlineIdentityEvent,refresh)}
  },[boardId])
  const current=state?.boardId===boardId&&sameOfflineIdentity(state.identity,readOfflineIdentity())?state:null
  const saved=current?.saved===true
  const download=async()=>{
    if(!current||busy.current)return
    const run=generation.current
    busy.current=true;setPending(true);setError(false)
    try{
      const record=await downloadJazzOfflineBoard(boardId)
      if(run===generation.current&&sameOfflineIdentity(current.identity,readOfflineIdentity())&&
        record.subjectId===current.identity.subjectId&&record.accountId===current.identity.accountId)
        setState({...current,saved:true})
    }catch(cause){
      if(run===generation.current){
        if(denied(cause))setState({...current,saved:false})
        setError(true)
      }
    }finally{
      if(run===generation.current){busy.current=false;setPending(false)}
    }
  }
  return createElement("div",{className:"flex flex-wrap items-center gap-2"},
    createElement("button",{type:"button",title:t(saved?"Refresh offline copy":"Download for offline use"),
      "aria-label":t(saved?"Refresh offline copy":"Download for offline use"),disabled:pending||!current,
      className:"rounded-md border bg-background/80 p-2 text-muted-foreground hover:text-foreground disabled:opacity-50",
      onClick:()=>{void download()}},
      createElement(saved?CloudCheckIcon:CloudArrowDownIcon,{className:"size-4",strokeWidth:2})),
    saved?createElement("span",{className:"text-xs text-muted-foreground",role:"status"},t("Available offline")):null,
    error?createElement("span",{className:"text-xs text-destructive",role:"alert"},t("Could not download this board. Try again.")):null)
}
