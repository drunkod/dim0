import type {DatabaseSync} from "node:sqlite";
import {randomUUID} from "node:crypto";
/** No production code creates a deletion intent in this increment. These
 * guards are attached to new admissions, not a proof of global quiescence. */
export function installAccountDeletionFence(db:DatabaseSync){
  db.exec("CREATE TABLE IF NOT EXISTS patchboard_account_deletion_intent(subject_id TEXT PRIMARY KEY,account_id TEXT NOT NULL UNIQUE,request_id TEXT NOT NULL,phase TEXT NOT NULL CHECK(phase IN ('fenced','drained')),created_at_ms INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS patchboard_account_work_lease(id TEXT PRIMARY KEY,subject_id TEXT NOT NULL,operation TEXT NOT NULL,opened_at_ms INTEGER NOT NULL)");
}
export function deletionFenced(db:DatabaseSync,subjectId:string):boolean{
  return Boolean(db.prepare("SELECT 1 FROM patchboard_account_deletion_intent WHERE subject_id=?").get(subjectId));
}
export type AccountWorkLease={id:string;subjectId:string};
/** Durable reservation port for a future native mutation orchestrator.
 * No TTL and no unconditional finally release: only a confirmed outcome
 * may settle the exact lease. The caller must reconcile unknown commits. */
export function reserveAccountWork(db:DatabaseSync,subjectId:string,operation:string):AccountWorkLease|null{
  const id=randomUUID();
  const result=db.prepare("INSERT INTO patchboard_account_work_lease(id,subject_id,operation,opened_at_ms) SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM patchboard_account_deletion_intent WHERE subject_id=?)")
    .run(id,subjectId,operation,Date.now(),subjectId);
  return result.changes===1?{id,subjectId}:null;
}
export function settleConfirmedAccountWork(db:DatabaseSync,lease:AccountWorkLease){
  db.prepare("DELETE FROM patchboard_account_work_lease WHERE id=? AND subject_id=?").run(lease.id,lease.subjectId);
}
export function hasOutstandingAccountWork(db:DatabaseSync,subjectId:string){
  return Boolean(db.prepare("SELECT 1 FROM patchboard_account_work_lease WHERE subject_id=? LIMIT 1").get(subjectId));
}
