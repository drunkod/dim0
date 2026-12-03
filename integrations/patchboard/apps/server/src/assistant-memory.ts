/** Account-private canonical assistant memory. Board membership never shares facts. */
import {createHash} from "node:crypto";
import {z} from "zod";
import {PersistedWriteRejectedError,WriteWaitTimeoutError,type Db,type JsonValue} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {checkAccess,CanvasInvalid,CanvasPermissionDenied} from "./canvas-entity-service.ts";

const CAP=4000,MAX_RECORDS=100;
const uuid=z.string().uuid(),scope=z.enum(["board","global"]);
const factFields=z.object({kind:z.enum(["user","feedback","project","reference"]),title:z.string().trim().min(1).max(CAP),
  summary:z.string().max(CAP),body:z.string().trim().min(1).max(CAP)}).strict();
const fact=factFields.extend({id:uuid,createdAt:z.number().int().nonnegative(),updatedAt:z.number().int().nonnegative()}).strict();
const patch=factFields.partial().refine(value=>Object.keys(value).length>0,"Provide a memory correction");
const change=z.discriminatedUnion("kind",[
  z.object({kind:z.literal("add"),id:uuid,fields:factFields}).strict(),
  z.object({kind:z.literal("update"),id:uuid,fields:patch}).strict(),
  z.object({kind:z.literal("delete"),id:uuid}).strict(),
]);
export const memoryCommandSchema=z.object({scope,expectedVersion:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER-1),
  requestId:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),change}).strict();
export type MemoryCommand=z.infer<typeof memoryCommandSchema>;
type Fact=z.infer<typeof fact>;
type Bucket={version:number;records:Fact[]};
type Result={ok:true;version:number;recordId:string;records:Fact[];replayed:boolean}|
  {ok:false;reason:"over_cap";entries:Fact[]} | {ok:false;reason:"not_found"};
type Tx=Parameters<Parameters<Db["serializableTransaction"]>[0]>[0];
export class AssistantMemoryConflict extends Error {
  constructor(readonly code:"STALE_STATE"|"REQUEST_ID_CONFLICT"|"RECEIPT_STALE"|"COMMIT_OUTCOME_UNKNOWN"){super(code);this.name="AssistantMemoryConflict";}
}
const hash=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
function idFor(...parts:string[]){
  const b=createHash("sha256").update(parts.join("\0")).digest().subarray(0,16);
  b[6]=(b[6]!&15)|80;b[8]=(b[8]!&63)|128;const h=b.toString("hex");
  return h.slice(0,8)+"-"+h.slice(8,12)+"-"+h.slice(12,16)+"-"+h.slice(16,20)+"-"+h.slice(20);
}
const keyFor=(accountId:string,scopeKey:string)=>idFor("assistant-memory-v1",accountId,scopeKey);
const bodyKey=(body:string)=>body.trim().replace(/\s+/g," ").toLowerCase();
const chars=(rows:Fact[])=>rows.reduce((n,r)=>n+r.title.length+r.summary.length+r.body.length,0);
function validateContext(accountId:string,boardId:string){
  if(!uuid.safeParse(accountId).success||!uuid.safeParse(boardId).success)throw new CanvasInvalid("Invalid memory context");
}
async function bucket(tx:Tx,accountId:string,scopeKey:string):Promise<Bucket>{
  const row=await tx.one(app.assistantMemoryBuckets.where({id:keyFor(accountId,scopeKey)}));
  if(!row)return {version:0,records:[]};
  if(row.accountId!==accountId||row.scopeKey!==scopeKey)throw new CanvasPermissionDenied();
  const records=z.array(fact).max(MAX_RECORDS).parse(row.records);
  if(chars(records)>CAP||new Set(records.map(r=>r.id)).size!==records.length||!Number.isSafeInteger(row.version)||row.version<1)throw new CanvasInvalid("Invalid stored memory");
  return {version:row.version,records};
}
/** Both scopes are private to the verified account, and the active board is
 * authorized even for global memory in a board turn. Viewers may manage their
 * own facts but cannot read or modify another member's facts. */
