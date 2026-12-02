// Host-side client for per-note mini-app widget state — thin wrappers over the
// shared `MiniAppRepo`.
//
// Local-first: state lives in IndexedDB (the `mini_app_state` store), the local
// analog of the backend's /mini-app-state endpoints. Used by MiniAppMount to
// hydrate the iframe's host.initialState and to persist whatever the widget
// passes to host.saveState. Backed by the app-wide engine from the composition
// root (one shared connection).

import { getLocalStores } from "@/features/local-stores"

export type MiniAppSharedState = {
  board_id: string
  note_id: string
  version: number
  value: unknown
}

export type MiniAppStateVerification = (write?:boolean) => Promise<boolean>

/** Create a board-scoped shared state session with explicit hydration and CAS writes. */
export function createMiniAppStateSession(
  boardId: string,
  noteId: string,
  verify: MiniAppStateVerification,
) {
  let version: number | null = null
  let generation = 0
  let hydrated = false
  let writeChain = Promise.resolve()

  async function load(): Promise<unknown> {
    const request = ++generation
    hydrated = false
    version = null
    if (!await verify()) throw new Error("Mini-app state scope is no longer valid")
    const response = await fetch(`/patchboard-private/api/mini-app-state?board_id=${encodeURIComponent(boardId)}&note_id=${encodeURIComponent(noteId)}`, {
      credentials: "include", cache: "no-store",
    })
    if (!await verify()) throw new Error("Mini-app state scope is no longer valid")
    if (!response.ok) throw new Error(`Mini-app state read failed (${response.status})`)
    const data: unknown = await response.json()
    if (request !== generation) throw new Error("Mini-app state read was superseded")
    const result = validateResponse(data, boardId, noteId)
    if(!await verify())throw new Error("Mini-app state scope is no longer valid")
    if (request !== generation) throw new Error("Mini-app state read was superseded")
    version = result.version
    hydrated = true
    return result.value
  }

  function save(value: unknown): Promise<void> {
    const requestedGeneration=generation
    const operation = writeChain.then(async () => {
      validateJson(value)
      if(requestedGeneration!==generation)throw new Error("Mini-app state write was superseded")
      if (!await verify(true)) throw new Error("Mini-app state scope is no longer valid")
      if (!hydrated || version === null) throw new Error("Mini-app state has not been hydrated")
      const expectedVersion = version
      const response = await fetch("/patchboard-private/api/mini-app-state", {
        method: "POST", credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ board_id: boardId, note_id: noteId, expected_version: expectedVersion, value: { mini_app_value: value } }),
      })
      if (!await verify(true)) throw new Error("Mini-app state scope is no longer valid")
      if (!response.ok) throw new Error(response.status === 409
        ? "Mini-app state changed elsewhere. Retry to load the latest state."
        : `Mini-app state write failed (${response.status})`)
      const result = validateResponse(await response.json(), boardId, noteId)
      if (!await verify(true)) throw new Error("Mini-app state scope is no longer valid")
      if (requestedGeneration!==generation || !hydrated || version !== expectedVersion) throw new Error("Mini-app state write was superseded")
      if (result.version !== expectedVersion + 1) throw new Error("Mini-app state response version mismatch")
      version = result.version
      hydrated = true
    })
    writeChain = operation.catch(() => { if(requestedGeneration===generation){hydrated=false;version=null} })
    return operation
  }

  return { load, save, cancel: () => { generation += 1; version = null; hydrated = false } }
}

function validateResponse(data: unknown, boardId: string, noteId: string): MiniAppSharedState {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid mini-app state response")
  const row = data as Record<string, unknown>
  if (row.board_id !== boardId || row.note_id !== noteId || !Number.isSafeInteger(row.version) || (row.version as number) < 0) {
    throw new Error("Mini-app state response scope or version mismatch")
  }
  if(row.version===0&&row.value!==undefined || (row.version as number)>0&&!Object.hasOwn(row,"value"))throw new Error("Invalid mini-app state value")
  if (row.value !== undefined) validateJson(row.value)
  return { board_id: boardId, note_id: noteId, version: row.version as number, value: row.value }
}

function validateJson(value: unknown): void {
  let json: string | undefined
  try { json = JSON.stringify(value) } catch { throw new Error("Mini-app state must be JSON") }
  if (json === undefined || new TextEncoder().encode(json).byteLength > 16_384) throw new Error("Mini-app state exceeds 16 KiB")
  const inspect = (item: unknown): boolean => {
    if (item === null || typeof item === "string" || typeof item === "boolean") return true
    if (typeof item === "number") return Number.isFinite(item)
    if (Array.isArray(item)) return item.every(inspect)
    return typeof item === "object" && Object.values(item).every(inspect)
  }
  if (!inspect(JSON.parse(json)) || !inspect(value)) throw new Error("Mini-app state must be JSON")
}


/**
 * Fetch the saved state for the given note. Returns the stored value (which may
 * itself be any JSON, including ``null``) or ``undefined`` when none exists.
 */
export async function fetchMiniAppState(noteId: string): Promise<unknown> {
  return (await getLocalStores()).miniApps.getState(noteId)
}


/**
 * Persist the given state for the note. Overwrites any previous value — widget
 * state has no history in v1.
 */
export async function saveMiniAppState(noteId: string, state: unknown): Promise<void> {
  await (await getLocalStores()).miniApps.putState(noteId, state)
}
