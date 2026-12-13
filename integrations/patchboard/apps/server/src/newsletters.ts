import {createHash} from "node:crypto";
import {z} from "zod";
import {PersistedWriteRejectedError,WriteWaitTimeoutError,type Db,type JsonValue} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";
import {uuidFromHash} from "./canvas-commit-identity.ts";
import {effectiveTopicTracker,savedTopicTracker} from "./topic-tracker.ts";
import {originalFingerprint} from "./topic-subscriptions.ts";
import {generatedNewsletter,newsletterSources,newsletterTracker,NewsletterProviderError,type GeneratedNewsletter,type NewsletterProvider,type NewsletterGenerationInput} from "./newsletter-provider.ts";

export const newsletterId=z.string().regex(/^(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i);
const identityFields={subscriptionId:newsletterId,uid:newsletterId};
export const newsletterCreateInput=z.object(identityFields).strict();
const mutationBase={...identityFields,expectedVersion:z.number().int().min(1).max(2147483646),requestId:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)};
export const newsletterMutationInput=z.discriminatedUnion("kind",[
  z.object({...mutationBase,kind:z.literal("edit"),article:z.string().min(1).max(240000)}).strict(),
  z.object({...mutationBase,kind:z.literal("read"),markedAsRead:z.boolean()}).strict(),
  z.object({...mutationBase,kind:z.literal("delete")}).strict(),
]);
export class NewsletterConflict extends Error{
  constructor(readonly code:"TOPIC_NOT_FOUND"|"ISSUE_NOT_FOUND"|"ISSUE_ID_CONFLICT"|"STALE_VERSION"|"REQUEST_ID_CONFLICT"|"ISSUE_NOT_READY"|"COMMIT_OUTCOME_UNKNOWN"|"PROVIDER_UNAVAILABLE"){super(code);this.name="NewsletterConflict"}
}
type Reader=Pick<Db,"one">;
type Status="pending"|"ready"|"failed"|"deleted";
type IssueRow={accountId:string;subscriptionId:string;issueId:string;topicVersion:number;version:number;status:Status;article:string;sources:JsonValue;tracker:JsonValue;markedAsRead:boolean;failure:string;createdAtEpochMs:number;updatedAtEpochMs:number};
const normal=(id:string)=>id.replaceAll("-","").toLowerCase();
const topicKey=(accountId:string,sub:string)=>uuidFromHash("dim0:topic-subscription:v1",accountId,normal(sub));
const issueKey=(accountId:string,sub:string,uid:string)=>uuidFromHash("dim0:newsletter:v1",accountId,normal(sub),normal(uid));
const digest=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
async function requireTopic(db:Reader,accountId:string,subscriptionId:string){
  const row=await db.one(app.topicSubscriptions.where({id:topicKey(accountId,subscriptionId)}));
  if(!row||row.accountId!==accountId||row.subscriptionId!==subscriptionId||row.deleted)throw new NewsletterConflict("TOPIC_NOT_FOUND");
  return row;
}
const matches=(row:IssueRow,accountId:string,sub:string,uid:string)=>row.accountId===accountId&&row.subscriptionId===sub&&row.issueId===uid;
function summary(row:IssueRow){
  const sources=row.status==="ready"?newsletterSources.parse(row.sources):[];
  return {id:row.issueId,type:"newsfeed" as const,subscriptionId:row.subscriptionId,userUid:row.accountId,version:row.version,
    status:row.status,generated:row.status==="ready",failure:row.failure,
    properties:{newsGrid:{type:"multi_source" as const,sources},markedAsRead:{type:"boolean" as const,boolean:row.markedAsRead}},
    createdAt:new Date(row.createdAtEpochMs).toISOString(),updatedAt:new Date(row.updatedAtEpochMs).toISOString()};
}
function detail(row:IssueRow){
  return {...summary(row),...(row.status==="ready"?{content:{markdown:row.article},tracker:newsletterTracker.parse(row.tracker)}:{})};
}
async function retryWrite<T>(run:()=>Promise<T>):Promise<T>{
  for(let n=0;n<2;n++){
    try{return await run()}
    catch(error){
      if(error instanceof WriteWaitTimeoutError)throw new NewsletterConflict("COMMIT_OUTCOME_UNKNOWN");
      if(!(error instanceof PersistedWriteRejectedError)||!["transaction_conflict","serialization_conflict"].includes(error.code))throw error;
      if(n===1)throw new NewsletterConflict("STALE_VERSION");
    }
  }
  throw new NewsletterConflict("STALE_VERSION");
}
export async function listNewsletters(db:Db,accountId:string,subscriptionId:string){
  newsletterId.parse(subscriptionId);
  const read=await db.serializableTransaction(async tx=>{
    await requireTopic(tx,accountId,subscriptionId);
    const rows=await tx.all(app.newsletterIssues.where({accountId,subscriptionId}));
    return rows.filter(r=>r.status!=="deleted").sort((a,b)=>b.createdAtEpochMs-a.createdAtEpochMs||a.issueId.localeCompare(b.issueId)).map(summary);
  });
  return {accountId,subscriptionId,issues:read.value};
}
export async function readNewsletter(db:Db,accountId:string,subscriptionId:string,uid:string){
  newsletterId.parse(subscriptionId);newsletterId.parse(uid);
  const read=await db.serializableTransaction(async tx=>{
    await requireTopic(tx,accountId,subscriptionId);
    const row=await tx.one(app.newsletterIssues.where({id:issueKey(accountId,subscriptionId,uid)}));
    if(!row||!matches(row,accountId,subscriptionId,uid)||row.status==="deleted")throw new NewsletterConflict("ISSUE_NOT_FOUND");
    return detail(row);
  });
  return {accountId,subscriptionId,issue:read.value};
}
type Receipt={accountId:string;subscriptionId:string;issue:ReturnType<typeof summary>;replayed:boolean};
type Admission={kind:"replay";receipt:Receipt}|{kind:"start";input:NewsletterGenerationInput;topicVersion:number};
/** The durable reservation is the one dispatch authority. No provider work
 * before confirmed commit, and no retry of a pending/failed/deleted issue. */
