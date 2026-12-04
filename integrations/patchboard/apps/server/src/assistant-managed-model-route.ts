import {z} from "zod";
import type {AccountWorkLease} from "./account-adapters/account-deletion-fence.ts";

export type ManagedModelScope={subjectId:string;accountId:string};
/** An opaque accounting correlation, never authentication, authorization,
 * a provider idempotency key, or a work-lease completion proof. */
export const isManagedRunId=(value:unknown):value is string=>typeof value==="string"&&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
const id=z.string().min(1).max(256).regex(/^[A-Za-z0-9._:/-]+$/);
const catalogSchema=z.object({auto:z.boolean(),models:z.array(id).max(128)}).strict()
  .refine(v=>new Set(v.models).size===v.models.length&&!v.models.includes("auto")&&(!v.auto||v.models.length>0));
const unavailable={auto:false,models:[] as string[]};
const call=z.object({id:id,type:z.literal("function"),function:z.object({name:id,arguments:z.string().max(131072)}).strict()}).strict();
const message=z.object({role:z.enum(["system","user","assistant","tool"]),content:z.string().max(131072).nullable(),
  tool_call_id:id.optional(),tool_calls:z.array(call).max(64).optional()}).strict();
const tool=z.object({type:z.literal("function"),function:z.object({name:id,description:z.string().max(16384),
  parameters:z.record(z.unknown())}).strict()}).strict();
const inputSchema=z.object({model:id,messages:z.array(message).min(1).max(128),tools:z.array(tool).max(128).optional()}).strict();
const replySchema=z.object({choices:z.tuple([z.object({message:z.object({role:z.literal("assistant"),
  content:z.string().max(262144).nullable(),tool_calls:z.array(call).max(64).optional()}).strict()}).strict()])}).strict();
type Input=z.infer<typeof inputSchema>;
/** A future deployment must bind an explicitly authorized entitlement/metering
 * adapter, never a generic provider or user-supplied key. No such adapter is
 * installed by the production caller. The port is injected only in local tests. */
/** Trusted internal accounting decision, not a wire result. admitRun
 * MUST NOT dispatch inference; its committed quota refusal is the only
 * quota outcome for which this route can certify no provider dispatch. */
export type ManagedRunAdmission={kind:"admitted"}|{kind:"quota_refused";window:"minute"|"day"|"month"}|{kind:"unavailable"};
export type ManagedModelPort={
  catalog:(scope:ManagedModelScope)=>Promise<unknown>;
  admitRun?:(scope:ManagedModelScope,runId:string|undefined,signal:AbortSignal)=>Promise<ManagedRunAdmission>;
  completeAuthorizedTurn:(scope:ManagedModelScope,input:Input,signal:AbortSignal,runId?:string)=>Promise<unknown>;
};
export class ManagedModelPortError extends Error{
  constructor(readonly status:429|503){super("Managed model unavailable");}
}
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"cache-control":"no-store","referrer-policy":"no-referrer"}});
// This server-only marker is never serialized into headers or JSON. It binds
// a terminal no-dispatch response to the original request AND admitted lease
// object. A copied response, a new lease, or an identical client error cannot
// manufacture or replay it. Only the unbound production branch issues it.
const unboundRejections=new WeakMap<Response,{request:Request;lease:AccountWorkLease}>();
export function consumeUnboundManagedModelRejection(request:Request,response:Response,lease:AccountWorkLease):boolean{
  const proof=unboundRejections.get(response);
  if(!proof||proof.request!==request||proof.lease!==lease||response.status!==503||
    request.method!=="POST"||new URL(request.url).pathname!=="/patchboard-private/api/assistant-model/complete")return false;
  unboundRejections.delete(response);
  return true;
}
// Exact response/request/lease identities, separate from the unbound
// 503 proof. No prompt, run ID, header, or provider error is proof.
const quotaRejections=new WeakMap<Response,{request:Request;lease:AccountWorkLease}>();
export function consumeManagedQuotaRejection(request:Request,response:Response,lease:AccountWorkLease):boolean{
  const proof=quotaRejections.get(response);
  if(!proof||proof.request!==request||proof.lease!==lease||response.status!==429||
    request.method!=="POST"||new URL(request.url).pathname!=="/patchboard-private/api/assistant-model/complete")return false;
  quotaRejections.delete(response);
  return true;
}
const maxBytes=262144;
async function boundedBody(request:Request){
  if(Number(request.headers.get("content-length")||0)>maxBytes||!request.body)throw Error("Invalid input");
  const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
  let bytes=0,text="";
  try{
    for(;;){
      const part=await reader.read();
      if(part.done)break;
      bytes+=part.value.byteLength;
      if(bytes>maxBytes){await reader.cancel();throw Error("Invalid input");}
      text+=decoder.decode(part.value,{stream:true});
    }
    return JSON.parse(text+decoder.decode()) as unknown;
  }finally{reader.releaseLock();}
}
async function available(port:ManagedModelPort|undefined,scope:ManagedModelScope){
  if(!port)return unavailable;
  try{
    const parsed=catalogSchema.safeParse(await port.catalog(scope));
    return parsed.success?parsed.data:unavailable;
  }catch{return unavailable;}
}
/** The caller must have already resolved the verified Better Auth subject and
 * its canonical Jazz account. Header values are NOT authentication. */