export async function listAssistantMemory(db:Db,accountId:string,boardId:string){
  validateContext(accountId,boardId);
  const read=await db.serializableTransaction(async tx=>{
    await checkAccess(tx,boardId,accountId,false);
    return {accountId,boardId,board:await bucket(tx,accountId,boardId),global:await bucket(tx,accountId,"global")};
  });
  return read.value;
}
export async function mutateAssistantMemory(db:Db,accountId:string,boardId:string,input:MemoryCommand):Promise<Result>{
  validateContext(accountId,boardId);
  const command=memoryCommandSchema.parse(input),scopeKey=command.scope==="board"?boardId:"global";
  const bucketId=keyFor(accountId,scopeKey);
  const receiptId=idFor("assistant-memory-receipt-v1",accountId,scopeKey,command.requestId);
  const fingerprint=hash({scopeKey,expectedVersion:command.expectedVersion,change:command.change});
  try{
    const write=await db.serializableTransaction(async(tx):Promise<{result:Result;wrote:boolean}>=>{
      await checkAccess(tx,boardId,accountId,false);
      const current=await bucket(tx,accountId,scopeKey);
      const prior=await tx.one(app.assistantMemoryReceipts.where({id:receiptId}));
      if(prior){
        if(prior.accountId!==accountId||prior.scopeKey!==scopeKey||prior.requestId!==command.requestId||prior.fingerprint!==fingerprint)throw new AssistantMemoryConflict("REQUEST_ID_CONFLICT");
        if(prior.committedVersion!==current.version)throw new AssistantMemoryConflict("RECEIPT_STALE");
        return {result:{ok:true,...current,recordId:prior.recordId,replayed:true},wrote:false};
      }
      if(current.version!==command.expectedVersion)throw new AssistantMemoryConflict("STALE_STATE");
      const op=command.change,now=Date.now(),records=structuredClone(current.records);
      let recordId=op.id,changed=false;
      if(op.kind==="add"){
        const existing=records.find(r=>bodyKey(r.body)===bodyKey(op.fields.body));
        if(existing)recordId=existing.id;
        else{
          if(records.some(r=>r.id===op.id))throw new AssistantMemoryConflict("REQUEST_ID_CONFLICT");
          records.push({id:op.id,...op.fields,createdAt:now,updatedAt:now});changed=true;
        }
      }else{
        const i=records.findIndex(r=>r.id===op.id);
        if(i<0)return {result:{ok:false,reason:"not_found"},wrote:false};
        if(op.kind==="delete"){records.splice(i,1);changed=true;}
        else{
          const previous=records[i]!,next:Fact={...previous,
            kind:op.fields.kind??previous.kind,title:op.fields.title??previous.title,
            summary:op.fields.summary??previous.summary,body:op.fields.body??previous.body};
          if(hash(previous)!==hash(next)){records[i]={...next,updatedAt:now};changed=true;}
        }
      }
      if(chars(records)>CAP||records.length>MAX_RECORDS)return {result:{ok:false,reason:"over_cap",entries:current.records},wrote:false};
      const version=current.version+(changed?1:0);
      if(changed){
        const fields={accountId,scopeKey,version,records:records as unknown as JsonValue};
        if(current.version===0)tx.insert(app.assistantMemoryBuckets,fields,{id:bucketId});
        else tx.update(app.assistantMemoryBuckets,bucketId,{version,records:fields.records});
      }
      tx.insert(app.assistantMemoryReceipts,{accountId,scopeKey,requestId:command.requestId,fingerprint,committedVersion:version,recordId},{id:receiptId});
      return {result:{ok:true,version,records,recordId,replayed:false},wrote:true};
    });
    if(write.value.wrote)await write.wait({timeoutMs:10000});
    return write.value.result;
  }catch(error){
    if(error instanceof WriteWaitTimeoutError)throw new AssistantMemoryConflict("COMMIT_OUTCOME_UNKNOWN");
    if(error instanceof PersistedWriteRejectedError&&["transaction_conflict","serialization_conflict"].includes(error.code))throw new AssistantMemoryConflict("STALE_STATE");
    throw error;
  }
}
