/**
 * Deterministic two-process SQLite/WAL probe for #112, NOT a packaged Tauri run.
 * From integrations/patchboard/apps/server with webui and server deps installed:
 * TSX_TSCONFIG_PATH=../../../../webui/tsconfig.app.json node --import tsx ../../../../webui/scripts/probe-adoption-two-process.mjs
 * Requires Node 22.13+ or 24+. No external input, credentials or application data.
 */
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { fileURLToPath } from "node:url"
import { SqliteEngine } from "../src/features/board/persist/local/sqlite-engine.ts"
import { BoardRegistry, newLocalBoard } from "../src/features/board/persist/local/board-registry.ts"


/** Match the current Tauri SQL batch contract with a private WAL connection per PID. */
function adapter(path) {
  const db = new DatabaseSync(path)
  db.exec("PRAGMA journal_mode = WAL")
  return {
    execute: async (sql, params = []) => { db.prepare(sql).run(...params) },
    select: async (sql, params = []) => db.prepare(sql).all(...params),
    batch: async statements => {
      db.exec("BEGIN")
      try {
        for (const { sql, params = [] } of statements) db.prepare(sql).run(...params)
        db.exec("COMMIT")
      } catch (error) {
        db.exec("ROLLBACK")
        throw error
      }
    },
    close: async () => db.close(),
  }
}


/** Run only as the child after the first PID has completed its registry read. */
export async function seal(path, id) {
  const db = adapter(path)
  try {
    const promoter = new BoardRegistry({ engine: await SqliteEngine.fromDb(db) })
    await promoter.markJazzAdopted(id, { title: "Synthetic", expectedSeq: 0, actorId: "owner" })
    const row = await promoter.getBoard(id)
    assert.equal(row.kind, "synced")
    assert.equal(row.jazzAdoptedAccountId, "owner")
  } finally {
    await db.close()
  }
}


/** Interleave the other process immediately before SQL batch commit, then reopen. */
async function run(path) {
  const db = adapter(path)
  const board = newLocalBoard("Synthetic", 1000)
  let promoterPid
  try {
    const bootstrap = new BoardRegistry({ engine: await SqliteEngine.fromDb(db) })
    await bootstrap.createBoard(board)
    const writer = new BoardRegistry({ engine: await SqliteEngine.fromDb({
      ...db,
      batch: async statements => {
        const child = spawnSync(process.execPath, [
          ...process.execArgv, "--input-type=module", "-e",
          "const { seal } = await import(process.argv[1]); await seal(process.argv[2], process.argv[3])",
          import.meta.url, path, board.id,
        ], { encoding: "utf8", timeout: 20000 })
        assert.equal(child.status, 0, child.stderr)
        promoterPid = child.pid
        assert.ok(promoterPid > 0 && promoterPid !== process.pid)
        await db.batch(statements)
      },
    }) })
    await assert.rejects(writer.renameBoard(board.id, "Stale", 1200), /board_changed/)
  } finally {
    await db.close()
  }
  const fresh = adapter(path)
  try {
    const registry = new BoardRegistry({ engine: await SqliteEngine.fromDb(fresh) })
    const row = await registry.getBoard(board.id)
    assert.equal(row.kind, "synced")
    assert.equal(row.jazzAdoptedAccountId, "owner")
    assert.equal(row.title, "Synthetic")
    console.log(JSON.stringify({ surface: "node-sqlite-wal", writerPid: process.pid, promoterPid,
      rejectedLateRename: true, reopenedSynced: true, installedTauri: false }))
  } finally {
    await fresh.close()
  }
}


if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = mkdtempSync(join(tmpdir(), "dim0-d112-wal-"))
  try {
    await run(join(dir, "synthetic.sqlite"))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
