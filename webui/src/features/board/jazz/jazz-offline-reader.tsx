import { useEffect, useRef, useState } from "react"
import { Link, useParams, useSearch } from "@tanstack/react-router"
import { exportViewport } from "@canvas-harness/core"
import { useCopy } from "@/i18n"
import { Button } from "@/components/ui/button"
import { createBoardStore } from "../harness/store/create-board-store"
import { boardNodeTypes } from "../harness/node-types"
import { applyGraphToStore } from "../harness/persist/snapshot-load"
import { useBoardTheme } from "../harness/theme/use-board-theme"
import type { Graph } from "../types/board"
import type { JazzBoardReplicaRecord } from "../persist/local/idb"
import { offlineAccessDeps, listOfflineBoards, openOfflineBoard, offlineLayer, offlineNodeBody, offlineNodeKind, offlineNodeTitle } from "./jazz-offline-access"
import { offlineIdentityEvent, offlineIdentityKey, readOfflineIdentity, sameOfflineIdentity } from "./jazz-offline-identity"
import type { ReplicaIdentity } from "./jazz-offline-replica"

type ReaderState = {
  boardId: string | null
  identity: ReplicaIdentity | null
  online: boolean
  rows: JazzBoardReplicaRecord[]
  error: boolean
}
function useDownloadedBoards(boardId: string | null) {
  const [state,setState]=useState<ReaderState|null>(null)
  const generation=useRef(0)
  useEffect(()=>{
    let active=true
    const refresh=()=>{
      const run=++generation.current
      setState(null)
      void (async()=>{
        const deps=await offlineAccessDeps()
        const rows=boardId ? [await openOfflineBoard(boardId,deps)].filter((row):row is JazzBoardReplicaRecord=>!!row) : await listOfflineBoards(deps)
        if(active&&run===generation.current)setState({boardId,identity:readOfflineIdentity(),online:navigator.onLine,rows,error:false})
      })().catch(()=>{
        if(active&&run===generation.current)setState({boardId,identity:readOfflineIdentity(),online:navigator.onLine,rows:[],error:true})
      })
    }
    const storage=(event:StorageEvent)=>{if(event.key===offlineIdentityKey||event.key===null)refresh()}
    window.addEventListener("storage",storage)
    window.addEventListener(offlineIdentityEvent,refresh)
    window.addEventListener("online",refresh)
    window.addEventListener("offline",refresh)
    window.addEventListener("focus",refresh)
    refresh()
    return ()=>{
      active=false;generation.current++
      window.removeEventListener("storage",storage)
      window.removeEventListener(offlineIdentityEvent,refresh)
      window.removeEventListener("online",refresh)
      window.removeEventListener("offline",refresh)
      window.removeEventListener("focus",refresh)
    }
  },[boardId])
  if(!state||state.boardId!==boardId||state.online!==navigator.onLine) return null
  const binding=readOfflineIdentity()
  if(state.identity&&!sameOfflineIdentity(state.identity,binding))return null
  return state
}

/** Use the original shape/edge conversion and renderer in an isolated,
 * disposable store. Do not mount live custom-node code or any editing hooks. */
function OfflineCanvasPreview({graph}:{graph:Graph}) {
  const {t}=useCopy()
  const theme=useBoardTheme()
  const [url,setUrl]=useState<string|null>(null)
  useEffect(()=>{
    let active=true,created:string|undefined
    const render=async()=>{
      const store=createBoardStore({nodeTypes:[...boardNodeTypes]})
      applyGraphToStore(store,graph,{mode:"replace"})
      const nodes=store.getAllNodes().filter(n=>Number.isFinite(n.x)&&Number.isFinite(n.y)&&Number.isFinite(n.w)&&Number.isFinite(n.h))
      if(!nodes.length)return
      const x=Math.min(...nodes.map(n=>n.x))-40,y=Math.min(...nodes.map(n=>n.y))-40
      const w=Math.max(1,Math.max(...nodes.map(n=>n.x+n.w))-x+40),h=Math.max(1,Math.max(...nodes.map(n=>n.y+n.h))-y+40)
      const scale=Math.min(1,1400/Math.max(w,h))
      if(!Number.isFinite(scale)||scale<=0)return
      const blob=await exportViewport(store,{x,y,w,h},{scale,theme:theme.resolver,backgroundColor:theme.background.color})
      if(active){created=URL.createObjectURL(blob);setUrl(created)}
    }
    void render().catch(()=>{if(active)setUrl(null)})
    return ()=>{active=false;if(created)URL.revokeObjectURL(created)}
  },[graph,theme])
  return url?<img className="max-h-[55vh] w-full object-contain rounded-md border" src={url} alt={t("Downloaded canvas preview")} />:null
}

