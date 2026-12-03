import { useSyncExternalStore } from "react"
import type { CanvasStore } from "@canvas-harness/core"
import { toast } from "sonner"
import { deleteJazzCanvasEntity, getJazzCanvasEntity, type JazzCanvasRecord } from "./jazz-canvas-api"
import { useBoardAppStore } from "../harness/store/board-app-store"

type Entry = { record: JazzCanvasRecord; verify: () => Promise<void>; busy: boolean; dispose: () => void }
const pending = new WeakMap<CanvasStore, Entry>()
const listeners = new Set<() => void>()
const notify = () => listeners.forEach(fn => fn())
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }
const clear = (store: CanvasStore, entry: Entry) => {
  if (pending.get(store) !== entry) return
  pending.delete(store)
  entry.dispose()
  notify()
}
function inScope(record: JazzCanvasRecord) {
  const scope = useBoardAppStore.getState()
  return scope.boardId === record.boardId && scope.rootId === (record.payload.parentId ?? null) && scope.canEdit
}

/** A confirmed, latest translation is an independent canonical undo step.
 * Remote canvas hydration never creates local history. Do not invent a
 * duplicate local add or use the latest remote version to rebase deletion.
 * A subsequent local history operation retires this narrow undo entry. */
export function registerJazzTranslationUndo(store: CanvasStore, record: JazzCanvasRecord, verify: () => Promise<void>) {
  if (record.version !== 1 || !inScope(record)) return
  const previous = pending.get(store)
  if (previous) clear(store, previous)
  const entry: Entry = { record: structuredClone(record), verify, busy: false, dispose: () => {} }
  const unsubscribe = store.subscribe("change", batch => {
    if (batch.origin !== "remote") clear(store, entry)
  })
  const unscope = useBoardAppStore.subscribe(() => {
    if (!inScope(entry.record)) clear(store, entry)
  })
  entry.dispose = () => { unsubscribe(); unscope() }
  pending.set(store, entry)
  notify()
}

export function useJazzTranslationUndo(store: CanvasStore) {
  return useSyncExternalStore(subscribe, () => {
    const entry = pending.get(store)
    return entry ? entry.busy ? "busy" : "ready" : "none"
  }, () => "none")
}

/** The toolbar and keyboard share the same dispatch. A failed CAS must not
 * fall through to native history and accidentally undo an unrelated edit. */
export async function undoJazzTranslationOrCanvas(store: CanvasStore): Promise<void> {
  const entry = pending.get(store)
  if (!entry) { store.undo(); return }
  if (entry.busy) return
  entry.busy = true
  notify()
  const check = async () => {
    if (pending.get(store) !== entry || !inScope(entry.record)) throw new Error("Board context changed")
    await entry.verify()
    if (pending.get(store) !== entry || !inScope(entry.record)) throw new Error("Board context changed")
  }
  try {
    await check()
    const { boardId, id, version, updatedBy } = entry.record
    const current = await getJazzCanvasEntity(boardId, id)
    await check()
    if (!current || current.id !== id || current.boardId !== boardId ||
        current.version !== version || current.updatedBy !== updatedBy ||
        current.kind !== "node" || current.payload.id !== id ||
        (current.payload.parentId ?? null) !== (entry.record.payload.parentId ?? null)) {
      throw new Error("The translation changed before Undo")
    }
    try {
      const result = await deleteJazzCanvasEntity(boardId, id, version)
      if (result.id !== id || !result.deleted) throw new Error("Undo not confirmed")
    } catch (error) {
      // A transport failure may have happened after commit. Never retry
      // against a newer version; confirm absence under the same authorization.
      await check()
      if (await getJazzCanvasEntity(boardId, id) !== null) throw error
    }
    clear(store, entry)
  } catch {
    clear(store, entry)
    toast.error("Could not undo the translation. It may have changed.")
  }
}
