import type {Db} from "jazz-tools";
import type {DatabaseSync} from "node:sqlite";
import {app} from "@patchboard/jazz-schema";
import {beginAccountDeletionAdmission,drainAccountDeletionIdentity,assertAccountDeletionQuiesced,type DeletionIdentity} from "./account-deletion-identity.ts";
import {trustedDeletionProof} from "./account-deletion-reauth.ts";
import {readAccountDeletionPreflight} from "./account-deletion-preflight.ts";
import {cleanupQuiescedAccount,AccountDeletionBlocked} from "./account-private-cleanup.ts";

/** Trusted integrator ports only. No HTTP caller may supply these functions.
 * Global quiescence is not yet established for native/Jazz in-flight work.
 * Therefore this coordinator MUST remain unmounted in production. */
export type IdentityDeletionPort={
  assertEligible(subjectId:string):Promise<void>;
  assertGlobalQuiesced(identity:DeletionIdentity):Promise<void>;
  finalize(subjectId:string):Promise<void>;
  finalized(subjectId:string):Promise<boolean>;
};
export function installDeletionFinalizationLedger(sql:DatabaseSync){
  sql.exec("CREATE TABLE IF NOT EXISTS patchboard_account_deletion_finalized(subject_id TEXT PRIMARY KEY,account_id TEXT NOT NULL UNIQUE,request_id TEXT NOT NULL,completed_at_ms INTEGER NOT NULL)");
}
/** Recheck Jazz blockers after provider eligibility and before fencing the session. */
export async function beginPreparedAccountDeletion(db:Db,sql:DatabaseSync,identity:{subjectId:string;accountId:string;sessionId:string;requestId:string},port:IdentityDeletionPort){
  const proof=trustedDeletionProof(sql,identity.subjectId,identity.accountId,identity.sessionId,identity.requestId);
  if(!proof)throw Error("DELETION_REAUTH_REQUIRED");
  const inventory=await readAccountDeletionPreflight(db,identity.accountId);
  if(inventory.blockers.length)throw new AccountDeletionBlocked(inventory.blockers);
  await port.assertEligible(identity.subjectId);
  const latest=await readAccountDeletionPreflight(db,identity.accountId);
  if(latest.blockers.length)throw new AccountDeletionBlocked(latest.blockers);
  const current=trustedDeletionProof(sql,identity.subjectId,identity.accountId,identity.sessionId,identity.requestId);
  if(!current)throw Error("DELETION_REAUTH_REQUIRED");
  return beginAccountDeletionAdmission(sql,current,{expectedAccountId:identity.accountId,requestId:identity.requestId,confirmation:"DELETE_ACCOUNT"});
}
type Receipt={subject_id:string;account_id:string;request_id:string;completed_at_ms:number};
export async function recoverPreparedDeletion(db:Db,sql:DatabaseSync,identity:DeletionIdentity,port:IdentityDeletionPort){
  await port.assertGlobalQuiesced(identity);
  await port.assertEligible(identity.subjectId);
  drainAccountDeletionIdentity(sql,identity);
  assertAccountDeletionQuiesced(sql,identity);
  const cleanup=await cleanupQuiescedAccount(db,sql,identity);
  const prior=sql.prepare("SELECT * FROM patchboard_account_deletion_finalized WHERE subject_id=?").get(identity.subjectId) as Receipt|undefined;
  const exact=(row:Receipt)=>row.account_id===identity.accountId&&row.request_id===identity.requestId;
  if(prior){
    if(!exact(prior)||!await port.finalized(identity.subjectId))throw Error("IDENTITY_FINALIZATION_UNCONFIRMED");
    return {accountId:identity.accountId,requestId:identity.requestId,completedAtMs:prior.completed_at_ms,privateCleanupComplete:true,identityFinalized:true,replayed:true};
  }
  await port.assertGlobalQuiesced(identity);
  assertAccountDeletionQuiesced(sql,identity);
  const receipt=await db.one(app.accountPrivateCleanupReceipts.where({id:identity.accountId}));
  if(!cleanup.privateCleanupComplete||receipt?.accountId!==identity.accountId||receipt.requestId!==identity.requestId)throw Error("PRIVATE_CLEANUP_UNCONFIRMED");
  // Recovery after a crash between provider deletion and our SQL receipt:
  // verify actual provider absence first; never repeat an already settled call.
  if(!await port.finalized(identity.subjectId))await port.finalize(identity.subjectId);
  if(!await port.finalized(identity.subjectId))throw Error("IDENTITY_FINALIZATION_UNCONFIRMED");
  const now=Date.now();
  sql.exec("BEGIN IMMEDIATE");
  try{
    assertAccountDeletionQuiesced(sql,identity);
    const existing=sql.prepare("SELECT * FROM patchboard_account_deletion_finalized WHERE subject_id=?").get(identity.subjectId) as Receipt|undefined;
    if(existing&&!exact(existing))throw Error("DELETION_INTENT_MISMATCH");
    if(!existing)sql.prepare("INSERT INTO patchboard_account_deletion_finalized(subject_id,account_id,request_id,completed_at_ms) VALUES(?,?,?,?)").run(identity.subjectId,identity.accountId,identity.requestId,now);
    sql.prepare("DELETE FROM patchboard_jazz_identity WHERE auth_user_id=? AND jazz_account_id=?").run(identity.subjectId,identity.accountId);
    sql.prepare("DELETE FROM patchboard_deletion_reauth WHERE subject_id=? AND account_id=?").run(identity.subjectId,identity.accountId);
    sql.exec("COMMIT");
    return {accountId:identity.accountId,requestId:identity.requestId,completedAtMs:existing?.completed_at_ms??now,privateCleanupComplete:true,identityFinalized:true,replayed:!!existing};
  }catch(error){sql.exec("ROLLBACK");throw error}
}
