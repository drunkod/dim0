import {useEffect,useState,type ReactNode} from "react"
import {currentJazzIdentity,type JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {offlineIdentityEvent,offlineIdentityKey} from "@/features/board/jazz/jazz-offline-identity"
import {getJazzBillingSummary} from "./jazz-billing"
import {checkingBilling,JazzBillingContext,type JazzBillingScope} from "./jazz-billing-context"
const same=(a:JazzIdentity|null,b:JazzIdentity|null)=>!!a&&!!b&&a.id===b.id&&a.accountId===b.accountId

/** Only a verified online identity can select an account summary. Never
 * hydrate legacy JWT or local storage into a Jazz entitlement. */
export function JazzBillingScopeProvider({active,pathname,children}:{active:boolean;pathname:string;children:ReactNode}){
  const [scope,setScope]=useState<JazzBillingScope>(checkingBilling)
  useEffect(()=>{
    if(!active)return
    let alive=true,generation=0,controller:AbortController|undefined
    const refresh=async(clear=false)=>{
      const run=++generation
      controller?.abort()
      const request=new AbortController();controller=request
      if(clear)setScope(checkingBilling)
      try{
        const identity=await currentJazzIdentity()
        if(!alive||run!==generation)return
        if(!identity){setScope({status:"signed-out",identity:null,summary:null});return}
        setScope(old=>same(old.identity,identity)?old:{status:"checking",identity,summary:null})
        const summary=await getJazzBillingSummary(identity,request.signal)
        const current=await currentJazzIdentity()
        if(!alive||run!==generation)return
        if(!same(identity,current)){setScope(checkingBilling);return}
        setScope({status:"ready",identity,summary})
      }catch{if(alive&&run===generation)setScope({status:"unavailable",identity:null,summary:null})}
    }
    const invalidate=()=>void refresh(true)
    const storage=(event:StorageEvent)=>{if(event.key===offlineIdentityKey||event.key===null)invalidate()}
    const visible=()=>{if(document.visibilityState==="visible")void refresh()}
    void refresh(true)
    window.addEventListener(offlineIdentityEvent,invalidate)
    window.addEventListener("storage",storage)
    window.addEventListener("focus",visible)
    window.addEventListener("sashai:jazz-board-title-changed",visible)
    document.addEventListener("visibilitychange",visible)
    const timer=window.setInterval(visible,10000)
    return ()=>{
      alive=false;generation++;controller?.abort();window.clearInterval(timer)
      window.removeEventListener(offlineIdentityEvent,invalidate)
      window.removeEventListener("storage",storage)
      window.removeEventListener("focus",visible)
      window.removeEventListener("sashai:jazz-board-title-changed",visible)
      document.removeEventListener("visibilitychange",visible)
      setScope(checkingBilling)
    }
  },[active,pathname])
  return <JazzBillingContext.Provider value={active?scope:checkingBilling}>{children}</JazzBillingContext.Provider>
}
