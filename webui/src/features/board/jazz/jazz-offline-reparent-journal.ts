import {
  isOfflineReparentEligible, isOfflineReparentRequest, type OfflineReparentRequest,
} from "../../../../../integrations/patchboard/packages/jazz-schema/canvas-offline-reparent"
import type { StorageEngine, Txn } from "../persist/local/engine"
import type { JazzBoardReplicaRecord } from "../persist/local/idb"
import type { JazzCanvasRecord, JazzCanvasSnapshot } from "./jazz-canvas-api"
import { validatedOfflineReplica, type ReplicaScope } from "./jazz-offline-replica"


/** One immutable wire command, one slot shared with the legacy board queue.
 * Only state advances. In particular no second optimistic snapshot is stored. */
export type ReparentEntry = ReplicaScope & {
  id: string
  accountBoard: string
  entityId: string
  requestId: string
  sourceParentId: string
  destinationParentId: string
  expectedVersion: number
  sourceVersion: number
  destinationVersion: number
  body: string
  state: "pending" | "attempted" | "conflict"
  createdAt: number
}


type MoveResult = { id: string; version: number; updatedBy: string; parent_id: string }
const store = "jazz_reparent_journal"
const replica = "jazz_board_replicas"
const boardKey = (s: ReplicaScope) => JSON.stringify([s.accountId, s.boardId])
const replicaKey = (s: ReplicaScope) => JSON.stringify([s.subjectId, s.accountId, s.boardId])
const sameScope = (a: ReplicaScope, b: ReplicaScope) =>
  a.subjectId === b.subjectId && a.accountId === b.accountId && a.boardId === b.boardId
const validScope = (s: ReplicaScope) =>
  [s.subjectId, s.accountId, s.boardId].every(id => typeof id === "string" && !!id.trim() && id.length <= 256)


/** Reconstruct only to verify saved bytes. Replay always posts entry.body. */
function command(row: Omit<ReparentEntry, "body">): OfflineReparentRequest {
  return {
    board_id: row.boardId,
    entities: [{ entity_id: row.entityId, expected_version: row.expectedVersion }],
    parent_id: row.destinationParentId,
    request_id: row.requestId,
    offline_guard: {
      source_id: row.sourceParentId,
      source_version: row.sourceVersion,
      target_version: row.destinationVersion,
    },
  }
}


const fields: (keyof ReparentEntry)[] = [
  "id", "accountBoard", "subjectId", "accountId", "boardId", "entityId", "requestId",
  "sourceParentId", "destinationParentId", "expectedVersion", "sourceVersion", "destinationVersion",
  "body", "state", "createdAt",
]


/** Refuse malformed, cross-identity or reconstructed rows, including extra keys. */
function validEntry(row: ReparentEntry, scope: ReplicaScope): boolean {
  if (!row || !sameScope(row, scope) || !validScope(row) || row.id !== boardKey(row) ||
      row.accountBoard !== row.id || !Number.isSafeInteger(row.createdAt) || row.createdAt < 0 ||
      !["pending", "attempted", "conflict"].includes(row.state) ||
      Object.keys(row).length !== fields.length || !fields.every(k => Object.hasOwn(row, k))) return false

  const body = command(row)
  return isOfflineReparentRequest(body) && JSON.stringify(body) === row.body
}


/** The saved board must still identify this actor and grant write access. */
function writable(record: JazzBoardReplicaRecord, scope: ReplicaScope): boolean {
  const snapshot = record.snapshot
  return validScope(scope) && sameScope(record, scope) && record.id === replicaKey(scope) &&
    snapshot?.board_id === scope.boardId && snapshot.public_read !== true &&
    (snapshot.role === "owner" || snapshot.role === "member") && Array.isArray(snapshot.entities) &&
    snapshot.entities.every(row => row?.boardId === scope.boardId)
}


/** Capture the three versions from the same replica; labels never identify a target. */
function capture(record: JazzBoardReplicaRecord, entityId: string, destinationParentId: string, requestId: string) {
  const { subjectId, accountId, boardId, snapshot } = record
  const note = snapshot.entities.find(row => row.id === entityId)
  const source = snapshot.entities.find(row => row.id === note?.payload?.parentId)
  const target = snapshot.entities.find(row => row.id === destinationParentId)
  if (!note || !source || !target) return null

  const id = boardKey(record)
  const row = {
    id, accountBoard: id, subjectId, accountId, boardId, entityId, requestId,
    sourceParentId: source.id, destinationParentId, expectedVersion: note.version,
    sourceVersion: source.version, destinationVersion: target.version,
    state: "pending" as const, createdAt: Date.now(),
  }
  const body = command(row)
  if (!isOfflineReparentRequest(body) || !isOfflineReparentEligible(body, snapshot.entities)) return null
  return { ...row, body: JSON.stringify(body) }
}


