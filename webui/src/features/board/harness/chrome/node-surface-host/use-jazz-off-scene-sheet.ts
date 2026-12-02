import {useCallback,useEffect,useRef,useState} from "react"
import {useBoardAppStore} from "../../store/board-app-store"
import {currentJazzIdentity,type JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {JazzCanvasApiError} from "@/features/board/jazz/jazz-canvas-api"
import {patchJazzSheetField,readJazzSheet,updateJazzSheetIcon} from "@/features/board/providers/jazz-page-provider"
import type {Note} from "@/features/board/types/note"

type Loaded=Awaited<ReturnType<typeof readJazzSheet>>
type Draft={field:"title"|"body";markdown:string;requestId:string;expectedVersion:number}
type Failure="conflict"|"retry"|null
const validDraft=(draft:Draft)=>["title","body"].includes(draft.field)&&typeof draft.markdown==="string"&&typeof draft.requestId==="string"&&Number.isSafeInteger(draft.expectedVersion)&&draft.expectedVersion>0
const currentText=(loaded:Loaded,field:Draft["field"])=>field==="title"?loaded?.note.label?.markdown??"":loaded?.note.content?.markdown??""

/** Local recoverable, immutable queue; the Jazz record is the only shared authority. */
export function useJazzOffSceneSheet(boardId:string|null,id:string,enabled:boolean){
  const [loaded,setLoaded]=useState<Loaded>(null)
  const [ready,setReady]=useState(false)
  const [failure,setFailure]=useState<Failure>(null)
  const [saving,setSaving]=useState(false)
  const [drafts,setDrafts]=useState<Draft[]>([])
  const record=useRef<Loaded>(null),queue=useRef<Draft[]>([]),busy=useRef(false),blocked=useRef<Failure>(null)
  const scope=useRef<{identity:JazzIdentity;key:string;generation:number}|null>(null)
  const generation=useRef(0)
  const boardRole=useBoardAppStore(s=>s.boardRole)
  const canEdit=useBoardAppStore(s=>s.canEdit&&(s.boardRole==="owner"||s.boardRole==="member"))
  const verify=useCallback(async(write=true)=>{
    const captured=scope.current
    const state=useBoardAppStore.getState()
    if(!captured||generation.current!==captured.generation||state.boardId!==boardId||
      state.activeNodeSurface?.nodeId!==id||!state.boardRole||(write&&(!state.canEdit||state.boardRole==="viewer")))throw new Error("Sheet scope changed")
    const actual=await currentJazzIdentity()
    if(!actual||actual.id!==captured.identity.id||actual.accountId!==captured.identity.accountId||
      scope.current!==captured||generation.current!==captured.generation||useBoardAppStore.getState().boardId!==boardId||
      useBoardAppStore.getState().activeNodeSurface?.nodeId!==id)throw new Error("Sheet scope changed")
    return captured
  },[boardId,id])
  const persist=useCallback(()=>{
    if(!scope.current)throw new Error("Sheet scope unavailable")
    sessionStorage.setItem(scope.current.key,JSON.stringify(queue.current))
    setDrafts([...queue.current])
  },[])
  const pump=useCallback(async()=>{
    if(!boardId||busy.current||blocked.current||!queue.current.length)return
    busy.current=true;setSaving(true)
    const captured=scope.current
    try{
      while(queue.current.length){
        await verify()
        const draft=queue.current[0]
        const result=await patchJazzSheetField(boardId,id,draft.expectedVersion,draft.requestId,draft.field,draft.markdown)
        if(result.record.version!==draft.expectedVersion+1||currentText(result,draft.field)!==draft.markdown)throw new Error("Receipt mismatch")
        if(scope.current!==captured||generation.current!==captured?.generation)return
        record.current=result
        queue.current=queue.current.slice(1)
        persist()
        setLoaded(result)
      }
    }catch(error){
      if(scope.current===captured&&generation.current===captured?.generation){
        blocked.current=error instanceof JazzCanvasApiError&&error.status===409?"conflict":"retry"
        setFailure(blocked.current)
      }
    }finally{busy.current=false;if(scope.current===captured&&generation.current===captured?.generation)setSaving(false)}
  },[boardId,id,persist,verify])
  useEffect(()=>{
    // A cold deep link mounts the panel before the Jazz membership snapshot.
    // Wait for that snapshot rather than permanently treating it as missing.
    if(!boardId||!enabled||!boardRole){setReady(false);setLoaded(null);return}
    const run=++generation.current
    const load=async()=>{
      try{
        const identity=await currentJazzIdentity()
        if(!identity||run!==generation.current)return
        const key="sashai:jazz-sheet-drafts:v1:"+JSON.stringify([identity.id,identity.accountId,boardId,id])
        scope.current={identity,key,generation:run}
        await verify(false)
        const result=await readJazzSheet(boardId,id)
        await verify(false)
        if(run!==generation.current)return
        const pending:Draft[]=JSON.parse(sessionStorage.getItem(key)??"[]")
        if(!Array.isArray(pending)||!pending.every(validDraft))throw new Error("Invalid local drafts")
        record.current=result;queue.current=pending;setLoaded(result);setDrafts(pending);setReady(true)
        if(useBoardAppStore.getState().canEdit)void pump()
      }catch{if(run===generation.current){setLoaded(null);setReady(true)}}
    }
    void load()
    return()=>{generation.current++}
  },[boardId,id,enabled,boardRole,pump,verify])
  const save=useCallback((field:Draft["field"],markdown:string)=>{
    const captured=scope.current
    if(!captured||!record.current||blocked.current)return
    const state=useBoardAppStore.getState()
    if(state.boardId!==boardId||!state.canEdit||state.boardRole==="viewer")return
    const existing=queue.current.filter(draft=>draft.field===field).at(-1)?.markdown??currentText(record.current,field)
    if(markdown===existing)return
    const expectedVersion=queue.current.at(-1)?.expectedVersion
    queue.current=[...queue.current,{field,markdown,expectedVersion:expectedVersion===undefined?record.current.record.version:expectedVersion+1,requestId:crypto.randomUUID()}]
    try{persist()}catch{setDrafts([...queue.current]);blocked.current="retry";setFailure("retry");return}
    if(generation.current===captured.generation)void pump()
  },[boardId,persist,pump])
  const retry=useCallback(async()=>{
    if(blocked.current==="conflict")return
    await verify()
    persist()
    blocked.current=null;setFailure(null);await pump()
  },[persist,pump,verify])
  const saveIcon=useCallback(async(icon:Note["properties"]["iconData"])=>{
    if(busy.current||queue.current.length||blocked.current||!record.current||!boardId)return
    busy.current=true;setSaving(true)
    try{
      await verify()
      const result=await updateJazzSheetIcon(boardId,record.current.record,icon)
      await verify()
      record.current=result;setLoaded(result)
    }catch{blocked.current="retry";setFailure("retry")}
    finally{busy.current=false;setSaving(false);if(!blocked.current)void pump()}
  },[boardId,pump,verify])
  const text=(field:Draft["field"])=>drafts.filter(draft=>draft.field===field).at(-1)?.markdown??currentText(loaded,field)
  return {loaded,ready,canEdit,saving,failure,title:text("title"),body:text("body"),draftText:JSON.stringify(drafts),save,saveIcon,retry}
}
