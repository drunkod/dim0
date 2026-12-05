import type {DatabaseSync} from "node:sqlite";
import type {Jazz} from "jazz-tools/backend";
import type {DeletionIdentity} from "./account-deletion-identity.ts";

/** The exact durable fence, not caller-controlled session identifiers, names
 * the subject whose existing SDK sessions may be revoked. */
export function assertExactDeletionFence(sql:DatabaseSync,identity:DeletionIdentity){
  const row=sql.prepare("SELECT account_id,request_id FROM patchboard_account_deletion_intent WHERE subject_id=?").get(identity.subjectId) as {account_id:string;request_id:string}|undefined;
  if(!row||row.account_id!==identity.accountId||row.request_id!==identity.requestId)throw Error("DELETION_INTENT_MISMATCH");
}
export function installJazzSessionDrainLedger(sql:DatabaseSync){
  sql.exec("CREATE TABLE IF NOT EXISTS patchboard_account_jazz_session_drain(subject_id TEXT PRIMARY KEY,account_id TEXT NOT NULL UNIQUE,request_id TEXT NOT NULL,revoked_at_ms INTEGER NOT NULL,ended_sessions INTEGER NOT NULL)");
}
/** Use the supported Jazz beta.5 core revocation API. The count is local
 * telemetry, not a proof of global absence. Revoke again on every recovery;
 * a previous receipt alone is not authority to assume sessions are closed. */
export async function revokeFencedJazzSessions(sql:DatabaseSync,jazz:Pick<Jazz,"revokeUser">,identity:DeletionIdentity){
  assertExactDeletionFence(sql,identity);
  installJazzSessionDrainLedger(sql);
  const old=sql.prepare("SELECT account_id,request_id FROM patchboard_account_jazz_session_drain WHERE subject_id=?").get(identity.subjectId) as {account_id:string;request_id:string}|undefined;
  if(old&&(old.account_id!==identity.accountId||old.request_id!==identity.requestId))throw Error("DELETION_INTENT_MISMATCH");
  const count=await jazz.revokeUser(identity.subjectId);
  if(!Number.isSafeInteger(count)||count<0)throw Error("JAZZ_SESSION_DRAIN_UNCONFIRMED");
  assertExactDeletionFence(sql,identity);
  sql.prepare("INSERT INTO patchboard_account_jazz_session_drain(subject_id,account_id,request_id,revoked_at_ms,ended_sessions) VALUES(?,?,?,?,?) ON CONFLICT(subject_id) DO UPDATE SET revoked_at_ms=excluded.revoked_at_ms,ended_sessions=excluded.ended_sessions").run(identity.subjectId,identity.accountId,identity.requestId,Date.now(),count);
  return count;
}
