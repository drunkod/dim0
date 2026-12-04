import {useState} from "react"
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

/** Reuse the original topic cards and controls. Newsletter operations remain unavailable. */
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
  const segments=path.split("/").filter(Boolean),selectedId=segments[1],issuePage=segments.length>2
  const list=useJazzListSubscriptions(identity),create=useJazzCreateSubscription(identity)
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
      <p className="mb-4 text-center text-sm text-muted-foreground">{t("Topics are saved. Newsletter generation and editing are not available in Jazz yet.")}</p>
      {selectedId?<div className="flex flex-col items-center gap-4">
        <Button variant="ghost" onClick={back}>{t("View All Topics")}</Button>
        {!list.isLoading&&!list.isError&&(selected?<><SubscriptionCard sub={selected}/>
          {!issuePage&&<div className="flex items-center gap-2">
            <Button variant="ghost" onClick={()=>setAction({row:selected,kind:"edit"})}><PencilEditIcon/>{t("Edit topic")}</Button>
            <Button variant="ghost" className="text-destructive" onClick={()=>setAction({row:selected,kind:"delete"})}><DeleteIcon/>{t("Delete topic")}</Button>
          </div>}
        </>:<p role="status">{t("Topic not found")}</p>)}
        {selected&&issuePage&&<p role="status">{t("Newsletter generation is unavailable")}</p>}
      </div>:<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 place-items-center">
        <CreateSubscriptionDialog createTopic={input=>create.mutateAsync(input)} trigger={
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
