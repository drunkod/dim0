/** Server-only canonical private assistant threads. No board entity or credential storage. */
import { createHash } from "node:crypto";
import { PersistedWriteRejectedError, WriteWaitTimeoutError, type Db, type JsonValue } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { CanvasConflict,checkAccess } from "./canvas-entity-service.ts";
import {adoptedMessageId,parseAdoptionTranscriptCapture,adoptionTranscripts,stableAdoptionTranscript,type AdoptionTranscript,type AdoptionTranscriptCapture} from "@patchboard/jazz-schema/adoption-transcript";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const requestPattern=/^[A-Za-z0-9_-]{1,128}$/;
const MAX_TRANSCRIPT=2*1024*1024,MAX_MESSAGE=MAX_TRANSCRIPT,MAX_MESSAGES=500,MAX_BATCH=32;
export class AssistantThreadConflict extends Error {
  constructor(readonly code:"STALE_STATE"|"REQUEST_ID_CONFLICT"|"RECEIPT_STALE"|"THREAD_ID_CONFLICT"|"COMMIT_OUTCOME_UNKNOWN") { super(code); this.name="AssistantThreadConflict"; }
}
export class AssistantThreadInvalid extends Error {
  constructor(readonly code:string) { super(code); this.name="AssistantThreadInvalid"; }
}
type ThreadRow={id:string;accountId:string;scopeKey:string;label:string;version:number;nextOrder:number;createdAtEpochMs:number;updatedAtEpochMs:number;deleted:boolean;attachedBoardId?:string};
type SafeMessage={id:string;role:"user"|"assistant"|"system";content:{markdown:string};chatUid:string;properties:Record<string,JsonValue>;createdAt?:string;updatedAt?:string;deletedAt?:string;sentAt?:string;isDeepResearch?:boolean};
const digest=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const hashId=(namespace:string,...parts:string[])=>{
  const b=createHash("sha256").update(namespace).update("\0").update(parts.join("\0")).digest().subarray(0,16);
  b[6]=(b[6]!&15)|80;b[8]=(b[8]!&63)|128;const h=b.toString("hex");
  return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
};
function account(value:string){if(typeof value!=="string"||!uuid.test(value))throw new AssistantThreadInvalid("INVALID_ACCOUNT_ID");}
function scope(value:string){if(value!=="global"&&!uuid.test(value))throw new AssistantThreadInvalid("INVALID_SCOPE_KEY");}
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
function json(value:unknown,depth=0):boolean {
  if(depth>32)return false;
  if(value===null||typeof value==="string"||typeof value==="boolean")return true;
  if(typeof value==="number")return Number.isFinite(value);
  if(Array.isArray(value))return value.every(v=>json(v,depth+1));
  if(record(value))return Object.entries(value).every(([k,v])=>!["apiKey","providerKey","authorization","image_url","images"].includes(k)&&json(v,depth+1));
  return false;
}
function validateMessage(input:unknown,threadId:string,adoption=false):SafeMessage {
  if(!record(input))throw new AssistantThreadInvalid("INVALID_MESSAGE");
  const m=input;
  const allowed=new Set(["id","role","content","chatUid","properties","createdAt","updatedAt","deletedAt","sentAt","isDeepResearch"]);
  if(Object.keys(m).some(k=>!allowed.has(k))||typeof m.id!=="string"||!(adoption?adoptedMessageId(m.id):uuid.test(m.id))||
    !["user","assistant","system"].includes(String(m.role))||m.chatUid!==threadId||!record(m.content)||
    Object.keys(m.content).length!==1||typeof m.content.markdown!=="string"||!record(m.properties))
    throw new AssistantThreadInvalid("INVALID_MESSAGE");
  const props=m.properties;
  if(Object.keys(props).some(k=>k!=="context"&&k!=="reasoning")||!json(props))throw new AssistantThreadInvalid("INVALID_MESSAGE_PROPERTIES");
  if(props.context!==undefined&&(!record(props.context)||props.context.type!=="text"||typeof props.context.text!=="string"||Object.keys(props.context).length!==2))
    throw new AssistantThreadInvalid("INVALID_MESSAGE_CONTEXT");
  if(props.reasoning!==undefined&&(!record(props.reasoning)||props.reasoning.type!=="reasoning"||!Array.isArray(props.reasoning.reasoning)||Object.keys(props.reasoning).length!==2))
    throw new AssistantThreadInvalid("INVALID_MESSAGE_REASONING");
  for(const key of ["createdAt","updatedAt","deletedAt","sentAt"])if(m[key]!==undefined&&(typeof m[key]!=="string"||m[key].length>64))throw new AssistantThreadInvalid("INVALID_MESSAGE");
  if(m.isDeepResearch!==undefined&&typeof m.isDeepResearch!=="boolean")throw new AssistantThreadInvalid("INVALID_MESSAGE");
  const safe=structuredClone(m) as SafeMessage;
  if(Buffer.byteLength(JSON.stringify(safe),"utf8")>MAX_MESSAGE)throw new AssistantThreadInvalid("MESSAGE_TOO_LARGE");
  return safe;
}
/** Stage a prevalidated, account-private thread inside the board adoption
 * transaction. The board adoption receipt, not a second thread-create request,
 * is the exact replay identity for this atomic write. */
