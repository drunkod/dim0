import { asClientId, asNodeId, computeAutoFitHeight, contentBounds, createCanvasStore, SCHEMA_VERSION, type Node, type OpBatch } from "@canvas-harness/core"
import { afterEach, describe, expect, it, vi } from "vitest"
import { createHarnessTextareaEditor, createPageTransitionEditor } from "./text-editor-adapter"
import { createPageViewTransition } from "./page-view-transition"

const camera = { x: 10, y: 25, z: 1.5 }

describe("inset shape text editor", () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it.each([
    ["rect", 220, 90, "bold", "left", 13, 13, 194, 64],
    ["tag", 150, 28, "italic", "right", 21, 7, 122, 14],
    ["layered-rect", 10, 6, "normal", "center", 2.5, 1.5, 5, 3],
  ] as const)("uses the shared %s bounds and node typography", (
    type, w, h, textStyle, textAlign, x, y, width, height,
  ) => {
    const node: Node = {
      id: asNodeId("shape"), type, x: 50, y: 60, w, h, angle: 0.3, z: 0, groups: [],
      content: "Заголовок / Heading\nLONG_IDENTIFIER_123",
      style: { backgroundColor: "#fde68a", strokeWidth: 2, textStyle, textAlign },
    }
    const container = document.createElement("div")
    const onCommit = vi.fn()
    const onCancel = vi.fn()
    vi.stubGlobal("requestAnimationFrame", vi.fn())
    const editor = createHarnessTextareaEditor({
      node, container, camera, dpr: 2, onCommit, onCancel,
    })
    try {
      expect(contentBounds(node)).toEqual({ x, y, w: width, h: height })
      const ta = container.querySelector("textarea")!
      const box = ta.parentElement!.style
      expect(box.left).toBe(`${(node.x + x - camera.x) * camera.z}px`)
      expect(box.top).toBe(`${(node.y + y - camera.y) * camera.z}px`)
      expect(box.width).toBe(`${width * camera.z}px`)
      expect(box.minHeight).toBe(`${height * camera.z}px`)
      expect(box.transform).toBe("rotate(0.3rad)")
      expect(ta.style.padding).toBe("0px")
      expect(ta.style.textAlign).toBe(textAlign)
      expect(ta.style.fontWeight).toBe(textStyle === "bold" ? "700" : "400")
      expect(ta.style.fontStyle).toBe(textStyle === "italic" ? "italic" : "normal")
      ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
      expect(onCommit).not.toHaveBeenCalled()
      expect(onCancel).toHaveBeenCalledExactlyOnceWith()
    } finally {
      editor.destroy()
    }
  })
})