export async function generateNewsletter(db:Db,accountId:string,input:unknown,provider:NewsletterProvider):Promise<Receipt>{
  const command=newsletterCreateInput.parse(input),{subscriptionId,uid}=command,id=issueKey(accountId,subscriptionId,uid);
  const admission=await retryWrite(async()=>{
    const write=await db.serializableTransaction(async(tx):Promise<Admission>=>{
      const topic=await requireTopic(tx,accountId,subscriptionId);
      const current=await tx.one(app.newsletterIssues.where({id}));
      if(current){
        if(!matches(current,accountId,subscriptionId,uid))throw new NewsletterConflict("ISSUE_ID_CONFLICT");
        return {kind:"replay",receipt:{accountId,subscriptionId,issue:summary(current),replayed:true}};
      }
      if(!provider.configured)throw new NewsletterConflict("PROVIDER_UNAVAILABLE");
      const history=(await tx.all(app.newsletterIssues.where({accountId,subscriptionId}))).filter(r=>r.status==="ready")
        .sort((a,b)=>b.createdAtEpochMs-a.createdAtEpochMs||a.issueId.localeCompare(b.issueId)).slice(0,30);
      const prior=history.find(r=>r.topicVersion===topic.version);
      const seen=new Set<string>(),urls:{url:string;title:string}[]=[];
      for(const row of history)for(const source of newsletterSources.parse(row.sources)){
        if(seen.has(source.url)||urls.length>=3000)continue;seen.add(source.url);urls.push({url:source.url,title:source.title??""});
      }
      // Keep the original pipeline's last 30 issues as URL/title history;
      // only reuse enriched tracking metadata for the exact topic revision.
      const tracker=savedTopicTracker(topic)??(prior?newsletterTracker.parse(prior.tracker):undefined);
      const work:NewsletterGenerationInput={topic:topic.topic,rawDescription:topic.rawDescription,history:urls,...(tracker?{tracker}:{})};
      const now=Date.now();
      tx.insert(app.newsletterIssues,{accountId,subscriptionId,issueId:uid,topicVersion:topic.version,version:1,status:"pending",
        article:"",sources:[],tracker:{},markedAsRead:false,failure:"",createdAtEpochMs:now,updatedAtEpochMs:now},{id});
      return {kind:"start",input:work,topicVersion:topic.version};
    });
    if(write.value.kind==="start")await write.wait({timeoutMs:10000});
    return write.value;
  });
  if(admission.kind==="replay")return admission.receipt;
  let result:GeneratedNewsletter|undefined,failure="";
  try{result=generatedNewsletter.parse(await provider.generate(admission.input))}
  catch(error){failure=error instanceof NewsletterProviderError?error.code:"GENERATION_FAILED"}
  return retryWrite(async()=>{
    const write=await db.serializableTransaction(async tx=>{
      const row=await tx.one(app.newsletterIssues.where({id}));
      if(!row||!matches(row,accountId,subscriptionId,uid))throw new NewsletterConflict("ISSUE_NOT_FOUND");
      if(row.status!=="pending"||row.version!==1)return {accountId,subscriptionId,issue:summary(row),replayed:true};
      const parent=await tx.one(app.topicSubscriptions.where({id:topicKey(accountId,subscriptionId)}));
      const deleted=!parent||parent.accountId!==accountId||parent.subscriptionId!==subscriptionId||parent.deleted;
      const changed=!deleted&&parent.version!==admission.topicVersion;
      const status:Status=deleted?"deleted":changed||!result?"failed":"ready";
      const fields={version:2,status,article:status==="ready"?result!.article:"",sources:status==="ready"?JSON.parse(JSON.stringify(result!.sources)) as JsonValue:[],
        tracker:status==="ready"?result!.tracker:{},markedAsRead:false,
        failure:status==="failed"?(changed?"TOPIC_CHANGED":failure||"GENERATION_FAILED"):"",
        updatedAtEpochMs:Math.max(Date.now(),row.updatedAtEpochMs+1)};
      // First successful enrichment becomes subscription-owned in the same
      // transaction, not just an issue snapshot. Treat this as a topic revision
      // so a pending result or stale editor cannot overwrite the new tracker.
      if(status==="ready"&&parent&&!parent.trackerJson){
        tx.update(app.topicSubscriptions,topicKey(accountId,subscriptionId),{
          trackerJson:JSON.stringify(result!.tracker),version:parent.version+1,
          createFingerprint:originalFingerprint(parent),updatedAtEpochMs:Math.max(Date.now(),parent.updatedAtEpochMs+1),
        });
      }
      tx.update(app.newsletterIssues,id,fields);
      return {accountId,subscriptionId,issue:summary({...row,...fields}),replayed:false};
    });
    if(!write.value.replayed)await write.wait({timeoutMs:10000});
    return write.value;
  });
}
/** A receipt never contains the deleted article. Replays return the original
 * mutation acknowledgement, not an outdated projection inserted into UI.
 * Preserve a legacy topic's effective tracker before clearing its source. */
