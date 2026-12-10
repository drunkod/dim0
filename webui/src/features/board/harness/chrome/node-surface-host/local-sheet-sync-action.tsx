import { useEffect, useRef, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { toast } from "sonner"
import { CloudArrowUpIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { useCopy } from "@/i18n"
import { currentJazzIdentity, type JazzIdentity } from "@/features/board/jazz/jazz-auth-client"
import { canPromoteLocalJazzBoard, promoteLocalJazzBoard } from "@/features/board/jazz/promote-local-jazz-board"
import { useLocalBoards } from "@/features/board/local/use-local-boards"

/** The Sheet backdrop intentionally blocks the sidebar. This action lives
 * inside the panel and uses the same durable promotion and writer fence as
 * the dashboard, never a separate sync implementation. */
export function LocalSheetSyncAction({boardId,noteId}:{boardId:string;noteId:string}) {
  const {t}=useCopy()
  const navigate=useNavigate()
  const local=useLocalBoards()
  const [identity,setIdentity]=useState<JazzIdentity|null>(null)
  const [busy,setBusy]=useState(false)
  const inFlight=useRef(false)
  useEffect(()=>{
    let generation=0
    const refresh=async()=>{
      const check=++generation
      if(!navigator.onLine||!canPromoteLocalJazzBoard()){setIdentity(null);return}
      const verified=await currentJazzIdentity().catch(()=>null)
      if(check===generation)setIdentity(verified)
    }
    void refresh()
    window.addEventListener("online",refresh)
    window.addEventListener("offline",refresh)
    window.addEventListener("focus",refresh)
    return ()=>{
      generation++
      window.removeEventListener("online",refresh)
      window.removeEventListener("offline",refresh)
      window.removeEventListener("focus",refresh)
    }
  },[])
  if(!identity||!local.ready||!local.boards.some(b=>b.id===boardId&&b.kind==="local-only"))return null
  const pending=local.pendingSyncIds.has(boardId)
  const promote=async()=>{
    if(inFlight.current||!canPromoteLocalJazzBoard())return
    const path="/local/"+boardId+"/sheets/"+noteId
    if(location.pathname!==path)return
    const rootId=new URLSearchParams(location.search).get("root_id")
    inFlight.current=true;setBusy(true)
    try{
      const current=await currentJazzIdentity()
      if(!current||current.id!==identity.id||current.accountId!==identity.accountId)
        throw new Error("Account changed during adoption. Sign in to the original account to retry.")
      if(location.pathname!==path)return
      // Unmount the local canvas so its existing cleanup flushes the writer.
      // The promoter must still acquire the final exclusive writer fence.
      await navigate({to:"/boards"})
      if((location.pathname==="/boards/"?"/boards":location.pathname)!=="/boards")return
      const result=await promoteLocalJazzBoard(boardId,current)
      window.dispatchEvent(new Event("sashai:local-board-adopted"))
      try{localStorage.setItem("sashai:local-board-adopted",crypto.randomUUID())}catch{/* same-tab event still refreshes */}
      window.dispatchEvent(new Event("sashai:jazz-board-title-changed"))
      if((location.pathname==="/boards/"?"/boards":location.pathname)==="/boards")
        await navigate({to:"/boards/$id/sheets/$noteId",params:{id:result.boardId,noteId},search:rootId?{root_id:rootId}:{}})
    }catch(cause){toast.error(t(cause instanceof Error?cause.message:"Could not enable sync"))}
    finally{
      window.dispatchEvent(new Event("sashai:local-board-sync-changed"))
      inFlight.current=false;setBusy(false)
    }
  }
  return <Button type="button" variant="ghost" size="sm" disabled={busy}
    aria-label={t(pending?"Resume sync":"Enable sync")}
    title={t(pending?"Resume pending sync":"Enable sync — back up + share this board")}
    onClick={()=>void promote()}>
    <CloudArrowUpIcon className="size-4"/>
    {t(busy?"Syncing…":pending?"Resume sync":"Enable sync")}
  </Button>
}
