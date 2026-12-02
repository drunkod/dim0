/** Server-only Jazz storage for canonical per-account locale preferences and receipts. */
import { createHash } from "node:crypto";
import { PersistedWriteRejectedError,type Db } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { normalizedAccountLocale } from "@patchboard/account-domain/profile";
import {
  ProfileConflict, type AccountPreferences, type UpdatePreferences,
  type UpdatedPreferences,
} from "./profile-preferences.ts";

const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function accountUuid(accountId:string):void {
  if (!uuidPattern.test(accountId)) throw new Error("INVALID_ACCOUNT_ID");
}
function deterministicId(namespace:string,...parts:string[]):string {
  const hash=createHash("sha256").update(`dim0:${namespace}:v1\0`);
  for (const part of parts) hash.update(part).update("\0");
  const bytes=hash.digest().subarray(0,16);
  bytes[6]=(bytes[6]!&0x0f)|0x50;
  bytes[8]=(bytes[8]!&0x3f)|0x80;
  const hex=bytes.toString("hex");
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
function fingerprint(input:UpdatePreferences,locale:string):string {
  return createHash("sha256").update(JSON.stringify({locale,expectedVersion:input.expectedVersion})).digest("hex");
}
function validateCommand(input:UpdatePreferences,now:number):string {
  const locale=normalizedAccountLocale(input.locale);
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(input.requestId) ||
      !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion<0 ||
      !Number.isSafeInteger(now) || now<0) throw new Error("INVALID_PREFERENCE_REQUEST");
  return locale;
}
type Snapshot=Readonly<{
  preferences:AccountPreferences|null; updatedAtEpochMs:number|null;
  receipts:readonly Readonly<{requestId:string;fingerprint:string;version:number;locale:string;changed:boolean}>[];
  activity:readonly Readonly<{requestId:string;at:number;detail:Readonly<{from:string;to:string;version:number}>}>[];
}>;

/** Reads the account's stored locale without creating a default Jazz row. */
export async function readJazzAccountPreferences(db:Db,accountId:string):Promise<AccountPreferences> {
  accountUuid(accountId);
  const row=await db.one(app.accountPreferences.where({id:deterministicId("account-preferences",accountId)}));
  return row ? {locale:row.locale,version:row.version} : {locale:"en",version:0};
}

/** Applies one idempotent locale command and its audit data in one Jazz transaction. */
export async function updateJazzAccountPreferences(
  db:Db,accountId:string,input:UpdatePreferences,nowEpochMs=Date.now()
):Promise<UpdatedPreferences> {
  accountUuid(accountId);
  const locale=validateCommand(input,nowEpochMs);
  const prefId=deterministicId("account-preferences",accountId);
  const receiptId=deterministicId("account-preference-receipt",accountId,input.requestId);
  const activityId=deterministicId("account-preference-activity",accountId,input.requestId);
  const digest=fingerprint(input,locale);
  // A concurrent serializable commit may be rejected by the authority after
  // staging. Retry only the exact immutable command, never rebase its version.
  for(let attempt=0;attempt<2;attempt++){
    try{
    const write=await db.serializableTransaction(async tx=>{
    const stored=await tx.one(app.accountPreferences.where({id:prefId}));
    const before:AccountPreferences=stored?{locale:stored.locale,version:stored.version}:{locale:"en",version:0};
    const prior=await tx.one(app.accountPreferenceReceipts.where({id:receiptId}));
    if(prior){
      if(prior.fingerprint!==digest)throw new ProfileConflict("REQUEST_ID_CONFLICT");
      if(prior.version!==before.version)throw new ProfileConflict("RECEIPT_STALE");
      return {locale:before.locale,version:before.version,changed:prior.changed};
    }
    if(before.version!==input.expectedVersion)throw new ProfileConflict("STALE_STATE");
    const changed=before.locale!==locale;
    const version=changed?before.version+1:before.version;
    if(changed){
      if(stored)tx.update(app.accountPreferences,prefId,{locale,version,updatedAtEpochMs:nowEpochMs});
      else tx.insert(app.accountPreferences,{accountId,locale,version,updatedAtEpochMs:nowEpochMs},{id:prefId});
      tx.insert(app.accountPreferenceActivity,{accountId,requestId:input.requestId,
        occurredAtEpochMs:nowEpochMs,eventType:"account.locale.changed",
        detail:{from:before.locale,to:locale,version}},{id:activityId});
    }
    tx.insert(app.accountPreferenceReceipts,{accountId,requestId:input.requestId,
      fingerprint:digest,version,locale,changed},{id:receiptId});
    return {locale,version,changed};
  });
  await write.wait({timeoutMs:10000});
  return write.value;
    }catch(error){
      if(!(error instanceof PersistedWriteRejectedError)||!["transaction_conflict","serialization_conflict"].includes(error.code))throw error;
      if(attempt===1)throw new ProfileConflict("STALE_STATE");
    }
  }
  throw new ProfileConflict("STALE_STATE");
}

