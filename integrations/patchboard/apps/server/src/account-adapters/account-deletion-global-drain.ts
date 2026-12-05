import type {DatabaseSync} from "node:sqlite";
import type {Jazz} from "jazz-tools/backend";
import type {DeletionIdentity} from "./account-deletion-identity.ts";
import {hasOutstandingAccountWork} from "./account-deletion-fence.ts";
import {GrantDrainPending} from "./grant-admission.ts";
import {assertExactDeletionFence,revokeFencedJazzSessions} from "./account-jazz-session-drain.ts";

/** Bounded integration port for the existing recovery coordinator. Only a
 * deployment with native tracking enabled and the audited read-only private
 * SDK permissions can use it. It must not be exposed as a deletion endpoint.
 * Unknown durable leases are a blocker even after a process restart. */
export function createAccountDeletionDrain(sql:DatabaseSync,jazz:Pick<Jazz,"revokeUser">,trackingEnabled=process.env.PATCHBOARD_ACCOUNT_DELETION_DRAIN_ENABLED==="1"){
  const check=(identity:DeletionIdentity)=>{
    assertExactDeletionFence(sql,identity);
    if(!trackingEnabled)throw Error("GLOBAL_DRAIN_UNCONFIRMED");
    if(hasOutstandingAccountWork(sql,identity.subjectId)||sql.prepare("SELECT 1 FROM patchboard_mcp_write_lease l JOIN patchboard_oauth_grant g ON g.id=l.grant_id WHERE g.user_id=? LIMIT 1").get(identity.subjectId))throw new GrantDrainPending();
  };
  return async(identity:DeletionIdentity)=>{
    check(identity);
    await revokeFencedJazzSessions(sql,jazz,identity);
    check(identity);
  };
}
