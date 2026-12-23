import { useCallback, useSyncExternalStore } from "react"
import type { CanvasStore } from "@canvas-harness/core"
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
type Entry = { owner: symbol; isCurrent: () => boolean; snapshot: ConfirmedBoardProjection | null }
const entries = new WeakMap<CanvasStore, Entry>()
const subscriptions = new WeakMap<CanvasStore, Set<() => void>>()


function notify(store: CanvasStore): void {
  subscriptions.get(store)?.forEach(listener => listener())
}


export function readConfirmedBoardProjection(store: CanvasStore): ConfirmedBoardProjection | null {
  const entry = entries.get(store)
  return entry?.isCurrent() ? entry.snapshot : null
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
  const entry: Entry = { owner, isCurrent, snapshot: null }
  entries.set(store, entry)
  notify(store)
  return {
    bindAccountId(accountId: string) {
      boundAccountId ??= accountId
    },
    boundAccountId() {
      return boundAccountId
    },
    clear() {
      if (entries.get(store)?.owner !== owner || !entry.snapshot) return
      entry.snapshot = null
      notify(store)
    },
    close() {
      if (entries.get(store)?.owner !== owner) return
      entries.delete(store)
      notify(store)
    },
    publish(snapshot: JazzCanvasSnapshot, accountId: string) {
      if (entries.get(store)?.owner !== owner || !isCurrent() || !accountId ||
          snapshot.board_id !== scope.boardId || (boundAccountId !== null && boundAccountId !== accountId)) return
      splitJazzCanvasEntities(snapshot)
      const uniqueIds = new Set<string>()
      for (const record of snapshot.entities) {
        if (!record.id || !Number.isSafeInteger(record.version) || record.version < 1 ||
            (record.kind !== "node" && record.kind !== "link") || uniqueIds.has(record.id)) {
          throw new Error("Invalid canonical Jazz record")
        }
        uniqueIds.add(record.id)
      }
      const records = snapshot.entities.filter(({ payload }) =>
        !Object.hasOwn(payload, "sheetParentId") && (payload.parentId ?? null) === scope.rootId)
      const previous = entry.snapshot
      const publicRead = snapshot.public_read === true
      const { role } = snapshot
      const nativeRole = role === "owner" || role === "member" || role === "viewer" ? role : undefined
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