/** Offer the exact eligible destination rows, including distinct same-named folders. */
export function reparentTargets(record: JazzBoardReplicaRecord, entityId: string): JazzCanvasRecord[] {
  if (!writable(record, record)) return []
  return record.snapshot.entities.filter(row =>
    (row.payload?.style as { type?: string } | undefined)?.type === "folder" &&
    capture(record, entityId, row.id, "preview") !== null)
}


/** Preserve downloaded note fields; only a verified receipt advances version and author. */
function moved(record: JazzBoardReplicaRecord, entry: ReparentEntry, ack?: MoveResult): JazzBoardReplicaRecord {
  const entities = record.snapshot.entities.map(row => {
    if (row.id !== entry.entityId) return row
    const payload = { ...row.payload, parentId: entry.destinationParentId }
    return ack ? { ...row, version: ack.version, updatedBy: ack.updatedBy, payload: { ...payload, version: ack.version } }
      : { ...row, payload }
  })
  return { ...record, snapshot: { ...record.snapshot, entities } }
}


/** Return the original reference on mismatch, so the UI can show needs-attention. */
export function reparentOverlay(record: JazzBoardReplicaRecord, entry: ReparentEntry | null): JazzBoardReplicaRecord {
  if (!entry || entry.state === "conflict" || !validEntry(entry, record) || !writable(record, entry) ||
      !isOfflineReparentEligible(command(entry), record.snapshot.entities)) return record
  return moved(record, entry)
}


/** Fence both legacy edits and a stale download inside the write transaction. */
async function currentBase(tx: Txn, entry: ReparentEntry): Promise<JazzBoardReplicaRecord> {
  const edits = await tx.list("jazz_note_outbox", {
    index: "by-account-board", range: { lower: entry.id, upper: entry.id },
  })
  if (edits.length) throw new Error("Complete pending board edits before moving a note")

  const record = await tx.get<JazzBoardReplicaRecord>(replica, replicaKey(entry))
  if (!record || !writable(record, entry) || !isOfflineReparentEligible(command(entry), record.snapshot.entities))
    throw new Error("Offline folder move no longer matches the downloaded board")
  return record
}


/** Compare every field, including state and bytes, before changing a durable row. */
async function requireCurrent(tx: Txn, expected: ReparentEntry): Promise<ReparentEntry> {
  const saved = await tx.get<ReparentEntry>(store, boardKey(expected))
  if (!saved || !validEntry(saved, expected) || !fields.every(k => saved[k] === expected[k]))
    throw new Error("Offline folder move changed; reopen the board")
  return saved
}


/** Browser journal. No network, digest or timer awaits inside an IDB transaction. */
export class JazzOfflineReparentJournal {
  private readonly engine: StorageEngine

  constructor(engine: StorageEngine) {
    this.engine = engine
  }


  /** Do not expose a different subject's move, even for the same account. */
  async read(scope: ReplicaScope): Promise<ReparentEntry | null> {
    const row = await this.engine.get<ReparentEntry>(store, boardKey(scope))
    return row && validEntry(row, scope) ? structuredClone(row) : null
  }


  /** Persist before drawing the overlay. Compare with the exact displayed download. */
  async enqueue(record: JazzBoardReplicaRecord, entityId: string, destinationParentId: string,
    beforeCommit?: () => void): Promise<ReparentEntry> {
    const entry = capture(record, entityId, destinationParentId, crypto.randomUUID())
    if (!entry || !validEntry(entry, record)) throw new Error("Not an eligible offline folder move")
    const displayed = JSON.stringify(record)
    return this.engine.tx([store, replica, "jazz_note_outbox"], async tx => {
      if (await tx.get(store, entry.id) !== undefined) throw new Error("A folder move already exists")
      if (JSON.stringify(await currentBase(tx, entry)) !== displayed)
        throw new Error("Downloaded board changed; reopen the board")
      beforeCommit?.()
      await tx.put(store, entry)
      return structuredClone(entry)
    })
  }


