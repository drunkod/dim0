import { useCallback, useSyncExternalStore } from "react"
import { asNodeId, type CanvasStore } from "@canvas-harness/core"
import { splitJazzCanvasEntities, type JazzCanvasRecord, type JazzCanvasSnapshot } from "../jazz/jazz-canvas-api"


export type ConfirmedBoardProjection = Readonly<{
  boardId: string
  rootId: string | null
  accountId: string
  publicRead: boolean
  /** Canonical canvas read role; never the conflict-adjusted UI role. */
  nativeRole?: JazzCanvasSnapshot["role"]
  records: readonly JazzCanvasRecord[]
}>

type Scope = Pick<ConfirmedBoardProjection, "boardId" | "rootId">
type CreateGeometry = readonly [number, number, number, number]
type OwnCreate = {
  accountId: string
  initialText: string
  submittedGeometry?: CreateGeometry
  acknowledged: boolean
  observed: boolean
}
export type OwnCreateDraftState = "pending" | "confirmed" | "unavailable"
export type ConfirmedDraftBase =
  | { kind: "painted"; version: number; isCurrent: () => boolean }
  | { kind: "own-create"; read: () => OwnCreateDraftState }
  | { kind: "unresolved" }
type PaintedText = { version: number; rawBody: string }
type Entry = {
  owner: symbol
  isCurrent: () => boolean
  admission: symbol
  snapshot: ConfirmedBoardProjection | null
  ownCreates: Map<string, OwnCreate>
  painted: Map<string, PaintedText>
}
const entries = new WeakMap<CanvasStore, Entry>()
const subscriptions = new WeakMap<CanvasStore, Set<() => void>>()


const object = (value: unknown) =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null

// HTML textarea normalizes line endings. Missing Markdown is the empty editor
// only; malformed content is not evidence that the submitted text was empty.
const editorText = (value: string) => value.replace(/\r\n?/g, "\n")
function createText(payload: Record<string, unknown>): string | undefined {
  if (payload.content === undefined) return ""
  const value = object(payload.content)?.markdown
  return typeof value === "string" ? editorText(value) : undefined
}

function createGeometry(payload: Record<string, unknown>): CreateGeometry | undefined {
  const properties = object(payload.properties)
  const position = object(object(properties?.nodePosition)?.position)
  const size = object(object(properties?.nodeSize)?.size)
  const { x, y } = position ?? {}
  const { width, height } = size ?? {}
  return typeof x === "number" && typeof y === "number" &&
    typeof width === "number" && typeof height === "number" &&
    [x, y, width, height].every(Number.isFinite) && width > 0 && height > 0
    ? [x, y, width, height] : undefined
}

function editableSnapshot(snapshot: ConfirmedBoardProjection | null): snapshot is ConfirmedBoardProjection {
  return !!snapshot && !snapshot.publicRead &&
    (snapshot.nativeRole === "owner" || snapshot.nativeRole === "member")
}

function matchesCreatePayload(payload: Record<string, unknown>, id: string, scope: Scope, proof: OwnCreate) {
  if (payload.id !== id || payload.graphUid !== scope.boardId || payload.type !== "note" ||
      (payload.parentId ?? null) !== scope.rootId || Object.hasOwn(payload, "sheetParentId") ||
      createText(payload) !== proof.initialText) return false
  const expectedGeometry = proof.submittedGeometry
  if (!expectedGeometry) return true
  const geometry = createGeometry(payload)
  return !!geometry && geometry.every((value, index) => value === expectedGeometry[index])
}

function matchesCreateRecord(record: JazzCanvasRecord, id: string, scope: Scope, proof: OwnCreate) {
  const payload = object(record?.payload)
  return !!payload && record.id === id && record.boardId === scope.boardId && record.kind === "node" &&
    record.version === 1 && record.updatedBy === proof.accountId &&
    matchesCreatePayload(payload, id, scope, proof)
}


function notify(store: CanvasStore): void {
  subscriptions.get(store)?.forEach(listener => listener())
}


export function readConfirmedBoardProjection(store: CanvasStore): ConfirmedBoardProjection | null {
  const entry = entries.get(store)
  return entry?.isCurrent() ? entry.snapshot : null
}


/** A local editor may capture *its own* create correlation before a row exists.
 * The reader binds the same ephemeral lease/token, never an entity ID alone.
 * A matching GET without the successful direct create response is insufficient. */
export function captureOwnCreateDraft(store: CanvasStore, id: string, initialValue: string): (() => OwnCreateDraftState) | undefined {
  const entry = entries.get(store)
  const proof = entry?.ownCreates.get(id)
  if (!entry || !proof || !entry.isCurrent() || !editableSnapshot(entry.snapshot) ||
      entry.snapshot.accountId !== proof.accountId || entry.snapshot.records.some(row => row.id === id) ||
      proof.initialText !== editorText(initialValue)) return
  return () => {
    const snapshot = entry.snapshot
    if (entries.get(store) !== entry || !entry.isCurrent() || entry.ownCreates.get(id) !== proof ||
        !editableSnapshot(snapshot) || snapshot.accountId !== proof.accountId) return "unavailable"
    const record = snapshot.records.find(row => row.id === id)
    if (!record) return proof.acknowledged || proof.observed ? "unavailable" : "pending"
    return proof.acknowledged && matchesCreateRecord(record, id, snapshot, proof) ? "confirmed" : "unavailable"
  }
}


