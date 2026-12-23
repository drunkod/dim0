/**
 * Server-only, deliberately unmounted decision for ONE durable Page Save lease.
 * No SQL writes, transport, token authority, Jazz reads or invocation retry.
 */
const PAGE_TOOL = "page-personalize-save" as const;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const entity = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const fingerprint = /^[a-f0-9]{64}$/;
const tx = /^[a-f0-9]{32}$/;
const record = (value:unknown):value is Record<string,unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const nonempty = (value:unknown):value is string => typeof value === "string" && value.trim().length > 0;
const matches = (value:unknown,re:RegExp):value is string => typeof value === "string" && re.test(value);
const boundedVersion = (value:unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 2147483647;

export type PageReservationRow = Readonly<{
  id:string; grant_id:string; admission_id:string; opened_at_ms:number;
  tool_name:typeof PAGE_TOOL; operation_identity:string; verified_subject_id:string; verified_board_id:string;
}>;
const sqlKeys = ["id","grant_id","admission_id","opened_at_ms","tool_name","operation_identity",
  "verified_subject_id","verified_board_id"] as const;
const identityKeys = ["accountId","boardId","layerId","pageId","membershipEpoch","lifetimeId",
  "requestId","expectedVersion","fingerprint"] as const;
export type OriginalPageAttempt = Readonly<{
  leaseId:string; grantId:string; admissionId:string; openedAtMs:number; subjectId:string;
  accountId:string; boardId:string; layerId:string|null; pageId:string;
  membershipEpoch:string; lifetimeId:string; requestId:string; expectedVersion:number; fingerprint:string;
}>;
const attemptKeys = ["leaseId","grantId","admissionId","openedAtMs","subjectId",...identityKeys] as const;
function sameAttempt(candidate:unknown,expected:OriginalPageAttempt):boolean {
  return record(candidate) && attemptKeys.every(key=>Object.hasOwn(candidate,key) && candidate[key]===expected[key]);
}

export type OriginalPageNativeGrant = Readonly<{
  clientId:string; resource:string; grantVersion:number;
}>;
type OriginalNativeClaim = Readonly<OriginalPageNativeGrant & {authorityStoreId:string}>;
const grantKeys = ["clientId","resource","grantVersion"] as const;
function sameGrant(input:unknown,expected:OriginalPageNativeGrant):boolean {
  return record(input) && grantKeys.every(key=>Object.hasOwn(input,key) && input[key]===expected[key]);
}
function readNativeClaim(input:unknown):OriginalNativeClaim|null {
  if(!record(input) || !Object.hasOwn(input,"authorityStoreId") ||
      !grantKeys.every(key=>Object.hasOwn(input,key)))return null;
  const {authorityStoreId,clientId,resource,grantVersion}=input;
  if(!nonempty(authorityStoreId) || !nonempty(clientId) || !nonempty(resource) ||
      !boundedVersion(grantVersion) || grantVersion===0)return null;
  return Object.freeze({authorityStoreId,clientId,resource,grantVersion});
}

type NativeCommitWitness=Readonly<{
  kind:"native-committed-attempt"; storeId:string; attempt:OriginalPageAttempt; grant:OriginalPageNativeGrant;
  changed:boolean; version:number;
}>;
type NativeLink=Readonly<{
  // A durable verifier-defined linkage to the actual committed transaction
  // ID, never a mutable OpenTransactionId or ID supplied by the caller.
  kind:"durable-original-submission"; storeId:string; attempt:OriginalPageAttempt;
  grant:OriginalPageNativeGrant; txId:string;
}>;
type NativeTerminal=Readonly<{
  kind:"native-terminal-settlement"; storeId:string; txId:string; outcome:"accepted"|"rejected";
}>;
type ClosedNativeObservation=Readonly<{
  // The trusted adapter attests one closed native submission for this attempt.
  // This is NOT a worker-exited flag, transport closure, TTL or caller assertion.
  kind:"closed-original-native-attempt"; attempt:OriginalPageAttempt;
  commitWitness?:NativeCommitWitness;
  correlation?:NativeLink;
  terminal?:NativeTerminal;
}>;
type TrustedAuthority=Readonly<{
  storeId:string;
  /** Reads a pre-verified private native authority observation. It must not
   * echo the looked-up attempt, substitute current grant metadata, convert a
   * business receipt to a witness, or tag an exception as definitive.
   * No untrusted input or RPC is allowed. */
  readClosedOriginalAttempt(attempt:OriginalPageAttempt):ClosedNativeObservation|null;
}>;
type HeldReason="invalid-reservation"|"authority-unavailable"|"not-proven"|"mismatch"|"conflicting-evidence";
export type PageRecoveryDecision =
  | {kind:"hold";reason:HeldReason}
  | Readonly<{
    kind:"eligible"; outcome:"committed"|"rejected"; proof:"attempt-witness"|"native-transaction";
    /** Exact conditional-write snapshot. Still revalidate under a SQL lock;
     * this output does not settle a lease or authorize delivery. */
    reservation:PageReservationRow;
  }>;

function readReservation(input:unknown):{row:PageReservationRow;attempt:OriginalPageAttempt;claim:OriginalNativeClaim}|null {
  if(!record(input))return null;
  const {id,grant_id,admission_id,opened_at_ms,tool_name,operation_identity,verified_subject_id,verified_board_id}=input;
  if(!sqlKeys.every(k=>Object.hasOwn(input,k)) || !matches(id,uuid) || !nonempty(grant_id) ||
      admission_id!==id || typeof opened_at_ms!=="number" || !Number.isSafeInteger(opened_at_ms) || opened_at_ms<1 ||
      tool_name!==PAGE_TOOL || typeof operation_identity!=="string" || operation_identity.length>4096 ||
      !nonempty(verified_subject_id) || !matches(verified_board_id,uuid))return null;
  let p:unknown;
  try { p=JSON.parse(operation_identity); } catch { return null; }
  if(!record(p) || p.tool!==PAGE_TOOL || !identityKeys.every(k=>Object.hasOwn(p,k)) ||
      !Object.hasOwn(p,"nativeClaim"))return null;
  // A reserved row without the exact durable pre-submission claim cannot be
  // settled with a current grant, a later replay, or any legacy business receipt.
  const claim=readNativeClaim(p.nativeClaim);
  if(!claim)return null;
  const {accountId,boardId,layerId,pageId,membershipEpoch,lifetimeId,requestId,expectedVersion}=p;
  const hash=p.fingerprint;
  if(!matches(accountId,uuid) || boardId!==verified_board_id ||
      !(layerId===null || matches(layerId,entity)) || !matches(pageId,entity) ||
      !matches(membershipEpoch,uuid)||!matches(lifetimeId,uuid)||
      !matches(requestId,/^[A-Za-z0-9_-]{1,128}$/)||!boundedVersion(expectedVersion)||!matches(hash,fingerprint))
    return null;
  const row=Object.freeze({id,grant_id,admission_id,opened_at_ms,tool_name,operation_identity,verified_subject_id,verified_board_id});
  const attempt=Object.freeze({leaseId:id,grantId:grant_id,admissionId:admission_id,openedAtMs:opened_at_ms,
    subjectId:verified_subject_id,accountId,boardId,layerId,pageId,membershipEpoch,lifetimeId,requestId,expectedVersion,fingerprint:hash});
  return {row,attempt,claim};
}

/** Application logic only. Supply observations from a trusted same-store native
 * adapter, not values deserialized from a request, notification, or wake. */
export function createPageWriteReconciliationClassifier(authority:TrustedAuthority) {
  const {storeId,readClosedOriginalAttempt}=authority;
  const hold=(reason:HeldReason):PageRecoveryDecision=>({kind:"hold",reason});
  return (input:unknown):PageRecoveryDecision=>{
    const reservation=readReservation(input);
    if(!reservation)return hold("invalid-reservation");
    if(!nonempty(storeId))return hold("authority-unavailable");
    const {row,attempt,claim}=reservation;
    if(storeId!==claim.authorityStoreId)return hold("mismatch");
    let observed:unknown;
    try{observed=readClosedOriginalAttempt(attempt);}catch{return hold("authority-unavailable");}
    if(observed===null)return hold("not-proven");
    if(!record(observed) || observed.kind!=="closed-original-native-attempt" ||
        !sameAttempt(observed.attempt,attempt))return hold("mismatch");
    const {commitWitness,correlation,terminal}=observed;
    const witness=commitWitness!==undefined;
    if(witness && (!record(commitWitness) || commitWitness.kind!=="native-committed-attempt" ||
      commitWitness.storeId!==claim.authorityStoreId || !sameAttempt(commitWitness.attempt,attempt) ||
      !sameGrant(commitWitness.grant,claim) || typeof commitWitness.changed!=="boolean" || !boundedVersion(commitWitness.version) ||
      commitWitness.version!==attempt.expectedVersion+Number(commitWitness.changed)))return hold("mismatch");
    if(correlation!==undefined && (!record(correlation) || correlation.kind!=="durable-original-submission" ||
      correlation.storeId!==claim.authorityStoreId || !sameAttempt(correlation.attempt,attempt) ||
      !sameGrant(correlation.grant,claim) || !matches(correlation.txId,tx)))
      return hold("mismatch");
    let terminalOutcome: "accepted"|"rejected"|undefined;
    if(terminal!==undefined){
      if(!record(terminal) || terminal.kind!=="native-terminal-settlement" || terminal.storeId!==storeId ||
          !matches(terminal.txId,tx) || (terminal.outcome!=="accepted" && terminal.outcome!=="rejected"))
        return hold("mismatch");
      if(correlation===undefined)return hold("not-proven");
      if(!record(correlation)||terminal.txId!==correlation.txId)return hold("mismatch");
      terminalOutcome=terminal.outcome;
    }
    if(witness && terminalOutcome==="rejected")return hold("conflicting-evidence");
    if(witness || terminalOutcome!==undefined) return Object.freeze({kind:"eligible",
      outcome:terminalOutcome==="rejected"?"rejected":"committed",
      proof:witness?"attempt-witness":"native-transaction",reservation:row});
    return hold("not-proven");
  };
}
