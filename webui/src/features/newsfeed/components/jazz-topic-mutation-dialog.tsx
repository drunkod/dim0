import {useEffect,useRef,useState} from "react"
import {Button} from "@/components/ui/button"
import {Input} from "@/components/ui/input"
import {Textarea} from "@/components/ui/textarea"
import {Dialog,DialogContent,DialogDescription,DialogFooter,DialogHeader,DialogTitle} from "@/components/ui/dialog"
import {CancelPlainIcon,CheckIcon,DeleteIcon} from "@/components/icons"
import {generateUuid} from "@/lib/common"
import {useCopy} from "@/i18n"
import type {JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {TopicRequestError,useJazzMutateSubscription,type JazzTopicSubscription,type TopicMutationInput,type TopicMutationResult} from "../api/jazz-subscriptions"

export function JazzTopicMutationDialog({identity,row,kind,onCancel,onComplete}:{
  identity:JazzIdentity;row:JazzTopicSubscription;kind:"edit"|"delete";onCancel:()=>void;onComplete:(receipt:TopicMutationResult)=>void
}){
  const {t}=useCopy()
  const mutation=useJazzMutateSubscription(identity)
  // Freeze both fields and version when the user opens the action. Refetches
  // must not silently rebase a stale draft onto a newer topic.
  const [topic,setTopic]=useState(row.label.markdown)
  const [description,setDescription]=useState(row.properties?.rawDescription?.text??"")
  const [attempt,setAttempt]=useState<TopicMutationInput|null>(null)
  const [error,setError]=useState<"stale"|"retry"|null>(null)
  const busyRef=useRef(false),mounted=useRef(false)
  const frozen=useRef({uid:row.id,expectedVersion:row.version})
  const [busy,setBusy]=useState(false)
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
  const close=()=>{if(!busyRef.current)onCancel()}
  async function submit(){
    if(busyRef.current||error==="stale"||(kind==="edit"&&!topic.trim()))return
    const base={...frozen.current,requestId:generateUuid()}
    const command:TopicMutationInput=attempt??(kind==="edit"?{...base,kind,topic:topic.trim(),rawDescription:description}:{...base,kind})
    setAttempt(command);setError(null);busyRef.current=true;setBusy(true)
    try{
      const receipt=await mutation.mutateAsync(command)
      if(mounted.current)onComplete(receipt)
    }catch(cause){
      if(mounted.current)setError(cause instanceof TopicRequestError&&[400,401,403,404,409].includes(cause.status)?"stale":"retry")
    }finally{
      busyRef.current=false
      if(mounted.current)setBusy(false)
    }
  }
  const deleting=kind==="delete"
  return <Dialog open onOpenChange={open=>{if(!open)close()}}>
    <DialogContent showCloseButton={!busy}>
      <DialogHeader>
        <DialogTitle>{t(deleting?"Delete topic?":"Edit topic")}</DialogTitle>
        <DialogDescription>{t(deleting?"This removes the topic from your subscriptions.":"Update the title and description of this topic.")}</DialogDescription>
      </DialogHeader>
      {deleting?<p className="font-medium break-words">{row.label.markdown}</p>:<div className="space-y-4">
        <label className="block space-y-1">
          <span className="text-sm font-medium">{t("Topic")}</span>
          <Input aria-label={t("Topic")} value={topic} maxLength={2000} disabled={!!attempt} onChange={event=>setTopic(event.target.value)} className="focus-visible:ring-2 focus-visible:ring-secondary-foreground/50 font-medium bg-card"/>
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">{t("Description (optional)")}</span>
          <Textarea aria-label={t("Description (optional)")} rows={6} value={description} maxLength={4000} disabled={!!attempt} onChange={event=>setDescription(event.target.value)} className="border border-border resize-none focus-visible:ring-2 focus-visible:ring-secondary-foreground/50 bg-card"/>
        </label>
      </div>}
      {error&&<p role="alert" className="text-sm text-destructive">{t(error==="stale"?"Topic changed or is unavailable. Close and reopen it to use the latest version.":"Could not confirm the change. Retry the same request or close and check the topic.")}</p>}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={close} disabled={busy}><CancelPlainIcon/>{t("Cancel")}</Button>
        <Button type="button" variant={deleting?"destructive":"default"} onClick={()=>void submit()} disabled={busy||error==="stale"||(!deleting&&!topic.trim())}>
          {deleting?<DeleteIcon/>:<CheckIcon/>}{t(deleting?"Delete":"Save")}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
