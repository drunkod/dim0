import {expect,test} from "vitest"
import {jazzNodeLimitForScope,isJazzQuotaType} from "./jazz-node-limit"
import type {JazzBillingScope} from "@/features/user-settings/api/jazz-billing-context"
import type {JazzBillingSummary} from "@/features/user-settings/api/jazz-billing"
const identity={id:"subject",accountId:"11111111-1111-4111-8111-111111111111",name:"Fixture"}
const scope=(plan:"free"|"basic"|"plus",enabled=true):JazzBillingScope=>({status:"ready",identity,summary:{account_id:identity.accountId,billing_enabled:enabled,plan} as JazzBillingSummary})
test("verified applet, sandbox and legacy mini-app limits are shared; unknown state is count-only",()=>{
  expect(["free","basic","plus"].map(plan=>jazzNodeLimitForScope("applet",scope(plan as "free"|"basic"|"plus")))).toEqual([10,20,100])
  expect(["free","basic","plus"].map(plan=>jazzNodeLimitForScope("code-sandbox",scope(plan as "free"|"basic"|"plus")))).toEqual([30,60,300])
  expect(jazzNodeLimitForScope("mini-app",scope("basic"))).toBe(20)
  expect(jazzNodeLimitForScope("applet",scope("plus",false))).toBeNull()
  expect(jazzNodeLimitForScope("applet",scope("free"),true)).toBeNull()
  expect(jazzNodeLimitForScope("applet",{status:"checking",identity:null,summary:null})).toBeNull()
  expect(isJazzQuotaType("folder")).toBe(false)
})
