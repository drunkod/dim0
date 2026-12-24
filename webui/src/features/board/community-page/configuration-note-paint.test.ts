import { describe, expect, it } from "vitest"
import { contentBounds, drawTextToCanvas, getFontSizePx, getLineHeightPx, type Node } from "@canvas-harness/core"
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
// Exercise the installed core's real text draw loop with a recording context:
// line layout and clipping, not actual browser glyph metrics/pixels.
function drawnLines(node: Node, text: string): string[] {
  const { w, h } = contentBounds(node)
  const style = node.style
  const lines = new Map<number, string>()
  const ctx = { fillText(value: string, _x: number, y: number) {
    lines.set(y, (lines.get(y) ?? "") + value)
  } } as unknown as CanvasRenderingContext2D
  drawTextToCanvas(ctx, { text, width: w, height: h, align: style?.textAlign ?? "center",
    fontFamily: style?.fontFamily ?? "handwriting", fontSize: style?.fontSize ?? "M",
    textStyle: style?.textStyle ?? "normal", textColor: style?.textColor ?? "#000000",
    highlightColor: "#fde68a" })
  return [...lines.values()].map(line => line.trim())
}

describe("ordinary configuration Note paint (no scene writer)", () => {
  it.each([["text", null], ["rectangle", "layer"]] as const)("localizes %s at scope %s without changing the stored Node or serialization", (shape, layer) => {
    const f = scene(layer, shape)
    f.scope.boardRole = "member"
    f.publish(undefined, "member")
    const node = noteToNode(f.config)
    f.store.addNode(node)
    const snapshot = readConfirmedBoardProjection(f.store), before = JSON.stringify(nodeToNote(node))
    let changes = 0
    const off = f.store.subscribe("change", () => { changes++ })
    const expected = shape === "text"
      ? { width: 150, height: 20, en: "Page", ru: "Страница" }
      : { width: 320, height: 180, en: "Page settings\nCommunity program", ru: "Настройка страницы\nПрограмма сообщества" }
    expect([node.w, node.h]).toEqual([expected.width, expected.height])
    expect(node.style?.fontSize).toBe("M")
    expect(getFontSizePx("M")).toBe(16)
    expect(getLineHeightPx("M")).toBe(24)
    expect(f.prepare()?.(node)).toBe(expected.en)
    expect(f.prepare("ru")?.(node)).toBe(expected.ru)
    expect(drawnLines(node, expected.en)).toEqual(expected.en.split("\n"))
    expect(drawnLines(node, expected.ru)).toEqual(expected.ru.split("\n"))
    expect(f.prepare()?.(noteToNode(f.source))).toBeUndefined()
    expect(f.store.getNode(node.id)?.content).toBe(raw)
    expect(JSON.stringify(nodeToNote(node))).toBe(before)
    expect(readConfirmedBoardProjection(f.store)).toBe(snapshot)
    expect(changes).toBe(0)
    off()
  })
  it.each(["en", "ru"] as const)("uses the live geometry and typography in %s without modifying the confirmed note", language => {
    const f = scene()
    f.publish()
    const n = noteToNode(f.config), paint = f.prepare(language)!
    const compact = language === "en" ? "Page" : "Страница"
    const detail = language === "en" ? "Page settings\nCommunity program" : "Настройка страницы\nПрограмма сообщества"
    // The prior two-line caption actually loses the second line at 150 × 20.
    expect(drawnLines(n, detail)).not.toContain(detail.split("\n")[1])
    expect(paint(n)).toBe(compact)
    // Local geometry may change before a new confirmed version arrives. The
    // presentation, not the Node or its serialized Note, follows this geometry.
    const spacious = { ...n, w: 320, h: 100 }
    const before = JSON.stringify(spacious)
    expect(paint(spacious)).toBe(detail)
    expect(drawnLines(spacious, paint(spacious)!)).toEqual(detail.split("\n"))
    expect(JSON.stringify(spacious)).toBe(before)
    // A tall but narrow note, or larger type, cannot carry the intended two
    // lines. The fallback stays short; no claim it fits arbitrarily tiny nodes.
    expect(paint({ ...n, w: 40, h: 200 })).toBe(compact)
    expect(paint({ ...n, w: 320, h: 70, style: { ...n.style, fontSize: "XL" } })).toBe(compact)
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
