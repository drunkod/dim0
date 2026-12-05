import assert from "node:assert/strict";
import {reconcileTerminatedNativeTitleLease} from "../../src/account-adapters/account-native-title-recovery.ts";
import {reconcileTerminatedNativePatchLease} from "../../src/account-adapters/account-native-patch-recovery.ts";
import {createAccountDeletionDrain} from "../../src/account-adapters/account-deletion-global-drain.ts";
import {GrantDrainPending} from "../../src/account-adapters/grant-admission.ts";

/** The existing operation-specific recovery ports must not be used to settle
 * an SSE lease, even with an observed fixture process exit. */
export async function assertUnprovedStreamBlocks({sql,jazz,identity,crashed,independent,restartedWorker}){
  const read=id=>sql.prepare("SELECT * FROM patchboard_account_work_lease WHERE id=?").get(id);
  assert.notEqual(restartedWorker,crashed.worker_id);
  for(const recover of [reconcileTerminatedNativeTitleLease,reconcileTerminatedNativePatchLease]){
    const exact={workerId:crashed.worker_id,workerTerminated:true};
    assert.deepEqual(await recover(sql,jazz,identity,crashed.id,{workerId:restartedWorker,workerTerminated:true}),{status:"WORKER_MAY_STILL_COMMIT",settled:false});
    assert.deepEqual(await recover(sql,jazz,identity,crashed.id,exact),{status:"UNKNOWN_OPERATION",settled:false});
    // A worker identity reused in claimed proof never authorizes another
    // subject's independently live stream.
    assert.deepEqual(await recover(sql,jazz,identity,independent.id,exact),{status:"RECEIPT_MISMATCH",settled:false});
    assert.deepEqual(read(crashed.id),crashed);
    assert.deepEqual(read(independent.id),independent);
  }
  let revoked=0;
  await assert.rejects(createAccountDeletionDrain(sql,{revokeUser:async()=>{revoked++;return 0}},true)(identity),GrantDrainPending);
  assert.equal(revoked,0);
  assert.deepEqual(read(crashed.id),crashed);
  assert.deepEqual(read(independent.id),independent);
}
