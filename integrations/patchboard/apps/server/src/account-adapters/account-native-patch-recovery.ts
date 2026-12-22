import type {DatabaseSync} from "node:sqlite";
import type {Db} from "jazz-tools";
import {z} from "zod";
import {app} from "@patchboard/jazz-schema";
import {canvasPatchOperationIdentity,type CanvasVersionedPatchInput} from "../canvas-versioned-patch.ts";
import {scheduleSupplementOperationIdentity,type ScheduleSupplementCommand} from "../community-view/schedule-supplement-command.ts";
import type {AccountWorkLease} from "./account-deletion-fence.ts";
import type {DeletionIdentity} from "./account-deletion-identity.ts";
import {assertExactDeletionFence} from "./account-jazz-session-drain.ts";
import {isNativeAccountWorkActive,nativeAccountWorkerId} from "./account-native-work.ts";

const operation="POST /patchboard-private/api/canvas/patch";
const supplementOperation="POST /patchboard-private/api/canvas/community-schedule-event";
const proofFields={
  boardId:z.string().uuid(),actorId:z.string().uuid(),
  entityId:z.string().uuid(),requestId:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  expectedVersion:z.number().int().positive().max(Number.MAX_SAFE_INTEGER-1),
  receiptId:z.string().uuid(),eventId:z.string().uuid(),
  fingerprint:z.string().regex(/^[a-f0-9]{64}$/),
};
const identitySchema=z.object({tool:z.literal("patch_canvas_entity"),...proofFields,
  field:z.literal("content.markdown").optional()}).strict();
const supplementIdentitySchema=z.object({tool:z.literal("patch_community_schedule_event"),...proofFields,
  field:z.literal("content.markdown")}).strict();
const schemaFor=(candidate:string)=>candidate===operation?identitySchema:
  candidate===supplementOperation?supplementIdentitySchema:null;
type LeaseRow={subject_id:string;operation:string;worker_id:string|null;operation_identity:string|null};

/** Called only with the verified native route's admitted lease and parsed
 * service command, before dispatch. Store opaque IDs/versions/hash only. */
export function bindNativePatchLease(sql:DatabaseSync,lease:AccountWorkLease,input:CanvasVersionedPatchInput){
  return bind(sql,lease,operation,()=>identitySchema.parse(canvasPatchOperationIdentity(input)));
}
export function bindNativeScheduleSupplementLease(sql:DatabaseSync,lease:AccountWorkLease,input:ScheduleSupplementCommand){
  return bind(sql,lease,supplementOperation,()=>supplementIdentitySchema.parse(scheduleSupplementOperationIdentity(input)));
}
function bind(sql:DatabaseSync,lease:AccountWorkLease,expectedOperation:typeof operation|typeof supplementOperation,
  derive:()=>z.infer<typeof identitySchema>|z.infer<typeof supplementIdentitySchema>){
  if(!isNativeAccountWorkActive(lease.id))throw Error("NATIVE_LEASE_NOT_ACTIVE");
  const identity=derive();
  const encoded=JSON.stringify(identity);
  const updated=sql.prepare("UPDATE patchboard_account_work_lease SET operation_identity=? WHERE id=? AND subject_id=? AND operation=? AND worker_id=? AND (operation_identity IS NULL OR operation_identity=?)")
    .run(encoded,lease.id,lease.subjectId,expectedOperation,nativeAccountWorkerId,encoded);
  if(updated.changes!==1)throw Error("NATIVE_LEASE_IDENTITY_MISMATCH");
  return identity;
}

type Status="ALREADY_SETTLED"|"WORKER_MAY_STILL_COMMIT"|"UNKNOWN_OPERATION"|"NO_RECEIPT"|"RECEIPT_MISMATCH"|"LEASE_CHANGED"|"PROVED_COMMITTED";
const result=(status:Status,settled=false)=>({status,settled});
const mapped=(sql:DatabaseSync,identity:DeletionIdentity)=>Boolean(sql.prepare("SELECT 1 FROM patchboard_jazz_identity WHERE auth_user_id=? AND jazz_account_id=?").get(identity.subjectId,identity.accountId));

/** Server-only recovery port. The integrator must independently establish
 * that the exact persisted worker instance has stopped. A live local callback
 * always wins over a claimed proof. No timer, HTTP exposure, or absence-based
 * settlement. Other native operations deliberately remain unresolved. */
export async function reconcileTerminatedNativePatchLease(sql:DatabaseSync,jazz:Db,identity:DeletionIdentity,leaseId:string,proof:Readonly<{workerId:string;workerTerminated:boolean}>){
  assertExactDeletionFence(sql,identity);
  const row=sql.prepare("SELECT subject_id,operation,worker_id,operation_identity FROM patchboard_account_work_lease WHERE id=?").get(leaseId) as LeaseRow|undefined;
  if(!row)return result("ALREADY_SETTLED",true);
  if(row.subject_id!==identity.subjectId||!mapped(sql,identity))return result("RECEIPT_MISMATCH");
  if(!proof.workerTerminated||isNativeAccountWorkActive(leaseId)||!row.worker_id||row.worker_id!==proof.workerId)return result("WORKER_MAY_STILL_COMMIT");
  const schema=schemaFor(row.operation);
  if(!schema||!row.operation_identity)return result("UNKNOWN_OPERATION");
  let raw:unknown;try{raw=JSON.parse(row.operation_identity)}catch{return result("UNKNOWN_OPERATION")}
  const parsed=schema.safeParse(raw);if(!parsed.success)return result("UNKNOWN_OPERATION");
  const op=parsed.data;
  if(op.actorId!==identity.accountId)return result("RECEIPT_MISMATCH");
  const receipt=await jazz.one(app.canvasPatchReceipts.where({id:op.receiptId}),{tier:"remote"});
  if(!receipt)return result("NO_RECEIPT");
  const event=await jazz.one(app.canvasPatchEvents.where({id:op.eventId}),{tier:"remote"});
  // Same exact proof fields as grant-write-drain.ts, not current live version.
  if(!event||receipt.boardId!==op.boardId||receipt.entityId!==op.entityId||receipt.actorId!==op.actorId||
    receipt.requestId!==op.requestId||receipt.fingerprint!==op.fingerprint||receipt.previousVersion!==op.expectedVersion||
    receipt.committedVersion!==op.expectedVersion+1||receipt.eventId!==op.eventId||
    event.receiptId!==receipt.id||event.boardId!==op.boardId||event.entityId!==op.entityId||event.actorId!==op.actorId||
    event.requestId!==op.requestId||event.previousVersion!==op.expectedVersion||event.committedVersion!==op.expectedVersion+1||
    event.field!==(op.field??"label.markdown"))return result("RECEIPT_MISMATCH");
  assertExactDeletionFence(sql,identity);
  if(!mapped(sql,identity)||isNativeAccountWorkActive(leaseId))return result("LEASE_CHANGED");
  const deleted=sql.prepare("DELETE FROM patchboard_account_work_lease WHERE id=? AND subject_id=? AND operation=? AND worker_id=? AND operation_identity=?")
    .run(leaseId,identity.subjectId,row.operation,row.worker_id,row.operation_identity);
  return deleted.changes===1?result("PROVED_COMMITTED",true):result("LEASE_CHANGED");
}
