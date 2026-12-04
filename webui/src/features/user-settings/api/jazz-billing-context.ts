import {createContext,useContext} from "react"
import type {JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import type {JazzBillingSummary} from "./jazz-billing"
export type JazzBillingScope={status:"checking"|"ready"|"signed-out"|"unavailable";identity:JazzIdentity|null;summary:JazzBillingSummary|null}
export const checkingBilling:JazzBillingScope={status:"checking",identity:null,summary:null}
export const JazzBillingContext=createContext<JazzBillingScope>(checkingBilling)
export const useJazzBilling=()=>useContext(JazzBillingContext)
