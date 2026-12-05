import {useEffect,useMemo,useSyncExternalStore} from "react"
import {z} from "zod"
import type {JazzChatScope} from "./jazz-chat-history"

const tool=z.enum(["create_canvas_entity","update_canvas_entity"])
const outcome=z.enum(["committed","replayed","failed","unknown"])
const snapshot=z.object({
  board_id:z.string().uuid(),epoch:z.string().uuid(),seq:z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  status:z.enum(["idle","active","recent","unknown"]),active_count:z.number().int().min(0).max(32),
  last_tool:tool.optional(),last_result:outcome.optional()
}).strict().refine(v=>(v.last_tool===undefined)===(v.last_result===undefined)&&
  (v.status!=="active"||v.active_count>0)&&(v.status!=="recent"||v.active_count===0&&v.last_result!==undefined&&v.last_result!=="unknown")&&
  (v.status!=="idle"||v.active_count===0&&v.last_tool===undefined))
export type JazzExternalActivity=z.infer<typeof snapshot>
type Scope=Pick<JazzChatScope,"subjectId"|"accountId"|"boardId">
export const isJazzExternalActivityEnabled=()=>import.meta.env.VITE_SASHAI_MCP_ACTIVITY==="1"

async function readActivity(scope:Scope,signal:AbortSignal):Promise<JazzExternalActivity>{
  const options={credentials:"same-origin",cache:"no-store",redirect:"error",signal} as const
  const response=await fetch("/patchboard-private/api/agent-activity?board_id="+encodeURIComponent(scope.boardId),{
    ...options,headers:{"x-expected-subject-id":scope.subjectId,"x-expected-account-id":scope.accountId}
  })
  if(!response.ok||signal.aborted)throw Error("Activity unavailable")
  const value=snapshot.parse(await response.json())
  if(value.board_id!==scope.boardId||signal.aborted)throw Error("Activity scope changed")
  // The endpoint verifies the expected identity at admission. Revalidate
  // before displaying, using the same abort signal (no board data polling).
  const identity=await fetch("/patchboard-private/api/me",options)
  if(!identity.ok||signal.aborted)throw Error("Account unavailable")
  const actual=await identity.json() as {signedIn?:boolean;id?:string;accountId?:string}
  if(signal.aborted||actual.signedIn!==true||actual.id!==scope.subjectId||actual.accountId!==scope.accountId)throw Error("Account changed")
  return value
}

/** One store per visible observation lifecycle. Never share across tabs,
 * board/account, or re-entry; timeout/cleanup invalidates the exact request. */
function createPoll(scope:Scope){
  let value:JazzExternalActivity|null=null
  const listeners=new Set<()=>void>()
  const publish=(next:JazzExternalActivity|null)=>{
    if(next===value)return
    value=next
    for(const listener of listeners)listener()
  }
  let running=false,timer:number|undefined,deadline:number|undefined,flight:AbortController|null=null
  let epoch:string|null=null,seq=0,failures=0
  const retired=new Set<string>()
  const schedule=(delay:number)=>{
    if(running)timer=window.setTimeout(()=>{timer=undefined;void tick()},delay)
  }
  const fail=()=>{
    publish(null)
    failures=Math.min(3,failures+1)
    schedule(1500*2**failures)
  }
  async function tick(){
    if(!running||flight)return
    const request=new AbortController();flight=request
    const valid=()=>running&&flight===request&&!request.signal.aborted
    deadline=window.setTimeout(()=>{
      if(!valid())return
      flight=null;deadline=undefined;request.abort();fail()
    },3000)
    try{
      const next=await readActivity(scope,request.signal)
      if(!valid())return
      window.clearTimeout(deadline);deadline=undefined;flight=null
      if(retired.has(next.epoch)||next.epoch===epoch&&next.seq<=seq){fail();return}
      if(epoch!==null&&next.epoch!==epoch){
        // A restart is not durable history. Do not re-adopt retired epochs
        // or advertise active until a second fresh snapshot in the new epoch.
        if(retired.size>=8){publish(null);running=false;return}
        retired.add(epoch);epoch=next.epoch;seq=next.seq
        publish(null);failures=0;schedule(1500);return
      }
      epoch=next.epoch;seq=next.seq;failures=0;publish(next);schedule(1500)
    }catch{
      if(!valid())return
      window.clearTimeout(deadline);deadline=undefined;flight=null;fail()
    }
  }
  return {
    subscribe:(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener)}},
    getSnapshot:()=>value,
    start:()=>{
      if(running)return
      running=true;void tick()
      return ()=>{
        running=false
        window.clearTimeout(timer);window.clearTimeout(deadline)
        timer=deadline=undefined
        const current=flight;flight=null;current?.abort()
        epoch=null;seq=0;failures=0;retired.clear();publish(null)
      }
    },
  }
}

const subscribeVisibility=(notify:()=>void)=>{
  document.addEventListener("visibilitychange",notify)
  return ()=>document.removeEventListener("visibilitychange",notify)
}
const visible=()=>document.visibilityState==="visible"
const hidden=()=>false
const noSubscribe=()=>()=>{}
const noActivity=()=>null

export function useJazzExternalActivity(scope:Scope|null,observing:boolean):JazzExternalActivity|null{
  const isVisible=useSyncExternalStore(subscribeVisibility,visible,hidden)
  const enabled=isJazzExternalActivityEnabled()&&observing&&isVisible
  const subjectId=scope?.subjectId,accountId=scope?.accountId,boardId=scope?.boardId
  const poll=useMemo(()=>enabled&&subjectId&&accountId&&boardId
    ?createPoll({subjectId,accountId,boardId}):null,[enabled,subjectId,accountId,boardId])
  const activity=useSyncExternalStore(poll?.subscribe??noSubscribe,poll?.getSnapshot??noActivity,noActivity)
  useEffect(()=>poll?.start(),[poll])
  return activity
}
