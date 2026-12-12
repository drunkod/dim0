import { asNodeId, contentBounds, type Node } from "@canvas-harness/core"
import { afterEach, describe, expect, it, vi } from "vitest"
import { createHarnessTextareaEditor } from "./text-editor-adapter"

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
    vi.stubGlobal("requestAnimationFrame", vi.fn())
    const editor = createHarnessTextareaEditor({
      node, container, camera, dpr: 2, onCommit, onCancel: vi.fn(),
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
      expect(onCommit).toHaveBeenCalledExactlyOnceWith(node.content)
    } finally {
      editor.destroy()
    }
  })
})
