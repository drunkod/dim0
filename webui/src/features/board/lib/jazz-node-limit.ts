import type {JazzBillingScope} from "@/features/user-settings/api/jazz-billing-context"
import {jazzNodeLimit,jazzQuotaNodeTypes,type JazzQuotaNodeType} from "../../../../../integrations/patchboard/packages/jazz-schema/document-plan-limit"

export const isJazzQuotaType=(type:string):type is JazzQuotaNodeType=>jazzQuotaNodeTypes.some(item=>item===type)

/** Only the current verified account's effective entitlement is usable.
 * Unknown/OSS/local never falls back to a legacy paid tier. */
export function jazzNodeLimitForScope(type:JazzQuotaNodeType,billing:JazzBillingScope,local=false):number|null{
  if(local||billing.status!=="ready"||!billing.identity||billing.summary?.account_id!==billing.identity.accountId)return null
  return jazzNodeLimit(type,billing.summary.plan,billing.summary.billing_enabled)
}
