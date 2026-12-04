import {z} from "zod";
import {PersistedWriteRejectedError,WriteWaitTimeoutError,type Db} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {uuidFromHash} from "./canvas-commit-identity.ts";

/** Fresh-account topic metadata only; no model, enrichment or newsletter generation. */
const topicId=/^(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i;
export const createTopicSubscriptionInput=z.object({
  uid:z.string().regex(topicId),topic:z.string().trim().min(1).max(2000),
  rawDescription:z.string().max(4000).optional(),
}).strict();
type TopicRow={accountId:string;subscriptionId:string;topic:string;rawDescription:string;createdAtEpochMs:number;updatedAtEpochMs:number};
export class TopicSubscriptionConflict extends Error{
  constructor(readonly code:"TOPIC_ID_CONFLICT"|"COMMIT_OUTCOME_UNKNOWN"){super(code);this.name="TopicSubscriptionConflict";}
}
const projection=(row:TopicRow)=>({
  id:row.subscriptionId,type:"subscription" as const,userUid:row.accountId,
  label:{markdown:row.topic},
  properties:row.rawDescription?{rawDescription:{type:"text" as const,text:row.rawDescription}}:{},
  createdAt:new Date(row.createdAtEpochMs).toISOString(),updatedAt:new Date(row.updatedAtEpochMs).toISOString(),
});
export async function listTopicSubscriptions(db:Db,accountId:string){
  const read=await db.serializableTransaction(async tx=>{
    const rows=await tx.all(app.topicSubscriptions.where({accountId}));
    return rows.sort((a,b)=>b.createdAtEpochMs-a.createdAtEpochMs||a.subscriptionId.localeCompare(b.subscriptionId)).map(projection);
  });
  return {accountId,subscriptions:read.value};
}
/** UID is the immutable create identity inside the authenticated account.
 * Exact retry returns the saved row; different input under the same ID conflicts.
 * A second account has its own identity namespace, even for an identical UID. */
export async function createTopicSubscription(db:Db,accountId:string,input:unknown){
  const command=createTopicSubscriptionInput.parse(input);
  const id=uuidFromHash("dim0:topic-subscription:v1",accountId,command.uid.replaceAll("-","").toLowerCase());
  const rawDescription=command.rawDescription??"";
  for(let n=0;n<2;n++){
    try{
      const write=await db.serializableTransaction(async tx=>{
        const current=await tx.one(app.topicSubscriptions.where({id}));
        if(current){
          if(current.accountId!==accountId||current.subscriptionId!==command.uid||current.topic!==command.topic||current.rawDescription!==rawDescription)
            throw new TopicSubscriptionConflict("TOPIC_ID_CONFLICT");
          return {accountId,subscription:projection(current),replayed:true};
        }
        const now=Date.now();
        const row={accountId,subscriptionId:command.uid,topic:command.topic,rawDescription,createdAtEpochMs:now,updatedAtEpochMs:now};
        tx.insert(app.topicSubscriptions,row,{id});
        return {accountId,subscription:projection(row),replayed:false};
      });
      if(!write.value.replayed)await write.wait({timeoutMs:10000});
      return write.value;
    }catch(error){
      if(error instanceof WriteWaitTimeoutError)throw new TopicSubscriptionConflict("COMMIT_OUTCOME_UNKNOWN");
      if(!(error instanceof PersistedWriteRejectedError)||!["transaction_conflict","serialization_conflict"].includes(error.code))throw error;
      if(n===1)throw new TopicSubscriptionConflict("TOPIC_ID_CONFLICT");
    }
  }
  throw new TopicSubscriptionConflict("TOPIC_ID_CONFLICT");
}
