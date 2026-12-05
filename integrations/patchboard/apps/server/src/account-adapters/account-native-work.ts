import type {DatabaseSync} from "node:sqlite";
import {deletionFenced,reserveAccountWork,settleConfirmedAccountWork} from "./account-deletion-fence.ts";

/** All native business POST/PATCH/DELETE commands are admitted before their
 * first await after authentication. Tracking is opt-in until unknown native
 * receipts can be reconciled by an operator. The fence is always enforced.
 * A transport disconnect, thrown error or 5xx must never settle the lease. */
export async function runNativeAccountRequest(sql:DatabaseSync,subjectId:string,request:Request,action:()=>Promise<Response>,enabled=process.env.PATCHBOARD_ACCOUNT_DELETION_DRAIN_ENABLED==="1"):Promise<Response>{
  const unavailable=()=>Response.json({error:"ACCOUNT_UNAVAILABLE"},{status:401,headers:{"cache-control":"no-store"}});
  if(deletionFenced(sql,subjectId))return unavailable();
  if(!enabled||["GET","HEAD","OPTIONS"].includes(request.method))return action();
  const lease=reserveAccountWork(sql,subjectId,request.method+" "+new URL(request.url).pathname);
  if(!lease)return unavailable();
  const response=await action();
  if([200,201,204,400,401,402,403,404,405,409,413,415,422].includes(response.status)){
    // Some command routes return a receipt-bound reconciliation marker.
    // Unknown or non-JSON failures are intentionally not classified as settled.
    if(response.status===204)settleConfirmedAccountWork(sql,lease);
    else {
      const body=await response.clone().json().catch(()=>null);
      if(body&&typeof body==="object"&&!body.retry_same_request_only&&!body.retry_same_request&&body.error!=="COMMIT_OUTCOME_UNKNOWN")settleConfirmedAccountWork(sql,lease);
    }
  }
  return response;
}
