import { useEffect, useState } from "react"
import { ConnectionIndicator } from "./connection-indicator"
import type { ConnectionStatus } from "./connection-detector"
import { readOfflineIdentity } from "@/features/board/jazz/jazz-offline-identity"
import { canProbeJazzAccount } from "@/config/jazz-account-origin"

/** Same-origin Jazz session availability, not the legacy /utils/ping service.
 * Signed-out or forbidden responses demonstrate reachability, not an outage. */
async function probeJazzSession(signal: AbortSignal): Promise<boolean> {
  const response=await fetch("/patchboard-private/api/me",{credentials:"include",cache:"no-store",signal})
  if(response.status===401||response.status===403)return false
  if(!response.ok)throw Error("Jazz session unavailable")
  const data=await response.json() as {signedIn?:unknown;id?:unknown;name?:unknown;accountId?:unknown}
  if(data.signedIn===false)return false
  if(data.signedIn!==true||typeof data.id!=="string"||!data.id||typeof data.name!=="string"||!data.name||typeof data.accountId!=="string"||!data.accountId)
    throw Error("Incomplete Jazz session")
  return true
}

/** Desktop-only, nonblocking status. The existing offline partition selector
 * is only a hint to show an outage after reload; it never authenticates a user.
 * A fresh successful session response clears an outage, not navigator.onLine alone. */
export function JazzDesktopConnectionIndicator(){
  const [status,setStatus]=useState<ConnectionStatus>("online")
  useEffect(()=>{
    if (!canProbeJazzAccount()) return
    let active=true,knownSignedIn=!!readOfflineIdentity(),generation=0
    let controller:AbortController|undefined
    const refresh=async()=>{
      const check=++generation
      controller?.abort()
      if(!window.navigator.onLine){
        if(active)setStatus(knownSignedIn?"offline":"online")
        return
      }
      const probe=new AbortController()
      controller=probe
      const timeout=window.setTimeout(()=>probe.abort(),4000)
      try{
        const signedIn=await probeJazzSession(probe.signal)
        if(active&&check===generation){
          knownSignedIn=signedIn
          setStatus("online")
        }
      }catch{
        if(active&&check===generation)setStatus(knownSignedIn?"offline":"online")
      }finally{window.clearTimeout(timeout)}
    }
    const visible=()=>{if(document.visibilityState==="visible")void refresh()}
    void refresh()
    window.addEventListener("offline",refresh)
    window.addEventListener("online",refresh)
    window.addEventListener("focus",visible)
    document.addEventListener("visibilitychange",visible)
    const timer=window.setInterval(visible,10000)
    return ()=>{
      active=false;generation++;controller?.abort();window.clearInterval(timer)
      window.removeEventListener("offline",refresh)
      window.removeEventListener("online",refresh)
      window.removeEventListener("focus",visible)
      document.removeEventListener("visibilitychange",visible)
    }
  },[])
  return <ConnectionIndicator status={status} />
}