// The ordinary imported/shared scene may contain intentionally compact JSON
// Notes. Hydrate rather than addNode (which legitimately auto-fits new nodes).
describe("ordinary canvas textarea close without a content change", () => {
  const declaration = JSON.stringify({ template: "schedule", frameId: "1234567890".repeat(4),
    blocks: [{ entityId: "abcde".repeat(8), fields: ["title", "text"] }] })
  const seed = (content?: string): Node => ({
    id: asNodeId("cfg"), type: "text", x: 50, y: 60, w: 150, h: 20, angle: 0, z: 0,
    groups: [], content, data: { version: 1, label: { markdown: "DIM0 Community Page" } },
  })

  function open(factory: "ordinary" | "page", node: Node) {
    const store = createCanvasStore({ clientId: asClientId("editor-test"), initial: {
      schemaVersion: SCHEMA_VERSION, nodes: { [node.id]: node }, edges: {}, groups: {},
      camera, selection: [],
    } })
    const before = structuredClone(store.getNode(node.id))
    const changes: OpBatch[] = []
    const unsubscribe = store.subscribe("change", batch => changes.push(batch))
    store.beginEdit(node.id)
    const container = document.body.appendChild(document.createElement("div"))
    const adapter = (factory === "page" ? createPageTransitionEditor(createPageViewTransition()) :
      createHarnessTextareaEditor)({ node: store.getNode(node.id)!, container, camera, dpr: 1,
      onCommit: text => store.commitEdit(text), onCancel: () => store.cancelEdit() })
    const ta = container.querySelector("textarea")!
    return { store, before, changes, ta, close: () => { adapter.destroy(); unsubscribe(); container.remove() } }
  }

  type Exit = "Escape" | "blur" | "Ctrl+Enter"
  function exit(ta: HTMLTextAreaElement, action: Exit) {
    if (action === "blur") ta.dispatchEvent(new FocusEvent("blur"))
    else ta.dispatchEvent(new KeyboardEvent("keydown", action === "Escape" ?
      { key: "Escape" } : { key: "Enter", ctrlKey: true }))
  }
  afterEach(() => { vi.unstubAllGlobals(); document.body.replaceChildren() })

  it.each([
    ["ordinary", "Escape"], ["ordinary", "blur"], ["ordinary", "Ctrl+Enter"],
    ["page", "Escape"], ["page", "blur"], ["page", "Ctrl+Enter"],
  ] as const)("leaves a compact shared declaration untouched on %s %s", (factory, action) => {
    vi.stubGlobal("requestAnimationFrame", vi.fn())
    const node = seed(declaration)
    // Reproduce the cause: the existing content needs a larger rectangle, but
    // the imported Note's 150×20 dimensions are intentional persisted data.
    expect(computeAutoFitHeight(node)).toBeGreaterThan(node.h)
    const edit = open(factory, node)
    try {
      expect(edit.before?.h).toBe(20)
      exit(edit.ta, action)
      expect(edit.store.getInteractionState().mode).toBe("idle")
      expect(edit.store.getNode(node.id)).toEqual(edit.before)
      expect(edit.changes).toEqual([])
      expect(edit.store.canUndo()).toBe(false)
    } finally { edit.close() }
  })

  it.each([
    ["CRLF/CR", "one\r\ntwo\rthree"], ["empty", ""],
    ["missing content", undefined], ["type then restore", declaration],
  ] as const)("does not rewrite %s without a net text edit", (scenario, content) => {
    vi.stubGlobal("requestAnimationFrame", vi.fn())
    const node = seed(content)
    const edit = open("page", node)
    try {
      if (scenario === "CRLF/CR") expect(edit.ta.value).toBe("one\ntwo\nthree")
      if (scenario === "type then restore") {
        edit.ta.value += " temporary"
        edit.ta.dispatchEvent(new Event("input"))
        edit.ta.value = declaration
        edit.ta.dispatchEvent(new Event("input"))
      }
      exit(edit.ta, "Escape")
      expect(edit.store.getNode(node.id)).toEqual(edit.before)
      expect(edit.changes).toEqual([])
      expect(edit.store.getInteractionState().mode).toBe("idle")
    } finally { edit.close() }
  })

  it.each([
    ["ordinary", "blur", "new " + declaration],
    ["page", "Ctrl+Enter", "new " + declaration],
    ["page", "Escape", ""],
  ] as const)("still persists a real content edit on %s %s", (factory, action, content) => {
    vi.stubGlobal("requestAnimationFrame", vi.fn())
    const node = seed(declaration)
    const edit = open(factory, node)
    try {
      edit.ta.value = content
      edit.ta.dispatchEvent(new Event("input"))
      exit(edit.ta, action)
      expect(edit.store.getNode(node.id)?.content).toBe(content)
      expect(edit.changes).toHaveLength(1)
      expect(edit.changes[0]?.ops).toHaveLength(1)
      expect(edit.changes[0]?.ops[0]).toMatchObject({ type: "node.update", id: node.id, patch: { content } })
      if (content) expect(edit.store.getNode(node.id)?.h).toBeGreaterThan(node.h)
      expect(edit.store.getInteractionState().mode).toBe("idle")
      expect(edit.store.canUndo()).toBe(true)
      // Explicit geometry changes are still ordinary writes.
      edit.store.updateNode(node.id, { w: 230, h: 92 })
      expect(edit.store.getNode(node.id)).toMatchObject({ w: 230, h: 92, content })
      expect(edit.changes).toHaveLength(2)
    } finally { edit.close() }
  })
})
