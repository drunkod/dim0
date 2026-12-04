import {z} from "zod"
import type {JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
const summarySchema=z.object({
  account_id:z.string().uuid(),billing_enabled:z.boolean(),plan:z.enum(["free","basic","plus"]),
  status:z.enum(["active","trialing","past_due","canceled","incomplete"]),
  cancel_at_period_end:z.boolean(),current_period_start:z.string().nullable(),current_period_end:z.string().nullable(),
  checkout_available:z.literal(false),portal_available:z.literal(false),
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
