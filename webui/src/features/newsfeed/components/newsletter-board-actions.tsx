import {useEffect,useRef,useState} from "react"
import {Button} from "@/components/ui/button"
import {Dialog,DialogContent,DialogDescription,DialogFooter,DialogHeader,DialogTitle} from "@/components/ui/dialog"
import {NotebookIcon,TreeMapIcon} from "@/components/icons"
import {useCopy} from "@/i18n"
import type {JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import type {JazzNewsletter} from "../api/jazz-newsletters"
import {newsletterDestinations,type NewsletterExportContext} from "../api/jazz-newsletter-export-scope"
import {newsletterNoteLimit,saveNewsletterNote} from "../api/jazz-newsletter-note"
import {mapifyNewsletter,newsletterMapifyAvailable,newsletterMapifyUnavailableMessage} from "../api/jazz-newsletter-mapify"
import {useJazzManagedModels} from "@/features/agent/jazz/jazz-managed-model-settings"

type Kind="Notify"|"Mapify"
export function NewsletterBoardActions({identity,issue,disabled=false}:{identity:JazzIdentity;issue:JazzNewsletter;disabled?:boolean}){
  const {t}=useCopy()
  const [kind,setKind]=useState<Kind|null>(null),[notice,setNotice]=useState("")
  return <>
    <Button size="sm" variant="ghost" disabled={disabled} onClick={()=>{setNotice("");setKind("Notify")}}><NotebookIcon className="size-4"/>{t("Save as note")}</Button>
    <Button size="sm" variant="ghost" disabled={disabled} onClick={()=>{setNotice("");setKind("Mapify")}}><TreeMapIcon className="size-4"/>{t("Mapify")}</Button>
    {notice&&<p role="status" className="text-sm">{t(notice)}</p>}
    {kind&&<DestinationDialog identity={identity} issue={issue} kind={kind} onClose={()=>setKind(null)} onDone={()=>{setKind(null);setNotice(kind==="Notify"?"Newsletter note saved":"Newsletter map created")}}/>}
  </>
}
function DestinationDialog({identity,issue,kind,onClose,onDone}:{identity:JazzIdentity;issue:JazzNewsletter;kind:Kind;onClose:()=>void;onDone:()=>void}){
  const {t}=useCopy()
  const [boards,setBoards]=useState<Awaited<ReturnType<typeof newsletterDestinations>>>([])
  const [loading,setLoading]=useState(true),[board,setBoard]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false)
  const alive=useRef(false),working=useRef(false)
  useEffect(()=>{
    alive.current=true
    void newsletterDestinations(identity,()=>alive.current).then(rows=>{if(alive.current)setBoards(rows)}).catch(()=>{if(alive.current)setError("Failed to load writable boards")}).finally(()=>{if(alive.current)setLoading(false)})
    return()=>{alive.current=false}
  },[identity])
  const context:NewsletterExportContext={identity,issue,boardId:board,active:()=>alive.current}
  const managedCaps=useJazzManagedModels(kind==="Mapify"?{subjectId:identity.id,accountId:identity.accountId}:null)
  const unavailable=kind==="Mapify"&&!!board&&!newsletterMapifyAvailable(context,managedCaps)
  const tooLarge=kind==="Notify"&&(issue.content?.markdown?.length??0)>newsletterNoteLimit
  const close=()=>{if(!working.current)onClose()}
  const submit=async()=>{
    if(working.current||!board||loading||unavailable||tooLarge)return
    working.current=true;setBusy(true);setError("")
    try{
      if(kind==="Notify")await saveNewsletterNote(context)
      else await mapifyNewsletter(context)
      if(alive.current)onDone()
    }catch{if(alive.current)setError(kind==="Notify"?"Could not confirm newsletter note. Retry to check the original note.":"Could not create or confirm newsletter map. Retry the same action.")}
    finally{working.current=false;if(alive.current)setBusy(false)}
  }
  return <Dialog open onOpenChange={open=>{if(!open)close()}}>
    <DialogContent showCloseButton={!busy}>
      <DialogHeader>
        <DialogTitle>{t(kind==="Notify"?"Save as note":"Mapify")}</DialogTitle>
        <DialogDescription>{t("Choose a writable board for this newsletter.")}</DialogDescription>
      </DialogHeader>
      {loading?<p role="status">{t("Loading…")}</p>:<>
        <label className="grid gap-1">{t("Destination board")}
          <select aria-label={t("Destination board")} disabled={busy} value={board} onChange={event=>{setBoard(event.target.value);setError("")}} className="rounded-md border bg-background p-2">
            <option value="">{t("Choose a board")}</option>
            {boards.map(row=><option key={row.board_id} value={row.board_id}>{row.title}</option>)}
          </select>
        </label>
        {!boards.length&&<p role="status">{t("No writable boards available")}</p>}
      </>}
      {unavailable&&<p role="status" className="text-sm text-muted-foreground">{t(newsletterMapifyUnavailableMessage(context))}</p>}
      {tooLarge&&<p role="alert" className="text-sm text-destructive">{t("Newsletter exceeds the supported note size")}</p>}
      {error&&<p role="alert" className="text-sm text-destructive">{t(error)}</p>}
      <DialogFooter>
        <Button variant="ghost" disabled={busy} onClick={close}>{t("Cancel")}</Button>
        <Button disabled={busy||loading||!board||unavailable||tooLarge} onClick={()=>void submit()}>{t(busy?"Working…":kind==="Notify"?"Save as note":"Mapify")}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
