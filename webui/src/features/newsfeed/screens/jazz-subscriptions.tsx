import {useLayoutEffect,useRef,useState} from "react"
import {useNavigate,useRouterState} from "@tanstack/react-router"
import {Button} from "@/components/ui/button"
import {useCopy} from "@/i18n"
import {PencilEditIcon,DeleteIcon} from "@/components/icons"
import {ThemedWelcome} from "@/features/agent/components/chat/welcome-message"
import type {JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {useJazzTopicScope} from "../api/jazz-topic-context"
import {jazzSubscriptionsKey,useJazzCreateSubscription,useJazzListSubscriptions,type JazzTopicSubscription,type TopicMutationResult} from "../api/jazz-subscriptions"
import {SubscriptionCard} from "../components/subscription-card"
import {CreateSubscriptionCardTrigger} from "../components/create-subscription-card-trigger"
import {CreateSubscriptionDialog} from "../components/create-subscription-dialog"
import {JazzTopicMutationDialog} from "../components/jazz-topic-mutation-dialog"
import {JazzNewsfeedPanel} from "../components/jazz-newsfeed-panel"
import {getJazzNewsletterCapabilities,initialNewsletterId,useJazzGenerateNewsletter} from "../api/jazz-newsletters"

/** Reuse original topic and newsletter presentation with Jazz as authority. */
export function JazzSubscriptionsScreen(){
  const {t}=useCopy()
  const scope=useJazzTopicScope()
  if(scope.status==="checking")return <div className="p-8 text-center text-sm">{t("Loading…")}</div>
  if(!scope.identity)return <main className="p-8 text-center">
    <p role="alert">{t(scope.status==="signed-out"?"Sign in to sync and share":"Failed to load subscriptions")}</p>
    <Button className="mt-4" onClick={()=>location.reload()}>{t("Retry")}</Button>
  </main>
  return <JazzTopicCollection key={JSON.stringify(jazzSubscriptionsKey(scope.identity))} identity={scope.identity}/>
}

function JazzTopicCollection({identity}:{identity:JazzIdentity}){
  const {t}=useCopy()
  const navigate=useNavigate()
  const path=useRouterState({select:state=>state.location.pathname})
  const segments=path.split("/").filter(Boolean),selectedId=segments[1],issueId=segments[3],issuePage=!!issueId
  const list=useJazzListSubscriptions(identity),create=useJazzCreateSubscription(identity),initial=useJazzGenerateNewsletter(identity)
  // A fresh signal per committed account/route visit, including A → B → A.
  const visit=useRef<AbortController|null>(null)
  useLayoutEffect(()=>{
    const controller=new AbortController()
    visit.current=controller
    return ()=>{controller.abort();visit.current=null}
  },[identity.id,identity.accountId,path])

  const createTopic=async(input:Parameters<typeof create.mutateAsync>[0])=>{
    const signal=visit.current?.signal
    const row=await create.mutateAsync(input)
    // The topic is already committed. The optional newsletter must neither keep
    // the create form open nor start after the user has left this visit.
    if(signal&&!signal.aborted){
      void getJazzNewsletterCapabilities(identity,signal).then(async available=>{
        if(!available||signal.aborted)return
        const uid=await initialNewsletterId(row.id)
        if(!signal.aborted)initial.mutate({subscriptionId:row.id,uid})
      }).catch(()=>{/* Capability or ID unavailable: keep the canonical topic. */})
    }
    return row
  }
  const [action,setAction]=useState<{row:JazzTopicSubscription;kind:"edit"|"delete"}|null>(null)
  const rows=list.isError?[]:list.data??[]
  const selected=selectedId?rows.find(row=>row.id===selectedId):undefined
  const back=()=>void navigate({to:"/subscriptions"})
  const completed=(receipt:TopicMutationResult)=>{
    setAction(null)
    if(receipt.deleted&&selectedId===receipt.subscriptionId)back()
  }
  return <div className="w-full h-full overflow-auto">
    <div className="pt-8 pb-4 flex flex-row items-center justify-center gap-4 px-4 sm:px-6 lg:px-8">
      <ThemedWelcome name="Shark" message={t("Newsfeed")} className="w-auto"/>
    </div>
    <div className="mx-auto max-w-5xl p-4">
      {initial.isPending&&<p role="status" className="mb-4 text-center text-sm">{t("Generating…")}</p>}
      {!selectedId&&initial.data?.issue.status==="failed"&&<p role="alert" className="mb-4 text-center text-sm text-destructive">{t("Newsletter generation failed")}</p>}
      {initial.isError&&initial.variables&&<div role="alert" className="mb-4 text-center text-sm text-destructive">{t("Could not confirm newsletter generation. Retry the same issue.")} <Button variant="ghost" onClick={()=>initial.mutate(initial.variables!)}>{t("Retry same issue")}</Button></div>}
      {selectedId?<div className="flex flex-col items-center gap-4">
        <Button variant="ghost" onClick={back}>{t("View All Topics")}</Button>
        {!list.isLoading&&!list.isError&&(selected?<><SubscriptionCard sub={selected}/>
          {!issuePage&&<div className="flex items-center gap-2">
            <Button variant="ghost" onClick={()=>setAction({row:selected,kind:"edit"})}><PencilEditIcon/>{t("Edit topic")}</Button>
            <Button variant="ghost" className="text-destructive" onClick={()=>setAction({row:selected,kind:"delete"})}><DeleteIcon/>{t("Delete topic")}</Button>
          </div>}
        </>:<p role="status">{t("Topic not found")}</p>)}
        {selected&&<JazzNewsfeedPanel key={selected.id+":"+(issueId??"history")} identity={identity} topic={selected} issueId={issueId}/>}
      </div>:<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 place-items-center">
        <CreateSubscriptionDialog createTopic={createTopic} trigger={
          <CreateSubscriptionCardTrigger><span className="sr-only">{t("Create")}</span></CreateSubscriptionCardTrigger>
        }/>
        {rows.map(sub=><SubscriptionCard key={sub.id} sub={sub} deleteLabel={t("Delete")} onClick={()=>void navigate({to:"/subscriptions/$id",params:{id:sub.id}})} onDelete={()=>setAction({row:sub,kind:"delete"})}/>)}
      </div>}
      {action&&<JazzTopicMutationDialog key={action.kind+":"+action.row.id+":"+action.row.version} identity={identity} row={action.row} kind={action.kind} onCancel={()=>setAction(null)} onComplete={completed}/>}
      {list.isLoading&&<div className="text-center mt-6 text-muted-foreground text-sm">{t("Loading…")}</div>}
      {list.isError&&<div className="text-center mt-6 text-destructive text-sm" role="alert">{t("Failed to load subscriptions")} <Button variant="ghost" onClick={()=>void list.refetch()}>{t("Retry")}</Button></div>}
    </div>
  </div>
}
