import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query"
import type {JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import type {Subscription} from "../types/subscription"

export type JazzTopicSubscription=Subscription&{version:number;userUid:string}
export type TopicCreateInput={uid:string;topic:string;rawDescription?:string}
type MutationBase={uid:string;expectedVersion:number;requestId:string}
export type TopicMutationInput=MutationBase&({kind:"edit";topic:string;rawDescription:string}|{kind:"delete"}|{kind:"tracker";patch:{description:string}|{keywords:string[]}|{seedSources:string[]}})
export type TopicMutationResult={accountId:string;subscriptionId:string;version:number;deleted:boolean;replayed:boolean}
export class TopicRequestError extends Error{
  readonly status:number
  readonly code:string
  constructor(status:number,code:string){super("Topic request failed ("+status+"): "+code);this.name="TopicRequestError";this.status=status;this.code=code}
}
export const jazzSubscriptionsKey=(identity:Pick<JazzIdentity,"id"|"accountId">)=>
  ["jazz-topic-subscriptions",identity.id,identity.accountId] as const

async function request<T extends {accountId:string}>(identity:JazzIdentity,method:"GET"|"POST",input?:TopicCreateInput|TopicMutationInput,signal?:AbortSignal,mutation=false):Promise<T>{
  const response=await fetch("/patchboard-private/api/subscriptions"+(mutation?"/mutate":""),{
    method,credentials:"include",cache:"no-store",signal,
    headers:{"x-expected-account-id":identity.accountId,...(input?{"content-type":"application/json"}:{})},
    ...(input?{body:JSON.stringify(input)}:{}),
  })
  if(!response.ok){
    const body=await response.json().catch(()=>({})) as {error?:unknown}
    throw new TopicRequestError(response.status,typeof body.error==="string"?body.error:"TOPIC_REQUEST_FAILED")
  }
  const data=await response.json() as T
  if(data.accountId!==identity.accountId)throw Error("Account changed")
  return data
}
const ownedTopic=(row:JazzTopicSubscription|undefined,identity:JazzIdentity):row is JazzTopicSubscription=>
  !!row&&row.userUid===identity.accountId&&Number.isSafeInteger(row.version)&&row.version>=1
export async function listJazzSubscriptions(identity:JazzIdentity,signal?:AbortSignal){
  const result=await request<{accountId:string;subscriptions:JazzTopicSubscription[]}>(identity,"GET",undefined,signal)
  if(!Array.isArray(result.subscriptions)||result.subscriptions.some(row=>!ownedTopic(row,identity)))throw Error("Topic account mismatch")
  return result.subscriptions
}
export async function createJazzSubscription(identity:JazzIdentity,input:TopicCreateInput){
  const result=await request<{accountId:string;subscription:JazzTopicSubscription;replayed:boolean}>(identity,"POST",input)
  if(!ownedTopic(result.subscription,identity)||result.subscription.id!==input.uid||result.subscription.version!==1)throw Error("Topic account or identity mismatch")
  return result.subscription
}
export async function mutateJazzSubscription(identity:JazzIdentity,input:TopicMutationInput){
  const result=await request<TopicMutationResult>(identity,"POST",input,undefined,true)
  if(result.subscriptionId!==input.uid||result.version!==input.expectedVersion+1||
    result.deleted!==(input.kind==="delete")||typeof result.replayed!=="boolean")throw Error("Topic mutation receipt mismatch")
  return result
}
export function useJazzListSubscriptions(identity:JazzIdentity){
  return useQuery({queryKey:jazzSubscriptionsKey(identity),queryFn:({signal})=>listJazzSubscriptions(identity,signal),retry:false,refetchInterval:10000})
}
export function useJazzCreateSubscription(identity:JazzIdentity){
  const cache=useQueryClient()
  return useMutation({mutationFn:(input:TopicCreateInput)=>createJazzSubscription(identity,input),retry:false,
    onSettled:()=>{void cache.invalidateQueries({queryKey:jazzSubscriptionsKey(identity),exact:true})}})
}
/** Never apply a replayed receipt or stale account response to a visible list.
 * Refresh only the initiating identity's canonical list (also used by detail/sidebar). */
export function useJazzMutateSubscription(identity:JazzIdentity){
  const cache=useQueryClient()
  return useMutation({mutationFn:(input:TopicMutationInput)=>mutateJazzSubscription(identity,input),retry:false,
    onSettled:async()=>{await cache.invalidateQueries({queryKey:jazzSubscriptionsKey(identity),exact:true})}})
}
