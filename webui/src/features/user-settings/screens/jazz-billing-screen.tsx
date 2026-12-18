import {Badge} from "@/components/ui/badge"
import {useLayoutEffect,useRef,useState,type RefObject} from "react"
import {currentJazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {JazzStripeCheckoutExpired,openJazzStripeTestSession} from "../api/jazz-billing"
import {Button} from "@/components/ui/button"
import {Card,CardContent,CardDescription,CardHeader,CardTitle} from "@/components/ui/card"
import {TierBadge} from "../components/tier-badge"
import {useJazzBilling,type JazzBillingScope} from "../api/jazz-billing-context"
import {useCopy} from "@/i18n"
import {useNavigate} from "@tanstack/react-router"
const statusLabels={active:"Active",trialing:"Trialing",past_due:"Past due",canceled:"Canceled",incomplete:"Incomplete"} as const

/** Original current-subscription presentation with only qualified Jazz
 * capabilities. Do not display guessed Stripe prices or working purchase
 * controls before the payment lifecycle has been implemented. */
export function JazzBillingScreen(){
  const scope=useJazzBilling()
  // Keep account-keyed retry IDs across transient summary failures, but never
  // carry another identity's busy, error or expired state into this view.
  const pending=useRef(new Map<string,string>())
  return <AccountBillingView key={JSON.stringify([scope.identity?.id,scope.identity?.accountId])} scope={scope} pending={pending}/>
}

function AccountBillingView({scope,pending}:{scope:JazzBillingScope;pending:RefObject<Map<string,string>>}){
  const {t,language}=useCopy(),navigate=useNavigate(),summary=scope.summary
  // The account summary supplies a period boundary, not a confirmed renewal
  // or a future charge. Do not infer either from the displayed calendar date.
  const periodEnd = summary?.current_period_end ? new Date(summary.current_period_end) : null
  const date = periodEnd && Number.isFinite(periodEnd.getTime()) ? periodEnd.toLocaleDateString(language) : null
  const periodLabel = (() => {
    if (!summary?.billing_enabled) return null
    if (summary.cancel_at_period_end) {
      if (summary.status === "canceled") return date ? t("Expired on {{date}}", { date }) : null
      return date ? t("Expires on {{date}}", { date }) : t("Expires at period end")
    }
    if (!date || summary.plan === "free" || !["active", "trialing"].includes(summary.status)) return null
    return t("Billing period end: {{date}}", { date })
  })()
  const [busy,setBusy]=useState(false),[error,setError]=useState(false)
  const inFlight=useRef(false)
  useLayoutEffect(()=>()=>{inFlight.current=false},[])
  const [expired,setExpired]=useState<{accountId:string;requestId:string;plan:"basic"|"plus"}|null>(null)
  const replaceable=expired&&expired.accountId===scope.identity?.accountId&&expired.requestId===summary?.checkout_request_id?expired:null
  const start=async(plan?:"basic"|"plus",replaceExpired=false)=>{
    const identity=scope.identity
    if(inFlight.current||busy||!identity||!summary?.test_mode||!(plan?summary.checkout_available:summary.portal_available))return
    if(replaceExpired&&(!plan||!replaceable||replaceable.plan!==plan))return
    const oldRequest=replaceExpired?replaceable?.requestId:undefined
    const key=identity.accountId+":"+(plan??"portal")+(oldRequest?":replace:"+oldRequest:"")
    const requestId=(oldRequest?null:plan?summary.checkout_request_id:null)||pending.current.get(key)||crypto.randomUUID()
    pending.current.set(key,requestId)
    inFlight.current=true;setBusy(true);setError(false)
    try{
      const current=await currentJazzIdentity()
      if(!inFlight.current)return
      if(current?.id!==identity.id||current.accountId!==identity.accountId)throw Error("Account changed")
      const url=await openJazzStripeTestSession(identity,{request_id:requestId,...(plan?{plan}:{}),...(oldRequest?{replace_expired_request_id:oldRequest}:{})})
      if(!inFlight.current)return
      const after=await currentJazzIdentity()
      if(!inFlight.current)return
      if(after?.id!==identity.id||after.accountId!==identity.accountId)throw Error("Account changed")
      window.location.assign(url)
    }catch(err){
      if(!inFlight.current)return
      if(plan&&err instanceof JazzStripeCheckoutExpired)setExpired({accountId:identity.accountId,requestId,plan})
      setError(true);setBusy(false)
    }finally{inFlight.current=false}
  }
  return <div className="absolute inset-0 overflow-y-auto scrollbar-thin bg-background">
    <div className="mx-auto w-full max-w-4xl px-6 py-20 space-y-6">
      <Button variant="ghost" onClick={()=>void navigate({to:"/settings"})}>{t("Back to settings")}</Button>
      <h1 className="text-4xl leading-none">{t("Billing Plans")}</h1>
      {scope.status==="checking"?<p role="status">{t("Loading…")}</p>:!summary?<div role="alert">
        <p>{t("Billing summary unavailable")}</p><Button variant="outline" onClick={()=>location.reload()}>{t("Retry")}</Button>
      </div>:!summary.billing_enabled?<Card><CardHeader><CardTitle>{t("Billing disabled")}</CardTitle><CardDescription>{t("Self-hosted OSS mode. No paid-tier limits apply.")}</CardDescription></CardHeader></Card>:<>
        <Card><CardHeader><CardTitle className="text-3xl">{t("Current subscription")}</CardTitle><CardDescription>{t("Account plan and usage limits")}</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center gap-2"><span className="text-sm text-muted-foreground font-bold">{t("Current plan")}</span><TierBadge plan={summary.plan} active/></div>
            <div className="flex items-center gap-2"><span className="text-sm text-muted-foreground font-bold">{t("Status")}</span><Badge variant="outline">{t(statusLabels[summary.status])}</Badge></div>
            {periodLabel && <p role="status" className="text-sm">{periodLabel}</p>}
            <p className="text-sm">{t("Owned synced boards")}: {summary.owned_boards}{summary.owned_board_limit===null?" / "+t("Unlimited"):" / "+summary.owned_board_limit}</p>
          </CardContent>
        </Card>
        <div className="grid gap-3 sm:grid-cols-3">
          {(["free","basic","plus"] as const).map(plan=><Card key={plan}><CardHeader><CardTitle className="capitalize">{plan}{summary.plan===plan&&<Badge variant="outline" className="ml-2">{t("Current")}</Badge>}</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground space-y-3"><p>{t(plan==="free"?"5 synced boards":"Unlimited synced boards")}</p>{plan!=="free"&&summary.test_mode&&summary.checkout_available&&(!summary.checkout_pending_plan||summary.checkout_pending_plan===plan)&&<Button disabled={busy} onClick={()=>void start(plan)}>{t("Open test checkout")}</Button>}</CardContent></Card>)}
        </div>
        {summary.test_mode?<div className="space-y-3">
          <p role="status" className="text-sm text-muted-foreground">{t("Stripe test mode only. No live payments.")}</p>
          {summary.portal_available&&<Button disabled={busy} variant="outline" onClick={()=>void start()}>{t("Open test billing portal")}</Button>}
          {replaceable&&summary.checkout_available&&<Button disabled={busy} onClick={()=>void start(replaceable.plan,true)}>{t("Start a new test checkout")}</Button>}
          {error&&<p role="alert">{t("Stripe test session unavailable. Retry the same checkout or use the portal.")}</p>}
        </div>:<p role="status" className="text-sm text-muted-foreground">{t("Checkout and billing portal are not available.")}</p>}
      </>}
    </div>
  </div>
}
