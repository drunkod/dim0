import { createElement, useEffect, useRef, useState } from "react"
import { CloudArrowDownIcon, CloudCheckIcon } from "@/components/icons"
import { getLocalStores } from "@/features/local-stores"
import { useCopy } from "@/i18n"
import { currentJazzIdentity } from "./jazz-auth-client"
import { JazzCanvasApiError, loadJazzCanvas } from "./jazz-canvas-api"
import { JazzBoardTitleError, getJazzBoardTitle } from "./jazz-board-title"
import { JazzOfflineReplica, referencedOfflineAssetIds, makeOfflineAsset, offlineRecordSize, offlineReplicaIsComplete, MAX_OFFLINE_ASSET_BYTES, MAX_OFFLINE_RECORD_BYTES } from "./jazz-offline-replica"
import { offlineIdentityEvent, offlineIdentityKey, readOfflineIdentity, sameOfflineIdentity } from "./jazz-offline-identity"
import type { JazzBoardReplicaRecord, JazzOfflineAsset } from "../persist/local/idb"
import type { ReplicaIdentity } from "./jazz-offline-replica"

type Identity = NonNullable<Awaited<ReturnType<typeof currentJazzIdentity>>>
const scopeOf = (actor:Identity) => ({subjectId:actor.id,accountId:actor.accountId})
const denied = (error:unknown) => (error instanceof JazzCanvasApiError||error instanceof JazzBoardTitleError)&&
  [401,403,404].includes(error.status)

// A remount can start a second refresh while an earlier one is still fetching.
// Fence same-runtime publications per identity and board, not per button.
const activeDownloads = new Map<string, symbol>()


/** Fetch the whole authorized board, independent of the currently displayed folder.
 * Failed refreshes never replace a usable prior download. */
export async function downloadJazzOfflineBoard(boardId: string): Promise<JazzBoardReplicaRecord> {
  const identity=await currentJazzIdentity()
  if(!identity)throw new Error("Sign in to download this board")
  const scope={...scopeOf(identity),boardId}
  const {engine}=await getLocalStores()
  const replica=new JazzOfflineReplica(engine)
  const key = JSON.stringify([scope.subjectId, scope.accountId, boardId])
  const request = Symbol()
  activeDownloads.set(key, request)
  const assertCurrent = () => {
    if (activeDownloads.get(key) !== request) throw new Error("Offline download superseded")
  }

  try {
    const snapshot=await loadJazzCanvas(boardId)
    if(snapshot.public_read===true)throw new JazzCanvasApiError(403,"download public board")
    assertCurrent()
    const title=await getJazzBoardTitle(boardId)
    if(snapshot.board_id!==boardId||title.board_id!==boardId)throw new Error("Jazz snapshot board mismatch")
    const assets:JazzOfflineAsset[]=[]
    if(offlineRecordSize(snapshot,assets)>MAX_OFFLINE_RECORD_BYTES)throw new Error("Offline snapshot exceeds the device limit")
    const ids=referencedOfflineAssetIds(snapshot)
    for(const assetId of ids){
      assertCurrent()
      const path="/patchboard-private/api/assets?board_id="+encodeURIComponent(boardId)+"&asset_id="+encodeURIComponent(assetId)
      const response=await fetch(path,{method:"GET",credentials:"same-origin",cache:"no-store",redirect:"error"})
      if(!response.ok){
        await response.body?.cancel().catch(()=>{})
        if([401,403,404].includes(response.status))throw new JazzCanvasApiError(response.status,"download image")
        throw new Error("Image download failed ("+response.status+")")
      }
      const mime=response.headers.get("content-type")?.split(";")[0].trim()
      const header=response.headers.get("content-length"),declared=header===null?null:Number(header)
      const remaining=MAX_OFFLINE_RECORD_BYTES-offlineRecordSize(snapshot,assets)
      const fits=(size:number)=>size<=MAX_OFFLINE_ASSET_BYTES&&4*Math.ceil(size/3)<=remaining
      if((mime!=="image/png"&&mime!=="image/jpeg")||(declared!==null&&(!Number.isSafeInteger(declared)||declared<1||!fits(declared)))||remaining<4){
        await response.body?.cancel().catch(()=>{})
        throw new Error("Invalid offline image response or device limit exceeded")
      }
      if(!response.body)throw new Error("Image response has no body")
      const reader=response.body.getReader(),chunks:Uint8Array[]=[]
      let size=0
      try{
        while(true){
          const {done,value}=await reader.read()
          if(done)break
          size+=value.length
          if(!fits(size))throw new Error("Offline image download exceeds the device limit")
          chunks.push(value)
        }
      }catch(error){await reader.cancel().catch(()=>{});throw error}
      finally{reader.releaseLock()}
      if(size===0||(declared!==null&&size!==declared))throw new Error("Invalid offline image length")
      const bytes=new Uint8Array(size)
      let offset=0
      for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
      assets.push(await makeOfflineAsset(boardId,assetId,mime,bytes))
      if(offlineRecordSize(snapshot,assets)>MAX_OFFLINE_RECORD_BYTES)throw new Error("Offline snapshot exceeds the device limit")
    }
    assertCurrent()
    const confirmed=await currentJazzIdentity()
    if(!confirmed||!sameOfflineIdentity(scope,scopeOf(confirmed)))throw new Error("Jazz identity changed during offline download")
    if(!sameOfflineIdentity(scope,readOfflineIdentity()))throw new Error("Jazz identity changed during offline download")
    await replica.save(scope,title.title,snapshot,assets,()=>{
      assertCurrent()
      if(!sameOfflineIdentity(scope,readOfflineIdentity()))throw new Error("Jazz identity changed during offline download")
    })
    const record=await replica.read(scope)
    assertCurrent()
    if(!record||!sameOfflineIdentity(scope,readOfflineIdentity()))throw new Error("Jazz identity changed during offline download")
    return record
  } catch(error) {
    if (denied(error)) {
      // Always honor a denial, even if a concurrent download is still pending.
      activeDownloads.delete(key)
      await replica.remove(scope)
    }
    throw error
  } finally {
    if (activeDownloads.get(key) === request) activeDownloads.delete(key)
  }
}

