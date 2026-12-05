import type {Db} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {effectiveJazzBilling,jazzBillingEnabled,readBillingRow} from "./jazz-billing.ts";
import {jazzNodeLimit,jazzQuotaNodeType,jazzQuotaNodeTypes,type JazzQuotaNodeType} from "../../../packages/jazz-schema/document-plan-limit.ts";
type Tx=Parameters<Parameters<Db["serializableTransaction"]>[0]>[0];
export class JazzNodeQuotaReached extends Error{
  constructor(readonly nodeType:JazzQuotaNodeType){super(nodeType.toUpperCase().replace(/-/g,"_")+"_LIMIT_REACHED");this.name="JazzNodeQuotaReached"}
}
export class JazzDocumentQuotaReached extends JazzNodeQuotaReached{
  constructor(){super("document");this.name="JazzDocumentQuotaReached"}
}
const denied=(type:JazzQuotaNodeType)=>type==="document"?new JazzDocumentQuotaReached():new JazzNodeQuotaReached(type);
async function limit(tx:Tx,actorId:string,type:JazzQuotaNodeType,env:Record<string,string|undefined>){
  if(!jazzBillingEnabled(env))return null;
  return jazzNodeLimit(type,effectiveJazzBilling(await readBillingRow(tx,actorId),true).plan,true);
}
/** Count every live node of the canonical type, including nested folders.
 * Reuse the existing board-wide documentQuotaVersion as the shared allocation
 * CAS for ALL paid node types. Its historical field name stays unchanged so
 * no schema migration or permission change is needed. */
export async function assertNewNodeWithinQuota(tx:Tx,boardId:string,actorId:string,type:JazzQuotaNodeType,env:Record<string,string|undefined>=process.env){
  const max=await limit(tx,actorId,type,env);if(max===null)return;
  const board=await tx.one(app.boards.where({id:boardId}));if(!board)throw Error("BOARD_UNAVAILABLE");
  const rows=await tx.all(app.canvasEntities.where({boardId,kind:"node",deleted:false}));
  if(rows.filter(row=>jazzQuotaNodeType(row.kind,row.payload)===type).length>=max)throw denied(type);
  if(!Number.isSafeInteger(board.documentQuotaVersion)||board.documentQuotaVersion>=2147483647)throw Error("DOCUMENT_QUOTA_VERSION_EXHAUSTED");
  tx.update(app.boards,boardId,{documentQuotaVersion:board.documentQuotaVersion+1});
}
export const assertNewDocumentWithinQuota=(tx:Tx,boardId:string,actorId:string,env:Record<string,string|undefined>=process.env)=>assertNewNodeWithinQuota(tx,boardId,actorId,"document",env);
export async function assertAdoptedDocumentCountWithinQuota(tx:Tx,actorId:string,count:number,env:Record<string,string|undefined>=process.env){
  const max=await limit(tx,actorId,"document",env);if(max!==null&&count>max)throw denied("document");
}
export async function assertAdoptedNodeCountsWithinQuota(tx:Tx,actorId:string,entities:readonly {kind:string;payload:unknown}[],env:Record<string,string|undefined>=process.env){
  if(!jazzBillingEnabled(env))return;
  const plan=effectiveJazzBilling(await readBillingRow(tx,actorId),true).plan;
  const counts=new Map<JazzQuotaNodeType,number>();
  for(const entry of entities){const type=jazzQuotaNodeType(entry.kind,entry.payload);if(type)counts.set(type,(counts.get(type)??0)+1)}
  for(const type of jazzQuotaNodeTypes){const max=jazzNodeLimit(type,plan,true);if(max!==null&&(counts.get(type)??0)>max)throw denied(type)}
}
