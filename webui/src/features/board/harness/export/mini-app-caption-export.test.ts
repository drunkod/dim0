import { describe, expect, it } from "vitest"
import { asNodeId, createCanvasStore, exportSelectionSvg } from "@canvas-harness/core"
import {
  appendMiniAppCaptionImages, clipMiniAppSvgText, fitCaptionText, miniAppCaptionPlacement, overlayMiniAppCaptions,
} from "./mini-app-caption-export"

const node = {
  type: "mini-app", x: -40, y: 30, w: 260, h: 200, angle: 0,
  data: { label: { markdown: "  Long caption\nВторая строка  " } },
} as const

describe("mini-app selection caption", () => {
  it("uses the native bounded header slot and keeps the full title for SVG metadata", () => {
    expect(miniAppCaptionPlacement(node)).toEqual({
      x: 40, y: 38, w: 164, h: 24, lineHeight: 20, cx: 90, cy: 130, angle: 0,
      title: "Long caption\nВторая строка", text: "Long caption Вторая строка",
    })
  })

  it.each([
    [88, 12, 20, 64, 20, 18],
    [96, 12, 20, 72, 20, 18],
    [127.5, 12, 20, 103.5, 20, 18],
    [128, 80, 8, 32, 24, 20],
    [129, 80, 8, 33, 24, 20],
  ])("matches the live caption slot at width %d without changing authored geometry", (width, left, top, w, h, lineHeight) => {
    const card = Object.freeze({ ...node, w: width })
    expect(miniAppCaptionPlacement(card)).toMatchObject({
      x: card.x + left, y: card.y + top, w, h, lineHeight,
      cx: card.x + width / 2, cy: card.y + card.h / 2,
      title: "Long caption\nВторая строка",
    })
  })

  it("uses the existing empty-title placeholder, never the mini-app source", () => {
    expect(miniAppCaptionPlacement({ ...node, data: {} })?.title).toBe("Untitled mini-app")
    expect(miniAppCaptionPlacement({ ...node, data: { label: { markdown: " " } } })?.text).toBe("Untitled mini-app")
  })

  it("does not paint outside undersized cards or affect other node types", () => {
    expect(miniAppCaptionPlacement({ ...node, w: 24 })).toBeNull()
    expect(miniAppCaptionPlacement({ ...node, h: 27 })).toBeNull()
    expect(miniAppCaptionPlacement({ ...node, h: 29 })?.h).toBe(21)
    expect(miniAppCaptionPlacement({ ...node, type: "rect" })).toBeNull()
    expect(miniAppCaptionPlacement({ ...node, x: Infinity })).toBeNull()
  })

  it("truncates using the measured width without splitting an astral code point", () => {
    const measure = (value: string) => Array.from(value).length * 10
    expect(fitCaptionText("Привет", 60, measure)).toBe("Привет")
    expect(fitCaptionText("😀ABC", 20, measure)).toBe("😀…")
    expect(fitCaptionText("ABC", 9, measure)).toBe("")
    expect(fitCaptionText("ABC", 0, measure)).toBe("")
  })

  it("keeps an unchanged PNG blob and SVG string when no captions are present", async () => {
    const blob = new Blob(["base"], { type: "image/png" })
    expect(await overlayMiniAppCaptions(blob, [], 0, 0, 2)).toBe(blob)
    expect(appendMiniAppCaptionImages("<svg/>", [], 0, 0)).toBe("<svg/>")
  })

  it("clips only the fallback SVG source to its rotated mini-app rectangle", () => {
    const store = createCanvasStore()
    const card = {
      ...node, angle: Math.PI / 2, id: asNodeId("C01"), z: 1, groups: [],
      content: "function Widget() {\n" + "// Пример <source>\n".repeat(24) + "}",
      style: { autoFit: false },
    }
    const other = { ...card, id: asNodeId("C11"), type: "widget", y: card.y + card.h + 26 }
    store.addNode(card)
    store.addNode(other)
    store.setSelection([card.id, other.id])
    const base = exportSelectionSvg(store)
    const result = clipMiniAppSvgText(base, [card, other])
    const viewport = '<svg x="-40" y="30" width="260" height="200" viewBox="-40 30 260 200" overflow="hidden">'
    expect(result).toContain(viewport + "<text ")
    expect(result.replace(viewport, "").replace("</text></svg>", "</text>")).toBe(base)
    expect(clipMiniAppSvgText(base, [card, { ...other, y: card.y }])).toBe(base)
  })

  it("clips a mini-app sharing exact bounds with a native rectangle without changing the rectangle", () => {
    const store = createCanvasStore()
    const card = {
      ...node, angle: Math.PI / 12, id: asNodeId("C01"), z: 2, groups: [],
      content: "// Мини-приложение\n".repeat(30), style: { autoFit: false },
    }
    const rectangle = {
      ...card, type: "rect", id: asNodeId("C02"), z: 1,
      content: "Ordinary rectangle", style: { backgroundColor: "none", autoFit: false },
    }
    store.addNode(card)
    store.addNode(rectangle)
    store.setSelection([rectangle.id, card.id])

    const base = exportSelectionSvg(store)
    const result = clipMiniAppSvgText(base, [rectangle, card])
    const viewport = '<svg x="-40" y="30" width="260" height="200" viewBox="-40 30 260 200" overflow="hidden">'
    expect(base).toContain('rx="0" ry="0" fill="none"')
    expect(result.split(viewport)).toHaveLength(2)
    expect(result.replace(viewport, "").replace("</text></svg>", "</text>")).toBe(base)
  })

  it("places the SVG bitmap with the original node center and escapes the full title", () => {
    const placement = miniAppCaptionPlacement({
      ...node, angle: Math.PI / 2, data: { label: { markdown: 'A & <B> "\u0000' } },
    })!
    const base = '<svg viewBox="0 0 292 232"><g><rect /></g></svg>'
    const result = appendMiniAppCaptionImages(base, [{ placement, href: 'data:image/png;base64,abc&"' }], -56, 14)
    expect(result).toContain('<svg viewBox="0 0 292 232"><g><rect /></g>')
    expect(result).toContain('<g transform="translate(56 -14)">')
    expect(result).toContain('data-mini-app-caption="true" transform="rotate(90 90 130)"')
    expect(result).toContain('<title>A &amp; &lt;B&gt; &quot;�</title>')
    expect(result).toContain('<image x="40" y="38" width="164" height="24" preserveAspectRatio="none"')
    expect(result).toContain('href="data:image/png;base64,abc&amp;&quot;"')
    expect(result.endsWith("</g></g></svg>")).toBe(true)
  })
})
