import {z} from "zod"
import {currentJazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {toOpenAiMessages,toOpenAiTools} from "../engine/byok-client"
import type {LlmClient} from "../engine/types"
import type {JazzChatScope} from "./jazz-chat-history"

export type JazzManagedScope=Pick<JazzChatScope,"subjectId"|"accountId">
export type JazzManagedModelCapabilities={auto:boolean;models:string[]}
export type JazzManagedModelContext={scope:JazzManagedScope;capabilities:JazzManagedModelCapabilities;verify?:()=>Promise<void>;runId?:string}
export const disabledJazzManagedModels:JazzManagedModelCapabilities={auto:false,models:[]}
const modelId=z.string().min(1).max(256).regex(/^[A-Za-z0-9._:/-]+$/)
export const isJazzManagedModelId=(value:unknown):value is string=>modelId.safeParse(value).success
const scopeFields={subjectId:z.string(),accountId:z.string()}
const capabilitiesSchema=z.object({...scopeFields,auto:z.boolean(),models:z.array(modelId).max(128)}).strict()
  .refine(v=>new Set(v.models).size===v.models.length&&!v.models.includes("auto")&&(!v.auto||v.models.length>0))
const call=z.object({id:modelId,type:z.literal("function"),function:z.object({name:modelId,arguments:z.string().max(131072)}).strict()}).strict()
const responseSchema=z.object({...scopeFields,choices:z.tuple([z.object({message:z.object({role:z.literal("assistant"),
  content:z.string().max(262144).nullable(),tool_calls:z.array(call).max(64).optional()}).strict()}).strict()])}).strict()
const root="/patchboard-private/api/assistant-model/"
const headers=(scope:JazzManagedScope)=>({"x-expected-account-id":scope.accountId,"x-expected-subject-id":scope.subjectId})
const same=(scope:JazzManagedScope,actual:JazzManagedScope)=>scope.accountId===actual.accountId&&scope.subjectId===actual.subjectId
async function verifyScope(scope:JazzManagedScope,guard?:()=>Promise<void>){
  const actual=await currentJazzIdentity()
  if(!actual||!same(scope,{subjectId:actual.id,accountId:actual.accountId}))throw Error("Account changed")
  await guard?.()
}
class JazzManagedModelDenied extends Error{
  readonly status:403|429
  constructor(status:403|429){super("Managed model request failed ("+status+")");this.status=status;this.name="JazzManagedModelDenied"}
}
/** Only authoritative managed HTTP denial is translated. Preserve the existing
 * reconciliation instruction and never display upstream error text. */
export function jazzManagedFailureNotice(error:unknown):string|null{
  if(!(error instanceof JazzManagedModelDenied))return null
  return error.status===403
    ?"Managed model access denied. Reload to reconcile the conversation before retrying."
    :"Managed model allowance exhausted. Reload to reconcile the conversation before retrying."
}
export function jazzManagedModelAvailable(model:string,caps:JazzManagedModelCapabilities){
  return model==="auto"?caps.auto&&caps.models.length>0:caps.models.includes(model)
}
export async function discoverJazzManagedModels(scope:JazzManagedScope,verify?:()=>Promise<void>):Promise<JazzManagedModelCapabilities>{
  const fixed={subjectId:scope.subjectId,accountId:scope.accountId}
  try{
    await verifyScope(fixed,verify)
    const r=await fetch(root+"capabilities",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:headers(fixed)})
    if(!r.ok)return disabledJazzManagedModels
    const result=capabilitiesSchema.parse(await r.json())
    await verifyScope(fixed,verify)
    if(!same(fixed,result))return disabledJazzManagedModels
    return {auto:result.auto,models:result.models}
  }catch{return disabledJazzManagedModels}
}

/** Managed selection is explicit. No legacy bearer transport, BYOK fallback
 * or automatic retry. Until an approved production entitlement/metering port
 * exists, discovery is empty and the server rejects inference. Atomic replies
 * avoid delivering any partial result before the second identity check. */
export function createJazzManagedClient(model:string,context:JazzManagedModelContext):LlmClient{
  const fixed={subjectId:context.scope.subjectId,accountId:context.scope.accountId}
  if(!jazzManagedModelAvailable(model,context.capabilities))throw Error("Managed model unavailable")
  // Board/global submit supplies an already persisted origin ID. Other
  // explicit actions retain their fresh per-client ID. A recovered ID is
  // accounting correlation only; constructing a client never dispatches.
  const runId=context.runId??crypto.randomUUID()
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(runId))throw Error("Invalid managed run ID")
  return {complete:async(messages,tools)=>{
    await verifyScope(fixed,context.verify)
    // The local contract is text-only; never send screenshot data to it.
    if(messages.some(m=>m.role==="user"&&m.images?.length))throw Error("Managed vision unavailable")
    const body=JSON.stringify({model,messages:toOpenAiMessages(messages),...(tools.length?{tools:toOpenAiTools(tools)}:{})})
    if(new TextEncoder().encode(body).byteLength>262144)throw Error("Managed model request too large")
    const r=await fetch(root+"complete",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
      headers:{...headers(fixed),"content-type":"application/json","x-run-id":runId},body})
    if(!r.ok){
      await verifyScope(fixed,context.verify)
      if(r.status===403||r.status===429)throw new JazzManagedModelDenied(r.status)
      throw Error("Managed model request failed ("+r.status+")")
    }
    const result=responseSchema.parse(await r.json())
    await verifyScope(fixed,context.verify)
    if(!same(fixed,result))throw Error("Account changed")
    const message=result.choices[0].message
    const calls=message.tool_calls?.map(tc=>({id:tc.id,name:tc.function.name,arguments:tc.function.arguments}))??[]
    return calls.length?{kind:"tool_calls",calls}:{kind:"text",text:message.content??""}
  }}
}