function OfflineLayerView({record,rootId}:{record:JazzBoardReplicaRecord;rootId:string|null}) {
  const {t}=useCopy()
  const [opened,setOpened]=useState<string|null>(null)
  const layer=offlineLayer(record,rootId)
  if(!layer)return <p role="alert">{t("This folder is not in the downloaded copy.")}</p>
  return <>
    <nav aria-label={t("Board layers")} className="flex flex-wrap gap-3 text-sm">
      <Link to="/offline/$id" params={{id:record.boardId}} search={{root_id:undefined}} className="underline">{t("Board root")}</Link>
      {rootId&&<Link to="/offline/$id" params={{id:record.boardId}} search={{root_id:layer.parentId??undefined}} className="underline">{t("Parent folder")}</Link>}
    </nav>
    <h2 className="text-xl font-medium">{layer.title}</h2>
    <OfflineCanvasPreview graph={layer.graph}/>
    <div aria-label={t("Downloaded board contents")} className="grid gap-3 sm:grid-cols-2">
      {layer.nodes.map(node=>{
        const id=String(node.id),title=offlineNodeTitle(node),body=offlineNodeBody(node)
        return <article key={id} data-entity-id={id} className="rounded-lg border bg-card p-3 break-words">
          {offlineNodeKind(node)==="folder"?
            <Link to="/offline/$id" params={{id:record.boardId}} search={{root_id:id}} className="font-medium underline" aria-label={t("Open folder")+" "+title}>{title}</Link>:
            <>
              <Button variant="link" className="h-auto p-0 text-left whitespace-normal" aria-label={t("Open note")+" "+title}
                aria-expanded={opened===id} onClick={()=>setOpened(opened===id?null:id)}>{title}</Button>
              {opened===id&&<div className="mt-2 whitespace-pre-wrap text-sm" role="region" aria-label={title}>
                <p>{body}</p><p className="mt-2 break-all text-xs text-muted-foreground">{t("Note ID")}: {id}</p>
              </div>}
            </>}
        </article>
      })}
    </div>
    {!layer.nodes.length&&<p className="text-sm text-muted-foreground">{t("This layer is empty.")}</p>}
  </>
}

export function JazzOfflineReader() {
  const {t}=useCopy()
  const {id}=useParams({strict:false}) as {id?:string}
  const {root_id:rootId}=useSearch({strict:false}) as {root_id?:string}
  const state=useDownloadedBoards(id??null)
  const record=state?.rows[0]
  return <main className="absolute inset-0 overflow-y-auto">
    <div className="mx-auto flex max-w-5xl flex-col gap-4 px-5 py-8">
      <nav className="flex flex-wrap gap-4 text-sm">
        <Link to="/offline" className="underline">{t("Downloaded boards")}</Link>
        <Link to="/boards" className="underline">{t("Online boards")}</Link>
      </nav>
      <h1 className="text-2xl font-semibold">{id&&record?record.title:t("Downloaded boards")}</h1>
      <p role="status" className="text-sm text-muted-foreground">{t("Offline copy — read only")}. {t("This is a saved snapshot, not a live board.")}</p>
      {!state?<p role="status">{t("Loading…")}</p>:state.error?<p role="alert">{t("Could not verify access to downloaded boards.")}</p>:
        id?record?<><p className="text-sm text-muted-foreground">{t("Last downloaded")}: {new Date(record.downloadedAt).toLocaleString()}</p>
          <OfflineLayerView key={JSON.stringify([record.id,rootId??null,record.downloadedAt])} record={record} rootId={rootId??null}/></>:
          <p role="alert">{t("This board is not available offline.")}</p>:
          <div className="flex flex-col gap-2">
            {state.rows.map(row=><Link key={row.id} to="/offline/$id" params={{id:row.boardId}} search={{root_id:undefined}}
              className="rounded-md border p-3 font-medium">{row.title}</Link>)}
            {!state.rows.length&&<p>{t("No downloaded boards for this account.")}</p>}
          </div>}
    </div>
  </main>
}
