import { useMemo, useSyncExternalStore } from "react"
import type { ConfirmedBoardProjection } from "../view-data/confirmed-board"

type Field = Readonly<{ name: "title" | "text"; value: string }>
export type ChronicleResponse = Readonly<{
  viewId: string; revision: number; timeZone: string
  rows: readonly Readonly<{ id: string; version: number; fields: readonly Field[] }>[]
}>
type View = Readonly<{ id: string; version: number }>
type Entry = {
  data: ChronicleResponse | null
  users: Map<() => void, number>
  abort?: AbortController
}
const cache = new WeakMap<ConfirmedBoardProjection, Map<string, Entry>>()
const noSnapshot = () => null
const noSubscribe = () => () => {}
const version = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 1
const id = (v: unknown): v is string =>
  typeof v === "string" && /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(v)

function record(v: unknown, ...keys: string[]): Record<string, unknown> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null
  const x = v as Record<string, unknown>
  return Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k)) ? x : null
}

function decode(value: unknown, view: View): ChronicleResponse | null {
  const x = record(value, "viewId", "revision", "timeZone", "rows")
  if (!x || x.viewId !== view.id || x.revision !== view.version || !Array.isArray(x.rows) ||
      x.rows.length > 2000 || typeof x.timeZone !== "string" || x.timeZone.length > 100) return null
  try { new Intl.DateTimeFormat("en", { timeZone: x.timeZone }) } catch { return null }
  const rows: ChronicleResponse["rows"][number][] = []
  const ids = new Set<string>()
  for (const raw of x.rows) {
    const row = record(raw, "id", "version", "fields")
    if (!row || !id(row.id) || ids.has(row.id) || !version(row.version) ||
        !Array.isArray(row.fields) || row.fields.length < 1 || row.fields.length > 2) return null
    const fields: Field[] = []
    for (const rawField of row.fields) {
      const field = record(rawField, "name", "value")
      if (!field || (field.name !== "title" && field.name !== "text") ||
          typeof field.value !== "string" || field.value.length > 16_000 ||
          fields.some(previous => previous.name === field.name)) return null
      fields.push({ name: field.name, value: field.value })
    }
    ids.add(row.id)
    rows.push({ id: row.id, version: row.version as number, fields })
  }
  return { viewId: view.id, revision: view.version, timeZone: x.timeZone, rows }
}

function resource(snapshot: ConfirmedBoardProjection, view: View) {
  const key = view.id + ":" + view.version
  const get = () => cache.get(snapshot)?.get(key)
  return {
    getSnapshot: () => get()?.data ?? null,
    subscribe(listener: () => void) {
      let map = cache.get(snapshot)
      if (!map) cache.set(snapshot, map = new Map())
      let entry = map.get(key)
      if (!entry) {
        const abort = new AbortController()
        const current: Entry = { data: null, users: new Map(), abort }
        entry = current
        map.set(key, entry)
        const query = new URLSearchParams({ board_id: snapshot.boardId })
        if (snapshot.rootId !== null) query.set("layer_id", snapshot.rootId)
        void (async () => {
          try {
            const response = await fetch("/patchboard-private/api/canvas/community-chronicle?" + query, {
              credentials: "same-origin", cache: "no-store", signal: abort.signal,
              headers: { "X-Expected-Account-Id": snapshot.accountId },
            })
            if (!response.ok || abort.signal.aborted) return
            const data = decode(await response.json(), view)
            if (get() !== current || abort.signal.aborted || !current.users.size || !data) return
            current.data = data
            current.users.forEach((_, notify) => notify())
          } catch { /* No fallback to canvas records. */ }
        })()
      }
      const subscribed = entry
      subscribed.users.set(listener, (subscribed.users.get(listener) ?? 0) + 1)
      return () => {
        const count = subscribed.users.get(listener) ?? 0
        if (count > 1) subscribed.users.set(listener, count - 1)
        else subscribed.users.delete(listener)
        queueMicrotask(() => {
          if (subscribed.users.size || get() !== subscribed) return
          map.delete(key)
          subscribed.abort?.abort()
          subscribed.data = null
        })
      }
    },
  }
}

export function useChronicleRead(snapshot: ConfirmedBoardProjection | null, view: View | null): ChronicleResponse | null {
  const viewId = view?.id
  const revision = view?.version
  const source = useMemo(() =>
    snapshot && !snapshot.publicRead && snapshot.accountId && id(snapshot.boardId) &&
      (snapshot.rootId === null || id(snapshot.rootId)) && id(viewId) && revision !== undefined && version(revision)
      ? resource(snapshot, { id: viewId, version: revision }) : null,
    [snapshot, viewId, revision])
  return useSyncExternalStore(source?.subscribe ?? noSubscribe, source?.getSnapshot ?? noSnapshot, noSnapshot)
}
