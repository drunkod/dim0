import type {DatabaseSync} from "node:sqlite";
import type {Db} from "jazz-tools";
import {z} from "zod";
import {app} from "@patchboard/jazz-schema";
import {boardTitleOperationIdentity} from "../board-title.ts";
import type {AccountWorkLease} from "./account-deletion-fence.ts";
import type {DeletionIdentity} from "./account-deletion-identity.ts";
import {assertExactDeletionFence} from "./account-jazz-session-drain.ts";
import {isNativeAccountWorkActive,nativeAccountWorkerId} from "./account-native-work.ts";

const operation="POST /patchboard-private/api/board-title";
const identitySchema=z.object({
  tool:z.literal("rename_board_title"),boardId:z.string().uuid(),actorId:z.string().uuid(),
  requestId:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  expectedVersion:z.number().int().positive().max(Number.MAX_SAFE_INTEGER-1),
  receiptId:z.string().uuid(),fingerprint:z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
type LeaseRow={subject_id:string;operation:string;worker_id:string|null;operation_identity:string|null};

/** Same immutable identity as the native/MCP title service; no title content
 * stored in SQL. Bind the admitted lease before dispatching the Jazz write. */
export function bindNativeTitleLease(sql:DatabaseSync,lease:AccountWorkLease,actorId:string,input:Parameters<typeof boardTitleOperationIdentity>[1]){
  if(!isNativeAccountWorkActive(lease.id))throw Error("NATIVE_LEASE_NOT_ACTIVE");
  const identity=identitySchema.parse(boardTitleOperationIdentity(actorId,input));
  const encoded=JSON.stringify(identity);
  const updated=sql.prepare("UPDATE patchboard_account_work_lease SET operation_identity=? WHERE id=? AND subject_id=? AND operation=? AND worker_id=? AND (operation_identity IS NULL OR operation_identity=?)")
    .run(encoded,lease.id,lease.subjectId,operation,nativeAccountWorkerId,encoded);
  if(updated.changes!==1)throw Error("NATIVE_LEASE_IDENTITY_MISMATCH");
  return identity;
}
type Status="ALREADY_SETTLED"|"WORKER_MAY_STILL_COMMIT"|"UNKNOWN_OPERATION"|"NO_RECEIPT"|"RECEIPT_MISMATCH"|"LEASE_CHANGED"|"PROVED_COMMITTED";
const result=(status:Status,settled=false)=>({status,settled});
const mapped=(sql:DatabaseSync,identity:DeletionIdentity)=>Boolean(sql.prepare("SELECT 1 FROM patchboard_jazz_identity WHERE auth_user_id=? AND jazz_account_id=?").get(identity.subjectId,identity.accountId));

/** Trusted server-only reconciliation. The operator must independently prove
 * the exact worker instance exited; no TTL, timer, HTTP endpoint or retry
 * dispatch. A title receipt is atomically committed with the original title
 * operation, including a no-op. Current title may legitimately be newer. */
export async function reconcileTerminatedNativeTitleLease(sql:DatabaseSync,jazz:Db,identity:DeletionIdentity,leaseId:string,proof:Readonly<{workerId:string;workerTerminated:boolean}>){
  assertExactDeletionFence(sql,identity);
  const row=sql.prepare("SELECT subject_id,operation,worker_id,operation_identity FROM patchboard_account_work_lease WHERE id=?").get(leaseId) as LeaseRow|undefined;
  if(!row)return result("ALREADY_SETTLED",true);
  if(row.subject_id!==identity.subjectId||!mapped(sql,identity))return result("RECEIPT_MISMATCH");
  if(!proof.workerTerminated||isNativeAccountWorkActive(leaseId)||!row.worker_id||row.worker_id!==proof.workerId)return result("WORKER_MAY_STILL_COMMIT");
  if(row.operation!==operation||!row.operation_identity)return result("UNKNOWN_OPERATION");
  let raw:unknown;try{raw=JSON.parse(row.operation_identity)}catch{return result("UNKNOWN_OPERATION")}
  const parsed=identitySchema.safeParse(raw);if(!parsed.success)return result("UNKNOWN_OPERATION");
  const op=parsed.data;
  if(op.actorId!==identity.accountId)return result("RECEIPT_MISMATCH");
  const receipt=await jazz.one(app.boardTitleReceipts.where({id:op.receiptId}),{tier:"remote"});
  if(!receipt)return result("NO_RECEIPT");
  if(receipt.boardId!==op.boardId||receipt.actorId!==op.actorId||receipt.requestId!==op.requestId||
    receipt.fingerprint!==op.fingerprint||typeof receipt.changed!=="boolean"||
    receipt.titleVersion!==op.expectedVersion+(receipt.changed?1:0)||
    (receipt.titleOrigin!=="user"&&receipt.titleOrigin!=="auto")||
    boardTitleOperationIdentity(op.actorId,{boardId:op.boardId,title:receipt.title,expectedVersion:op.expectedVersion,requestId:op.requestId,origin:receipt.titleOrigin}).fingerprint!==op.fingerprint)
    return result("RECEIPT_MISMATCH");
  assertExactDeletionFence(sql,identity);
  if(!mapped(sql,identity)||isNativeAccountWorkActive(leaseId))return result("LEASE_CHANGED");
  const deleted=sql.prepare("DELETE FROM patchboard_account_work_lease WHERE id=? AND subject_id=? AND operation=? AND worker_id=? AND operation_identity=?")
    .run(leaseId,identity.subjectId,operation,row.worker_id,row.operation_identity);
  return deleted.changes===1?result("PROVED_COMMITTED",true):result("LEASE_CHANGED");
}
