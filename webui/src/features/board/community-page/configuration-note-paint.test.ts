import { describe, expect, it } from "vitest"
import { createDefaultNote, type Note } from "../types/note"
import { createBoardStore } from "../harness/store/create-board-store"
import { noteToNode } from "../harness/convert/note-to-node"
import { nodeToNote } from "../harness/convert/node-to-note"
import type { BoardAppState } from "../harness/store/board-app-store"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { bindConfirmedBoardProjection, readConfirmedBoardProjection } from "../view-data/confirmed-board"
import { object } from "../view-data/fields"
import { configurationTitle } from "./authoring"
import { prepareConfigurationNotePaint } from "./configuration-note-paint"

const boardId = "10".repeat(16), configId = "20".repeat(16), sourceId = "30".repeat(16)
const raw = JSON.stringify({ blocks: [{ blockId: "a", entityId: sourceId, fields: ["title"] }] })
type Scope = Pick<BoardAppState, "viewMode" | "boardId" | "rootId" | "boardRole" |
  "boardVisibility" | "canEdit" | "presentationMode">
const scene = (rootId: string | null = null, shape: "rectangle" | "text" = "text") => {
  const store = createBoardStore()
  let current = true
  const bind = (account: string) => {
    const lease = bindConfirmedBoardProjection(store, { boardId, rootId }, () => current)
    lease.bindAccountId(account)
    return lease
  }
  const lease = bind("owner")
  const note = (id: string, label: string, body: string): Note => ({
    ...createDefaultNote({ boardId, nodeType: shape }), id, version: 3,
    ...(rootId === null ? {} : { parentId: rootId }), label: { markdown: label }, content: { markdown: body },
  })
  const config = note(configId, configurationTitle, raw)
  const source = note(sourceId, "A member's title", "Not presentation copy")
  const record = (n: Note): JazzCanvasRecord => ({
    id: n.id, boardId, version: n.version, updatedBy: "owner", kind: "node", payload: { ...n },
  })
  const publish = (entities = [record(config), record(source)], role: Scope["boardRole"] = "owner", publicRead = false) =>
    lease.publish({ board_id: boardId, role: role ?? undefined, entities, public_read: publicRead }, "owner")
  const scope: Scope = { boardId, rootId, viewMode: "board", boardRole: "owner",
    canEdit: true, boardVisibility: "private", presentationMode: false }
  const prepare = (language: "ru" | "en" = "en") =>
    prepareConfigurationNotePaint(() => readConfirmedBoardProjection(store), () => scope, language)
  return { store, lease, bind, scope, config, source, record, publish, prepare, retire: () => { current = false } }
}
describe("ordinary configuration Note paint (no renderer or write path)", () => {
  it.each([["text", null], ["rectangle", "layer"]] as const)("localizes %s at scope %s without changing the stored Node or serialization", (shape, layer) => {
    const f = scene(layer, shape)
    f.scope.boardRole = "member"
    f.publish(undefined, "member")
    const node = noteToNode(f.config)
    f.store.addNode(node)
    const snapshot = readConfirmedBoardProjection(f.store), before = JSON.stringify(nodeToNote(node))
    let changes = 0
    const off = f.store.subscribe("change", () => { changes++ })
    expect(f.prepare()?.(node)).toBe("Page settings\nCommunity program")
    expect(f.prepare("ru")?.(node)).toBe("Настройка страницы\nПрограмма сообщества")
    expect(f.prepare()?.(noteToNode(f.source))).toBeUndefined()
    expect(f.store.getNode(node.id)?.content).toBe(raw)
    expect(JSON.stringify(nodeToNote(node))).toBe(before)
    expect(readConfirmedBoardProjection(f.store)).toBe(snapshot)
    expect(changes).toBe(0)
    off()
  })
  it("falls back on local draft, label, version, graph, layer, shape and deleted-node mismatches", () => {
    const f = scene("layer")
    f.publish()
    const n = noteToNode(f.config), paint = f.prepare()!
    expect(paint(n)).toBeDefined()
    const data = object(n.data)
    if (!data) throw new Error("expected canonical Note node data")
    for (const patch of [{ content: "{}" }, { type: "document" as const },
      ...[{ version: 2 }, { version: undefined }, { parentId: undefined }, { graphUid: "another" },
        { sheetParentId: "sheet" }, { styleType: "rectangle" }, { noteType: "document" },
        { label: { markdown: "edited" } }, { deletedAt: "now" }].map(p => ({ data: { ...data, ...p } }))]) {
      expect(paint({ ...n, ...patch })).toBeUndefined()
    }
  })
  it("falls back before React cleanup when Board admission, projection or the account changes", () => {
    const f = scene()
    f.publish()
    const n = noteToNode(f.config), paint = f.prepare()!, prior = { ...f.scope }
    for (const patch of [{ viewMode: "page" }, { boardVisibility: "public" }, { boardRole: "viewer" },
      { boardRole: null }, { boardRole: "member" }, { canEdit: false }, { boardId: "another" },
      { rootId: "layer" }, { presentationMode: true }] as const) {
      Object.assign(f.scope, patch)
      expect(paint(n)).toBeUndefined()
      expect(f.prepare()).toBeUndefined()
      Object.assign(f.scope, prior)
    }
    const changed = { ...f.config, version: 4 }
    f.publish([f.record(changed), f.record(f.source)])
    expect(paint(n)).toBeUndefined()
    expect(f.prepare()?.(n)).toBeUndefined()
    const second = f.prepare()!, changedNode = noteToNode(changed)
    expect(second(changedNode)).toBeDefined()
    f.bind("other").publish({ board_id: boardId, role: "owner", entities: [f.record(changed), f.record(f.source)] }, "other")
    expect(second(changedNode)).toBeUndefined()
    const latest = f.prepare()!
    f.retire()
    expect(latest(changedNode)).toBeUndefined()
  })
  it("requires a canonical known editable native role, not just editable chrome", () => {
    for (const [role, isPublic] of [["viewer", false], [null, false], ["owner", true]] as const) {
      const f = scene()
      f.publish(undefined, role, isPublic)
      expect(f.prepare()).toBeUndefined()
    }
  })
  it("never summarizes malformed, oversized, unresolvable, ambiguous or unversioned configurations", () => {
    for (const value of ["{bad", raw + " ".repeat(16000), '{"template":"missing"}', "orphan", "duplicate", "missing version"]) {
      const f = scene(), record = f.record(f.config), source = f.record(f.source)
      if (value === "duplicate") f.publish([record, source, f.record({ ...f.config, id: "40".repeat(16) })])
      else if (value === "orphan") f.publish([record])
      else if (value === "missing version") { delete record.payload.version; f.publish([record, source]) }
      else { record.payload.content = { markdown: value }; f.publish([record, source]) }
      expect(f.prepare()).toBeUndefined()
    }
  })
})
