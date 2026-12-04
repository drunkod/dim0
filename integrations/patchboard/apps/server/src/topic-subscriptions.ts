import {createHash} from "node:crypto";
import {z} from "zod";
import {PersistedWriteRejectedError,WriteWaitTimeoutError,type Db} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {uuidFromHash} from "./canvas-commit-identity.ts";
import {newsletterTracker} from "./newsletter-provider.ts";
import {effectiveTopicTracker,emptyTopicTracker,type TopicTracker} from "./topic-tracker.ts";

/** Canonical account-private topic metadata and versioned tracker. */
const topicId=/^(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i;
const topicFields={topic:z.string().trim().min(1).max(2000),rawDescription:z.string().max(4000)};
export const createTopicSubscriptionInput=z.object({
  uid:z.string().regex(topicId),topic:topicFields.topic,rawDescription:topicFields.rawDescription.optional(),
}).strict();
const mutationFields={uid:z.string().regex(topicId),expectedVersion:z.number().int().min(1).max(2147483646),requestId:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)};
export const mutateTopicSubscriptionInput=z.discriminatedUnion("kind",[
  z.object({...mutationFields,kind:z.literal("edit"),...topicFields}).strict(),
  z.object({...mutationFields,kind:z.literal("delete")}).strict(),
  z.object({...mutationFields,kind:z.literal("tracker"),patch:newsletterTracker.pick({description:true,keywords:true,seedSources:true}).partial().strict().refine(patch=>Object.keys(patch).length===1)}).strict(),
]);
type TopicRow={accountId:string;subscriptionId:string;topic:string;rawDescription:string;createdAtEpochMs:number;updatedAtEpochMs:number;version:number;deleted:boolean;createFingerprint:string;trackerJson:string};
export class TopicSubscriptionConflict extends Error{
  constructor(readonly code:"TOPIC_ID_CONFLICT"|"COMMIT_OUTCOME_UNKNOWN"|"STALE_VERSION"|"REQUEST_ID_CONFLICT"|"TOPIC_NOT_FOUND"){super(code);this.name="TopicSubscriptionConflict";}
}
const digest=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const createFingerprint=(uid:string,topic:string,rawDescription:string)=>digest([uid,topic,rawDescription]);
const internalId=(accountId:string,uid:string)=>uuidFromHash("dim0:topic-subscription:v1",accountId,uid.replaceAll("-","").toLowerCase());
export const originalFingerprint=(row:TopicRow)=>{
  if(row.createFingerprint)return row.createFingerprint;
  // Wave62 rows have the additive defaults; only an unmodified live v1 row
  // can supply the original create digest. Never infer it from edited data.
  if(row.version!==1||row.deleted)throw new TopicSubscriptionConflict("TOPIC_ID_CONFLICT");
  return createFingerprint(row.subscriptionId,row.topic,row.rawDescription);
};
const projection=(row:TopicRow,tracker?:TopicTracker)=>({
  id:row.subscriptionId,type:"subscription" as const,userUid:row.accountId,version:row.version,
  label:{markdown:row.topic},
  properties:{...(row.rawDescription?{rawDescription:{type:"text" as const,text:row.rawDescription}}:{}),
    ...(tracker?{description:{type:"text" as const,text:tracker.description},subTopics:{type:"multi_text" as const,texts:tracker.subTopics},
      keywords:{type:"multi_text" as const,texts:tracker.keywords},seedSources:{type:"multi_text" as const,texts:tracker.seedSources}}:{})},
  createdAt:new Date(row.createdAtEpochMs).toISOString(),updatedAt:new Date(row.updatedAtEpochMs).toISOString(),
});
async function retryWrite<T>(run:()=>Promise<T>,exhausted:"TOPIC_ID_CONFLICT"|"STALE_VERSION"):Promise<T>{
  for(let n=0;n<2;n++){
    try{return await run();}
    catch(error){
      if(error instanceof WriteWaitTimeoutError)throw new TopicSubscriptionConflict("COMMIT_OUTCOME_UNKNOWN");
      if(!(error instanceof PersistedWriteRejectedError)||!["transaction_conflict","serialization_conflict"].includes(error.code))throw error;
      if(n===1)throw new TopicSubscriptionConflict(exhausted);
    }
  }
  throw new TopicSubscriptionConflict(exhausted);
}
export async function listTopicSubscriptions(db:Db,accountId:string){
  const read=await db.serializableTransaction(async tx=>{
    const rows=await tx.all(app.topicSubscriptions.where({accountId,deleted:false}));
    return Promise.all(rows.sort((a,b)=>b.createdAtEpochMs-a.createdAtEpochMs||a.subscriptionId.localeCompare(b.subscriptionId)).map(async row=>projection(row,await effectiveTopicTracker(tx,row))));
  });
  return {accountId,subscriptions:read.value};
}
/** The UID is the immutable create identity inside the authenticated account.
 * Reconstruct the original v1 receipt from the verified command and immutable
 * creation time, even when the current topic is edited or tombstoned. */
