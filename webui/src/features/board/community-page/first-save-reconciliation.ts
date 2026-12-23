import { splitJazzCanvasEntities, type JazzCanvasSnapshot, type JazzBoardPageFirstCreateReceipt } from "../jazz/jazz-canvas-api"
import type { ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { markdown } from "../view-data/fields"
import { readAuthoring, type AuthoringState } from "./authoring"

export type FirstPageSave = Readonly<{
  id: string
  markdown: string
  requestId?: string
  channel?: "legacy" | "receipt"
  receipt?: JazzBoardPageFirstCreateReceipt
  state: "pending" | "unknown" | "retry-ready" | "conflict"
}>
type Scope = Pick<ConfirmedBoardProjection, "boardId" | "rootId" | "accountId">
type Reconciliation = Readonly<{
  result: "matching" | "absent" | "conflict"
  authoring: AuthoringState
}>

/** Evaluate only an explicit, fresh, complete ordinary Board read. Absence
 * is not a rollback receipt; it merely permits a deliberate identical-ID/body
 * retry of the existing deterministic ordinary create. */
export function reconcileFirstPageSave(
  scope: Scope, snapshot: JazzCanvasSnapshot, pending: FirstPageSave,
): Reconciliation | null {
  if (snapshot.board_id !== scope.boardId || snapshot.visibility !== "private" ||
      snapshot.public_read === true || (snapshot.role !== "owner" && snapshot.role !== "member") ||
      !Array.isArray(snapshot.entities)) return null
  try {
    splitJazzCanvasEntities(snapshot)
    const ids = new Set<string>()
    for (const record of snapshot.entities) {
      if (!record.id || record.boardId !== scope.boardId || !Number.isSafeInteger(record.version) ||
          record.version < 1 || (record.kind !== "node" && record.kind !== "link") ||
          !record.payload || record.payload.id !== record.id ||
          record.payload.graphUid !== scope.boardId || ids.has(record.id)) return null
      ids.add(record.id)
    }
    const records = snapshot.entities.filter(({ payload }) =>
      !Object.hasOwn(payload, "sheetParentId") && (payload.parentId ?? null) === scope.rootId)
    const authoring = readAuthoring({ ...scope, publicRead: false, nativeRole: snapshot.role, records })
    if (authoring.conflict) return { result: "conflict", authoring }
    if (authoring.current) {
      return { result: authoring.current.id === pending.id &&
        markdown(authoring.current.payload.content) === pending.markdown
        ? "matching" : "conflict", authoring }
    }
    // A deterministic ID occupied by some other or moved entity is not absence.
    return { result: ids.has(pending.id) ? "conflict" : "absent", authoring }
  } catch { return null }
}

/** A reconciled absence is not success; only an explicit identical submission can proceed. */
export function firstPageSaveCanSubmit(pending: FirstPageSave | null, id: string, markdown: string): boolean {
  return pending === null || (pending.state === "retry-ready" && pending.id === id && pending.markdown === markdown)
}
