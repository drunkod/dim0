import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { toast } from "sonner"
import { useCopy } from "@/i18n"
import { PencilEditIcon } from "@/components/icons"
import { useBoardAppStore } from "@/features/board/harness/store/board-app-store"
import { patchJazzCanvasMarkdown } from "@/features/board/jazz/jazz-canvas-api"
import { announceJazzBoardTitleChanged, getJazzBoardTitle, renameJazzBoardTitle } from "@/features/board/jazz/jazz-board-title"
import { buildNodePath, type CrumbSegment } from "./build-node-path"
import { BoardPathTrail, CrumbIcon } from "./board-breadcrumb"


/** Native breadcrumb uses the same path renderer, backed by authorized Jazz snapshot metadata. */
export function JazzBoardBreadcrumb({className, readOnlyTitle = false}:{className?:string; readOnlyTitle?:boolean}) {
  const { t } = useCopy()
  const navigate = useNavigate()
  const boardId = useBoardAppStore(s=>s.boardId)
  const boardName = useBoardAppStore(s=>s.boardLabel)
  const rootId = useBoardAppStore(s=>s.rootId)
  const surface = useBoardAppStore(s=>s.activeNodeSurface)
  const surfaceLabel = useBoardAppStore(s=>s.activeSurfaceLabel)
  const surfaceRename = useBoardAppStore(s=>s.activeSurfaceRename)
  const items = useBoardAppStore(s=>s.jazzBreadcrumbItems)
  const role = useBoardAppStore(s=>s.boardRole)
  const canEdit = useBoardAppStore(s=>s.canEdit)
  const setBoardLabel = useBoardAppStore(s=>s.setBoardLabel)
  const setDepth = useBoardAppStore(s=>s.setCurrentFolderDepth)
  const leafId = surface?.nodeId ?? rootId
  const path = useMemo(()=>buildNodePath(items,leafId),[items,leafId])
  const folderPath = useMemo(()=>buildNodePath(items,rootId),[items,rootId])
  useEffect(()=>setDepth(rootId ? folderPath.length-1 : -1),[folderPath,rootId,setDepth])
  const leaf = path.at(-1)
  const item = items.find(item=>item.id===leafId)
  const atRoot = !leafId
  const label = atRoot ? boardName || t("Board") : surface && surfaceLabel != null ? surfaceLabel || t("Untitled") : leaf?.label || t("Untitled")
  const editable = !!item && role !== null && role !== "viewer"
  const editHandled=useRef(false)
  const [edit,setEdit] = useState<{id:string;version:number;draft:string;kind:"leaf"|"board";initialTitle:string;error:boolean;requestId?:string;saving?:boolean} | null>(null)
  useEffect(()=>{editHandled.current=false;setEdit(null)},[boardId,leafId,rootId,role,canEdit])
  const rootEditable = !!boardId && !leafId && role !== null && role !== "viewer" && canEdit
  const scopeGeneration = useRef(0)
  const latestTitle=useRef<{boardId:string;version:number}|null>(null)
  const refreshBoardTitle = useCallback(async (id:string, signal:AbortSignal, generation:number) => {
    try {
      const current = await getJazzBoardTitle(id, signal)
      if(signal.aborted || generation!==scopeGeneration.current) return
      const state=useBoardAppStore.getState()
      if(state.boardId===id && state.boardRole && (latestTitle.current?.boardId!==id || latestTitle.current.version<=current.version)){
        latestTitle.current={boardId:id,version:current.version}
        state.setBoardLabel(current.title)
      }
    } catch { /* title polling is best effort; the current label remains visible */ }
  },[])
  useEffect(()=>{
    const generation=++scopeGeneration.current
    if(!boardId || !role) return
    const controller=new AbortController()
    const refresh=()=>void refreshBoardTitle(boardId,controller.signal,generation)
    const onChanged=(event:Event)=>{
      if((event as CustomEvent<{boardId?:string}>).detail?.boardId===boardId) refresh()
    }
    const timer=window.setInterval(()=>{if(document.visibilityState==="visible") refresh()},10_000)
    window.addEventListener("focus",refresh)
    window.addEventListener("sashai:jazz-board-title-changed",onChanged)
    refresh()
    return ()=>{
      controller.abort()
      window.clearInterval(timer)
      window.removeEventListener("focus",refresh)
      window.removeEventListener("sashai:jazz-board-title-changed",onChanged)
      scopeGeneration.current++
    }
  },[boardId,rootId,leafId,role,refreshBoardTitle])
  const go = (folder:string|null) => {
    if(!boardId)return
    useBoardAppStore.getState().closeNodeSurface()
    void navigate({to:"/boards/$id",params:{id:boardId},search:folder?{root_id:folder}:{}})
  }
  const goSegment = (segment:CrumbSegment) => {
    if(segment.kind==="folder")go(segment.id)
    else useBoardAppStore.getState().openNodeSurface(segment.id,segment.kind)
  }
  const commit = () => {
    if(editHandled.current || !edit || !boardId || !editable || edit.id!==leafId)return
    editHandled.current=true
    const value = edit.draft.trim()
    setEdit(null)
    if(!value || value===label)return
    // Open sheet owns its write path; folder/off-scene metadata uses the exact server version.
    if(surface?.nodeId===edit.id && surfaceRename) { surfaceRename(value);return }
    void patchJazzCanvasMarkdown(boardId,edit.id,edit.version,crypto.randomUUID(),{label_markdown:value})
      .catch(()=>toast.error(t("Board location changed. Reopen and retry.")))
  }
  const commitBoardTitle = () => {
    if(editHandled.current || !edit || edit.kind!=="board" || !boardId || edit.id!==boardId || !rootEditable)return
    const scope=useBoardAppStore.getState()
    if(scope.boardId!==boardId||scope.rootId||scope.activeNodeSurface||!scope.canEdit||!scope.boardRole||scope.boardRole==="viewer")return
    const generation=scopeGeneration.current
    const value=edit.draft.trim()
    if(!value || value.length>80){toast.error(t("Invalid board title"));setEdit({...edit,error:true});return}
    editHandled.current=true
    const requestId=edit.requestId??crypto.randomUUID()
    setEdit({...edit,requestId,saving:true})
    void renameJazzBoardTitle(boardId,{title:value,expected_version:edit.version,request_id:requestId,origin:"user"})
      .then(result=>{
        const state=useBoardAppStore.getState()
        if(generation===scopeGeneration.current && state.boardId===boardId && state.boardRole && (latestTitle.current?.boardId!==boardId||latestTitle.current.version<=result.version)){
          latestTitle.current={boardId,version:result.version}
          state.setBoardLabel(result.title)
        }
        announceJazzBoardTitleChanged(boardId)
        if(generation===scopeGeneration.current)setEdit(current=>current?.requestId===requestId?null:current)
      })
      .catch(()=>{
        if(generation!==scopeGeneration.current)return
        toast.error(t("Board title could not be saved. Retry or reopen the title."))
        editHandled.current=false
        setEdit(current=>current?.requestId===requestId?{...current,error:true,saving:false}:current)
      })
  }
  const startBoardEdit = () => {
    if(!rootEditable || !boardId)return
    editHandled.current=false
    const editingBoardId=boardId
    const generation=scopeGeneration.current
    const controller=new AbortController()
    void getJazzBoardTitle(editingBoardId,controller.signal).then(current=>{
      const state=useBoardAppStore.getState()
      if(controller.signal.aborted || generation!==scopeGeneration.current || state.boardId!==editingBoardId || state.rootId!==null || state.boardRole===null || state.boardRole==="viewer" || !state.canEdit)return
      if(latestTitle.current?.boardId===boardId&&latestTitle.current.version>current.version)return
      latestTitle.current={boardId,version:current.version}
      setBoardLabel(current.title)
      setEdit({id:editingBoardId,version:current.version,draft:current.title,initialTitle:current.title,kind:"board",error:false})
    }).catch(()=>toast.error(t("Board location changed. Reopen and retry.")))
  }
  const leafElement = edit?.kind==="board" ? <input autoFocus aria-label={t("Rename board")} value={edit.draft}
    disabled={edit.saving} maxLength={80} onChange={event=>setEdit({...edit,draft:event.target.value,error:false,requestId:undefined})} onBlur={commitBoardTitle}
    onKeyDown={event=>{event.stopPropagation();if(event.key==="Enter"){event.preventDefault();commitBoardTitle()}else if(event.key==="Escape"){event.preventDefault();editHandled.current=true;setEdit(null)}}}
    aria-invalid={edit.error} className="min-w-0 max-w-[240px] border-b border-foreground/30 bg-transparent text-sm outline-none" />
    : edit?.kind==="leaf" ? <input autoFocus aria-label={t("Rename location")} value={edit.draft}
    onChange={event=>setEdit({...edit,draft:event.target.value})} onBlur={commit}
    onKeyDown={event=>{event.stopPropagation();if(event.key==="Enter"){event.preventDefault();commit()}else if(event.key==="Escape"){event.preventDefault();editHandled.current=true;setEdit(null)}}}
    className="min-w-0 max-w-[240px] border-b border-foreground/30 bg-transparent text-sm outline-none" />
    : editable && item ? <button type="button" className="flex items-center min-w-0 gap-1 px-1 text-sm font-medium hover:bg-muted/60 rounded"
      title={label+" — "+t("Rename location")} onClick={()=>{editHandled.current=false;setEdit({id:item.id,version:item.version,draft:label,kind:"leaf",initialTitle:label,error:false})}}>
      {leaf && <CrumbIcon segment={leaf} size={14} />}<span className="truncate">{label}</span><PencilEditIcon className="size-3 shrink-0" />
    </button> : atRoot && rootEditable ? <button type="button" className="flex items-center min-w-0 gap-1 px-1 text-sm font-medium hover:bg-muted/60 rounded"
      title={t("Rename board")} aria-label={t("Rename board")} onClick={startBoardEdit}>
      <span className="truncate">{label}</span><PencilEditIcon className="size-3 shrink-0" />
    </button> : <span className="truncate min-w-0 px-1 text-sm font-medium" title={label}>{label}</span>
  if(!boardId || !role)return null
  if(readOnlyTitle) return <h1 className={className} title={boardName || t("Board")}>{boardName || t("Board")}</h1>
  return <BoardPathTrail className={className} atRoot={atRoot} boardName={boardName}
    ancestors={leaf ? path.slice(0,-1) : folderPath} goRoot={()=>go(null)} onCrumbClick={goSegment}
    showLeaf={true} leafElement={leafElement} />
}
