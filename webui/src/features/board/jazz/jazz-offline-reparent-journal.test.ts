import { openDB } from "idb"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { engineCases } from "@/test/engines"
import { openDim0Db, type JazzBoardReplicaRecord } from "../persist/local/idb"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import type { StorageEngine } from "../persist/local/engine"
import { JazzNoteOutbox } from "./jazz-note-outbox"
import { JazzOfflineReplica } from "./jazz-offline-replica"
import { JazzOfflineReparentJournal, reparentOverlay, reparentTargets } from "./jazz-offline-reparent-journal"
import type { JazzCanvasRecord, JazzCanvasSnapshot } from "./jazz-canvas-api"


const scope = { subjectId: "alice", accountId: "editor", boardId: crypto.randomUUID() }
const source = crypto.randomUUID()
const target = crypto.randomUUID()
const other = crypto.randomUUID()
const text = crypto.randomUUID().replaceAll("-", "")
const node = (id: string, version: number, parentId?: string): JazzCanvasRecord => ({
  id, boardId: scope.boardId, kind: "node", version, updatedBy: "prior",
  payload: {
    id, graphUid: scope.boardId, type: "note", version, parentId,
    label: { markdown: "Same title" }, content: { markdown: "Do not replace" },
    style: { type: parentId ? "text" : "folder" },
    properties: { nodePosition: { type: "position", position: { x: 8, y: 3 } } },
  },
})
const snapshot = (): JazzCanvasSnapshot => ({
  board_id: scope.boardId, role: "member",
  entities: [node(text, 2, source), node(source, 3), node(target, 4), node(other, 5)],
})
const edit = { accountId: scope.accountId, boardId: scope.boardId, entityId: other, requestId: "v1",
  baseVersion: 5, patch: { content_markdown: "legacy" } }
const receipt = { id: text, version: 3, updatedBy: scope.accountId, parent_id: target }
const stale = () => { throw new Error("switched identity") }
const store = "jazz_reparent_journal"


