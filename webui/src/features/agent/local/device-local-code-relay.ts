import {currentJazzIdentity,type JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {offlineIdentityEvent,offlineIdentityKey,readOfflineIdentity,sameOfflineIdentity} from "@/features/board/jazz/jazz-offline-identity"
import {canDiscoverDeviceLocalSearch} from "./device-local-search-relay"
import {createJazzServiceTurnContext} from "../jazz/jazz-service-turn-context"
import {createJazzLocalCodeTool,discoverJazzLocalCode} from "../jazz/jazz-code-services"
import type {Tool} from "../engine/types"

const partition=(identity:JazzIdentity)=>({subjectId:identity.id,accountId:identity.accountId})
const sameActor=(a:JazzIdentity|null,b:JazzIdentity)=>a?.id===b.id&&a.accountId===b.accountId

/** Fresh verified browser account, not saved key or legacy sign-in. */
export async function discoverDeviceLocalCode(active:()=>boolean=()=>true):Promise<JazzIdentity|null>{
  const allowed=()=>active()&&canDiscoverDeviceLocalSearch()
  try{
    if(!allowed())return null
    const identity=await currentJazzIdentity()
    if(!identity||!allowed()||!await discoverJazzLocalCode(partition(identity)))return null
    const latest=await currentJazzIdentity()
    return allowed()&&sameActor(latest,identity)?identity:null
  }catch{return null}
}

export async function prepareDeviceLocalCodeTurn(opts:{boardId:string;conversationId:string;runId:string;active:()=>boolean}):Promise<{tool:Tool;close:()=>void}|null>{
  let invalidated=false,closed=false,identity:JazzIdentity|null=null
  const initial=readOfflineIdentity()
  const changed=()=>{
    if(identity?!sameOfflineIdentity(partition(identity),readOfflineIdentity()):initial!==null&&!sameOfflineIdentity(initial,readOfflineIdentity()))invalidated=true
  }
  const storage=(event:StorageEvent)=>{if(event.key===null||event.key===offlineIdentityKey)changed()}
  const offline=()=>{invalidated=true}
  window.addEventListener(offlineIdentityEvent,changed);window.addEventListener("storage",storage);window.addEventListener("offline",offline)
  const check=()=>{
    if(closed||invalidated||!opts.active()||!canDiscoverDeviceLocalSearch()||
      identity!==null&&!sameOfflineIdentity(partition(identity),readOfflineIdentity()))throw Error("Local code turn origin changed")
  }
  const cleanup=()=>{closed=true;window.removeEventListener(offlineIdentityEvent,changed);window.removeEventListener("storage",storage);window.removeEventListener("offline",offline)}
  try{
    identity=await discoverDeviceLocalCode(()=>!closed&&!invalidated&&opts.active())
    if(!identity){cleanup();return null}
    const fixed=identity
    const verify=async()=>{
      check()
      const latest=await currentJazzIdentity()
      check()
      if(!sameActor(latest,fixed))throw Error("Local code account changed")
    }
    await verify()
    const turn=createJazzServiceTurnContext({...partition(fixed),boardId:opts.boardId,conversationId:opts.conversationId},verify,opts.runId)
    return {tool:createJazzLocalCodeTool(turn),close:()=>{turn.close();cleanup()}}
  }catch{cleanup();return null}
}