/**
 * The accepted row can advance before the Board scene is painted. Capture
 * the actual displayed preimage, bound to that paint's authoritative version.
 * The current accepted read remains an independent commit fence.
 */
export function captureConfirmedDraftBase(store: CanvasStore, id: string, initialValue: string): ConfirmedDraftBase {
  const entry = entries.get(store)
  if (entry?.isCurrent() && editableSnapshot(entry.snapshot)) {
    const painted = entry.painted.get(id)
    const node = store.getNode(asNodeId(id))
    if (painted && node && entry.snapshot.records.some(row => row.id === id && row.kind === "node") &&
        (node.content ?? "") === painted.rawBody && editorText(painted.rawBody) === editorText(initialValue)) {
      const { accountId, boardId, rootId } = entry.snapshot
      const admission = entry.admission
      const { version } = painted
      return { kind: "painted", version, isCurrent: () => {
        const current = entry.snapshot
        return entries.get(store) === entry && entry.isCurrent() && entry.admission === admission &&
          editableSnapshot(current) && current.accountId === accountId && current.boardId === boardId &&
          current.rootId === rootId && current.records.some(row => row.id === id && row.kind === "node" && row.version === version)
      } }
    }
    const read = captureOwnCreateDraft(store, id, initialValue)
    if (read) return { kind: "own-create", read }
  }
  return { kind: "unresolved" }
}


/** Synchronous lease changes also retire a mounted first-party private Page owner. */
export function subscribeConfirmedBoardProjection(store: CanvasStore, listener: () => void) {
  let listeners = subscriptions.get(store)
  if (!listeners) subscriptions.set(store, listeners = new Set())
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}


export function useConfirmedBoardProjection(store: CanvasStore): ConfirmedBoardProjection | null {
  const subscribe = useCallback((listener: () => void) => subscribeConfirmedBoardProjection(store, listener), [store])
  const getSnapshot = useCallback(() => readConfirmedBoardProjection(store), [store])
  return useSyncExternalStore(subscribe, getSnapshot, () => null)
}