export async function assistantManagedModelRequest(request:Request,scope:ManagedModelScope,port?:ManagedModelPort,admission?:AccountWorkLease|null):Promise<Response>{
  const url=new URL(request.url);
  if(request.headers.get("x-expected-account-id")!==scope.accountId||
    request.headers.get("x-expected-subject-id")!==scope.subjectId)return json({error:"ACCOUNT_CHANGED"},403);
  if(url.pathname==="/patchboard-private/api/assistant-model/capabilities"){
    if(request.method!=="GET")return json({error:"METHOD_NOT_ALLOWED"},405);
    return json({...scope,...await available(port,scope)});
  }
  if(url.pathname!=="/patchboard-private/api/assistant-model/complete")return json({error:"Not found"},404);
  if(request.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
  if(request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
  if(!port){
    const response=json({error:"MANAGED_MODEL_UNAVAILABLE"},503);
    if(admission&&admission.subjectId===scope.subjectId)unboundRejections.set(response,{request,lease:admission});
    return response;
  }
  // An absent run id retains the legacy one-call/one-unit behavior. Only
  // an injected port can observe this header; the unbound branch above
  // remains unchanged, even for an invalid header and unread request body.
  const rawRunId=request.headers.get("x-run-id");
  if(rawRunId!==null&&!isManagedRunId(rawRunId))return json({error:"INVALID_RUN_ID"},400);
  const runId=rawRunId??undefined;
  let input:Input;
  try{input=inputSchema.parse(await boundedBody(request));}
  catch{return json({error:"INVALID_MODEL_REQUEST"},400);}
  const caps=await available(port,scope);
  if(!(input.model==="auto"?caps.auto:caps.models.includes(input.model)))return json({error:"MANAGED_MODEL_UNAVAILABLE"},503);
  if(request.signal.aborted)return json({error:"MANAGED_MODEL_UNAVAILABLE"},503);
  try{
    if(port.admitRun){
      const decision=await port.admitRun(scope,runId,request.signal);
      if(decision.kind==="quota_refused"&&["minute","day","month"].includes(decision.window)){
        const response=json({error:"MANAGED_MODEL_UNAVAILABLE"},429);
        if(admission&&admission.subjectId===scope.subjectId)quotaRejections.set(response,{request,lease:admission});
        return response;
      }
      if(decision.kind!=="admitted"||request.signal.aborted)return json({error:"MANAGED_MODEL_UNAVAILABLE"},503);
    }
    const reply=replySchema.parse(await port.completeAuthorizedTurn(scope,input,request.signal,runId));
    if(request.signal.aborted)return json({error:"MANAGED_MODEL_UNAVAILABLE"},503);
    return json({...scope,...reply});
  }catch(error){
    return json({error:"MANAGED_MODEL_UNAVAILABLE"},error instanceof ManagedModelPortError?error.status:503);
  }
}