export function prepareAdoptedAssistantTranscript(raw:unknown):AdoptionTranscriptCapture{
  const capture=parseAdoptionTranscriptCapture(raw);
  for(const transcript of adoptionTranscripts(capture))for(const message of transcript.messages)validateMessage(message,transcript.threadId,true);
  return capture;
}
type AdoptionTx=Parameters<Parameters<Db["serializableTransaction"]>[0]>[0];
export async function stageAdoptedAssistantTranscript(tx:AdoptionTx,accountId:string,boardId:string,capture:AdoptionTranscriptCapture){
  account(accountId);scope(boardId);
  // One transaction owns every row. Do not commit the first conversation
  // separately; any collision (including on the second) aborts all writes.
  for(const transcript of adoptionTranscripts(capture))await stageOneAdoptedTranscript(tx,accountId,boardId,transcript);
}
async function stageOneAdoptedTranscript(tx:AdoptionTx,accountId:string,boardId:string,transcript:AdoptionTranscript){
  const {threadId,label,createdAtEpochMs,updatedAtEpochMs,messages}=transcript;
  if(await tx.one(app.assistantChatThreads.where({id:threadId})))throw new CanvasConflict();
  const staged=messages.map((message,order)=>({id:hashId("assistant-chat-message",accountId,threadId,message.id),messageId:message.id,order,message:validateMessage(message,threadId,true) as unknown as JsonValue}));
  for(const row of staged)if(await tx.one(app.assistantChatMessages.where({id:row.id})))throw new CanvasConflict();
  tx.insert(app.assistantChatThreads,{accountId,scopeKey:boardId,label,version:1,nextOrder:messages.length,createdAtEpochMs,updatedAtEpochMs,deleted:false,attachedBoardId:""},{id:threadId});
  for(const {id,...row} of staged)tx.insert(app.assistantChatMessages,{accountId,threadId,...row},{id});
}
/** Exact owner thread fence for reconciliation and final cutover, including
 * page-tagged document captures. Never return another account's transcript. */
