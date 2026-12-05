/**
 * Unmounted account-deletion identity port. Only the disposable qualification
 * fixture calls it. A future orchestrator must supply a server-verified fresh
 * passkey ceremony and stop all new account admissions (HTTP, OAuth, Jazz,
 * SSE, MCP) before entering. Never expose this interface to request JSON.
 */
import type {DatabaseSync} from "node:sqlite";
import {createHash} from "node:crypto";
import {GrantDrainPending,revokeGrantWithReceipt} from "./grant-admission.ts";

export type DeletionIdentity=Readonly<{subjectId:string;accountId:string;requestId:string}>;
export type TrustedFreshPasskey=Readonly<{subjectId:string;accountId:string;sessionId:string;verifiedAtMs:number}>;
type Confirmation=Readonly<{expectedAccountId:string;requestId:string;confirmation:"DELETE_ACCOUNT"}>;
type IntentRow={subject_id:string;account_id:string;request_id:string;phase:"fenced"|"drained"};
const validRequest=(id:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(id);
const validAccount=(id:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

function serialized<T>(db:DatabaseSync,action:()=>T):T{
  db.exec("BEGIN IMMEDIATE");
  try{const result=action();db.exec("COMMIT");return result}
  catch(error){db.exec("ROLLBACK");throw error}
}
export function installAccountDeletionAdmission(db:DatabaseSync):void{
  db.exec("CREATE TABLE IF NOT EXISTS patchboard_account_deletion_intent(subject_id TEXT PRIMARY KEY,account_id TEXT NOT NULL UNIQUE,request_id TEXT NOT NULL,phase TEXT NOT NULL CHECK(phase IN ('fenced','drained')),created_at_ms INTEGER NOT NULL)");
}
function exactIntent(db:DatabaseSync,identity:DeletionIdentity):IntentRow{
  const row=db.prepare("SELECT subject_id,account_id,request_id,phase FROM patchboard_account_deletion_intent WHERE subject_id=?").get(identity.subjectId) as IntentRow|undefined;
  if(!row||row.account_id!==identity.accountId||row.request_id!==identity.requestId)throw Error("DELETION_INTENT_MISMATCH");
  return row;
}
/** Call only after all ownership blockers were resolved and trusted proof was
 * obtained; the production passkey verification port is not wired yet. */
export function beginAccountDeletionAdmission(db:DatabaseSync,proof:TrustedFreshPasskey,command:Confirmation,now=Date.now()):DeletionIdentity{
  if(command.confirmation!=="DELETE_ACCOUNT"||command.expectedAccountId!==proof.accountId||!validAccount(proof.accountId)||!validRequest(command.requestId)||
    !proof.subjectId||!proof.sessionId||!Number.isSafeInteger(proof.verifiedAtMs)||proof.verifiedAtMs>now||now-proof.verifiedAtMs>300_000)throw Error("DELETION_REAUTH_REQUIRED");
  const identity={subjectId:proof.subjectId,accountId:proof.accountId,requestId:command.requestId};
  return serialized(db,()=>{
    const mapping=db.prepare("SELECT jazz_account_id FROM patchboard_jazz_identity WHERE auth_user_id=?").get(proof.subjectId) as {jazz_account_id:string}|undefined;
    const session=db.prepare("SELECT userId,createdAt,expiresAt FROM session WHERE id=?").get(proof.sessionId) as {userId:string;createdAt:number;expiresAt:number}|undefined;
    if(mapping?.jazz_account_id!==proof.accountId||session?.userId!==proof.subjectId||!Number.isFinite(session.createdAt)||!Number.isFinite(session.expiresAt)||session.createdAt>proof.verifiedAtMs||session.expiresAt<=now)throw Error("DELETION_REAUTH_REQUIRED");
    const prior=db.prepare("SELECT 1 FROM patchboard_account_deletion_intent WHERE subject_id=?").get(proof.subjectId);
    if(prior){exactIntent(db,identity);return identity}
    db.prepare("INSERT INTO patchboard_account_deletion_intent(subject_id,account_id,request_id,phase,created_at_ms) VALUES(?,?,?,'fenced',?)").run(identity.subjectId,identity.accountId,identity.requestId,now);
    return identity;
  });
}
export function isAccountDeletionFenced(db:DatabaseSync,subjectId:string):boolean{
  return Boolean(db.prepare("SELECT 1 FROM patchboard_account_deletion_intent WHERE subject_id=?").get(subjectId));
}
function assertNoLeases(db:DatabaseSync,subjectId:string){
  if(db.prepare("SELECT 1 FROM patchboard_mcp_write_lease l JOIN patchboard_oauth_grant g ON g.id=l.grant_id WHERE g.user_id=? LIMIT 1").get(subjectId))throw new GrantDrainPending();
}
function assertNoLiveGrants(db:DatabaseSync,subjectId:string){
  if(db.prepare("SELECT 1 FROM patchboard_oauth_grant WHERE user_id=? AND revoked_at_ms IS NULL LIMIT 1").get(subjectId))throw new GrantDrainPending();
}
/** The recovery caller is trusted server code with the persisted exact intent.
 * This only drains MCP grants and session rows; it does not delete auth users,
 * passkeys, OAuth provider artifacts or physical Jazz history. */
export function drainAccountDeletionIdentity(db:DatabaseSync,identity:DeletionIdentity):void{
  exactIntent(db,identity);assertNoLeases(db,identity.subjectId);
  const grants=db.prepare("SELECT id FROM patchboard_oauth_grant WHERE user_id=? AND revoked_at_ms IS NULL ORDER BY id").all(identity.subjectId) as {id:string}[];
  for(const grant of grants){
    const revokeId="account-delete:"+createHash("sha256").update(JSON.stringify([identity.subjectId,identity.accountId,identity.requestId,grant.id])).digest("hex");
    revokeGrantWithReceipt(db,grant.id,revokeId);
  }
  serialized(db,()=>{
    exactIntent(db,identity);assertNoLeases(db,identity.subjectId);assertNoLiveGrants(db,identity.subjectId);
    db.prepare("DELETE FROM session WHERE userId=?").run(identity.subjectId);
    db.prepare("UPDATE patchboard_account_deletion_intent SET phase='drained' WHERE subject_id=? AND account_id=? AND request_id=?").run(identity.subjectId,identity.accountId,identity.requestId);
  });
}
export function assertAccountDeletionQuiesced(db:DatabaseSync,identity:DeletionIdentity):void{
  if(exactIntent(db,identity).phase!=="drained")throw Error("DELETION_NOT_DRAINED");
  assertNoLeases(db,identity.subjectId);assertNoLiveGrants(db,identity.subjectId);
  if(db.prepare("SELECT 1 FROM session WHERE userId=? LIMIT 1").get(identity.subjectId))throw Error("DELETION_SESSION_REAPPEARED");
}
