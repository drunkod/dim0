import {useEffect,useState} from "react"
import {offlineIdentityEvent,offlineIdentityKey,readOfflineIdentity,sameOfflineIdentity} from "@/features/board/jazz/jazz-offline-identity"
import type {JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {discoverDeviceLocalCode} from "./device-local-code-relay"

/** Display readiness only: every actual turn performs fresh discovery. */
export function useDeviceLocalCodeRelay(enabled:boolean,online:boolean):boolean{
  const [identity,setIdentity]=useState<JazzIdentity|null>(null)
  useEffect(()=>{
    let generation=0,disposed=false
    const refresh=()=>{
      const id=++generation;setIdentity(null)
      if(!enabled||!online)return
      void discoverDeviceLocalCode(()=>!disposed&&id===generation).then(value=>{if(!disposed&&id===generation)setIdentity(value)})
    }
    const storage=(event:StorageEvent)=>{if(event.key===null||event.key===offlineIdentityKey)refresh()}
    refresh()
    if(!enabled||!online)return ()=>{disposed=true}
    window.addEventListener("focus",refresh);window.addEventListener(offlineIdentityEvent,refresh);window.addEventListener("storage",storage)
    return ()=>{disposed=true;window.removeEventListener("focus",refresh);window.removeEventListener(offlineIdentityEvent,refresh);window.removeEventListener("storage",storage)}
  },[enabled,online])
  return enabled&&online&&!!identity&&sameOfflineIdentity({subjectId:identity.id,accountId:identity.accountId},readOfflineIdentity())
}
