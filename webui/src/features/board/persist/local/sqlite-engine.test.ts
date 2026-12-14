// @vitest-environment node
//
// Runs the shared StorageEngine port contract against SqliteEngine, backed by an
// in-process SQLite (sql.js, pure-wasm — no native build). Node environment so
// sql.js loads its wasm via fs. This is the parity check that makes the desktop
// SQLite backend a safe swap for IndexedDB.
import { createRequire } from "node:module"
import { asClientId, asNodeId, createCanvasStore } from "@canvas-harness/core"
import { describe, expect, it } from "vitest"
import initSqlJs from "sql.js"
import { runEngineContract } from "./engine-contract"
import { SqliteEngine } from "./sqlite-engine"
import type { SqlDb, SqlValue } from "./sqlite-engine"
import { BoardRegistry, newLocalBoard } from "./board-registry"
import { emptyContent, replayCanvasTail } from "./codec"
import type { OplogRecord } from "./idb"


const require = createRequire(import.meta.url)


/** Expose a shared SQLite adapter for the independent writer regression. */
const makeAdapter = async (): Promise<SqlDb> => {
  const SQL = await initSqlJs({ locateFile: () => require.resolve("sql.js/dist/sql-wasm.wasm") })
  const db = new SQL.Database()
  const adapter: SqlDb = {
    execute: async (query, bind = []) => {
      db.run(query, bind)
    },
    select: async <T,>(query: string, bind: SqlValue[] = []): Promise<T[]> => {
      const stmt = db.prepare(query)
      stmt.bind(bind)
      const out: T[] = []
      while (stmt.step()) out.push(stmt.getAsObject() as T)
      stmt.free()
      return out
    },
    // Atomic batch: one in-process connection, so BEGIN/COMMIT is a real
    // transaction; roll back on any error (mirrors the rusqlite sql_tx command).
    batch: async (statements) => {
      db.run("BEGIN")
      try {
        for (const s of statements) db.run(s.sql, s.params ?? [])
        db.run("COMMIT")
      } catch (e) {
        db.run("ROLLBACK")
        throw e
      }
    },
    close: async () => {
      db.close()
    },
  }
  return adapter
}


/** Give each ordinary contract run a new, private database. */
const makeEngine = async (): Promise<SqliteEngine> => SqliteEngine.fromDb(await makeAdapter())


runEngineContract("SqliteEngine (sql.js)", makeEngine)


describe("SqliteEngine transaction isolation", () => {
  it("serializes concurrent read-modify-write transactions (no lost update)", async () => {
    const e = await makeEngine()
    await e.put("boards", { id: "b", title: "0" })
    // Each tx reads the counter, then writes +1. Run three at once: without
    // serialization all three would read "0" and the result would be "1" (lost
    // updates); serialized, they apply in turn → "3".
    const bump = () =>
      e.tx(["boards"], async (t) => {
        const cur = await t.get<{ id: string; title: string }>("boards", "b")
        await t.put("boards", { id: "b", title: String(Number(cur?.title ?? "0") + 1) })
      })
    await Promise.all([bump(), bump(), bump()])
    const final = await e.get<{ title: string }>("boards", "b")
    expect(final?.title).toBe("3")
    e.close()
  })
})


it("rejects a stale cutover across two independent SQLite writer handles (#112)", async () => {
  const db = await makeAdapter()
  try {
    const writer = new BoardRegistry({ engine: await SqliteEngine.fromDb(db) })
    const promoter = new BoardRegistry({ engine: await SqliteEngine.fromDb(db) })
    const board = newLocalBoard("Captured", 1000)
    await writer.createBoard(board)
    const capture = await promoter.getBoard(board.id)
    expect(capture).toMatchObject({ title: "Captured", kind: "local-only" })
    await writer.renameBoard(board.id, "Flushed tail", 1100)
    const opts = { actorId: "owner", title: capture!.title, expectedSeq: 0 }
    await expect(promoter.markJazzAdopted(board.id, opts)).rejects.toThrow("title changed")
    expect(await writer.getBoard(board.id)).toMatchObject({ kind: "local-only", title: "Flushed tail" })
    const synced = await promoter.markJazzAdopted(board.id, { ...opts, title: "Flushed tail" }, 1200)
    await writer.renameBoard(board.id, "Late edit", 1300)
    expect(await writer.getBoard(board.id)).toEqual(synced)
    expect(synced).toMatchObject({ id: board.id, title: "Flushed tail", jazzAdoptedAccountId: "owner" })
  } finally {
    await db.close()
  }
})


