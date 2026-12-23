/**
 * Server-only, unmounted transaction seam for durable evidence of one Page Save.
 * No generated Jazz table or production grant/claim implementation is assumed.
 */
import { createHash } from "node:crypto";
import { fingerprintInput, parseCommand, type Receipt } from "../page-private-contract.ts";
import type { OriginalPageAttempt, OriginalPageNativeGrant } from "./personal-page-write-reconciliation.ts";

const SCOPE="page:personalize";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const entity=/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const attemptKeys=["leaseId","grantId","admissionId","openedAtMs","subjectId","accountId","boardId",
  "layerId","pageId","membershipEpoch","lifetimeId","requestId","expectedVersion","fingerprint"] as const;
const grantKeys=["clientId","resource","grantVersion"] as const;
type Command=ReturnType<typeof parseCommand>;
type GrantKey=OriginalPageNativeGrant;
type OriginalVerifiedLease=Readonly<{
  attempt:OriginalPageAttempt; grant:GrantKey;
  // Trusted verifier, not POST fields. Offline access is transport metadata only.
  tokenScopes:readonly string[]; expiresAtMs:number;
}>;
export type ClaimedPageSave=Readonly<{
  attempt:OriginalPageAttempt; grant:GrantKey; authorityStoreId:string;
}>;
export type PersistedPageAttemptWitness=Readonly<
  Omit<OriginalPageAttempt,"leaseId"> & GrantKey & {
    /** Physical primary row ID is the original SQL lease UUID, never requestId. */
    id:string; authorityStoreId:string; changed:boolean; version:number; businessReplay:boolean;
  }
>;
export type PageWitnessedSaveResult=
  | {kind:"denied"}
  | {kind:"not-claimed"}
  | {kind:"unknown"}
  | {kind:"confirmed"; receipt:Receipt; witness:PersistedPageAttemptWitness};

type ClaimAuthority=Readonly<{
  authorityStoreId:string;
  /** A durable one-shot claim under the grant/lease SQL lock. Verify exact
   * original grant, its version, Page lifetime and one already-reserved Save.
   * Never claim another lease/rebind to the latest Page identity or release
   * after failure. Acquisition occurs BEFORE any native transaction. */
  claimOnce(verified:OriginalVerifiedLease):ClaimedPageSave|null;
  /** Verify this exact still-admitted reserved write, not a NEW grant or read.
   * Consult authoritative status. An unproved or failed check must deny. */
  correctClaim(claim:ClaimedPageSave):boolean;
}>;
type NativeSavePlan=Readonly<{receipt:Receipt; replay:boolean}>;
type NativeSavePort<Tx>=Readonly<{
  /** Must use the one actual Jazz serializable transaction (no automatic retry) and wait at its
   * authority. No nested or separate store for the witness or business write. */
  serializable<T>(run:(tx:Tx)=>Promise<T>):Promise<{
    value:T; wait(options:{timeoutMs:number}):Promise<unknown>;
  }>;
  /** Private lookup of the exact attempt row in the same TX. */
  readWitness(tx:Tx, originalLeaseId:string):Promise<PersistedPageAttemptWitness|null>;
  /** Verify canonical Page membership/lifetime and stage ordinary CAS + receipt.
   * Replay verifies the existing business receipt and stages NO business change.
   * Never write outside the supplied transaction or acknowledge an HTTP caller. */
  stagePageSave(tx:Tx,claim:ClaimedPageSave,command:Command):Promise<NativeSavePlan>;
  /** Stage a create-only immutable row, keyed by witness.id. Assert absence
   * serializably in the actual authority. Never update/upsert an older marker. */
  stageNewWitness(tx:Tx,witness:PersistedPageAttemptWitness):void;
}>;
const nonblank=(v:unknown):v is string=>typeof v==="string"&&v.trim().length>0;
const re=(v:unknown,p:RegExp):v is string=>typeof v==="string"&&p.test(v);
const posInt=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0;
const sameAttempt=(a:OriginalPageAttempt,b:OriginalPageAttempt)=>attemptKeys.every(k=>a[k]===b[k]);
const sameGrant=(a:GrantKey,b:GrantKey)=>grantKeys.every(k=>a[k]===b[k]);
const validAttempt=(a:OriginalPageAttempt)=>re(a.leaseId,uuid)&&a.admissionId===a.leaseId&&
  nonblank(a.grantId)&&nonblank(a.subjectId)&&posInt(a.openedAtMs)&&re(a.accountId,uuid)&&
  re(a.boardId,uuid)&&re(a.pageId,entity)&&(a.layerId===null||re(a.layerId,entity))&&
  re(a.membershipEpoch,uuid)&&re(a.lifetimeId,uuid)&&re(a.requestId,/^[A-Za-z0-9_-]{1,128}$/)&&
  Number.isSafeInteger(a.expectedVersion)&&a.expectedVersion>=0&&a.expectedVersion<=2147483647&&re(a.fingerprint,/^[a-f0-9]{64}$/);
const validGrant=(g:GrantKey)=>nonblank(g.clientId)&&nonblank(g.resource)&&posInt(g.grantVersion)&&g.grantVersion<=2147483647;
const strict=(scopes:readonly string[])=> Array.isArray(scopes)&&new Set(scopes).size===scopes.length&&
  scopes.includes(SCOPE)&&scopes.every(s=>s===SCOPE||s==="offline_access");
