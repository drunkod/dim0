import type { DatabaseSync } from "node:sqlite"
import { CanvasConflict, CanvasInvalid, canvasEntityIdPattern, jazzCanvasStorageId } from "./canvas-entity-service.ts"

/** Ephemeral grant-owned presentation coordination; Jazz remains the entity authority. */
const MAX_GENERATION_MS = 30 * 60 * 1000
/** Keep retired IDs fenced long enough to reject delayed client retries. */
export const GENERATION_RETRY_WINDOW_MS = 24 * 60 * 60 * 1000
type Phase = "begin" | "complete" | "cancel"
type GenerationRow = {
  board_id: string; grant_id: string; generation_id: string; revision: number
  phase: "running" | "complete" | "cancel"; entity_ids: string; expires_at_ms: number
  revoked_at_ms: number | null; live_grant_id: string | null
}
export type CanvasGenerationStatus = { active: boolean; revision: number }

/** Install the private coordination tables without storing canvas business data. */
export function installCanvasGenerationTable(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS patchboard_canvas_generation (
    board_id TEXT PRIMARY KEY, grant_id TEXT NOT NULL, generation_id TEXT NOT NULL,
    revision INTEGER NOT NULL, phase TEXT NOT NULL CHECK(phase IN ('running','complete','cancel')),
    entity_ids TEXT NOT NULL, expires_at_ms INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS patchboard_canvas_generation_retired (
    board_id TEXT NOT NULL, generation_id TEXT NOT NULL, forget_after_ms INTEGER NOT NULL,
    PRIMARY KEY (board_id,generation_id)
  );
  CREATE INDEX IF NOT EXISTS patchboard_canvas_generation_retired_expiry
    ON patchboard_canvas_generation_retired(forget_after_ms)`)
}

const rowFor = (db: DatabaseSync, boardId: string) => db.prepare(`
  SELECT c.*,g.id AS live_grant_id,g.revoked_at_ms FROM patchboard_canvas_generation c
  LEFT JOIN patchboard_oauth_grant g ON g.id=c.grant_id AND g.board_id=c.board_id
  WHERE c.board_id=?`).get(boardId) as GenerationRow | undefined
const active = (row: GenerationRow | undefined, now: number) =>
  !!row && row.phase === "running" && row.expires_at_ms > now &&
  !!row.live_grant_id && row.revoked_at_ms === null

/** Return the public generation flag and monotonic coordination revision. */
export function canvasGenerationStatus(db: DatabaseSync, boardId: string, now = Date.now()): CanvasGenerationStatus {
  const row = rowFor(db, boardId)
  if (row && row.phase === "running" && !active(row, now)) {
    db.prepare("UPDATE patchboard_canvas_generation SET phase='cancel',revision=revision+1 WHERE board_id=? AND phase='running' AND revision=?")
      .run(boardId, row.revision)
    return { active: false, revision: row.revision + 1 }
  }
  return { active: active(row, now), revision: row?.revision ?? 0 }
}

// Only canvas UUID spellings are aliases; keep opaque internal identifiers unchanged.
const canonicalId = (id: string) => canvasEntityIdPattern.test(id) ? jazzCanvasStorageId(id) : id
const canonicalManifest = (ids: string[]) => ids.map(canonicalId).sort()

/** Apply an idempotent begin/complete/cancel transition under one SQLite write lock. */
export function changeCanvasGeneration(db: DatabaseSync, input: {
  boardId: string; grantId: string; generationId: string; phase: Phase
  entityIds?: string[]; presentIds?: ReadonlySet<string>
}, now = Date.now()): CanvasGenerationStatus {
  db.exec("BEGIN IMMEDIATE")
  try {
    const row = rowFor(db, input.boardId)
    if (input.phase === "begin") {
      const ids = canonicalManifest(input.entityIds ?? [])
      if (!ids.length || new Set(ids).size !== ids.length || ids.length > 500)
        throw new CanvasInvalid("A generation needs a unique entity manifest")
      const manifest = JSON.stringify(ids)
      if (active(row, now)) {
        if (row!.grant_id !== input.grantId || row!.generation_id !== input.generationId || JSON.stringify(canonicalManifest(JSON.parse(row!.entity_ids) as string[])) !== manifest)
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
          (board_id,grant_id,generation_id,revision,phase,entity_ids,expires_at_ms)
          VALUES(?,?,?,?,'running',?,?) ON CONFLICT(board_id) DO UPDATE SET
          grant_id=excluded.grant_id,generation_id=excluded.generation_id,
          revision=excluded.revision,phase=excluded.phase,entity_ids=excluded.entity_ids,
          expires_at_ms=excluded.expires_at_ms`).run(
          input.boardId, input.grantId, input.generationId, (row?.revision ?? 0) + 1,
          manifest, now + MAX_GENERATION_MS)
      }
    } else {
      if (!row || row.grant_id !== input.grantId || row.generation_id !== input.generationId)
        throw new CanvasConflict()
      if (row.phase !== input.phase) {
        if (!active(row, now)) throw new CanvasConflict()
        if (input.phase === "complete") {
          const expected = canonicalManifest(JSON.parse(row.entity_ids) as string[])
          const present = new Set([...(input.presentIds ?? [])].map(canonicalId))
          if (new Set(expected).size !== expected.length || !expected.every(id => present.has(id)))
            throw new CanvasInvalid("Generation manifest is incomplete")
        }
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