export async function createTopicSubscription(db:Db,accountId:string,input:unknown){
  const command=createTopicSubscriptionInput.parse(input);
  const id=internalId(accountId,command.uid),rawDescription=command.rawDescription??"";
  const fingerprint=createFingerprint(command.uid,command.topic,rawDescription);
  return retryWrite(async()=>{
    const write=await db.serializableTransaction(async tx=>{
      const current=await tx.one(app.topicSubscriptions.where({id}));
      if(current){
        if(current.accountId!==accountId||current.subscriptionId!==command.uid||originalFingerprint(current)!==fingerprint)
          throw new TopicSubscriptionConflict("TOPIC_ID_CONFLICT");
        const original={...current,topic:command.topic,rawDescription,version:1,deleted:false,updatedAtEpochMs:current.createdAtEpochMs};
        return {accountId,subscription:projection(original),replayed:true};
      }
      const now=Date.now();
      const row={accountId,subscriptionId:command.uid,topic:command.topic,rawDescription,createdAtEpochMs:now,updatedAtEpochMs:now,version:1,deleted:false,createFingerprint:fingerprint,trackerJson:""};
      tx.insert(app.topicSubscriptions,row,{id});
      return {accountId,subscription:projection(row),replayed:false};
    });
    if(!write.value.replayed)await write.wait({timeoutMs:10000});
    return write.value;
  },"TOPIC_ID_CONFLICT");
}
/** One version-checked edit/delete and one immutable receipt in the same
 * transaction. Receipt lookup precedes current version/deletion checks. */
export async function mutateTopicSubscription(db:Db,accountId:string,input:unknown){
  const command=mutateTopicSubscriptionInput.parse(input);
  const id=internalId(accountId,command.uid);
  const receiptId=uuidFromHash("dim0:topic-subscription-mutation:v1",accountId,id,command.requestId);
  const fingerprint=digest(command.kind==="edit"
    ?[command.uid,command.kind,command.expectedVersion,command.topic,command.rawDescription]
    :command.kind==="tracker"?[command.uid,command.kind,command.expectedVersion,command.patch]
    :[command.uid,command.kind,command.expectedVersion]);
  return retryWrite(async()=>{
    const write=await db.serializableTransaction(async tx=>{
      const current=await tx.one(app.topicSubscriptions.where({id}));
      if(!current||current.accountId!==accountId||current.subscriptionId!==command.uid)
        throw new TopicSubscriptionConflict("TOPIC_NOT_FOUND");
      const prior=await tx.one(app.topicSubscriptionReceipts.where({id:receiptId}));
      if(prior){
        if(prior.accountId!==accountId||prior.subscriptionId!==command.uid||prior.requestId!==command.requestId||prior.fingerprint!==fingerprint)
          throw new TopicSubscriptionConflict("REQUEST_ID_CONFLICT");
        return {accountId,subscriptionId:command.uid,version:prior.committedVersion,deleted:prior.deleted,replayed:true};
      }
      if(current.deleted)throw new TopicSubscriptionConflict("TOPIC_NOT_FOUND");
      if(current.version!==command.expectedVersion)throw new TopicSubscriptionConflict("STALE_VERSION");
      const version=current.version+1,deleted=command.kind==="delete";
      const currentTracker=deleted?undefined:await effectiveTopicTracker(tx,current);
      const tracker=command.kind==="tracker"?newsletterTracker.parse({...currentTracker??emptyTopicTracker(current.rawDescription),...command.patch}):currentTracker;
      // Preserve the create identity before changing either mutable field.
      // Keep a tombstone, not an active subscription or a permanent erase claim.
      tx.update(app.topicSubscriptions,id,{
        version,deleted,createFingerprint:originalFingerprint(current),
        topic:command.kind==="edit"?command.topic:deleted?"":current.topic,
        rawDescription:command.kind==="edit"?command.rawDescription:deleted?"":current.rawDescription,
        trackerJson:tracker?JSON.stringify(tracker):"",
        updatedAtEpochMs:Math.max(Date.now(),current.updatedAtEpochMs+1),
      });
      tx.insert(app.topicSubscriptionReceipts,{accountId,subscriptionId:command.uid,requestId:command.requestId,fingerprint,committedVersion:version,deleted},{id:receiptId});
      return {accountId,subscriptionId:command.uid,version,deleted,replayed:false};
    });
    if(!write.value.replayed)await write.wait({timeoutMs:10000});
    return write.value;
  },"STALE_VERSION");
}