for (const { label, make } of engineCases) describe("offline folder journal: " + label, () => {
  let engine: StorageEngine, base: JazzBoardReplicaRecord, journal: JazzOfflineReparentJournal
  let replica: JazzOfflineReplica, queue: JazzNoteOutbox

  beforeEach(async () => {
    engine = await make()
    journal = new JazzOfflineReparentJournal(engine)
    replica = new JazzOfflineReplica(engine)
    queue = new JazzNoteOutbox(engine)
    await replica.save(scope, "Board", snapshot())
    base = (await replica.read(scope))!
  })

  afterEach(() => engine.close())

  it("uses raw IDs and exact saved bytes; preview does not rewrite the download", async () => {
    expect(reparentTargets(base, text).map(row => row.id)).toEqual([target, other])
    const row = await journal.enqueue(base, text, target)
    expect(row.body).toEqual(JSON.stringify({
      board_id: scope.boardId, entities: [{ entity_id: text, expected_version: 2 }],
      parent_id: target, request_id: row.requestId,
      offline_guard: { source_id: source, source_version: 3, target_version: 4 },
    }))
    expect(reparentOverlay(base, row).snapshot.entities[0].payload.parentId).toBe(target)
    expect(await replica.read(scope)).toEqual(base)
    expect(await journal.read({ ...scope, subjectId: "other" })).toBeNull()
    expect(await journal.read({ ...scope, accountId: "other" })).toBeNull()
    expect(await journal.read({ ...scope, boardId: "other" })).toBeNull()
    expect(reparentOverlay(base, { ...row, subjectId: "other" })).toBe(base)
    await expect(journal.cancel({ ...row, subjectId: "other" })).rejects.toThrow()
    await expect(journal.markAttempt({ ...row, requestId: "forged" })).rejects.toThrow()
    expect(await journal.read(scope)).toEqual(row)
  })

  it("serializes competing tabs, prevents V1 in both directions and keeps other boards independent", async () => {
    const results = await Promise.allSettled([journal.enqueue(base, text, target), journal.enqueue(base, text, other)])
    expect(results.filter(x => x.status === "fulfilled")).toHaveLength(1)
    const row = (await journal.read(scope))!
    await expect(queue.enqueue(edit)).rejects.toThrow()
    await queue.enqueue({ ...edit, boardId: "other" })
    await journal.cancel(row)
    const legacy = await queue.enqueue(edit)
    await expect(journal.enqueue(base, text, target)).rejects.toThrow()
    expect(await queue.list(scope)).toEqual([legacy])
    expect(await journal.read(scope)).toBeNull()
    expect(await replica.read(scope)).toEqual(base)
  })

  it("rechecks the exact displayed copy, role and captured versions before dispatch", async () => {
    await expect(journal.enqueue({ ...base, downloadedAt: base.downloadedAt - 1 }, text, target)).rejects.toThrow()
    const row = await journal.enqueue(base, text, target)
    const altered = snapshot()
    altered.entities[2] = node(target, 5)
    for (const changed of [altered, { ...snapshot(), role: "viewer" as const }, { ...snapshot(), public_read: true }]) {
      await replica.save(scope, "Board", changed)
      const newer = (await replica.read(scope))!
      expect(reparentOverlay(newer, row)).toBe(newer)
      await expect(journal.markAttempt(row)).rejects.toThrow()
      expect(await journal.read(scope)).toEqual(row)
    }
    await replica.remove(scope)
    await expect(journal.markAttempt(row)).rejects.toThrow()
    expect(await journal.read(scope)).toEqual(row)
  })

  it("guards against mismatched bytes, aliases and mixed queue rows on disk", async () => {
    const row = await journal.enqueue(base, text, target)
    for (const forged of [{ ...row, body: row.body + " " }, { ...row, extra: true },
      { ...row, expectedVersion: 20 }, { ...row, sourceParentId: target }, { ...row, state: "sent" }]) {
      await engine.put(store, forged)
      expect(await journal.read(scope)).toBeNull()
      await expect(journal.markAttempt(row)).rejects.toThrow()
      await expect(journal.enqueue(base, text, other)).rejects.toThrow()
    }
    await engine.put(store, row)
    await engine.put("jazz_note_outbox", { ...edit, id: "legacy", accountBoard: row.accountBoard })
    await expect(journal.markAttempt(row)).rejects.toThrow()
    expect(await journal.read(scope)).toEqual(row)
  })

  it("reuses exact attempted bytes and retains a terminal conflict rather than cancelling or replaying it", async () => {
    const row = await journal.enqueue(base, text, target)
    const attempted = await journal.markAttempt(row)
    expect(attempted).toEqual({ ...row, state: "attempted" })
    await expect(journal.cancel(row)).rejects.toThrow()
    await expect(journal.cancel(attempted)).rejects.toThrow()
    expect(await journal.markAttempt(attempted)).toEqual(attempted)
    await journal.reject(attempted)
    const conflict = (await journal.read(scope))!
    expect(conflict).toEqual({ ...row, state: "conflict" })
    expect(reparentOverlay(base, conflict)).toBe(base)
    await expect(journal.markAttempt(conflict)).rejects.toThrow()
    await expect(journal.acknowledge(attempted, receipt)).rejects.toThrow()
    await expect(journal.cancel(conflict)).rejects.toThrow()
    expect(await journal.read(scope)).toEqual(conflict)
    expect(await replica.read(scope)).toEqual(base)
  })

  it("retains a definitive access denial before the first attempt without sending", async () => {
    const row = await journal.enqueue(base, text, target)
    await journal.reject(row)
    expect(await journal.read(scope)).toEqual({ ...row, state: "conflict" })
    await expect(journal.markAttempt(row)).rejects.toThrow()
    expect(await replica.read(scope)).toEqual(base)
  })

  it("checks the actor at each commit and atomically applies only the attempted receipt", async () => {
    await expect(journal.enqueue(base, text, target, stale)).rejects.toThrow("switched identity")
    expect(await journal.read(scope)).toBeNull()
    const row = await journal.enqueue(base, text, target)
    await expect(journal.cancel(row, stale)).rejects.toThrow("switched identity")
    await expect(journal.markAttempt(row, stale)).rejects.toThrow("switched identity")
    await expect(journal.acknowledge(row, receipt)).rejects.toThrow()
    const attempted = await journal.markAttempt(row)
    for (const bad of [{ id: other }, { version: 4 }, { updatedBy: "other" }, { parent_id: source }])
      await expect(journal.acknowledge(attempted, { ...receipt, ...bad })).rejects.toThrow()
    await expect(journal.reject(attempted, stale)).rejects.toThrow("switched identity")
    await expect(journal.acknowledge(attempted, receipt, stale)).rejects.toThrow("switched identity")
    expect(await replica.read(scope)).toEqual(base)
    expect(await journal.read(scope)).toEqual(attempted)
    await journal.acknowledge(attempted, receipt)
    const result = structuredClone(base)
    result.snapshot.entities[0] = { ...node(text, 3, target), updatedBy: scope.accountId }
    expect(await replica.read(scope)).toEqual(result)
    expect(await journal.read(scope)).toBeNull()
    await expect(journal.acknowledge(attempted, receipt)).rejects.toThrow()
  })

  it("resolves only the exact rejected move against a fresh authorized copy without a second send", async () => {
    const pending = await journal.enqueue(base, text, target)
    const fresh = snapshot()
    fresh.entities[0] = node(text, 4, other)
    const check = () => {}
    await expect(journal.resolveConflict(pending, base, fresh, check)).rejects.toThrow()
    const attempted = await journal.markAttempt(pending)
    await expect(journal.resolveConflict(attempted, base, fresh, check)).rejects.toThrow()
    await journal.reject(attempted)
    const conflict = (await journal.read(scope))!
    const older = snapshot()
    older.entities[0] = node(text, 1, source)
    for (const bad of [older, { ...fresh, role: "viewer" as const }, { ...fresh, public_read: true },
      { ...fresh, board_id: "other" }])
      await expect(journal.resolveConflict(conflict, base, bad, check)).rejects.toThrow()
    await expect(journal.resolveConflict(conflict, base, fresh, stale)).rejects.toThrow()
    await expect(journal.resolveConflict({ ...conflict, createdAt: 1 }, base, fresh, check)).rejects.toThrow()
    await expect(journal.resolveConflict(conflict, { ...base, title: "stale" }, fresh, check)).rejects.toThrow()
    expect(await replica.read(scope)).toEqual(base)
    expect(await journal.read(scope)).toEqual(conflict)
    await journal.resolveConflict(conflict, base, fresh, check)
    expect((await replica.read(scope))?.snapshot).toEqual(fresh)
    expect(await journal.read(scope)).toBeNull()
    await queue.enqueue(edit)
  })

  it("rolls back the canonical write if journal removal fails midway", async () => {
    const attempted = await journal.markAttempt(await journal.enqueue(base, text, target))
    const failing: StorageEngine = {
      get: engine.get.bind(engine), put: engine.put.bind(engine), delete: engine.delete.bind(engine),
      list: engine.list.bind(engine), close: engine.close.bind(engine),
      tx: (stores, fn) => engine.tx(stores, tx => fn({
        ...tx,
        delete: async () => { throw new Error("interrupted after replica write") },
      })),
    }
    await expect(new JazzOfflineReparentJournal(failing).acknowledge(attempted, receipt))
      .rejects.toThrow("interrupted after replica write")
    expect(await replica.read(scope)).toEqual(base)
    expect(await journal.read(scope)).toEqual(attempted)
  })

  it("never overwrites a newer downloaded canonical row with a late acknowledgement", async () => {
    const attempted = await journal.markAttempt(await journal.enqueue(base, text, target))
    const newer = snapshot()
    newer.entities[0] = node(text, 8, other)
    await replica.save(scope, "Refresh", newer)
    await expect(journal.acknowledge(attempted, receipt)).rejects.toThrow()
    expect((await replica.read(scope))?.snapshot).toEqual(newer)
    expect(await journal.read(scope)).toEqual(attempted)
  })
})


