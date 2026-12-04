import {useNavigate,useRouterState} from "@tanstack/react-router"
import {Button} from "@/components/ui/button"
import {useCopy} from "@/i18n"
import {ThemedWelcome} from "@/features/agent/components/chat/welcome-message"
import type {JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {useJazzTopicScope} from "../api/jazz-topic-context"
import {jazzSubscriptionsKey,useJazzCreateSubscription,useJazzListSubscriptions} from "../api/jazz-subscriptions"
import {SubscriptionCard} from "../components/subscription-card"
import {CreateSubscriptionCardTrigger} from "../components/create-subscription-card-trigger"
import {CreateSubscriptionDialog} from "../components/create-subscription-dialog"

/** Reuse the original topic cards and dialog, with only admitted Jazz operations.
 * An unavailable detail/newsletter operation must never fall back to legacy REST. */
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
  const rows=list.isError?[]:list.data??[]
  const selected=selectedId?rows.find(row=>row.id===selectedId):undefined
  const back=()=>void navigate({to:"/subscriptions"})
  return <div className="w-full h-full overflow-auto">
    <div className="pt-8 pb-4 flex flex-row items-center justify-center gap-4 px-4 sm:px-6 lg:px-8">
      <ThemedWelcome name="Shark" message={t("Newsfeed")} className="w-auto"/>
    </div>
    <div className="mx-auto max-w-5xl p-4">
      <p className="mb-4 text-center text-sm text-muted-foreground">{t("Topics are saved. Newsletter generation and editing are not available in Jazz yet.")}</p>
      {selectedId?<div className="flex flex-col items-center gap-4">
        <Button variant="ghost" onClick={back}>{t("View All Topics")}</Button>
        {!list.isLoading&&!list.isError&&(selected?<SubscriptionCard sub={selected}/>:<p role="status">{t("Topic not found")}</p>)}
        {selected&&issuePage&&<p role="status">{t("Newsletter generation is unavailable")}</p>}
      </div>:<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 place-items-center">
        <CreateSubscriptionDialog createTopic={input=>create.mutateAsync(input)} trigger={
          <CreateSubscriptionCardTrigger><span className="sr-only">{t("Create")}</span></CreateSubscriptionCardTrigger>
        }/>
        {rows.map(sub=><SubscriptionCard key={sub.id} sub={sub} onClick={()=>void navigate({to:"/subscriptions/$id",params:{id:sub.id}})}/>)}
      </div>}
      {list.isLoading&&<div className="text-center mt-6 text-muted-foreground text-sm">{t("Loading…")}</div>}
      {list.isError&&<div className="text-center mt-6 text-destructive text-sm" role="alert">{t("Failed to load subscriptions")} <Button variant="ghost" onClick={()=>void list.refetch()}>{t("Retry")}</Button></div>}
    </div>
  </div>
}
