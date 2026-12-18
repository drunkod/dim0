import {createContext,useContext} from "react"
import type {JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import type {JazzBillingSummary} from "./jazz-billing"
export type JazzBillingScope={status:"checking"|"ready"|"signed-out"|"unavailable";identity:JazzIdentity|null;summary:JazzBillingSummary|null;refreshRevision?:number}
export const checkingBilling:JazzBillingScope={status:"checking",identity:null,summary:null}
export const JazzBillingContext=createContext<JazzBillingScope>(checkingBilling)
export const useJazzBilling=()=>useContext(JazzBillingContext)


export const jazzBillingRefreshEvent="sashai:jazz-billing-refresh"
let refreshRevision=0
export const jazzBillingRefreshRevision=()=>refreshRevision

/** Invalidate earlier billing reads and return the revision a fresh result must carry. */
export function requestJazzBillingRefresh(){
  const revision=++refreshRevision
  window.dispatchEvent(new Event(jazzBillingRefreshEvent))
  return revision
}
