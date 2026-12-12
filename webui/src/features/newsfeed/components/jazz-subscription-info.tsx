import {useEffect,useRef,useState} from "react"
import {Button} from "@/components/ui/button"
import {Input} from "@/components/ui/input"
import {Textarea} from "@/components/ui/textarea"
import {Badge} from "@/components/ui/badge"
import {AddIcon,CancelPlainIcon,CheckIcon,DeleteIcon,PencilEditIcon} from "@/components/icons"
import {useCopy} from "@/i18n"
import type {JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {TopicRequestError,useJazzMutateSubscription,type JazzTopicSubscription,type TopicMutationInput} from "../api/jazz-subscriptions"

type Field="description"|"keywords"|"seedSources"
const labels={description:"Description",keywords:"Keywords",seedSources:"Seed sources"} as const
const values=(row:JazzTopicSubscription,field:Field):string|string[]=>field==="description"
  ?row.properties?.description?.text??row.properties?.rawDescription?.text??""
  :[...(row.properties?.[field]?.texts??[])]
type Draft={field:Field;value:string|string[];version:number}
const maxEntries=300
const entryLimit=(field:Field)=>field==="keywords"?500:2048


/** Add and Save use the same pending entry without altering a retry's draft. */
function withPendingEntry({field,value}:Draft,entry:string){
  if(typeof value==="string")return value
  const item=entry.trim()
  if(!item||value.some(existing=>existing.trim()===item))return value
  if(item.length>entryLimit(field)||value.length>=maxEntries)return null
  return [...value,item]
}


export function JazzSubscriptionInfo({identity,topic}:{identity:JazzIdentity;topic:JazzTopicSubscription}){
  const {t}=useCopy(),mutation=useJazzMutateSubscription(identity)
  const [draft,setDraft]=useState<Draft|null>(null),[entry,setEntry]=useState("")
  const [attempt,setAttempt]=useState<TopicMutationInput|null>(null),[error,setError]=useState<"stale"|"retry"|null>(null)
  const busy=useRef(false),alive=useRef(false)
  useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
  const close=()=>{if(!busy.current){setDraft(null);setAttempt(null);setError(null);setEntry("")}}
  const edit=(field:Field)=>{if(!draft){setDraft({field,value:values(topic,field),version:topic.version});setEntry("")}}
  const pending=draft&&withPendingEntry(draft,entry)
  const save=async()=>{
    if(!draft||pending===null||busy.current||error==="stale")return
    const value=typeof pending==="string"?pending:pending.map(x=>x.trim()).filter(Boolean)
    const patch=typeof value==="string"?{description:value}
      :draft.field==="keywords"?{keywords:value}:{seedSources:value}
    const command:TopicMutationInput=attempt??{kind:"tracker",uid:topic.id,expectedVersion:draft.version,requestId:crypto.randomUUID(),patch}
    setAttempt(command);setError(null);busy.current=true
    try{
      await mutation.mutateAsync(command)
      if(alive.current){setDraft(null);setAttempt(null);setEntry("")}
    }catch(cause){
      if(!alive.current)return
      if(cause instanceof TopicRequestError&&cause.status===409&&cause.code==="STALE_VERSION"){
        setAttempt(null);setError("stale")
      }else setError("retry")
    }finally{busy.current=false}
  }
  const add=()=>{
    if(!draft||!Array.isArray(pending)||pending===draft.value||attempt)return
    setDraft({...draft,value:pending});setEntry("")
  }
  return <div className="w-full mx-auto max-w-3xl flex flex-col gap-2 items-center pt-8" aria-label={t("Topic tracker")}>
    <h3 className="text-center text-lg font-semibold text-muted-foreground">{t("Title")}</h3>
    <div className="px-3 py-2 text-sm rounded-md border border-border bg-background font-medium">{topic.label.markdown}</div>
    {!!topic.properties?.rawDescription?.text&&<p className="text-sm text-muted-foreground">{topic.properties.rawDescription.text}</p>}
    {(["description","keywords","seedSources"] as const).map(field=>{
      const active=draft?.field===field,display=active?draft.value:values(topic,field),saving=mutation.isPending,limit=entryLimit(field)
      const full=Array.isArray(display)&&display.length>=maxEntries
      return <section key={field} aria-label={t(labels[field])} className="w-full max-w-2xl flex flex-col gap-2 items-center">
        <div className="w-px h-12 bg-border"/>
        <h3 className="text-center text-lg font-semibold text-muted-foreground">{t(labels[field])}</h3>
        <div className="space-x-1">
          {!active?<Button variant="ghost" size="icon" title={t("Edit")} aria-label={t("Edit")+" "+t(labels[field])} disabled={!!draft} onClick={()=>edit(field)}
            className="rounded-md !p-1 bg-background text-muted-foreground"><PencilEditIcon className="size-4" strokeWidth={2}/></Button>:<>
            <Button variant="ghost" size="icon" aria-label={t("Cancel")} title={t("Cancel")} disabled={saving} onClick={close} className="rounded-md !p-1 border border-border"><CancelPlainIcon className="size-4" strokeWidth={2}/></Button>
            <Button size="icon" aria-label={t(error==="retry"?"Retry":"Save")} title={t(error==="retry"?"Retry":"Save")} disabled={saving||error==="stale"||pending===null} onClick={()=>void save()}><CheckIcon className="size-4" strokeWidth={2}/></Button>
          </>}
        </div>
        <div className="w-full pt-2">
          {field==="description"?active?<Textarea rows={6} maxLength={12000} aria-label={t(labels[field])} value={display as string}
              disabled={!!attempt} onChange={event=>setDraft({...draft,value:event.target.value})} className="border border-border resize-none bg-card"/>
            :<p className="py-2 px-3 text-sm text-muted-foreground whitespace-pre-wrap min-h-24 rounded-md border border-border bg-background">{display||"—"}</p>
          :<div className="space-y-3">
            <div className={field==="keywords"?"flex flex-wrap gap-2":"space-y-2"}>
              {(display as string[]).length===0&&<span className="text-sm text-muted-foreground">—</span>}
              {(display as string[]).map((value,index)=>field==="keywords"?<Badge key={index} variant="outline" className="px-2 py-1 h-7 rounded-sm bg-background font-mono">
                {value}{active&&<button type="button" aria-label={t("Remove")+" "+value} disabled={!!attempt} onClick={()=>setDraft({...draft,value:(display as string[]).filter((_,i)=>i!==index)})}><DeleteIcon className="size-3" strokeWidth={2}/></button>}
              </Badge>:active?<div key={index} className="flex items-center gap-2">
                <Input aria-label={t("Seed sources")+" "+(index+1)} value={value} maxLength={limit} disabled={!!attempt} onChange={event=>setDraft({...draft,value:(display as string[]).map((item,i)=>i===index?event.target.value:item)})} className="font-mono text-sm bg-card"/>
                <Button variant="ghost" size="icon" aria-label={t("Remove")+" "+(index+1)} disabled={!!attempt} onClick={()=>setDraft({...draft,value:(display as string[]).filter((_,i)=>i!==index)})}><DeleteIcon className="size-4" strokeWidth={2}/></Button>
              </div>:<div key={index} className="text-sm truncate px-3 py-2 border border-border bg-background rounded-md font-mono">{value}</div>)}
            </div>
            {active&&<div className="flex items-center gap-2">
              <Input value={entry} maxLength={limit} aria-label={t(field==="keywords"?"Add keyword":"Add seed source")} placeholder={t(field==="keywords"?"Add keyword and press Enter":"Add a source URL then Enter")} disabled={!!attempt||full}
                onChange={event=>setEntry(event.target.value)} onKeyDown={event=>{if(event.key==="Enter"){event.preventDefault();add()}}}/>
              <Button size="icon" aria-label={t("Add")} disabled={!!attempt||full} onClick={add}><AddIcon className="size-4" strokeWidth={2}/></Button>
            </div>}
          </div>}
        </div>
        {active&&error&&<div role="alert" className="text-sm text-destructive">
          {t(error==="stale"?"Tracker changed. Your draft is preserved.":"Could not confirm the change. Retry the same request or close and check the topic.")}
          {error==="stale"&&topic.version!==draft.version&&<Button variant="ghost" onClick={()=>{setDraft({...draft,version:topic.version});setError(null)}}>{t("Use latest version for this draft")}</Button>}
        </div>}
      </section>
    })}
    {!!topic.properties?.subTopics?.texts?.length&&<div className="text-center"><h3 className="font-medium">{t("Sub-topics")}</h3><p>{topic.properties.subTopics.texts.join(" · ")}</p></div>}
  </div>
}
