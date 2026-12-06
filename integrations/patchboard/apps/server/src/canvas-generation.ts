import type { DatabaseSync } from "node:sqlite"
import { CanvasConflict, CanvasInvalid, CanvasPermissionDenied } from "./canvas-entity-service.ts"
import {readBoundSession} from "./private-auth/session-timestamps.ts"
import {deletionFenced} from "./account-adapters/account-deletion-fence.ts"

/** Ephemeral session/grant-owned presentation coordination; Jazz remains the entity authority. */
const MAX_GENERATION_MS = 30 * 60 * 1000
/** Keep retired IDs fenced long enough to reject delayed client retries. */
export const GENERATION_RETRY_WINDOW_MS = 24 * 60 * 60 * 1000
type Phase = "begin" | "complete" | "cancel"
type GenerationRow = {
  board_id: string; grant_id: string; generation_id: string; revision: number
  phase: "running" | "complete" | "cancel"; entity_ids: string; expires_at_ms: number
  revoked_at_ms: number | null; live_grant_id: string | null
  native_session_id: string | null; native_subject_id: string | null
}
export type CanvasGenerationStatus = { active: boolean; revision: number }
export type CanvasGenerationOwner = {grantId:string;nativeSession?:never}|{grantId?:never;nativeSession:{sessionId:string;subjectId:string}}