/** Lists only this account's newest locale activity, with deterministic tie ordering. */
export async function listJazzAccountActivity(db:Db,accountId:string):Promise<{events:{type:string;at:number;detail:unknown}[]}> {
  accountUuid(accountId);
  const rows=await db.all(app.accountPreferenceActivity.where({accountId}));
  rows.sort((a,b)=>b.occurredAtEpochMs-a.occurredAtEpochMs||a.id.localeCompare(b.id));
  return {events:rows.slice(0,50).map(row=>({type:row.eventType,at:row.occurredAtEpochMs,detail:row.detail}))};
}

/** Imports a validated legacy snapshot once on an isolated compatibility copy. */
export async function importJazzAccountPreferenceSnapshot(db:Db,accountId:string,snapshot:Snapshot):Promise<void> {
  accountUuid(accountId);
  const prefs=snapshot.preferences;
  if(prefs){
    if(normalizedAccountLocale(prefs.locale)!==prefs.locale||!Number.isSafeInteger(prefs.version)||prefs.version<0||
      !Number.isSafeInteger(snapshot.updatedAtEpochMs)||snapshot.updatedAtEpochMs!<0)
      throw new Error("INVALID_PROFILE_IMPORT");
  }else if(snapshot.updatedAtEpochMs!==null)throw new Error("INVALID_PROFILE_IMPORT");
  const requests=new Set<string>();
  for(const receipt of snapshot.receipts){
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(receipt.requestId)||requests.has(receipt.requestId)||
      !/^[a-f0-9]{64}$/.test(receipt.fingerprint)||!Number.isSafeInteger(receipt.version)||receipt.version<0||
      receipt.version>(prefs?.version??0)||normalizedAccountLocale(receipt.locale)!==receipt.locale||
      (!prefs&&(receipt.changed||receipt.locale!=="en"))||typeof receipt.changed!=="boolean")
      throw new Error("INVALID_PROFILE_IMPORT");
    requests.add(receipt.requestId);
  }
  const eventIds=new Set<string>();
  for(const event of snapshot.activity){
    const receipt=snapshot.receipts.find(r=>r.requestId===event.requestId);
    if(eventIds.has(event.requestId)||!receipt||!receipt.changed||!Number.isSafeInteger(event.at)||event.at<0||
      normalizedAccountLocale(event.detail.from)!==event.detail.from||
      normalizedAccountLocale(event.detail.to)!==event.detail.to||event.detail.version!==receipt.version||
      event.detail.to!==receipt.locale||event.detail.from===event.detail.to)throw new Error("INVALID_PROFILE_IMPORT");
    eventIds.add(event.requestId);
  }
  if(snapshot.receipts.some(r=>r.changed&&!eventIds.has(r.requestId)))throw new Error("INVALID_PROFILE_IMPORT");
  const prefId=deterministicId("account-preferences",accountId);
  const write=await db.serializableTransaction(async tx=>{
    const existingPrefs=await tx.one(app.accountPreferences.where({id:prefId}));
    const receipts=await tx.all(app.accountPreferenceReceipts.where({accountId}));
    const activity=await tx.all(app.accountPreferenceActivity.where({accountId}));
    if(existingPrefs||receipts.length||activity.length)throw new Error("PROFILE_IMPORT_ALREADY_INITIALIZED");
    const stored=prefs??{locale:"en",version:0};
    tx.insert(app.accountPreferences,{accountId,locale:stored.locale,version:stored.version,
      updatedAtEpochMs:snapshot.updatedAtEpochMs??0},{id:prefId});
    for(const r of snapshot.receipts)tx.insert(app.accountPreferenceReceipts,{accountId,...r},{
      id:deterministicId("account-preference-receipt",accountId,r.requestId)});
    for(const e of snapshot.activity)tx.insert(app.accountPreferenceActivity,{accountId,
      requestId:e.requestId,occurredAtEpochMs:e.at,eventType:"account.locale.changed",detail:e.detail},{
      id:deterministicId("account-preference-activity",accountId,e.requestId)});
  });
  await write.wait({timeoutMs:10000});
}