/** Account-scoped native control, with a truthful status after reload and failed refresh. */
export function JazzOfflineDownloadControl({boardId}:{boardId:string}) {
  const {t}=useCopy()
  const [state,setState]=useState<{identity:ReplicaIdentity;boardId:string;saved:boolean;complete:boolean}|null>(null)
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
          setState({identity,boardId,saved:!!row,complete:!!row&&offlineReplicaIsComplete(row)})
      })().catch(()=>{})
    }
    const storage=(event:StorageEvent)=>{if(event.key===offlineIdentityKey||event.key===null)refresh()}
    window.addEventListener("storage",storage)
    window.addEventListener(offlineIdentityEvent,refresh)
    refresh()
    return()=>{active=false;generation.current++;window.removeEventListener("storage",storage);window.removeEventListener(offlineIdentityEvent,refresh)}
  },[boardId])
  const current=state?.boardId===boardId&&sameOfflineIdentity(state.identity,readOfflineIdentity())?state:null
  const saved=current?.saved===true,complete=current?.complete===true
  const download=async()=>{
    if(!current||busy.current)return
    const run=generation.current
    busy.current=true;setPending(true);setError(false)
    try{
      const record=await downloadJazzOfflineBoard(boardId)
      if(run===generation.current&&sameOfflineIdentity(current.identity,readOfflineIdentity())&&
        record.subjectId===current.identity.subjectId&&record.accountId===current.identity.accountId)
        setState({...current,saved:true,complete:offlineReplicaIsComplete(record)})
    }catch(cause){
      if(run===generation.current){
        if(denied(cause))setState({...current,saved:false,complete:false})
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
      createElement(complete?CloudCheckIcon:CloudArrowDownIcon,{className:"size-4",strokeWidth:2})),
    complete?createElement("span",{className:"text-xs text-muted-foreground",role:"status"},t("Available offline")):null,
    error?createElement("span",{className:"text-xs text-destructive",role:"alert"},t("Could not download this board. Try again.")):null)
}
