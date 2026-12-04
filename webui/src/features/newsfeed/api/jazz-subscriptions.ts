import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query"
import type {JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import type {Subscription} from "../types/subscription"

export type TopicCreateInput={uid:string;topic:string;rawDescription?:string}
export const jazzSubscriptionsKey=(identity:Pick<JazzIdentity,"id"|"accountId">)=>
  ["jazz-topic-subscriptions",identity.id,identity.accountId] as const

async function request<T extends {accountId:string}>(identity:JazzIdentity,method:"GET"|"POST",input?:TopicCreateInput,signal?:AbortSignal):Promise<T>{
  const response=await fetch("/patchboard-private/api/subscriptions",{
    method,credentials:"include",cache:"no-store",signal,
    headers:{"x-expected-account-id":identity.accountId,...(input?{"content-type":"application/json"}:{})},
    ...(input?{body:JSON.stringify(input)}:{}),
  })
  if(!response.ok)throw Error("Topic request failed ("+response.status+")")
  const data=await response.json() as T
  if(data.accountId!==identity.accountId)throw Error("Account changed")
  return data
}
export async function listJazzSubscriptions(identity:JazzIdentity,signal?:AbortSignal){
  const result=await request<{accountId:string;subscriptions:Subscription[]}>(identity,"GET",undefined,signal)
  if(!Array.isArray(result.subscriptions)||result.subscriptions.some(row=>row.userUid!==identity.accountId))throw Error("Topic account mismatch")
  return result.subscriptions
}
export async function createJazzSubscription(identity:JazzIdentity,input:TopicCreateInput){
  const result=await request<{accountId:string;subscription:Subscription;replayed:boolean}>(identity,"POST",input)
  if(result.subscription?.userUid!==identity.accountId||result.subscription.id!==input.uid)throw Error("Topic account or identity mismatch")
  return result.subscription
}
export function useJazzListSubscriptions(identity:JazzIdentity){
  return useQuery({queryKey:jazzSubscriptionsKey(identity),queryFn:({signal})=>listJazzSubscriptions(identity,signal),retry:false,refetchInterval:10000})
}
export function useJazzCreateSubscription(identity:JazzIdentity){
  const cache=useQueryClient()
  return useMutation({mutationFn:(input:TopicCreateInput)=>createJazzSubscription(identity,input),retry:false,
    onSettled:()=>{void cache.invalidateQueries({queryKey:jazzSubscriptionsKey(identity),exact:true})}})
}