it("upgrades v10 without replacing either V1 store, key, index or row; reopens an attempted move", async () => {
  const name = crypto.randomUUID()
  const old = await openDB(name, 10, { upgrade(db) {
    db.createObjectStore("jazz_note_outbox", { keyPath: "id" }).createIndex("by-account-board", "accountBoard")
    db.createObjectStore("jazz_board_replicas", { keyPath: "id" }).createIndex("by-account", "accountId")
  } })
  const legacy = { ...edit, boardId: "old-board", id: "old", accountBoard: JSON.stringify([scope.accountId, "old-board"]),
    expectedVersion: 5, state: "pending", createdAt: 123 }
  const record = { ...scope, id: JSON.stringify([scope.subjectId, scope.accountId, scope.boardId]),
    title: "Board", downloadedAt: 123, snapshot: snapshot() }
  await old.put("jazz_note_outbox", legacy)
  await old.put("jazz_board_replicas", record)
  old.close()

  const upgraded = await openDim0Db(name)
  expect(upgraded.version).toBe(11)
  const tx = upgraded.transaction(["jazz_note_outbox", "jazz_board_replicas", store])
  expect(tx.objectStore("jazz_note_outbox").keyPath).toBe("id")
  expect(tx.objectStore("jazz_board_replicas").keyPath).toBe("id")
  expect(tx.objectStore(store).keyPath).toBe("id")
  expect(await tx.objectStore("jazz_note_outbox").index("by-account-board").get(legacy.accountBoard)).toEqual(legacy)
  expect(await tx.objectStore("jazz_board_replicas").index("by-account").get(scope.accountId)).toEqual(record)
  await tx.done
  upgraded.close()

  const first = await IndexedDbEngine.open(name)
  const journal = new JazzOfflineReparentJournal(first)
  const sent = await journal.markAttempt(await journal.enqueue(record, text, target))
  first.close()
  const second = await IndexedDbEngine.open(name)
  try {
    const recovered = await new JazzOfflineReparentJournal(second).read(scope)
    expect(recovered).toEqual(sent)
    expect(reparentOverlay(record, recovered).snapshot.entities[0].payload.parentId).toBe(target)
    expect(await new JazzOfflineReplica(second).read(scope)).toEqual(record)
  } finally { second.close() }
})


it("serializes racing legacy and folder writes from two separate IDB connections", async () => {
  const name = crypto.randomUUID()
  const one = await IndexedDbEngine.open(name)
  const two = await IndexedDbEngine.open(name)
  try {
    const queue = new JazzNoteOutbox(one)
    const journal = new JazzOfflineReparentJournal(two)
    const replica = new JazzOfflineReplica(two)
    await replica.save(scope, "Board", snapshot())
    const record = (await replica.read(scope))!
    const raced = await Promise.allSettled([queue.enqueue(edit), journal.enqueue(record, text, target)])
    expect(raced.filter(result => result.status === "fulfilled")).toHaveLength(1)
    expect((await queue.list(scope)).length + Number(!!await journal.read(scope))).toBe(1)
  } finally {
    one.close()
    two.close()
  }
})
