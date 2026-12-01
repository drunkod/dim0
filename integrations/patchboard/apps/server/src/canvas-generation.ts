import type { DatabaseSync } from "node:sqlite";
import { CanvasConflict, CanvasInvalid } from "./canvas-entity-service.ts";

/** Ephemeral presentation coordination, not a second canvas data store.
 * One bounded, grant-owned generation per board. A lost client cannot freeze
 * automatic overview forever; expiry/cancel release the barrier, not a claim
 * that generation succeeded. Canvas entities remain authoritative in Jazz.
 */
const MAX_GENERATION_MS = 30 * 60 * 1000;
/** After a terminal/abandoned generation leaves the board slot, keep its
 * identifier for at least 24 hours. Current-slot IDs are fenced indefinitely
 * until retirement. No manifest or credentials are kept in the retry fence.
 */
export const GENERATION_RETRY_WINDOW_MS = 24 * 60 * 60 * 1000;
type Phase = "begin" | "complete" | "cancel";
type GenerationRow = {
  board_id: string; grant_id: string; generation_id: string;
  revision: number; phase: "running" | "complete" | "cancel";
  entity_ids: string; expires_at_ms: number; revoked_at_ms: number | null;
  live_grant_id: string | null;
};
export type CanvasGenerationStatus = { active: boolean; revision: number };

export function installCanvasGenerationTable(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS patchboard_canvas_generation (
    board_id TEXT PRIMARY KEY, grant_id TEXT NOT NULL, generation_id TEXT NOT NULL,
    revision INTEGER NOT NULL, phase TEXT NOT NULL CHECK(phase IN ('running','complete','cancel')),
    entity_ids TEXT NOT NULL, expires_at_ms INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS patchboard_canvas_generation_retired (
    board_id TEXT NOT NULL, generation_id TEXT NOT NULL,
    forget_after_ms INTEGER NOT NULL,
    PRIMARY KEY (board_id,generation_id)
  );
  CREATE INDEX IF NOT EXISTS patchboard_canvas_generation_retired_expiry
    ON patchboard_canvas_generation_retired(forget_after_ms)`);
}
const rowFor = (db: DatabaseSync, boardId: string) => db.prepare(`
  SELECT c.*,g.id AS live_grant_id,g.revoked_at_ms FROM patchboard_canvas_generation c
  LEFT JOIN patchboard_oauth_grant g ON g.id=c.grant_id AND g.board_id=c.board_id
  WHERE c.board_id=?`).get(boardId) as GenerationRow | undefined;
const active = (row: GenerationRow | undefined, now: number) =>
  !!row && row.phase === "running" && row.expires_at_ms > now &&
  !!row.live_grant_id && row.revoked_at_ms === null;

export function canvasGenerationStatus(db: DatabaseSync, boardId: string, now = Date.now()): CanvasGenerationStatus {
  const row = rowFor(db, boardId);
  return {active:active(row,now),revision:row?.revision ?? 0};
}

/** Finish only after the caller has awaited all writes and the manifest is
 * present in Jazz. The caller must pass the verified board/grant, not claims.
 */
export function changeCanvasGeneration(db: DatabaseSync, input: {
  boardId: string; grantId: string; generationId: string; phase: Phase;
  entityIds?: string[]; presentIds?: ReadonlySet<string>;
}, now = Date.now()): CanvasGenerationStatus {
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = rowFor(db,input.boardId);
    if(input.phase === "begin"){
      const ids=[...new Set(input.entityIds ?? [])].sort();
      if(!ids.length || ids.length !== input.entityIds?.length || ids.length>500)
        throw new CanvasInvalid("A generation needs a unique entity manifest");
      const manifest=JSON.stringify(ids);
      if(active(row,now)){
        if(row!.grant_id!==input.grantId || row!.generation_id!==input.generationId ||
            row!.entity_ids!==manifest)throw new CanvasConflict();
      }else{
        // Retire the previous slot and install its replacement under the
        // same SQL lock. A retry of A after B has finished must not acquire
        // the slot or advance the revision. This also fences cancelled,
        // expired and revoked generations, including across worker restarts.
        db.prepare("DELETE FROM patchboard_canvas_generation_retired WHERE forget_after_ms<=?").run(now);
        const retired = db.prepare(`SELECT 1 FROM patchboard_canvas_generation_retired
          WHERE board_id=? AND generation_id=?`).get(input.boardId,input.generationId);
        if(row?.generation_id===input.generationId || retired)throw new CanvasConflict();
        if(row)db.prepare(`INSERT OR REPLACE INTO patchboard_canvas_generation_retired
          (board_id,generation_id,forget_after_ms) VALUES(?,?,?)`).run(
            input.boardId,row.generation_id,now+GENERATION_RETRY_WINDOW_MS);
        db.prepare(`INSERT INTO patchboard_canvas_generation
          (board_id,grant_id,generation_id,revision,phase,entity_ids,expires_at_ms)
          VALUES(?,?,?,?,'running',?,?) ON CONFLICT(board_id) DO UPDATE SET
          grant_id=excluded.grant_id,generation_id=excluded.generation_id,
          revision=excluded.revision,phase=excluded.phase,
          entity_ids=excluded.entity_ids,expires_at_ms=excluded.expires_at_ms`).run(
            input.boardId,input.grantId,input.generationId,(row?.revision ?? 0)+1,manifest,now+MAX_GENERATION_MS);
      }
    }else{
      if(!row || row.grant_id!==input.grantId || row.generation_id!==input.generationId)
        throw new CanvasConflict();
      if(row.phase!==input.phase){
        if(!active(row,now))throw new CanvasConflict();
        if(input.phase==="complete" && !(JSON.parse(row.entity_ids) as string[]).every(id=>input.presentIds?.has(id)))
          throw new CanvasInvalid("Generation manifest is incomplete");
        db.prepare("UPDATE patchboard_canvas_generation SET phase=?,revision=revision+1 WHERE board_id=?")
          .run(input.phase,input.boardId);
      }
    }
    const result=canvasGenerationStatus(db,input.boardId,now);
    db.exec("COMMIT");
    return result;
  }catch(error){db.exec("ROLLBACK");throw error;}
}

/** A completion marker must never be attached to a snapshot taken before
 * the final write. Bracket the Jazz read with the coordination revision.
 * Under churn, return a conservative active barrier and retry on next poll.
 */
export async function readGenerationSnapshot<T>(db: DatabaseSync, boardId: string, read:()=>Promise<T>) {
  for(let n=0;;n++){
    const before=canvasGenerationStatus(db,boardId);
    const entities=await read();
    const after=canvasGenerationStatus(db,boardId);
    if(before.revision===after.revision && before.active===after.active)
      return {entities,generation:after};
    if(n===2)return {entities,generation:{...after,active:true}};
  }
}
