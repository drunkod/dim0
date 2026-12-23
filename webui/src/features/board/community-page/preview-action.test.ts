import { describe, expect, it, vi } from "vitest"
import type { CanvasStore } from "@canvas-harness/core"
import { JazzCanvasApiError, type JazzCanvasRecord, type JazzCanvasSnapshot } from "../jazz/jazz-canvas-api"
import type { ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { configurationTitle } from "./authoring"
import { ensureCommunityPreview } from "./preview-action"
import { COMMUNITY_PAGE_PREVIEW_SOURCE as marker } from "./preview-target"

type Port = NonNullable<Parameters<typeof ensureCommunityPreview>[1]>
const boardId = "aa".repeat(16)
const id = (n: number) => n.toString(16).padStart(32, "0")
function note(nodeId: string, type: string, title: string, markdown: string): JazzCanvasRecord {
  return { boardId, id: nodeId, kind: "node", version: 1, updatedBy: "organizer",
    payload: { type: "note", id: nodeId, graphUid: boardId, style: { type }, label: { markdown: title },
      content: { markdown } } }
}
const event = note(id(1), "text", "Meet at the bridge", "10:00")
const config = note(id(2), "text", configurationTitle, JSON.stringify({
  blocks: [{ blockId: "meet", entityId: event.id, fields: ["title", "text"] }],
}))
const ordinary = note(id(3), "applet", "Ordinary", "<Widget><div /></Widget>")
const preview = (nodeId: string) => note(nodeId, "applet", "Preview", marker)
const records = [event, config, ordinary]
const store = {} as CanvasStore
function context(rows = records, accountId = "organizer") {
  let snapshot: ConfirmedBoardProjection | null = { boardId, rootId: null, accountId, publicRead: false, records: rows }
  const input = { store, snapshot }
  const board: ReturnType<Port["state"]> = { boardId, rootId: null, boardRole: "owner", boardVisibility: "private", canEdit: true, viewMode: "board" }
  let server = rows.slice()
  const response = (): JazzCanvasSnapshot => ({ board_id: boardId, visibility: "private", role: "owner", entities: server.slice() })
  const load = vi.fn<Port["load"]>(async () => response())
  const write = vi.fn<Port["write"]>(async (_boardId, data) => {
    if (server.some(row => row.id === data.id)) throw new JazzCanvasApiError(409, "write note")
    const row = note(data.id, data.note_type!, data.title, data.markdown)
    if (data.parent_id) row.payload.parentId = data.parent_id
    server.push(row)
    return row
  })
  const ports: Port = { state: () => board, read: () => snapshot, load, write }
  return { input, board, ports, load, write, response, run: () => ensureCommunityPreview(input, ports),
    incoming: (s: ConfirmedBoardProjection | null) => { snapshot = s }, replace: (r: JazzCanvasRecord[]) => { server = r } }
}

describe("explicit private Page preview action", () => {
  it("creates only the canonical Applet marker and reopens the same object on repeat, even if SSE lags", async () => {
    const c = context()
    const first = await c.run()
    expect(first).toMatchObject({ ok: true, disposition: "created" })
    if (!first.ok) throw Error()
    expect(first.id).toMatch(/^[a-f0-9]{32}$/)
    expect(c.write).toHaveBeenCalledWith(boardId, { id: first.id, title: "Community page preview", markdown: marker,
      x: 400, y: 0, note_type: "applet", parent_id: null }, "organizer")
    expect(c.load).toHaveBeenCalledWith(boardId, "organizer")
    expect(await c.run()).toEqual({ ok: true, id: first.id, disposition: "existing" })
    expect(c.write).toHaveBeenCalledTimes(1)
    expect(c.response().entities.slice(0, 3)).toEqual(records)
  })
  it("opens a working existing arbitrary ID, refuses ambiguous/unconfigured views, and never modifies ordinary JSX", async () => {
    const known = preview(id(7))
    const local = context([...records, known])
    expect(await local.run()).toEqual({ ok: true, id: known.id, disposition: "existing" })
    expect(local.write).not.toHaveBeenCalled()
    const remote = context()
    remote.replace([...records, known])
    expect(await remote.run()).toEqual({ ok: true, id: known.id, disposition: "existing" })
    expect(remote.write).not.toHaveBeenCalled()
    for (const [rows, code] of [[[], "unavailable"], [[...records, known, preview(id(8))], "conflict"]] as const) {
      const c = context([...rows])
      expect(await c.run()).toEqual({ ok: false, code })
      expect(c.write).not.toHaveBeenCalled()
    }
  })
  it("two independent editors with stale streams converge on the same single server insert", async () => {
    const a = context(), b = context(records, "second")
    let open!: () => void
    const both = new Promise<void>(resolve => { open = resolve })
    let reads = 0
    const simultaneousRead: Port["load"] = async () => {
      const captured = a.response()
      if (++reads === 2) open()
      await both
      return captured
    }
    a.ports.load = b.ports.load = simultaneousRead
    b.ports.write = a.write
    const out = await Promise.all([a.run(), b.run()])
    expect(out.every(r => r.ok)).toBe(true)
    const successes = out.filter(r => r.ok)
    expect(new Set(successes.map(r => r.id)).size).toBe(1)
    expect(successes.map(r => r.disposition).sort()).toEqual(["created", "existing"])
    expect(a.response().entities).toHaveLength(4)
    expect(a.write.mock.calls.map(args => args[2]).sort()).toEqual(["organizer", "second"])
  })
  it("observes the same saved Applet after a 503 from the losing native create", async () => {
    const c = context()
    c.write.mockImplementation(async (_board, data) => {
      c.replace([...records, preview(data.id)])
      throw new JazzCanvasApiError(503, "write note")
    })
    expect(await c.run()).toEqual({ ok: true, id: c.write.mock.calls[0][1].id, disposition: "existing" })
    expect(c.write).toHaveBeenCalledTimes(1)
    expect(c.load).toHaveBeenCalledTimes(2)
  })
  it("allows only a bounded local wait for the intended ID if a 503 has not settled", async () => {
    const c = context()
    c.write.mockRejectedValue(new JazzCanvasApiError(503, "write note"))
    expect(await c.run()).toEqual({ ok: true, id: c.write.mock.calls[0][1].id, disposition: "awaiting" })
    expect(c.write).toHaveBeenCalledTimes(1)
    expect(c.response().entities).toEqual(records)
  })
  it("does not return an ID occupied by a normal note after a racing 409", async () => {
    const c = context()
    c.write.mockImplementation(async (_board, data) => {
      c.replace([...records, note(data.id, "text", "Someone else's note", "unchanged")])
      throw new JazzCanvasApiError(409, "write note")
    })
    expect(await c.run()).toEqual({ ok: false, code: "conflict" })
    expect(c.write).toHaveBeenCalledTimes(1)
  })
  it("rejects viewer, public, read-only, changed account/layer and withdrawn close-time permission", async () => {
    for (const check of ["viewer", "public", "uneditable", "account", "layer", "late-local", "late-server", "late-write"]) {
      const c = context()
      if (check === "viewer") c.board.boardRole = "viewer"
      if (check === "public") c.board.boardVisibility = "public"
      if (check === "uneditable") c.board.canEdit = false
      if (check === "account") c.incoming({ ...c.input.snapshot, accountId: "other" })
      if (check === "layer") c.incoming({ ...c.input.snapshot, rootId: id(90) })
      if (check === "late-local") c.load.mockImplementation(async () => { c.incoming(null); return c.response() })
      if (check === "late-server") c.load.mockImplementation(async () => ({ ...c.response(), role: "viewer" }))
      if (check === "late-write") c.write.mockImplementation(async (_, d) => { c.incoming(null); return preview(d.id) })
      expect(await c.run()).toEqual({ ok: false, code: "scope" })
      if (check !== "late-write") expect(c.write).not.toHaveBeenCalled()
    }
  })
  it("does not create a shared Applet after the editor leaves Board during its pending read", async () => {
    const c = context()
    c.load.mockImplementation(async () => {
      c.board.viewMode = "page"
      return c.response()
    })
    expect(await c.run()).toEqual({ ok: false, code: "scope" })
    expect(c.write).not.toHaveBeenCalled()
  })
  it("fails closed on a changed server configuration or a failed write; never blindly resubmits", async () => {
    const changed = context()
    changed.replace([event, { ...config, version: 2 }])
    expect(await changed.run()).toEqual({ ok: false, code: "conflict" })
    expect(changed.write).not.toHaveBeenCalled()
    const failed = context()
    failed.write.mockRejectedValue(new Error("network"))
    expect(await failed.run()).toEqual({ ok: false, code: "write" })
    expect(failed.write).toHaveBeenCalledTimes(1)
  })
})
