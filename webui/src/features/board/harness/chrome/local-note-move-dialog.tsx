import { useEffect,useRef,useState } from "react"
import type { CanvasStore } from "@canvas-harness/core"
import { useNavigate } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Dialog,DialogContent,DialogDescription,DialogFooter,DialogTitle } from "@/components/ui/dialog"
import { useCopy } from "@/i18n"
import { LocalBoardUrl } from "@/routes"
import { getBoardPersistenceRef } from "../../persist/local/board-persistence-ref"
import type { LocalNoteMovePlan } from "../../persist/local/local-note-move-plan"
import { useBoardAppStore } from "../store/board-app-store"

export type LocalMoveSelection={boardId:string;sourceId:string;noteId:string}
export function LocalNoteMoveDialog({store,selection,onClose}:{store:CanvasStore;selection:LocalMoveSelection;onClose:()=>void}){
  const {t}=useCopy(),navigate=useNavigate(),queryClient=useQueryClient()
  const [plan,setPlan]=useState<LocalNoteMovePlan|null>(null)
  const [failed,setFailed]=useState(false),[busy,setBusy]=useState(false)
  const working=useRef(false),alive=useRef(false)
  const [writer]=useState(()=>getBoardPersistenceRef())
  const guard=()=>{
    const current=useBoardAppStore.getState(),selected=store.getSelection()
    if(!alive.current||!writer||getBoardPersistenceRef()!==writer||!writer.belongsToBoard(selection.boardId)||
      !current.canEdit||current.boardId!==selection.boardId||current.rootId!==selection.sourceId||
      selected.length!==1||String(selected[0])!==selection.noteId||
      window.location.pathname!=="/local/"+selection.boardId)throw new Error("Local move scope changed")
  }
  // Selection is immutable for this dialog; parent mounts a fresh keyed
  // instance for each invocation. Scope must still match at commit.
  useEffect(()=>{
    alive.current=true
    void (async()=>{
      try{guard();const result=await writer!.previewLocalNoteMove(selection.sourceId,selection.noteId);guard();setPlan(result)}
      catch{if(alive.current)setFailed(true)}
    })()
    return()=>{alive.current=false}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[])
  const confirm=async()=>{
    if(!plan||working.current)return
    working.current=true;setBusy(true);setFailed(false)
    try{
      guard()
      await writer!.commitLocalNoteMove(plan,store.clientId,guard)
      void queryClient.invalidateQueries({queryKey:["localBoardContents",selection.boardId]})
      // The write is durable now. Losing the scope only prevents navigation;
      // it must not report a successfully committed move as failed.
      try{guard()}catch{if(alive.current)onClose();return}
      onClose()
      void navigate({to:LocalBoardUrl,params:{boardId:selection.boardId},search:{root_id:plan.destinationId}})
    }catch{if(alive.current){setPlan(null);setFailed(true)}}
    finally{working.current=false;if(alive.current)setBusy(false)}
  }
  return <Dialog open onOpenChange={open=>{if(!open&&!working.current)onClose()}}>
    <DialogContent showCloseButton={!busy}>
      <DialogTitle>{t("Move to folder")}</DialogTitle>
      <DialogDescription>{t("Move this note to the other folder without changing its contents.")}</DialogDescription>
      {plan?<div className="grid gap-2 break-words">
        <p>{t("Note ID")}: {plan.noteId}</p>
        <p>{t("Title")}: {plan.noteTitle||t("Untitled")}</p>
        <p>{t("Destination folder")}: {plan.destinationTitle||t("Untitled")} <span className="text-xs text-muted-foreground">({plan.destinationId})</span></p>
      </div>:failed?<p role="alert">{t("Local move unavailable or changed. Reopen the note and try again.")}</p>:<p role="status">{t("Loading…")}</p>}
      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={onClose}>{t("Cancel")}</Button>
        <Button disabled={!plan||busy} onClick={()=>void confirm()}>{t("Move note")}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
