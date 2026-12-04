import type {Db} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {effectiveJazzBilling,jazzBillingEnabled,readBillingRow} from "./jazz-billing.ts";
import {jazzDocumentLimit} from "../../../packages/jazz-schema/document-plan-limit.ts";
type Tx=Parameters<Parameters<Db["serializableTransaction"]>[0]>[0];
export class JazzDocumentQuotaReached extends Error{
  constructor(){super("DOCUMENT_LIMIT_REACHED");this.name="JazzDocumentQuotaReached"}
}
async function limit(tx:Tx,actorId:string,env:Record<string,string|undefined>){
  if(!jazzBillingEnabled(env))return null;
  return jazzDocumentLimit(effectiveJazzBilling(await readBillingRow(tx,actorId),true).plan,true);
}
/** Count every live document, including nested folders. Write one board-wide
 * version in the same transaction so concurrent actors cannot overfill it. */
export async function assertNewDocumentWithinQuota(tx:Tx,boardId:string,actorId:string,env:Record<string,string|undefined>=process.env){
  const max=await limit(tx,actorId,env);if(max===null)return;
  const board=await tx.one(app.boards.where({id:boardId}));if(!board)throw Error("BOARD_UNAVAILABLE");
  const rows=await tx.all(app.canvasEntities.where({boardId,kind:"node",deleted:false}));
  if(rows.filter(row=>row.payload&&typeof row.payload==="object"&&!Array.isArray(row.payload)&&row.payload.type==="document").length>=max)throw new JazzDocumentQuotaReached();
  if(!Number.isSafeInteger(board.documentQuotaVersion)||board.documentQuotaVersion>=2147483647)throw Error("DOCUMENT_QUOTA_VERSION_EXHAUSTED");
  tx.update(app.boards,boardId,{documentQuotaVersion:board.documentQuotaVersion+1});
}
export async function assertAdoptedDocumentCountWithinQuota(tx:Tx,actorId:string,count:number,env:Record<string,string|undefined>=process.env){
  const max=await limit(tx,actorId,env);if(max!==null&&count>max)throw new JazzDocumentQuotaReached();
}
