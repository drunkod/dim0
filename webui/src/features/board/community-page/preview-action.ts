import type { CanvasStore } from "@canvas-harness/core"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { JazzCanvasApiError, loadJazzCanvas, writeJazzNote } from "../jazz/jazz-canvas-api"
import { readConfirmedBoardProjection, type ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { readAuthoring, sameConfiguration } from "./authoring"
import { COMMUNITY_PAGE_PREVIEW_SOURCE, resolveCommunityPreviewTarget } from "./preview-target"

type Input = { store: CanvasStore; snapshot: ConfirmedBoardProjection; title?: string }
type Failure = "scope" | "unavailable" | "conflict" | "write"
export type CommunityPreviewResult = { ok: true; id: string; disposition: "existing" | "created" | "awaiting" }
  | { ok: false; code: Failure }
const fail = (code: Failure): CommunityPreviewResult => ({ ok: false, code })
const existing = (id: string): CommunityPreviewResult => ({ ok: true, id, disposition: "existing" })
const deps = { read: readConfirmedBoardProjection, state: useBoardAppStore.getState, load: loadJazzCanvas, write: writeJazzNote }
type Ports = Pick<typeof deps, "read" | "load" | "write"> & {
  state(): Pick<ReturnType<typeof deps.state>, "boardId" | "rootId" | "boardVisibility" | "boardRole" | "canEdit" | "viewMode">
}

// All native first-run actions for a layer address the same record; never upsert it.
async function targetId(boardId: string, rootId: string | null): Promise<string> {
  const name = JSON.stringify(["DIM0 Community Preview v1", boardId, rootId])
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(name)))
  return Array.from(digest.subarray(0, 16), n => n.toString(16).padStart(2, "0")).join("")
}

const editor = (role: unknown) => role === "owner" || role === "member"
function resolve(snapshot: ConfirmedBoardProjection): CommunityPreviewResult | null {
  const target = resolveCommunityPreviewTarget(snapshot)
  if (target.status === "existing") return existing(target.id)
  if (target.status === "absent") return null
  return fail(target.status === "ambiguous" ? "conflict" : "unavailable")
}

/** Explicit action only. Uses the existing authorized create, never a JSX patch or a second subscription. */
export async function ensureCommunityPreview({ store, snapshot: initial, title = "Community page preview" }: Input,
  port: Ports = deps): Promise<CommunityPreviewResult> {
  const { boardId, accountId, rootId } = initial
  const current = () => {
    const s = port.read(store), board = port.state()
    return !initial.publicRead && !!accountId && s && !s.publicRead && s.accountId === accountId &&
      s.boardId === boardId && s.rootId === rootId && board.boardId === boardId &&
      (board.rootId ?? null) === rootId && board.viewMode === "board" && board.boardVisibility === "private" && editor(board.boardRole) && board.canEdit
      ? s : null
  }
  // Needed only on create/conflict: the ordinary scoped GET also finds existing legacy
  // Applets with arbitrary IDs even if this session's last SSE delivery is behind.
  async function fresh(): Promise<ConfirmedBoardProjection | null> {
    const result = await port.load(boardId, accountId)
    if (!current() || result.board_id !== boardId || result.visibility !== "private" ||
        result.public_read === true || !editor(result.role)) return null
    return { boardId, rootId, accountId, publicRead: false,
      records: result.entities.filter(r => (r.payload.parentId ?? null) === rootId && !Object.hasOwn(r.payload, "sheetParentId")) }
  }
  try {
    let local = current()
    if (!local) return fail("scope")
    const ready = resolve(local)
    if (ready) return ready
    const id = await targetId(boardId, rootId)
    if (!current()) return fail("scope")
    const confirmed = await fresh()
    local = current()
    if (!local || !confirmed) return fail("scope")
    const fromServer = resolve(confirmed)
    if (fromServer) return fromServer
    const fromLocal = resolve(local)
    if (fromLocal) return fromLocal
    if (!sameConfiguration(readAuthoring(local), readAuthoring(confirmed)) ||
        confirmed.records.some(row => row.id === id)) return fail("conflict")
    try {
      // The service validates Applet source and inserts in a serializable transaction:
      // a live ID conflicts rather than rewriting content or versions.
      const receipt = await port.write(boardId, { id, title, markdown: COMMUNITY_PAGE_PREVIEW_SOURCE,
        x: 400, y: 0, note_type: "applet", parent_id: rootId }, accountId)
      local = current()
      if (!local) return fail("scope")
      const seen = local.records.find(row => row.id === id)
      const accepted = resolveCommunityPreviewTarget({ ...local, records: seen ? local.records : [...local.records, receipt] })
      if (receipt.id !== id || accepted.status !== "existing" || accepted.id !== id) return fail("conflict")
      return { ok: true, id, disposition: "created" }
    } catch (error) {
      // Two authorized creates can race: Jazz may surface a serialization failure
      // as 503 instead of the usual 409. Never re-submit the write. Open only
      // the same uniquely confirmed Applet from the normal scoped read/stream.
      if (!(error instanceof JazzCanvasApiError) || ![409, 503].includes(error.status)) throw error
      if (!current()) return fail("scope")
      const latest = await fresh()
      if (!latest) return fail("scope")
      const found = resolveCommunityPreviewTarget(latest)
      if (found.status === "existing" && found.id === id) return existing(id)
      if (found.status === "absent" && !latest.records.some(row => row.id === id) &&
          sameConfiguration(readAuthoring(confirmed), readAuthoring(latest))) {
        // The Page control has a bounded local wait; an unobserved ID cannot navigate.
        return { ok: true, id, disposition: "awaiting" }
      }
      return fail("conflict")
    }
  } catch (error) {
    return fail(!current() || (error instanceof JazzCanvasApiError && [401, 403, 404].includes(error.status)) ? "scope" : "write")
  }
}