  /** A retry after lost acknowledgement reuses the saved attempted row verbatim. */
  async markAttempt(entry: ReparentEntry, beforeCommit?: () => void): Promise<ReparentEntry> {
    const expected = structuredClone(entry)
    return this.engine.tx([store, replica, "jazz_note_outbox"], async tx => {
      const row = await requireCurrent(tx, expected)
      if (row.state === "conflict") throw new Error("This folder move needs attention")
      await currentBase(tx, row)
      const attempted = { ...row, state: "attempted" as const }
      beforeCommit?.()
      await tx.put(store, attempted)
      return structuredClone(attempted)
    })
  }


  /** An in-flight or uncertain operation cannot be discarded as unsent. */
  async cancel(entry: ReparentEntry, beforeCommit?: () => void): Promise<void> {
    const expected = structuredClone(entry)
    await this.engine.tx([store], async tx => {
      const row = await requireCurrent(tx, expected)
      if (row.state !== "pending") throw new Error("Cannot cancel an attempted folder move")
      beforeCommit?.()
      await tx.delete(store, row.id)
    })
  }


  /** Retain the immutable command for inspection after a definitive rejection. */
  async reject(entry: ReparentEntry, beforeCommit?: () => void): Promise<void> {
    const expected = structuredClone(entry)
    await this.engine.tx([store], async tx => {
      const row = await requireCurrent(tx, expected)
      if (row.state === "conflict") throw new Error("This folder move is already blocked")
      beforeCommit?.()
      await tx.put(store, { ...row, state: "conflict" })
    })
  }


  /** Adopt the live authorized board after an explicit conflict decision. Verify sidecars
   * outside IDB, then fence both the exact displayed replica and the exact rejected row. */
  async resolveConflict(entry: ReparentEntry, current: JazzBoardReplicaRecord, fresh: JazzCanvasSnapshot,
    beforeCommit: () => void): Promise<void> {
    const expected = structuredClone(entry)
    const displayed = structuredClone(current)
    const snapshot = structuredClone(fresh)
    if (expected.state !== "conflict" || !validEntry(expected, displayed) ||
        displayed.id !== replicaKey(expected) || displayed.snapshot.board_id !== expected.boardId)
      throw new Error("No matching rejected folder move")

    const replacement = await validatedOfflineReplica({
      ...displayed, downloadedAt: Date.now(), snapshot, assets: displayed.assets ?? [],
    }, expected)
    if (!replacement || !writable(replacement, expected))
      throw new Error("A complete authorized board download is required")

    const versions = new Map(displayed.snapshot.entities.map(row => [row.id, row.version]))
    if (snapshot.entities.some(row => row.version < (versions.get(row.id) ?? 0)) ||
        (snapshot.visibility_version ?? 0) < (displayed.snapshot.visibility_version ?? 0) ||
        (snapshot.generation?.revision ?? 0) < (displayed.snapshot.generation?.revision ?? 0))
      throw new Error("The live board is older than this download")

    await this.engine.tx([store, replica, "jazz_note_outbox"], async tx => {
      const row = await requireCurrent(tx, expected)
      const board = await tx.get<JazzBoardReplicaRecord>(replica, displayed.id)
      const edits = await tx.list("jazz_note_outbox", {
        index: "by-account-board", range: { lower: row.id, upper: row.id },
      })
      if (edits.length || JSON.stringify(board) !== JSON.stringify(displayed))
        throw new Error("Downloaded board changed; reopen the board")
      beforeCommit()
      await tx.put(replica, replacement)
      await tx.delete(store, row.id)
    })
  }


  /** Commit the verified move and clear its journal slot in one atomic operation. */
  async acknowledge(entry: ReparentEntry, entity: MoveResult, beforeCommit?: () => void): Promise<void> {
    const expected = structuredClone(entry)
    const result = structuredClone(entity)
    await this.engine.tx([store, replica, "jazz_note_outbox"], async tx => {
      const row = await requireCurrent(tx, expected)
      if (row.state !== "attempted" || result.id !== row.entityId || result.parent_id !== row.destinationParentId ||
          result.version !== row.expectedVersion + 1 || result.updatedBy !== row.accountId)
        throw new Error("Folder move receipt does not match the attempted operation")
      const record = await currentBase(tx, row)
      beforeCommit?.()
      await tx.put(replica, moved(record, row, result))
      await tx.delete(store, row.id)
    })
  }
}