export async function mutateNewsletter(db:Db,accountId:string,input:unknown){
  const command=newsletterMutationInput.parse(input),{subscriptionId,uid}=command,id=issueKey(accountId,subscriptionId,uid);
  const receiptId=uuidFromHash("dim0:newsletter-mutation:v1",accountId,id,command.requestId),fingerprint=digest(command);
  return retryWrite(async()=>{
    const write=await db.serializableTransaction(async tx=>{
      const topic=await requireTopic(tx,accountId,subscriptionId);
      const row=await tx.one(app.newsletterIssues.where({id}));
      if(!row||!matches(row,accountId,subscriptionId,uid))throw new NewsletterConflict("ISSUE_NOT_FOUND");
      const prior=await tx.one(app.newsletterIssueReceipts.where({id:receiptId}));
      if(prior){
        if(prior.accountId!==accountId||prior.subscriptionId!==subscriptionId||prior.issueId!==uid||prior.requestId!==command.requestId||prior.fingerprint!==fingerprint)
          throw new NewsletterConflict("REQUEST_ID_CONFLICT");
        return {accountId,subscriptionId,issueId:uid,version:prior.committedVersion,deleted:prior.deleted,replayed:true};
      }
      if(row.status==="deleted")throw new NewsletterConflict("ISSUE_NOT_FOUND");
      if(row.version!==command.expectedVersion)throw new NewsletterConflict("STALE_VERSION");
      if(command.kind!=="delete"&&row.status!=="ready")throw new NewsletterConflict("ISSUE_NOT_READY");
      const version=row.version+1,deleted=command.kind==="delete";
      if(deleted&&row.status==="ready"&&row.topicVersion===topic.version&&!topic.trackerJson){
        // Wave65 subscriptions inherited the newest matching ready snapshot.
        // Freeze the displayed value, not necessarily the issue being deleted.
        // The topic projection is unchanged, so keep its version and timestamp.
        const tracker=await effectiveTopicTracker(tx,topic);
        if(tracker)tx.update(app.topicSubscriptions,topicKey(accountId,subscriptionId),{trackerJson:JSON.stringify(tracker)});
      }
      tx.update(app.newsletterIssues,id,{version,updatedAtEpochMs:Math.max(Date.now(),row.updatedAtEpochMs+1),
        ...(command.kind==="edit"?{article:command.article}:command.kind==="read"?{markedAsRead:command.markedAsRead}:
          {status:"deleted" as const,article:"",sources:[],tracker:{},markedAsRead:false,failure:""})});
      tx.insert(app.newsletterIssueReceipts,{accountId,subscriptionId,issueId:uid,requestId:command.requestId,fingerprint,committedVersion:version,deleted},{id:receiptId});
      return {accountId,subscriptionId,issueId:uid,version,deleted,replayed:false};
    });
    if(!write.value.replayed)await write.wait({timeoutMs:10000});
    return write.value;
  });
}