function pinAttempt(a:OriginalPageAttempt):OriginalPageAttempt {
  return Object.freeze(Object.fromEntries(attemptKeys.map(k=>[k,a[k]])) as OriginalPageAttempt);
}
function pinGrant(g:GrantKey):GrantKey {
  return Object.freeze({clientId:g.clientId,resource:g.resource,grantVersion:g.grantVersion});
}
const validReceipt=(r:Receipt,a:OriginalPageAttempt)=>r.membershipEpoch===a.membershipEpoch&&
  r.requestId===a.requestId&&typeof r.changed==="boolean"&&r.version===a.expectedVersion+Number(r.changed)&&
  r.version<=2147483647;

/** Only call with a private row read from the named, authoritative native store.
 * No business receipt, caller fields, or transport acknowledgement is accepted. */
export function projectPrivateAttemptWitness(
  authorityStoreId:string,w:PersistedPageAttemptWitness|null
) {
  if(!w||!nonblank(authorityStoreId)||w.authorityStoreId!==authorityStoreId||!validGrant(w)||typeof w.businessReplay!=="boolean")return null;
  const attempt=pinAttempt({...w,leaseId:w.id});
  if(!validAttempt(attempt)||!validReceipt(w,attempt))return null;
  return Object.freeze({
    kind:"closed-original-native-attempt" as const, attempt,
    commitWitness:Object.freeze({kind:"native-committed-attempt" as const,storeId:authorityStoreId,
      attempt,grant:pinGrant(w),changed:w.changed,version:w.version}),
  });
}

export function createPageAttemptWitnessSave<Tx>(
  authority:ClaimAuthority,native:NativeSavePort<Tx>,options?:{enabled?:boolean}
) {
  if(options?.enabled!==true||!nonblank(authority.authorityStoreId))return undefined;
  const authorityStoreId=authority.authorityStoreId;
  return async (verified:OriginalVerifiedLease,raw:unknown):Promise<PageWitnessedSaveResult>=>{
    let command:Command;
    try{command=parseCommand(raw);}catch{return {kind:"denied"};}
    const attempt=pinAttempt(verified.attempt),grant=pinGrant(verified.grant),expiry=verified.expiresAtMs;
    const tokenScopes=Object.freeze([...verified.tokenScopes]);
    const wantedFingerprint=createHash("sha256").update(fingerprintInput(command)).digest("hex");
    if(!validAttempt(attempt)||!validGrant(grant)||!strict(tokenScopes)||!posInt(expiry)||Date.now()>=expiry||
      command.membershipEpoch!==attempt.membershipEpoch||command.requestId!==attempt.requestId||
      command.expectedVersion!==attempt.expectedVersion||wantedFingerprint!==attempt.fingerprint)
      return {kind:"denied"};

    try {
      const owned=authority.claimOnce(Object.freeze({attempt,grant,tokenScopes,expiresAtMs:expiry}));
      if(owned===null)return {kind:"not-claimed"};
      if(owned.authorityStoreId!==authorityStoreId||!sameAttempt(owned.attempt,attempt)||!sameGrant(owned.grant,grant))
        return {kind:"unknown"};
      const claim=Object.freeze({attempt,grant,authorityStoreId});
      const assertPermit=()=>{
        if(Date.now()>=expiry||authority.correctClaim(claim)!==true)throw Error("PAGE_ATTEMPT_UNAVAILABLE");
      };
      let entered=false;
      const staged:{ result?:Readonly<{receipt:Receipt;witness:PersistedPageAttemptWitness}> }={};
      const handle=await native.serializable(async tx=>{
        if(entered)throw Error("PAGE_ATTEMPT_CALLBACK_REUSED");
        entered=true;
        assertPermit();
        if(await native.readWitness(tx,attempt.leaseId)!==null)throw Error("PAGE_ATTEMPT_ALREADY_WITNESSED");
        const plan=await native.stagePageSave(tx,claim,command);
        if(!plan||!plan.receipt||!validReceipt(plan.receipt,attempt)||typeof plan.replay!=="boolean")
          throw Error("PAGE_ATTEMPT_RESULT_MISMATCH");
        assertPermit();
        const {leaseId,...identity}=attempt;
        // A replay of another attempt's business receipt still needs this
        // attempt's OWN committed native marker. It never writes under the
        // earlier lease ID. The private marker itself is a native mutation.
        const witness=Object.freeze({...identity,...grant,id:leaseId,authorityStoreId,
          changed:plan.receipt.changed,version:plan.receipt.version,businessReplay:plan.replay});
        native.stageNewWitness(tx,witness);
        const receipt=Object.freeze({membershipEpoch:attempt.membershipEpoch,requestId:attempt.requestId,
          changed:witness.changed,version:witness.version});
        staged.result=Object.freeze({receipt,witness});
        return staged.result;
      });
      // Do not accept a handle carrying a receipt/result from a different
      // callback. The pinned Jazz wrapper preserves callback value identity.
      if(!staged.result||handle.value!==staged.result)return {kind:"unknown"};
      await handle.wait({timeoutMs:10000});
      return {kind:"confirmed",...staged.result};
    } catch {
      // The durable claim is never released by the seam. Timeout, uncertain
      // callback/commit, or scope loss cannot prove rejection. A separate
      // authoritative reconciler must settle only the exact original lease.
      return {kind:"unknown"};
    }
  };
}
