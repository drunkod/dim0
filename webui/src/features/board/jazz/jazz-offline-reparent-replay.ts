import { offlineReparentReceiptId } from "../../../../../integrations/patchboard/packages/jazz-schema/canvas-offline-reparent"
import { getLocalStores } from "@/features/local-stores"
import { currentJazzIdentity } from "./jazz-auth-client"
import { JazzCanvasApiError, loadJazzCanvas } from "./jazz-canvas-api"
import { readOfflineIdentity, sameOfflineIdentity } from "./jazz-offline-identity"
import { JazzOfflineReplica, offlineReplicaAccessLostEvent, type ReplicaScope } from "./jazz-offline-replica"
import { JazzOfflineReparentJournal, type ReparentEntry } from "./jazz-offline-reparent-journal"
import { notifyOfflineReparent } from "./jazz-offline-reparent-notify"


type ReplayResult = {
  attempted: boolean
  synced: boolean
  /** Present only for a verified receipt. True means no new server write. */
  replayed?: boolean
}


const running = new Map<string, Promise<ReplayResult>>()


function bound(scope: ReplicaScope) {
  return navigator.onLine && sameOfflineIdentity(scope, readOfflineIdentity())
}


async function verifySession(scope: ReplicaScope) {
  if (!bound(scope)) throw new Error("Offline identity changed")
  const identity = await currentJazzIdentity()
  if (!bound(scope) || identity?.id !== scope.subjectId || identity.accountId !== scope.accountId)
    throw new Error("Reparent session changed")
}


/** Only an authenticated loss of board access invalidates the historical replica. */
async function access(scope: ReplicaScope) {
  await verifySession(scope)
  let board
  try {
    board = await loadJazzCanvas(scope.boardId, scope.accountId)
  } catch (error) {
    if (!(error instanceof JazzCanvasApiError) || ![403, 404].includes(error.status)) throw error
    await verifySession(scope)
    return "lost"
  }
  await verifySession(scope)
  if (!board || board.board_id !== scope.boardId) throw new Error("Wrong reparent board")
  if (board.public_read === true) return "lost"
  if (board.role === "viewer") return "viewer"
  if (board.role !== "owner" && board.role !== "member") throw new Error("Unknown reparent role")
  return "editor"
}


function matchingReceipt(value: unknown, entry: ReparentEntry, receiptId: string) {
  if (!value || typeof value !== "object" ||
    !("receiptId" in value) || value.receiptId !== receiptId ||
    !("request_id" in value) || value.request_id !== entry.requestId ||
    !("replayed" in value) || typeof value.replayed !== "boolean" ||
    !("entities" in value) || !Array.isArray(value.entities) || value.entities.length !== 1) return null
  const row: unknown = value.entities[0]
  if (!row || typeof row !== "object" ||
    !("id" in row) || row.id !== entry.entityId ||
    !("version" in row) || row.version !== entry.expectedVersion + 1 ||
    !("updatedBy" in row) || row.updatedBy !== entry.accountId ||
    !("parent_id" in row) || row.parent_id !== entry.destinationParentId) return null
  return {
    replayed: value.replayed,
    entity: { id: row.id, version: row.version, updatedBy: row.updatedBy, parent_id: row.parent_id },
  }
}


/** Send at most one immutable move. Never rebase from a live board: after a
 * lost response its version may be ahead of the original committed receipt. */
async function replay(scope: ReplicaScope): Promise<ReplayResult> {
  const result: ReplayResult = { attempted: false, synced: false }
  const check = () => {
    if (!bound(scope)) throw new Error("Reparent identity or network changed")
  }

  try {
    check()
    const { engine } = await getLocalStores()
    const journal = new JazzOfflineReparentJournal(engine)
    const head = await journal.read(scope)
    if (!head || head.state === "conflict" || !sameOfflineIdentity(head, scope) || head.boardId !== scope.boardId)
      return result

    const invalidate = async () => {
      check()
      const replica = new JazzOfflineReplica(engine)
      const cached = await replica.read(scope)
      check()
      await replica.remove(scope)
      if (cached && bound(scope)) window.dispatchEvent(new CustomEvent(offlineReplicaAccessLostEvent, { detail: scope }))
    }
    const role = await access(scope)
    if (role !== "editor") {
      await journal.reject(head, check)
      if (role === "lost") await invalidate()
      notifyOfflineReparent(scope)
      return result
    }

    // CAS checks the exact head, saved bytes and replica, and closes the
    // cancellation window durably before any attempt can leave this device.
    const expected = await offlineReparentReceiptId(scope.boardId, scope.accountId, head.requestId)
    check()
    const entry = await journal.markAttempt(head, check)
    notifyOfflineReparent(scope)
    check()
    result.attempted = true
    const response = await fetch("/patchboard-private/api/canvas/move", {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        "X-Expected-Account-Id": scope.accountId,
        "X-Expected-Subject-Id": scope.subjectId,
      },
      body: entry.body,
    })
    if (!response.ok) {
      if (![400, 403, 404, 409, 422].includes(response.status)) return result
      if (response.status === 403 && (await response.json().catch(() => null))?.error === "ACCOUNT_CHANGED")
        return result
      await verifySession(scope)
      await journal.reject(entry, check)
      notifyOfflineReparent(scope)
      if ([403, 404].includes(response.status) && await access(scope) === "lost") await invalidate()
      return result
    }

    const receipt = matchingReceipt(await response.json(), entry, expected)
    if (!receipt) return result
    await verifySession(scope)
    result.replayed = receipt.replayed
    await journal.acknowledge(entry, receipt.entity, check)
    result.synced = true
    notifyOfflineReparent(scope, true)
  } catch {
    // Network, identity, unknown outcome or stale CAS: leave the durable
    // head alone. Only a later reconnect or explicit retry may send again.
  }
  return result
}


/** Serialize with existing same-board draft replay, including across tabs. */
export function replayOfflineReparent(scope: ReplicaScope): Promise<ReplayResult> {
  if (!bound(scope)) return Promise.resolve({ attempted: false, synced: false })
  const { subjectId, accountId, boardId } = scope
  const key = JSON.stringify([subjectId, accountId, boardId])
  const existing = running.get(key)
  if (existing) return existing
  const run = () => replay({ subjectId, accountId, boardId })
  const task = (navigator.locks
    ? navigator.locks.request("dim0-offline-markdown:" + key, { mode: "exclusive" }, run)
    : run()).finally(() => running.delete(key))
  running.set(key, task)
  return task
}