export async function assertAdoptedAssistantTranscript(reader:Pick<Db,"one"|"all">,accountId:string,boardId:string,capture:AdoptionTranscriptCapture){
  const transcripts=adoptionTranscripts(capture);
  const rows=await reader.all(app.assistantChatThreads.where({accountId,scopeKey:boardId,deleted:false}));
  if(rows.length!==transcripts.length)throw new CanvasConflict();
  for(const transcript of transcripts){
  const row=rows.find(candidate=>candidate.id===transcript.threadId);
  if(!row||row.accountId!==accountId||row.scopeKey!==boardId||
    row.version!==1||row.nextOrder!==transcript.messages.length||row.label!==transcript.label||
    row.createdAtEpochMs!==transcript.createdAtEpochMs||row.updatedAtEpochMs!==transcript.updatedAtEpochMs||row.attachedBoardId)
    throw new CanvasConflict();
  const messages=(await reader.all(app.assistantChatMessages.where({accountId,threadId:row.id}))).sort((a,b)=>a.order-b.order);
  if(messages.length!==transcript.messages.length||messages.some((m,index)=>m.order!==index||m.messageId!==transcript.messages[index]!.id||
    m.id!==hashId("assistant-chat-message",accountId,row.id,m.messageId)||stableAdoptionTranscript(m.message)!==stableAdoptionTranscript(transcript.messages[index])))
    throw new CanvasConflict();
  }
}
async function authorize(db:Pick<Db,"one">,scopeKey:string,accountId:string){if(scopeKey!=="global")await checkAccess(db,scopeKey,accountId,false);}
const publicRow=(r:ThreadRow)=>({threadId:r.id,scopeKey:r.scopeKey,label:r.label,version:r.version,nextOrder:r.nextOrder,createdAtEpochMs:r.createdAtEpochMs,updatedAtEpochMs:r.updatedAtEpochMs,deleted:r.deleted,attachedBoardId:r.attachedBoardId||null});
const exactReceipt=(prior:{accountId:string;threadId:string;requestId:string;fingerprint:string;committedVersion:number},current:ThreadRow,accountId:string,requestId:string,fingerprint:string)=>{
  if(prior.accountId!==accountId||prior.threadId!==current.id||prior.requestId!==requestId||prior.fingerprint!==fingerprint)throw new AssistantThreadConflict("REQUEST_ID_CONFLICT");
  if(prior.committedVersion!==current.version)throw new AssistantThreadConflict("RECEIPT_STALE");
};
async function retryTransaction<T>(apply:()=>Promise<T>):Promise<T>{
  for(let n=0;n<2;n++){
    try{return await apply();}catch(e){
      if(e instanceof WriteWaitTimeoutError)throw new AssistantThreadConflict("COMMIT_OUTCOME_UNKNOWN");
      if(!(e instanceof PersistedWriteRejectedError)||!["transaction_conflict","serialization_conflict"].includes(e.code))throw e;
      if(n===1)throw new AssistantThreadConflict("STALE_STATE");
    }
  }
  throw new AssistantThreadConflict("STALE_STATE");
}
/** Create once. The immutable request receipt prevents a lost response from duplicating a thread. */
export async function createAssistantThread(db:Db,accountId:string,input:{threadId:string;scopeKey:string;label:string;requestId:string;attachedBoardId?:string|undefined}) {
  account(accountId);scope(input.scopeKey);
  if(!uuid.test(input.threadId)||!requestPattern.test(input.requestId)||typeof input.label!=="string"||input.label.length>120)throw new AssistantThreadInvalid("INVALID_THREAD");
  if(input.attachedBoardId!==undefined&&(input.scopeKey!=="global"||!uuid.test(input.attachedBoardId)))throw new AssistantThreadInvalid("INVALID_ATTACHMENT");
  const receiptId=hashId("assistant-chat-receipt",accountId,input.threadId,input.requestId),fingerprint=digest({kind:"create",scopeKey:input.scopeKey,label:input.label,...(input.attachedBoardId?{attachedBoardId:input.attachedBoardId}:{})});
  return retryTransaction(async()=>{
    const write=await db.serializableTransaction(async tx=>{
      await authorize(tx,input.scopeKey,accountId);
      const current=await tx.one(app.assistantChatThreads.where({id:input.threadId}));
      const prior=await tx.one(app.assistantChatReceipts.where({id:receiptId}));
      if(current){
        if(current.accountId!==accountId||current.scopeKey!==input.scopeKey||!prior)throw new AssistantThreadConflict("THREAD_ID_CONFLICT");
        exactReceipt(prior,current,accountId,input.requestId,fingerprint);
        return {thread:publicRow(current),replayed:true};
      }
      if(prior)throw new AssistantThreadConflict("THREAD_ID_CONFLICT");
      if(input.attachedBoardId)await checkAccess(tx,input.attachedBoardId,accountId,false);
      const now=Date.now();
      const row={id:input.threadId,accountId,scopeKey:input.scopeKey,label:input.label,version:1,nextOrder:0,createdAtEpochMs:now,updatedAtEpochMs:now,deleted:false,attachedBoardId:input.attachedBoardId??""};
      const {id,...fields}=row;
      tx.insert(app.assistantChatThreads,fields,{id});
      tx.insert(app.assistantChatReceipts,{accountId,threadId:id,requestId:input.requestId,fingerprint,committedVersion:1},{id:receiptId});
      return {thread:publicRow(row),replayed:false};
    });
    if(!write.value.replayed)await write.wait({timeoutMs:10000});
    return write.value;
  });
}
export async function listAssistantThreads(db:Db,accountId:string,scopeKey:string,offset=0,limit=100) {
  account(accountId);scope(scopeKey);
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>100)throw new AssistantThreadInvalid("INVALID_PAGE");
  const read=await db.serializableTransaction(async tx=>{
    await authorize(tx,scopeKey,accountId);
    const rows=await tx.all(app.assistantChatThreads.where({accountId,scopeKey,deleted:false}).orderBy("updatedAtEpochMs","desc").orderBy("id","asc").offset(offset).limit(limit+1));
    return {threads:rows.slice(0,limit).map(publicRow),nextOffset:rows.length>limit?offset+limit:null};
  });
  return read.value;
}
export async function readAssistantThread(db:Db,accountId:string,threadId:string) {
  account(accountId);if(!uuid.test(threadId))throw new AssistantThreadInvalid("INVALID_THREAD_ID");
  const read=await db.serializableTransaction(async tx=>{
    const row=await tx.one(app.assistantChatThreads.where({id:threadId}));
    if(!row||row.accountId!==accountId)throw new AssistantThreadInvalid("THREAD_NOT_FOUND");
    await authorize(tx,row.scopeKey,accountId);
    if(row.deleted)return {thread:publicRow(row),messages:[]};
    const messages=await tx.all(app.assistantChatMessages.where({accountId,threadId}).orderBy("order","asc").limit(MAX_MESSAGES+1));
    if(messages.length>MAX_MESSAGES||Buffer.byteLength(JSON.stringify(messages.map(m=>m.message)))>MAX_TRANSCRIPT)throw new AssistantThreadInvalid("TRANSCRIPT_TOO_LARGE");
    return {thread:publicRow(row),messages:messages.map(m=>m.message)};
  });
  return read.value;
}
type Change={kind:"merge";messages:unknown[]}|{kind:"rename";label:string}|{kind:"delete"}|{kind:"attach";boardId:string|null};
type NormalizedChange={kind:"merge";messages:SafeMessage[]}|{kind:"rename";label:string}|{kind:"delete"}|{kind:"attach";boardId:string|null};
/** CAS-merge by message ID. A conflict never discards another turn or resurrects a deleted thread. */
export async function mutateAssistantThread(db:Db,accountId:string,input:{threadId:string;expectedVersion:number;requestId:string;change:Change}) {
  account(accountId);
  if(!uuid.test(input.threadId)||!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<1||input.expectedVersion>=Number.MAX_SAFE_INTEGER||!requestPattern.test(input.requestId))throw new AssistantThreadInvalid("INVALID_COMMAND");
  const change=input.change;
  let normalized:NormalizedChange;
  if(change.kind==="merge"){
    if(!Array.isArray(change.messages)||change.messages.length<1||change.messages.length>MAX_BATCH)throw new AssistantThreadInvalid("INVALID_BATCH");
    normalized={kind:"merge",messages:change.messages.map(m=>validateMessage(m,input.threadId))};
    if(new Set(normalized.messages.map(m=>m.id)).size!==normalized.messages.length)throw new AssistantThreadInvalid("DUPLICATE_MESSAGE_ID");
  }else if(change.kind==="rename"){
    if(typeof change.label!=="string"||change.label.length>120)throw new AssistantThreadInvalid("INVALID_LABEL");
    normalized={kind:"rename",label:change.label};
  }else if(change.kind==="delete")normalized={kind:"delete"};
  else if(change.kind==="attach"){
    if(change.boardId!==null&&(typeof change.boardId!=="string"||!uuid.test(change.boardId)))throw new AssistantThreadInvalid("INVALID_ATTACHMENT");
    normalized={kind:"attach",boardId:change.boardId};
  }
  else throw new AssistantThreadInvalid("INVALID_CHANGE");
  const fingerprint=digest({expectedVersion:input.expectedVersion,change:normalized});
  const receiptId=hashId("assistant-chat-receipt",accountId,input.threadId,input.requestId);
  return retryTransaction(async()=>{
    const txResult=await db.serializableTransaction(async tx=>{
      const current=await tx.one(app.assistantChatThreads.where({id:input.threadId}));
      if(!current||current.accountId!==accountId)throw new AssistantThreadInvalid("THREAD_NOT_FOUND");
      // A revoked board member may still erase their own private conversation.
      if(normalized.kind!=="delete")await authorize(tx,current.scopeKey,accountId);
      const prior=await tx.one(app.assistantChatReceipts.where({id:receiptId}));
      if(prior){exactReceipt(prior,current,accountId,input.requestId,fingerprint);return {thread:publicRow(current),replayed:true};}
      if(current.version!==input.expectedVersion)throw new AssistantThreadConflict("STALE_STATE");
      if(current.deleted)throw new AssistantThreadInvalid("THREAD_DELETED");
      if(normalized.kind==="attach"){
        if(current.scopeKey!=="global")throw new AssistantThreadInvalid("INVALID_ATTACHMENT_SCOPE");
        if(normalized.boardId)await checkAccess(tx,normalized.boardId,accountId,false);
      }
      const next={...current,version:current.version+1,updatedAtEpochMs:Date.now()};
      if(normalized.kind==="rename")next.label=normalized.label;
      if(normalized.kind==="attach")next.attachedBoardId=normalized.boardId??"";
      if(normalized.kind==="delete"){next.deleted=true;next.attachedBoardId="";}
      if(normalized.kind==="merge"){
        const existing=await tx.all(app.assistantChatMessages.where({accountId,threadId:input.threadId}).limit(MAX_MESSAGES+1));
        const byId=new Map(existing.map(m=>[m.messageId,m]));
        const final=new Map(existing.map(m=>[m.messageId,m.message]));
        for(const m of normalized.messages)final.set(m.id,m as unknown as JsonValue);
        if(final.size>MAX_MESSAGES||Buffer.byteLength(JSON.stringify([...final.values()]))>MAX_TRANSCRIPT)throw new AssistantThreadInvalid("TRANSCRIPT_TOO_LARGE");
        let order=current.nextOrder;
        for(const m of normalized.messages){
          const old=byId.get(m.id),message=m as unknown as JsonValue;
          if(old){
            if((old.message as SafeMessage).role!==m.role)throw new AssistantThreadInvalid("MESSAGE_ROLE_IMMUTABLE");
            tx.update(app.assistantChatMessages,old.id,{message});
          }else{
            if(order>=MAX_MESSAGES)throw new AssistantThreadInvalid("TRANSCRIPT_TOO_LARGE");
            tx.insert(app.assistantChatMessages,{accountId,threadId:input.threadId,messageId:m.id,order:order++,message},{id:hashId("assistant-chat-message",accountId,input.threadId,m.id)});
          }
        }
        next.nextOrder=order;
      }
      if(normalized.kind==="delete")for(const message of await tx.all(app.assistantChatMessages.where({accountId,threadId:input.threadId})))tx.delete(app.assistantChatMessages,message.id);
      tx.update(app.assistantChatThreads,input.threadId,{version:next.version,nextOrder:next.nextOrder,label:next.label,updatedAtEpochMs:next.updatedAtEpochMs,deleted:next.deleted,attachedBoardId:next.attachedBoardId??""});
      tx.insert(app.assistantChatReceipts,{accountId,threadId:input.threadId,requestId:input.requestId,fingerprint,committedVersion:next.version},{id:receiptId});
      return {thread:publicRow(next),replayed:false};
    });
    if(!txResult.value.replayed)await txResult.wait({timeoutMs:10000});
    return txResult.value;
  });
}
