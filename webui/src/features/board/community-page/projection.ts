import { useCallback, useSyncExternalStore } from "react"
import type { CanvasStore } from "@canvas-harness/core"
import { splitJazzCanvasEntities, type JazzCanvasRecord, type JazzCanvasSnapshot } from "../jazz/jazz-canvas-api"


export type CommunityPageProjection = Readonly<{
  boardId: string
  rootId: string | null
  accountId: string
  publicRead: boolean
  records: readonly JazzCanvasRecord[]
}>

type Scope = Pick<CommunityPageProjection, "boardId" | "rootId">
type Entry = { owner: symbol; isCurrent: () => boolean; snapshot: CommunityPageProjection | null }
const entries = new WeakMap<CanvasStore, Entry>()
const subscriptions = new WeakMap<CanvasStore, Set<() => void>>()


function notify(store: CanvasStore): void {
  subscriptions.get(store)?.forEach(listener => listener())
}


export function readCommunityPageProjection(store: CanvasStore): CommunityPageProjection | null {
  const entry = entries.get(store)
  return entry?.isCurrent() ? entry.snapshot : null
}


export function useCommunityPageProjection(store: CanvasStore): CommunityPageProjection | null {
  const subscribe = useCallback((listener: () => void) => {
    let listeners = subscriptions.get(store)
    if (!listeners) subscriptions.set(store, listeners = new Set())
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }, [store])
  const getSnapshot = useCallback(() => readCommunityPageProjection(store), [store])
  return useSyncExternalStore(subscribe, getSnapshot, () => null)
}


/** A scope owner may publish or clear only its own accepted canonical reads. */
export function bindCommunityPageProjection(store: CanvasStore, scope: Scope, isCurrent: () => boolean) {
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
      if (previous?.accountId === accountId && previous.publicRead === publicRead &&
          previous.records.length === records.length &&
          previous.records.every((record, index) => record.id === records[index].id &&
            record.version === records[index].version)) return
      entry.snapshot = { ...scope, accountId, publicRead, records: structuredClone(records) }
      notify(store)
    },
  }
}