/** Install the private coordination tables without storing canvas business data. */
export function installCanvasGenerationTable(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS patchboard_canvas_generation (
    board_id TEXT PRIMARY KEY, grant_id TEXT NOT NULL, generation_id TEXT NOT NULL,
    revision INTEGER NOT NULL, phase TEXT NOT NULL CHECK(phase IN ('running','complete','cancel')),
    entity_ids TEXT NOT NULL, expires_at_ms INTEGER NOT NULL,
    native_session_id TEXT, native_subject_id TEXT
  );
  CREATE TABLE IF NOT EXISTS patchboard_canvas_generation_retired (
    board_id TEXT NOT NULL, generation_id TEXT NOT NULL, forget_after_ms INTEGER NOT NULL,
    PRIMARY KEY (board_id,generation_id)
  );
  CREATE INDEX IF NOT EXISTS patchboard_canvas_generation_retired_expiry
    ON patchboard_canvas_generation_retired(forget_after_ms)`)
  // Old installations retain their grant rows, revision and retry fence.
  const columns=new Set((db.prepare("PRAGMA table_info(patchboard_canvas_generation)").all() as {name:string}[]).map(row=>row.name))
  if(!columns.has("native_session_id"))db.exec("ALTER TABLE patchboard_canvas_generation ADD COLUMN native_session_id TEXT")
  if(!columns.has("native_subject_id"))db.exec("ALTER TABLE patchboard_canvas_generation ADD COLUMN native_subject_id TEXT")
}

const rowFor = (db: DatabaseSync, boardId: string) => db.prepare(`
  SELECT c.*,g.id AS live_grant_id,g.revoked_at_ms FROM patchboard_canvas_generation c
  LEFT JOIN patchboard_oauth_grant g ON c.native_session_id IS NULL AND g.id=c.grant_id AND g.board_id=c.board_id
  WHERE c.board_id=?`).get(boardId) as GenerationRow | undefined
const nativeLive=(db:DatabaseSync,sessionId:string,subjectId:string,now:number)=>
  !deletionFenced(db,subjectId)&&!!readBoundSession(db,sessionId,subjectId,now)
const active = (db:DatabaseSync,row: GenerationRow | undefined, now: number) =>
  !!row && row.phase === "running" && row.expires_at_ms > now &&
  (row.native_session_id!==null
    ?!!row.native_subject_id&&nativeLive(db,row.native_session_id,row.native_subject_id,now)
    :!!row.live_grant_id && row.revoked_at_ms === null)
const ownedBy=(row:GenerationRow,owner:CanvasGenerationOwner)=>owner.nativeSession
  ?row.native_session_id===owner.nativeSession.sessionId&&row.native_subject_id===owner.nativeSession.subjectId
  :row.native_session_id===null&&row.grant_id===owner.grantId

/** Return the public generation flag and monotonic coordination revision. */
export function canvasGenerationStatus(db: DatabaseSync, boardId: string, now = Date.now()): CanvasGenerationStatus {
  const row = rowFor(db, boardId)
  if (row && row.phase === "running" && !active(db,row, now)) {
    db.prepare("UPDATE patchboard_canvas_generation SET phase='cancel',revision=revision+1 WHERE board_id=? AND phase='running' AND revision=?")
      .run(boardId, row.revision)
    return { active: false, revision: row.revision + 1 }
  }
  return { active: active(db,row, now), revision: row?.revision ?? 0 }
}

/** Apply an idempotent begin/complete/cancel transition under one SQLite write lock. */
export function changeCanvasGeneration(db: DatabaseSync, input: CanvasGenerationOwner & {
  boardId: string; generationId: string; phase: Phase
  entityIds?: string[]; presentIds?: ReadonlySet<string>
}, now = Date.now()): CanvasGenerationStatus {
  db.exec("BEGIN IMMEDIATE")
  try {
    const native=input.nativeSession
    if(native&&!nativeLive(db,native.sessionId,native.subjectId,now))throw new CanvasPermissionDenied()
    const row = rowFor(db, input.boardId)
    if (input.phase === "begin") {
      const ids = [...new Set(input.entityIds ?? [])].sort()
      if (!ids.length || ids.length !== input.entityIds?.length || ids.length > 500)
        throw new CanvasInvalid("A generation needs a unique entity manifest")
      const manifest = JSON.stringify(ids)
      if (active(db,row, now)) {
        if (!ownedBy(row!,input) || row!.generation_id !== input.generationId || row!.entity_ids !== manifest)
          throw new CanvasConflict()
      } else {
        db.prepare("DELETE FROM patchboard_canvas_generation_retired WHERE forget_after_ms<=?").run(now)
        const retired = db.prepare(`SELECT 1 FROM patchboard_canvas_generation_retired
          WHERE board_id=? AND generation_id=?`).get(input.boardId, input.generationId)
        if (row?.generation_id === input.generationId || retired) throw new CanvasConflict()
        if (row) db.prepare(`INSERT OR REPLACE INTO patchboard_canvas_generation_retired
          (board_id,generation_id,forget_after_ms) VALUES(?,?,?)`).run(
          input.boardId, row.generation_id, now + GENERATION_RETRY_WINDOW_MS)
        db.prepare(`INSERT INTO patchboard_canvas_generation
          (board_id,grant_id,generation_id,revision,phase,entity_ids,expires_at_ms,native_session_id,native_subject_id)
          VALUES(?,?,?,?,'running',?,?,?,?) ON CONFLICT(board_id) DO UPDATE SET
          grant_id=excluded.grant_id,generation_id=excluded.generation_id,
          revision=excluded.revision,phase=excluded.phase,entity_ids=excluded.entity_ids,
          expires_at_ms=excluded.expires_at_ms,native_session_id=excluded.native_session_id,native_subject_id=excluded.native_subject_id`).run(
          input.boardId, input.grantId??"", input.generationId, (row?.revision ?? 0) + 1,
          manifest, now + MAX_GENERATION_MS,native?.sessionId??null,native?.subjectId??null)
      }
    } else {
      if (!row || !ownedBy(row,input) || row.generation_id !== input.generationId)
        throw new CanvasConflict()
      if (row.phase !== input.phase) {
        if (!active(db,row, now)) throw new CanvasConflict()
        if (input.phase === "complete" && !(JSON.parse(row.entity_ids) as string[]).every(id => input.presentIds?.has(id)))
          throw new CanvasInvalid("Generation manifest is incomplete")
        db.prepare("UPDATE patchboard_canvas_generation SET phase=?,revision=revision+1 WHERE board_id=?")
          .run(input.phase, input.boardId)
      }
    }
    const result = canvasGenerationStatus(db, input.boardId, now)
    db.exec("COMMIT")
    return result
  } catch (error) {
    db.exec("ROLLBACK")
    throw error
  }
}

/** Bracket a Jazz read so a terminal marker cannot accompany a pre-write snapshot. */
export async function readGenerationSnapshot<T>(db: DatabaseSync, boardId: string, read: () => Promise<T>) {
  for (let n = 0; ; n++) {
    const before = canvasGenerationStatus(db, boardId)
    const entities = await read()
    const after = canvasGenerationStatus(db, boardId)
    if (before.revision === after.revision && before.active === after.active)
      return { entities, generation: after }
    if (n === 2) return { entities, generation: { ...after, active: true } }
  }
}
