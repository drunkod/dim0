import type {DatabaseSync} from "node:sqlite";
import {randomUUID} from "node:crypto";
import {consumeManagedQuotaRejection,consumeUnboundManagedModelRejection} from "../assistant-managed-model-route.ts";
import {deletionFenced,reserveAccountWork,settleConfirmedAccountWork,type AccountWorkLease} from "./account-deletion-fence.ts";

export const nativeAccountWorkerId=randomUUID();
const active=new Set<string>();
export const isNativeAccountWorkActive=(leaseId:string)=>active.has(leaseId);
type TrackingOptions=Readonly<{trackRead?:boolean;completedHtmlRead?:boolean}>;

/** Authenticated application ingress. Some GET routes lazily resolve/create
 * the canonical account, so their caller explicitly opts into tracking reads.
 * Tracking remains opt-in; a thrown/unknown outcome never clears a durable
 * lease. Only the process-local activity marker is removed in finally. */
export async function runNativeAccountRequest(sql:DatabaseSync,subjectId:string,request:Request,action:(lease:AccountWorkLease|null)=>Promise<Response>,enabled=process.env.PATCHBOARD_ACCOUNT_DELETION_DRAIN_ENABLED==="1",options:TrackingOptions={}):Promise<Response>{
  const unavailable=()=>Response.json({error:"ACCOUNT_UNAVAILABLE"},{status:401,headers:{"cache-control":"no-store"}});
  if(deletionFenced(sql,subjectId))return unavailable();
  const read=["GET","HEAD","OPTIONS"].includes(request.method);
  if(!enabled||(read&&!options.trackRead))return action(null);
  const lease=reserveAccountWork(sql,subjectId,request.method+" "+new URL(request.url).pathname,nativeAccountWorkerId);
  if(!lease)return unavailable();
  active.add(lease.id);
  try{
    const response=await action(lease);
    if(consumeUnboundManagedModelRejection(request,response,lease)||consumeManagedQuotaRejection(request,response,lease)){
      // Exact trusted pre-dispatch outcome (unbound 503 or committed
      // quota refusal). Do not infer settlement from HTTP 429/503,
      // provider errors, headers, body fields, or process-local inactivity.
      settleConfirmedAccountWork(sql,lease);
    }else if([200,201,204,400,401,402,403,404,405,409,413,415,422].includes(response.status)){
      if(response.status===204||(read&&options.completedHtmlRead&&response.status===200&&response.headers.get("content-type")?.startsWith("text/html")))settleConfirmedAccountWork(sql,lease);
      else {
        const body=await response.clone().json().catch(()=>null);
        if(body&&typeof body==="object"&&!body.retry_same_request_only&&!body.retry_same_request&&body.error!=="COMMIT_OUTCOME_UNKNOWN")settleConfirmedAccountWork(sql,lease);
      }
    }
    return response;
  }finally{active.delete(lease.id)}
}
