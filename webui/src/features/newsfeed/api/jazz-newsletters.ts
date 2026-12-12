import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query"
import type {JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import type {Newsfeed} from "../types/newsfeed"
import {jazzSubscriptionsKey} from "./jazz-subscriptions"

export type NewsletterStatus="pending"|"ready"|"failed"|"deleted"
export type JazzNewsletter=Newsfeed&{userUid:string;version:number;status:NewsletterStatus;failure:string;tracker?:{description:string;subTopics:string[];keywords:string[];seedSources:string[]}}
export type NewsletterCreate={subscriptionId:string;uid:string}
type MutationBase=NewsletterCreate&{expectedVersion:number;requestId:string}
export type NewsletterMutation=MutationBase&({kind:"edit";article:string}|{kind:"read";markedAsRead:boolean}|{kind:"delete"})
export type NewsletterReceipt={accountId:string;subscriptionId:string;issueId:string;version:number;deleted:boolean;replayed:boolean}
export class NewsletterRequestError extends Error{
  readonly status:number
  readonly code:string
  constructor(status:number,code:string){super("Newsletter request failed ("+status+"): "+code);this.name="NewsletterRequestError";this.status=status;this.code=code}
}
const root="/patchboard-private/api/subscriptions/newsfeeds"
export const jazzNewsletterRoot=(identity:Pick<JazzIdentity,"id"|"accountId">)=>["jazz-newsletters",identity.id,identity.accountId] as const
const key=(identity:JazzIdentity,subscriptionId:string)=>[...jazzNewsletterRoot(identity),subscriptionId] as const
const detailKey=(identity:JazzIdentity,subscriptionId:string,uid:string)=>[...key(identity,subscriptionId),"detail",uid] as const
const idQuery=(subscriptionId:string,uid?:string)=>"?"+new URLSearchParams({subscription_id:subscriptionId,...(uid?{issue_id:uid}:{})})
type GenerationReceipt={accountId:string;subscriptionId:string;issue:JazzNewsletter;replayed:boolean}
const generationFailures=new Map<number,string>([
  [429,"PROVIDER_QUOTA"],[503,"PROVIDER_UNAVAILABLE"],[409,"TOPIC_CHANGED"],[502,"GENERATION_FAILED"],
])
// /generate reports a committed v1 pending -> v2 failed transition as non-2xx.
// Plain errors (including a pre-reservation 503) must stay on the same UID.
// Account, topic and issue bindings are checked on the normal receipt path.
function recordedGenerationFailure(status:number,body:unknown){
  const result=body as (Partial<GenerationReceipt>&{error?:unknown;retry_same_request_only?:unknown})|null
  const code=generationFailures.get(status),issue=result?.issue
  return !!code&&result?.error===code&&result.replayed===false&&result.retry_same_request_only===undefined&&
    issue?.type==="newsfeed"&&issue.version===2&&issue.status==="failed"&&issue.generated===false&&issue.failure===code
}
async function request<T extends {accountId:string}>(identity:JazzIdentity,path:string,input?:NewsletterCreate|NewsletterMutation,signal?:AbortSignal):Promise<T>{
  const response=await fetch(root+path,{method:input?"POST":"GET",credentials:"include",cache:"no-store",redirect:"error",signal,
    headers:{"x-expected-account-id":identity.accountId,...(input?{"content-type":"application/json"}:{})},...(input?{body:JSON.stringify(input)}:{})})
  const result=await response.json().catch(error=>{if(response.ok)throw error;return null}) as T&{error?:unknown}
  if(!response.ok&&!(path==="/generate"&&recordedGenerationFailure(response.status,result))){
    throw new NewsletterRequestError(response.status,typeof result?.error==="string"?result.error:"NEWSLETTER_REQUEST_FAILED")
  }
  if(result.accountId!==identity.accountId)throw Error("Account changed")
  return result
}
function owned(row:JazzNewsletter|undefined,identity:JazzIdentity,subscriptionId:string):row is JazzNewsletter{
  return !!row&&row.userUid===identity.accountId&&row.subscriptionId===subscriptionId&&typeof row.id==="string"&&
    Number.isSafeInteger(row.version)&&row.version>=1&&["pending","ready","failed","deleted"].includes(row.status)
}
export async function getJazzNewsletterCapabilities(identity:JazzIdentity,signal?:AbortSignal){
  const r=await request<{accountId:string;available:boolean}>(identity,"/capabilities",undefined,signal)
  if(typeof r.available!=="boolean")throw Error("Invalid newsletter capabilities")
  return r.available
}
export async function listJazzNewsletters(identity:JazzIdentity,subscriptionId:string,signal?:AbortSignal){
  const r=await request<{accountId:string;subscriptionId:string;issues:JazzNewsletter[]}>(identity,idQuery(subscriptionId),undefined,signal)
  if(r.subscriptionId!==subscriptionId||!Array.isArray(r.issues)||r.issues.some(row=>!owned(row,identity,subscriptionId)||row.status==="deleted"||row.content!==undefined))throw Error("Invalid newsletter list")
  return r.issues
}
export async function readJazzNewsletter(identity:JazzIdentity,subscriptionId:string,uid:string,signal?:AbortSignal){
  const r=await request<{accountId:string;subscriptionId:string;issue:JazzNewsletter}>(identity,"/read"+idQuery(subscriptionId,uid),undefined,signal)
  if(r.subscriptionId!==subscriptionId||!owned(r.issue,identity,subscriptionId)||r.issue.id!==uid||r.issue.status==="deleted"||
    (r.issue.status==="ready"&&typeof r.issue.content?.markdown!=="string"))throw Error("Invalid newsletter detail")
  return r.issue
}
export async function generateJazzNewsletter(identity:JazzIdentity,input:NewsletterCreate){
  const r=await request<GenerationReceipt>(identity,"/generate",input)
  if(r.subscriptionId!==input.subscriptionId||!owned(r.issue,identity,input.subscriptionId)||r.issue.id!==input.uid||typeof r.replayed!=="boolean")throw Error("Invalid newsletter reservation receipt")
  return r
}
export async function mutateJazzNewsletter(identity:JazzIdentity,input:NewsletterMutation){
  const r=await request<NewsletterReceipt>(identity,"/mutate",input)
  if(r.subscriptionId!==input.subscriptionId||r.issueId!==input.uid||r.version!==input.expectedVersion+1||r.deleted!==(input.kind==="delete")||typeof r.replayed!=="boolean")throw Error("Invalid newsletter mutation receipt")
  return r
}
export function useJazzNewsletterCapabilities(identity:JazzIdentity){
  return useQuery({queryKey:["jazz-newsletter-capabilities",identity.id,identity.accountId],queryFn:({signal})=>getJazzNewsletterCapabilities(identity,signal),retry:false,refetchInterval:10000})
}
export function useJazzNewsletters(identity:JazzIdentity,subscriptionId:string){
  return useQuery({queryKey:key(identity,subscriptionId),queryFn:({signal})=>listJazzNewsletters(identity,subscriptionId,signal),retry:false,refetchInterval:query=>query.state.data?.some(row=>row.status==="pending")?1500:10000})
}
export function useJazzNewsletter(identity:JazzIdentity,subscriptionId:string,uid:string|undefined){
  return useQuery({queryKey:detailKey(identity,subscriptionId,uid??""),queryFn:({signal})=>readJazzNewsletter(identity,subscriptionId,uid!,signal),enabled:!!uid,retry:false,refetchInterval:query=>query.state.data?.status==="pending"?1500:10000})
}
/** Cache keys and invalidation are pinned to initiating account and topic.
 * Receipts are never applied optimistically as current rows. */
export function useJazzGenerateNewsletter(identity:JazzIdentity){
  const cache=useQueryClient()
  return useMutation({mutationFn:(input:NewsletterCreate)=>generateJazzNewsletter(identity,input),retry:false,
    onSettled:async(_result,_error,input)=>{await Promise.all([cache.invalidateQueries({queryKey:key(identity,input.subscriptionId)}),cache.invalidateQueries({queryKey:jazzSubscriptionsKey(identity),exact:true})])}})
}
export function useJazzMutateNewsletter(identity:JazzIdentity){
  const cache=useQueryClient()
  return useMutation({mutationFn:(input:NewsletterMutation)=>mutateJazzNewsletter(identity,input),retry:false,
    onSettled:async(_result,_error,input)=>{await cache.invalidateQueries({queryKey:key(identity,input.subscriptionId)})}})
}
/** Stable initial issue identity, even when the topic-create receipt was lost.
 * Manual Create new generates a fresh ID; an uncertain retry keeps that ID. */
export async function initialNewsletterId(topicId:string){
  const bytes=new TextEncoder().encode("dim0:initial-newsletter:v1:"+topicId)
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))
  return Array.from(digest.slice(0,16),byte=>byte.toString(16).padStart(2,"0")).join("")
}
