import {isTauri} from "@/platform"
import {currentJazzIdentity,type JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {offlineIdentityEvent,readOfflineIdentity,sameOfflineIdentity} from "@/features/board/jazz/jazz-offline-identity"
import {createJazzServiceTurnContext} from "../jazz/jazz-service-turn-context"
import {createJazzLocalConfiguredSearchTool,discoverJazzWebCapabilities,type JazzWebCapabilities} from "../jazz/jazz-web-services"
import type {Tool} from "../engine/types"

export type DeviceLocalSearchRelay={identity:JazzIdentity;caps:JazzWebCapabilities}
export const canDiscoverDeviceLocalSearch=()=>typeof window!=="undefined"&&
  /^https?:$/.test(window.location.protocol)&&!isTauri()&&navigator.onLine

const partition=(identity:JazzIdentity)=>({subjectId:identity.id,accountId:identity.accountId})
const sameActor=(a:JazzIdentity|null,b:JazzIdentity)=>a?.id===b.id&&a.accountId===b.accountId

/** Fresh verified session, restricted capabilities, then verify the same
 * actor again. A cached offline partition or a saved key is not authority. */
export async function discoverDeviceLocalSearchRelay(active:()=>boolean=()=>true):Promise<DeviceLocalSearchRelay|null>{
  const allowed=()=>active()&&canDiscoverDeviceLocalSearch()
  try{
    if(!allowed())return null
    const identity=await currentJazzIdentity()
    if(!identity||!allowed())return null
    const caps=await discoverJazzWebCapabilities(identity.accountId,identity.id)
    if(!allowed()||!caps.localSearch||!caps.search.includes("tavily"))return null
    const confirmed=await currentJazzIdentity()
    return allowed()&&sameActor(confirmed,identity)?{identity,caps}:null
  }catch{return null}
}

/** Turn origin is local only. It must remain current even during a consent
 * wait; an account/board/chat transition permanently invalidates the turn.
 * The caller owns its board/chat subscription and closes it in finally. */
export async function prepareDeviceLocalSearchTurn(opts:{
  boardId:string;conversationId:string;runId:string;active:()=>boolean
}):Promise<{tool:Tool;close:()=>void}|null>{
  const relay=await discoverDeviceLocalSearchRelay(opts.active)
  if(!relay)return null
  const {identity,caps}=relay
  let invalidated=false
  const initialPartition=readOfflineIdentity()
  const changed=()=>{
    if(!sameOfflineIdentity(partition(identity),readOfflineIdentity()))invalidated=true
  }
  const storage=(event:StorageEvent)=>{if(event.key===null||event.key==="sashai:offline-board-identity")changed()}
  window.addEventListener(offlineIdentityEvent,changed)
  window.addEventListener("storage",storage)
  const check=()=>{
    if(invalidated||!opts.active()||!canDiscoverDeviceLocalSearch()||
      initialPartition!==null&&!sameOfflineIdentity(partition(identity),readOfflineIdentity()))
      throw Error("Local search turn origin changed")
  }
  const verify=async()=>{
    check()
    const current=await currentJazzIdentity()
    check()
    if(!sameActor(current,identity))throw Error("Local search account changed")
  }
  const turn=createJazzServiceTurnContext({subjectId:identity.id,accountId:identity.accountId,boardId:opts.boardId,conversationId:opts.conversationId},verify,opts.runId)
  const close=()=>{turn.close();window.removeEventListener(offlineIdentityEvent,changed);window.removeEventListener("storage",storage)}
  try{
    await verify()
    const tool=createJazzLocalConfiguredSearchTool(caps,turn)
    if(!tool){close();return null}
    return {tool,close}
  }catch{close();return null}
}
