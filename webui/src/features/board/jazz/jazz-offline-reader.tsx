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
import { offlineAssetDataUrl, offlineAssetIdFromUrl, offlineImageUrls, type ReplicaScope, type ReplicaIdentity } from "./jazz-offline-replica"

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
function OfflineCanvasPreview({graph,record,scope}:{graph:Graph;record:JazzBoardReplicaRecord;scope:ReplicaScope}) {
  const {t}=useCopy()
  const theme=useBoardTheme()
  const [url,setUrl]=useState<string|null>(null)
  useEffect(()=>{
    let active=true,created:string|undefined
    setUrl(null)
    const render=async()=>{
      const localGraph=structuredClone(graph)
      const cache=new Map<string,HTMLImageElement>()
      for(const node of localGraph.nodes??[]) {
        const properties=node.properties as {imageUrl?:{image?:{url?:unknown}}}|undefined
        const source=properties?.imageUrl?.image?.url
        if(typeof source!=="string")continue
        const assetId=offlineAssetIdFromUrl(scope.boardId,source)
        const dataUrl=assetId&&offlineAssetDataUrl(record,scope,assetId)
        if(properties?.imageUrl?.image)properties.imageUrl.image.url=dataUrl??""
        if(dataUrl&&!cache.has(dataUrl)){
          const image=new Image();image.src=dataUrl
          try{await image.decode();if(active)cache.set(dataUrl,image)}catch{/* Invalid bitmap: no network fallback. */}
        }
      }
      if(!active)return
      const store=createBoardStore({nodeTypes:[...boardNodeTypes]})
      applyGraphToStore(store,localGraph,{mode:"replace"})
      const nodes=store.getAllNodes().filter(n=>Number.isFinite(n.x)&&Number.isFinite(n.y)&&Number.isFinite(n.w)&&Number.isFinite(n.h))
      if(!nodes.length)return
      const x=Math.min(...nodes.map(n=>n.x))-40,y=Math.min(...nodes.map(n=>n.y))-40
      const w=Math.max(1,Math.max(...nodes.map(n=>n.x+n.w))-x+40),h=Math.max(1,Math.max(...nodes.map(n=>n.y+n.h))-y+40)
      const scale=Math.min(1,1400/Math.max(w,h))
      if(!Number.isFinite(scale)||scale<=0)return
      const blob=await exportViewport(store,{x,y,w,h},{scale,assetCache:{getImage:(src)=>cache.get(src)??null,getIcon:()=>null,dispose:()=>cache.clear()},theme:theme.resolver,backgroundColor:theme.background.color})
      if(active&&sameOfflineIdentity(scope,readOfflineIdentity())){created=URL.createObjectURL(blob);setUrl(created)}
    }
    void render().catch(()=>{if(active)setUrl(null)})
    return ()=>{active=false;if(created)URL.revokeObjectURL(created)}
  },[graph,record,scope,theme])
  return url?<img className="max-h-[55vh] w-full object-contain rounded-md border" src={url} alt={t("Downloaded canvas preview")} />:null
}

function OfflineCachedImage({src,title}:{src:string;title:string}) {
  const {t}=useCopy()
  const [failed,setFailed]=useState(false)
  return failed?<p>{t("Image not available offline")}</p>:
    <img alt={title} src={src} data-testid="offline-cached-image" className="mb-2 max-h-64 max-w-full object-contain" onError={()=>setFailed(true)}/>
}

function OfflineImages({node,record,scope,title}:{node:Record<string,unknown>;record:JazzBoardReplicaRecord;scope:ReplicaScope;title:string}) {
  const {t}=useCopy()
  if(!sameOfflineIdentity(scope,readOfflineIdentity()))return null
  const sources=offlineImageUrls(node)
  const ids=[...new Set(sources.map(source=>offlineAssetIdFromUrl(scope.boardId,source)).filter((id):id is string=>!!id))]
  const images=ids.flatMap(id=>{const src=offlineAssetDataUrl(record,scope,id);return src?[{id,src}]:[]})
  return <>
    {images.map(({id,src})=><OfflineCachedImage key={id} src={src} title={title}/>)}
    {(images.length<ids.length||(offlineNodeKind(node)==="image"&&images.length===0))&&<p>{t("Image not available offline")}</p>}
  </>
}

function OfflineLayerView({record,scope,rootId}:{record:JazzBoardReplicaRecord;scope:ReplicaScope;rootId:string|null}) {
  const {t}=useCopy()
  const [opened,setOpened]=useState<string|null>(null)
  const layer=offlineLayer(record,rootId)
  if(!sameOfflineIdentity(scope,readOfflineIdentity()))return null
  if(!layer)return <p role="alert">{t("This folder is not in the downloaded copy.")}</p>
  return <>
    <nav aria-label={t("Board layers")} className="flex flex-wrap gap-3 text-sm">
      <Link to="/offline/$id" params={{id:record.boardId}} search={{root_id:undefined}} className="underline">{t("Board root")}</Link>
      {rootId&&<Link to="/offline/$id" params={{id:record.boardId}} search={{root_id:layer.parentId??undefined}} className="underline">{t("Parent folder")}</Link>}
    </nav>
    <h2 className="text-xl font-medium">{layer.title}</h2>
    <OfflineCanvasPreview graph={layer.graph} record={record} scope={scope}/>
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
                <OfflineImages node={node} record={record} scope={scope} title={title}/>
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
  const visibleRecord=record&&state?.identity&&sameOfflineIdentity(record,state.identity)&&sameOfflineIdentity(state.identity,readOfflineIdentity())?record:undefined
  return <main className="absolute inset-0 overflow-y-auto">
    <div className="mx-auto flex max-w-5xl flex-col gap-4 px-5 py-8">
      <nav className="flex flex-wrap gap-4 text-sm">
        <Link to="/offline" className="underline">{t("Downloaded boards")}</Link>
        <Link to="/boards" className="underline">{t("Online boards")}</Link>
      </nav>
      <h1 className="text-2xl font-semibold">{id&&visibleRecord?visibleRecord.title:t("Downloaded boards")}</h1>
      <p role="status" className="text-sm text-muted-foreground">{t("Offline copy — read only")}. {t("This is a saved snapshot, not a live board.")}</p>
      {!state?<p role="status">{t("Loading…")}</p>:state.error?<p role="alert">{t("Could not verify access to downloaded boards.")}</p>:
        id?visibleRecord?<><p className="text-sm text-muted-foreground">{t("Last downloaded")}: {new Date(visibleRecord.downloadedAt).toLocaleString()}</p>
          <OfflineLayerView key={JSON.stringify([visibleRecord.id,rootId??null,visibleRecord.downloadedAt])} record={visibleRecord} scope={{subjectId:visibleRecord.subjectId,accountId:visibleRecord.accountId,boardId:visibleRecord.boardId}} rootId={rootId??null}/></>:
          <p role="alert">{t("This board is not available offline.")}</p>:
          <div className="flex flex-col gap-2">
            {state.rows.map(row=><Link key={row.id} to="/offline/$id" params={{id:row.boardId}} search={{root_id:undefined}}
              className="rounded-md border p-3 font-medium">{row.title}</Link>)}
            {!state.rows.length&&<p>{t("No downloaded boards for this account.")}</p>}
          </div>}
    </div>
  </main>
}