/** A scope owner may publish or clear only its own accepted canonical reads. */
export function bindConfirmedBoardProjection(store: CanvasStore, scope: Scope, isCurrent: () => boolean) {
  const owner = Symbol()
  let boundAccountId: string | null = null
  const entry: Entry = { owner, isCurrent, admission: Symbol(), snapshot: null, ownCreates: new Map(), painted: new Map() }
  entries.set(store, entry)
  const editableOwner = (accountId: string) => entries.get(store)?.owner === owner && isCurrent() &&
    boundAccountId === accountId && editableSnapshot(entry.snapshot) && entry.snapshot.accountId === accountId
  notify(store)
  return {
    bindAccountId(accountId: string) {
      boundAccountId ??= accountId
    },
    boundAccountId() {
      return boundAccountId
    },
    // Correlation lives in the same scope as the confirmed read, but is not
    // exposed in that read or persisted. Existing server write checks rule.
    beginOwnCreate(id: string, initialValue: string) {
      entry.ownCreates.delete(id)
      entry.painted.delete(id)
      const accountId = boundAccountId
      if (!id || !accountId || !editableOwner(accountId) ||
          entry.snapshot?.records.some(row => row.id === id)) return
      entry.ownCreates.set(id, { accountId, initialText: editorText(initialValue), acknowledged: false, observed: false })
    },
    retireOwnCreate(id: string) { entry.ownCreates.delete(id) },
    retirePainted(id: string) { entry.painted.delete(id) },
    // Never expose an earlier marker from inside a synchronous scene apply.
    beginPaint() { entry.painted.clear() },
    finishPaint(snapshot: JazzCanvasSnapshot, overlayHeads: ReadonlyMap<string, number>) {
      const accountId = boundAccountId
      if (!accountId || !editableOwner(accountId) || snapshot.board_id !== scope.boardId ||
          snapshot.public_read === true || (snapshot.role !== "owner" && snapshot.role !== "member")) return
      const accepted = new Map(entry.snapshot?.records.map(row => [row.id, row]))
      for (const row of snapshot.entities) {
        const confirmed = accepted.get(row.id)
        const head = overlayHeads.get(row.id)
        if (row.kind !== "node" || !confirmed || confirmed.kind !== "node" ||
            confirmed.version !== row.version || (row.payload.parentId ?? null) !== scope.rootId ||
            Object.hasOwn(row.payload, "sheetParentId") || (head !== undefined && head !== row.version)) continue
        const node = store.getNode(asNodeId(row.id))
        if (node) entry.painted.set(row.id, { version: row.version, rawBody: node.content ?? "" })
      }
    },
    // A real same-version local edit can extend its exact displayed preimage
    // (e.g. another body draft before the existing journal flush). It cannot
    // infer a newer version from optimistic scene data or a pending ACK.
    advancePaintedText(id: string, version: number, before: unknown, after: unknown) {
      const accountId = boundAccountId
      const painted = entry.painted.get(id)
      const oldBody = typeof before === "string" ? before : before == null ? "" : undefined
      const newBody = typeof after === "string" ? after : after == null ? "" : undefined
      const node = store.getNode(asNodeId(id))
      if (accountId && editableOwner(accountId) && painted && painted.version === version &&
          entry.snapshot?.records.some(row => row.id === id && row.kind === "node" && row.version === version) &&
          oldBody === painted.rawBody && newBody !== undefined && node && (node.content ?? "") === newBody) {
        entry.painted.set(id, { version, rawBody: newBody })
      } else {
        entry.painted.delete(id)
      }
    },
    prepareOwnCreate(id: string, accountId: string, payload: JazzCanvasRecord["payload"]) {
      const proof = entry.ownCreates.get(id)
      const geometry = createGeometry(payload)
      if (!proof || proof.acknowledged || proof.submittedGeometry) return
      if (!geometry || proof.accountId !== accountId || !editableOwner(accountId) ||
          !matchesCreatePayload(payload, id, scope, proof)) {
        entry.ownCreates.delete(id)
        return
      }
      proof.submittedGeometry = geometry
      // Only this exact fulfilled ordinary create can acknowledge this token.
      return (result: JazzCanvasRecord) => {
        if (entry.ownCreates.get(id) !== proof) return
        if (!editableOwner(accountId) || !matchesCreateRecord(result, id, scope, proof)) {
          entry.ownCreates.delete(id)
          return
        }
        proof.acknowledged = true
      }
    },
    clear() {
      if (entries.get(store)?.owner !== owner) return
      entry.ownCreates.clear()
      entry.painted.clear()
      entry.admission = Symbol()
      if (!entry.snapshot) return
      entry.snapshot = null
      notify(store)
    },
    close() {
      entry.ownCreates.clear()
      entry.painted.clear()
      if (entries.get(store)?.owner !== owner) return
      entries.delete(store)
      notify(store)
    },
    publish(snapshot: JazzCanvasSnapshot, accountId: string) {
      if (entries.get(store)?.owner !== owner || !isCurrent() || !accountId ||
          snapshot.board_id !== scope.boardId || (boundAccountId !== null && boundAccountId !== accountId)) return
      splitJazzCanvasEntities(snapshot)
      const uniqueIds = new Set<string>()
      const ownCreateRows = new Map<string, JazzCanvasRecord>()
      for (const record of snapshot.entities) {
        if (!record.id || !Number.isSafeInteger(record.version) || record.version < 1 ||
            (record.kind !== "node" && record.kind !== "link") || uniqueIds.has(record.id)) {
          throw new Error("Invalid canonical Jazz record")
        }
        uniqueIds.add(record.id)
        if (entry.ownCreates.has(record.id)) ownCreateRows.set(record.id, record)
      }
      const records = snapshot.entities.filter(({ payload }) =>
        !Object.hasOwn(payload, "sheetParentId") && (payload.parentId ?? null) === scope.rootId)
      const previous = entry.snapshot
      const publicRead = snapshot.public_read === true
      const { role } = snapshot
      const nativeRole = role === "owner" || role === "member" || role === "viewer" ? role : undefined
      if (publicRead || (nativeRole !== "owner" && nativeRole !== "member") || previous?.accountId !== accountId) {
        entry.painted.clear()
        // A later matching numeric revision cannot revive an earlier editing
        // admission after an accepted loss of scope or write role.
        entry.admission = Symbol()
      } else {
        const inScope = new Set(records.filter(row => row.kind === "node").map(row => row.id))
        for (const id of entry.painted.keys()) if (!inScope.has(id)) entry.painted.delete(id)
      }
      // Retire on any accepted mismatch, even if the public projection would
      // deduplicate a same-version read. An absent row before create is normal;
      // absence after any observed row or acknowledged create is not.
      for (const [id, proof] of entry.ownCreates) {
        // An accepted same-ID row outside the original layer also retires it.
        const record = ownCreateRows.get(id)
        if (publicRead || (nativeRole !== "owner" && nativeRole !== "member") || proof.accountId !== accountId ||
            (record ? !matchesCreateRecord(record, id, scope, proof) : proof.acknowledged || proof.observed)) {
          entry.ownCreates.delete(id)
        } else if (record) {
          proof.observed = true
        }
      }
      if (previous?.accountId === accountId && previous.publicRead === publicRead && previous.nativeRole === nativeRole &&
          previous.records.length === records.length &&
          previous.records.every((record, index) => record.id === records[index].id &&
            record.version === records[index].version)) return
      entry.snapshot = { ...scope, accountId, publicRead, ...(nativeRole ? { nativeRole } : {}), records: structuredClone(records) }
      notify(store)
    },
  }
}

/** A null result is deliberately not a version; it includes deletion/lost scope. */
export function readConfirmedRecordVersion(store: CanvasStore, id: string): number | null {
  return readConfirmedBoardProjection(store)?.records.find(record => record.id === id)?.version ?? null
}