it("prevents a delayed local rename from undoing adoption after its reads (#112 gap)", async () => {
  const db = await makeAdapter()
  try {
    const board = newLocalBoard("Captured", 1000)
    const promoter = new BoardRegistry({ engine: await SqliteEngine.fromDb(db) })
    await promoter.createBoard(board)
    // Inject the other registry between the writer read and its buffered SQL commit.
    const writer = new BoardRegistry({ engine: await SqliteEngine.fromDb({
      ...db,
      batch: async statements => {
        await promoter.markJazzAdopted(board.id, { actorId: "owner", title: board.title, expectedSeq: 0 }, 1100)
        expect(await promoter.getBoard(board.id)).toMatchObject({ kind: "synced", jazzAdoptedAccountId: "owner" })
        await db.batch(statements)
      },
    }) })
    await expect(writer.renameBoard(board.id, "Late edit", 1200)).rejects.toThrow("board_changed")
    expect(await promoter.getBoard(board.id)).toMatchObject({ kind: "synced", jazzAdoptedAccountId: "owner" })
  } finally {
    await db.close()
  }
})


it("rejects all buffered writes on absent, changed or deleted board reads (#112)", async () => {
  const db = await makeAdapter()
  try {
    const a = await SqliteEngine.fromDb(db)
    const b = await SqliteEngine.fromDb(db)
    const board = newLocalBoard("Synthetic", 1000)
    for (const change of ["create", "update", "delete"]) {
      await expect(a.tx(["boards", "sync_meta"], async tx => {
        await tx.get("boards", board.id)
        await tx.put("sync_meta", { boardId: board.id, syncedSeq: 3 })
        await tx.put("boards", { ...board, title: "Stale" })
        if (change === "delete") await b.delete("boards", board.id)
        else await b.put("boards", { ...board, title: change })
      })).rejects.toThrow("board_changed")
      expect(await a.get("sync_meta", board.id)).toBeUndefined()
      const current = await a.get<{ title: string }>("boards", board.id)
      expect(current?.title).toBe(change === "delete" ? undefined : change)
    }
    expect(await db.select("SELECT * FROM temp.dim0_board_guard")).toEqual([])
    expect(await db.select("SELECT name FROM main.sqlite_master WHERE name='dim0_board_guard'")).toEqual([])
  } finally {
    await db.close()
  }
})


it("keeps local authority if the oplog advances after the final adoption read (#112)", async () => {
  const db = await makeAdapter()
  try {
    const engine = await SqliteEngine.fromDb(db)
    const board = newLocalBoard("Synthetic", 1000)
    await new BoardRegistry({ engine }).createBoard(board)
    const store = createCanvasStore({ clientId: asClientId("writer") })
    const records: OplogRecord[] = []
    const detach = store.subscribe("change", batch => records.push({ boardId: board.id, seq: 1, batch }))
    let pending = true
    const promoter = new BoardRegistry({ engine: await SqliteEngine.fromDb({
      ...db,
      batch: async statements => {
        if (pending) {
          pending = false
          store.addNode({
            id: asNodeId("tail"), type: "rect", x: 0, y: 0, w: 100, h: 50, angle: 0, groups: [],
            data: { label: { markdown: "Durable edit" }, meta: { v: 1, createdAt: 0, updatedAt: 0 } },
          })
          expect(records).toHaveLength(1)
          await engine.put("oplog", records[0])
          expect(await engine.get("boards", board.id)).toEqual(board)
        }
        await db.batch(statements)
      },
    }) })
    const adopt = (ops: OplogRecord[]) => promoter.markJazzAdopted(board.id, {
      actorId: "owner", title: board.title, expectedSeq: ops.length,
      expectedContent: replayCanvasTail(emptyContent(), ops), expectedDocuments: [],
    })
    await expect(adopt([])).rejects.toThrow("board_changed")
    expect(await promoter.getBoard(board.id)).toEqual(board)
    const after = await engine.list<OplogRecord>("oplog")
    expect(after).toEqual(records)
    await expect(adopt(after)).resolves.toMatchObject({ id: board.id, kind: "synced" })
    detach()
  } finally {
    await db.close()
  }
})
