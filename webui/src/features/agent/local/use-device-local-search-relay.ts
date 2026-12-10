import {useEffect,useState} from "react"
import {offlineIdentityEvent,offlineIdentityKey,readOfflineIdentity,sameOfflineIdentity} from "@/features/board/jazz/jazz-offline-identity"
import {discoverDeviceLocalSearchRelay,type DeviceLocalSearchRelay} from "./device-local-search-relay"

/** A configuration marker is not a live provider health check. Refresh on
 * identity/network/focus changes; never reuse an old actor's response.
 * Every submit independently discovers again, not from this display cache. */
export function useDeviceLocalSearchRelay(enabled:boolean,online:boolean):{search:boolean;fetch:boolean;preview:boolean}{
  const [relay,setRelay]=useState<DeviceLocalSearchRelay|null>(null)
  useEffect(()=>{
    let generation=0,disposed=false
    const refresh=()=>{
      const id=++generation
      setRelay(null)
      if(!enabled||!online)return
      void discoverDeviceLocalSearchRelay(()=>!disposed&&id===generation).then(value=>{
        if(!disposed&&id===generation)setRelay(value)
      })
    }
    const storage=(event:StorageEvent)=>{if(event.key===null||event.key===offlineIdentityKey)refresh()}
    refresh()
    if(!enabled||!online)return ()=>{disposed=true}
    window.addEventListener("focus",refresh)
    window.addEventListener(offlineIdentityEvent,refresh)
    window.addEventListener("storage",storage)
    return ()=>{disposed=true;window.removeEventListener("focus",refresh);window.removeEventListener(offlineIdentityEvent,refresh);window.removeEventListener("storage",storage)}
  },[enabled,online])
  const current=enabled&&online&&!!relay&&sameOfflineIdentity({subjectId:relay.identity.id,accountId:relay.identity.accountId},readOfflineIdentity())
  return {search:current&&!!relay?.caps.localSearch&&relay.caps.search.includes("tavily"),fetch:current&&!!relay?.caps.localFetch&&!!relay.caps.fetch,preview:current&&!!relay?.caps.localPreview&&!!relay.caps.preview}
}
