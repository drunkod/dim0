import {z} from "zod"
import type {JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
const summarySchema=z.object({
  account_id:z.string().uuid(),billing_enabled:z.boolean(),plan:z.enum(["free","basic","plus"]),
  status:z.enum(["active","trialing","past_due","canceled","incomplete"]),
  cancel_at_period_end:z.boolean(),current_period_start:z.string().nullable(),current_period_end:z.string().nullable(),
  checkout_available:z.boolean(),portal_available:z.boolean(),test_mode:z.literal(true).optional(),
  checkout_request_id:z.string().nullable().optional(),checkout_pending_plan:z.enum(["basic","plus"]).nullable().optional(),
  owned_boards:z.number().int().nonnegative(),owned_board_limit:z.number().int().positive().nullable(),
}).strict()
export type JazzBillingSummary=z.infer<typeof summarySchema>
export async function getJazzBillingSummary(identity:JazzIdentity,signal?:AbortSignal):Promise<JazzBillingSummary>{
  const response=await fetch("/patchboard-private/api/billing/summary",{
    credentials:"same-origin",cache:"no-store",headers:{"X-Expected-Account-Id":identity.accountId},signal,
  })
  if(!response.ok)throw Error("Billing summary unavailable")
  const summary=summarySchema.parse(await response.json())
  if(summary.account_id!==identity.accountId)throw Error("Account changed")
  return summary
}
export const syncedBoardQuotaReached=(summary:JazzBillingSummary|null):boolean=>
  !!summary?.billing_enabled&&summary.owned_board_limit!==null&&summary.owned_boards>=summary.owned_board_limit

export class JazzStripeCheckoutExpired extends Error {constructor(){super("CHECKOUT_EXPIRED");this.name="JazzStripeCheckoutExpired"}}
export async function openJazzStripeTestSession(identity:JazzIdentity,input:{request_id:string;plan?:"basic"|"plus";replace_expired_request_id?:string}):Promise<string>{
  const checkout=!!input.plan
  const response=await fetch("/patchboard-private/api/billing/"+(checkout?"checkout-session":"portal-session"),{
    method:"POST",credentials:"same-origin",cache:"no-store",headers:{"content-type":"application/json","X-Expected-Account-Id":identity.accountId},body:JSON.stringify(input),
  })
  if(!response.ok){
    const body=await response.json().catch(()=>null)
    if(response.status===409&&body?.error==="CHECKOUT_EXPIRED")throw new JazzStripeCheckoutExpired()
    throw Error("Stripe test session unavailable")
  }
  const data=await response.json() as {checkout_url?:string;portal_url?:string}
  const url=new URL((checkout?data.checkout_url:data.portal_url)??"")
  if(url.protocol!=="https:"||url.hostname!==(checkout?"checkout.stripe.com":"billing.stripe.com")||url.port||url.username||url.password)throw Error("Invalid Stripe URL")
  return url.href
}
