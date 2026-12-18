import { afterEach, describe, expect, it, vi } from "vitest"
import { asEdgeId, asNodeId, createCanvasStore, exportSelectionSvg } from "@canvas-harness/core"

import { containRect, exportSelectionSvgWithApplets, injectAppletImages, stripAppletSourceText, type SvgAppletPlacement } from "./export-selection-image"


// A harness SVG export has the shape the compositor keys off: an outer
// `<g transform="translate(tx ty)">` whose children are drawn at world coords.
const BASE_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" width="232" height="152" viewBox="0 0 232 152">` +
  `<rect width="100%" height="100%" fill="#ffffff" />` +
  `<g transform="translate(-84 -34)"><g><rect x="100" y="50" width="200" height="120" /></g></g>` +
  `</svg>`

const HREF = "data:image/png;base64,AAAA"


describe("injectAppletImages", () => {
  it("returns the SVG untouched when there are no placements", () => {
    expect(injectAppletImages(BASE_SVG, [])).toBe(BASE_SVG)
  })

  it("appends an overlay group reusing the base translate, at the node's world box", () => {
    const p: SvgAppletPlacement = { x: 100, y: 50, w: 200, h: 120, angle: 0, href: HREF }
    const out = injectAppletImages(BASE_SVG, [p])

    // Overlay is inserted before the closing tag (painted last ⇒ on top).
    expect(out.endsWith(`</g></svg>`)).toBe(true)
    expect(out.indexOf("<image")).toBeGreaterThan(out.indexOf(`translate(-84 -34)`))
    // Same translate as the base group, and the image at world coords, not offset.
    expect(out).toContain(`<g transform="translate(-84 -34)"><image x="100" y="50" width="200" height="120"`)
    expect(out).toContain(`href="${HREF}"`)
    // No rotation wrapper for an axis-aligned node.
    expect(out).not.toContain("rotate(")
  })

  it("wraps a rotated node in a rotate() group about its center (radians → degrees)", () => {
    const p: SvgAppletPlacement = { x: 0, y: 0, w: 100, h: 100, angle: Math.PI / 2, href: HREF }
    const out = injectAppletImages(BASE_SVG, [p])
    expect(out).toContain(`<g transform="rotate(90 50 50)"><image`)
  })

  it("escapes XML-significant characters in the href", () => {
    const p: SvgAppletPlacement = { x: 0, y: 0, w: 1, h: 1, angle: 0, href: `a&b"<>` }
    const out = injectAppletImages(BASE_SVG, [p])
    expect(out).toContain(`href="a&amp;b&quot;&lt;&gt;"`)
  })

  it("returns the SVG unmodified when the translate group is missing (unexpected shape)", () => {
    const weird = `<svg><rect /></svg>`
    expect(injectAppletImages(weird, [{ x: 0, y: 0, w: 1, h: 1, angle: 0, href: HREF }])).toBe(weird)
  })

  it("emits an opaque backing rect before the image when a background color is given", () => {
    const p: SvgAppletPlacement = { x: 10, y: 20, w: 30, h: 40, angle: 0, href: HREF }
    const out = injectAppletImages(BASE_SVG, [p], "#ffffff")
    // rect precedes image (painted under it), same box, given fill.
    expect(out).toContain(`<rect x="10" y="20" width="30" height="40" fill="#ffffff" /><image x="10" y="20"`)
  })

  it("omits the backing rect when no background color is given (transparent export)", () => {
    const out = injectAppletImages(BASE_SVG, [{ x: 0, y: 0, w: 1, h: 1, angle: 0, href: HREF }])
    // The overlay group opens straight into the <image> — no backing rect before it.
    expect(out).toContain(`<g transform="translate(-84 -34)"><image x="0" y="0"`)
  })

  it("aspect-fits the image (meet), not stretch (none)", () => {
    const out = injectAppletImages(BASE_SVG, [{ x: 0, y: 0, w: 1, h: 1, angle: 0, href: HREF }])
    expect(out).toContain(`preserveAspectRatio="xMidYMid meet"`)
    expect(out).not.toContain(`preserveAspectRatio="none"`)
  })
})


describe("containRect", () => {
  it("fills exactly when aspect ratios match", () => {
    expect(containRect(200, 100, 400, 200)).toEqual({ dx: 0, dy: 0, dw: 400, dh: 200 })
  })

  it("letterboxes (pillarbox) a wider image, centered", () => {
    // 2:1 image into a 1:1 box → width-limited, vertical bars.
    expect(containRect(200, 100, 100, 100)).toEqual({ dx: 0, dy: 25, dw: 100, dh: 50 })
  })

  it("letterboxes a taller image, centered", () => {
    // 1:2 image into a 1:1 box → height-limited, horizontal bars.
    expect(containRect(100, 200, 100, 100)).toEqual({ dx: 25, dy: 0, dw: 50, dh: 100 })
  })

  it("degrades to the full box for a zero-sized image", () => {
    expect(containRect(0, 0, 100, 80)).toEqual({ dx: 0, dy: 0, dw: 100, dh: 80 })
  })
})


describe("stripAppletSourceText", () => {
  // The applet's JSX source; the harness renders it as a <text> with escaped, wrapped tspans.
  const source = '<Widget data={{ rows: [1, 2, 3] }}>\n  <span className="bg-chart-5"></span>\n</Widget>'
  const sourceText =
    '<text fill="#1f2937" text-anchor="middle">' +
    '<tspan x="200" y="20">&lt;Widget data={{ rows: [1, 2, 3] }}&gt;</tspan>' +
    '<tspan x="200" y="40">  &lt;span className=&quot;bg-chart-5&quot;&gt;&lt;/span&gt;</tspan>' +
    '<tspan x="200" y="60">&lt;/Widget&gt;</tspan>' +
    "</text>"
  const legendText = '<text x="10" y="10">40%</text>'

  it("removes the applet-source <text> block (whitespace/entity-insensitive) but keeps other text", () => {
    const svg = `<svg>${legendText}${sourceText}</svg>`
    const out = stripAppletSourceText(svg, [source])
    expect(out).not.toContain("&lt;Widget")
    expect(out).not.toContain("bg-chart-5")
    expect(out).toContain(legendText) // legend value untouched
  })

  it("leaves the SVG unchanged when no applet content is given", () => {
    const svg = `<svg>${sourceText}</svg>`
    expect(stripAppletSourceText(svg, [])).toBe(svg)
  })

  it("does not strip a short text block that merely prefixes a source", () => {
    const svg = `<svg><text x="0" y="0">&lt;Widget</text></svg>` // "<Widget" is < MIN_SOURCE_MATCH_LEN
    expect(stripAppletSourceText(svg, [source])).toContain("&lt;Widget")
  })
})


describe("stripAppletSourceText — entity decoding", () => {
  it("decodes numeric char refs (é) so a source using them still matches", () => {
    const source = "const café = 'strong-coffee-variable-name'"
    // harness emits é as a numeric char ref — the old 6-entity unescape would miss it
    const block = `<text><tspan x="0" y="0">const caf&#233; = &#39;strong-coffee-variable-name&#39;</tspan></text>`
    expect(stripAppletSourceText(`<svg>${block}</svg>`, [source])).toBe("<svg></svg>")
  })
})


describe("exportSelectionSvgWithApplets: coincident mini-app and widget", () => {
  afterEach(() => { vi.restoreAllMocks() })

  function mockCaptionCanvas() {
    // JSDOM has no caption canvas. Keep both the store and the SVG exporter real.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      scale: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn(), fillRect: vi.fn(), fillText: vi.fn(),
      measureText: (s: string) => ({ width: s.length * 8 }),
    } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(HREF)
  }

  it.each([
    { z: 1, index: 0, transparentBackground: false },
    { z: 3, index: 1, transparentBackground: true },
    { z: 2, index: 0, transparentBackground: true },
  ])("clips only the mini-app text for z=$z, even with identical source", async ({ z, index, transparentBackground }) => {
    mockCaptionCanvas()

    const store = createCanvasStore()
    const card = {
      x: -40, y: 30, w: 200, h: 70, angle: Math.PI / 16, groups: [],
      content: "same <source> & text\n".repeat(20), style: { autoFit: false },
    }
    // A tie must put B before a (code-unit order, not localeCompare).
    const widget = store.addNode({ ...card, id: asNodeId("a"), type: "widget", z: 2 })
    const app = store.addNode({
      ...card, id: asNodeId("B"), type: "mini-app", z, data: { label: { markdown: "A & B" } },
    })
    const frame = store.addNode({ ...card, id: asNodeId("F"), type: "frame", x: 300, z: 9, content: "" })
    const edge = store.addEdge({
      id: asEdgeId("e"), source: { nodeId: widget, localOffset: { x: 100, y: 35 } },
      target: { nodeId: frame, localOffset: { x: 100, y: 35 } }, groups: [], pathStyle: "straight",
    })
    store.setSelection([widget, app, frame, edge])
    const options = { transparentBackground }
    const base = exportSelectionSvg(store, options)
    const blocks = [...base.matchAll(/<text\b[^>]*>[\s\S]*?<\/text>/g)]
    expect(blocks).toHaveLength(2)
    expect(blocks[0][0]).toBe(blocks[1][0])
    expect(base).toContain("<path ")

    const svg = await exportSelectionSvgWithApplets(store, options)
    const viewport = '<svg x="-40" y="30" width="200" height="70" viewBox="-40 30 200 70" overflow="hidden">'
    const at = blocks[index].index!
    const end = at + blocks[index][0].length
    const clipped = base.slice(0, at) + viewport + blocks[index][0] + "</svg>" + base.slice(end)
    // Apart from one viewport and the caption overlay, all bytes must match.
    expect(svg.replace(/<g data-mini-app-caption="true">[\s\S]*?<\/g>/, "")).toBe(clipped)
    expect(svg.match(/data-mini-app-caption="true"/g)).toHaveLength(1)
    expect(svg).toContain("<title>A &amp; B</title>")
    expect(store.getSelection()).toEqual([widget, app, frame, edge])
  })

  it("uses the same selected compact node for the base, clipping and caption", async () => {
    mockCaptionCanvas()
    const store = createCanvasStore()
    const app = store.addNode({
      id: asNodeId("tiny"), type: "mini-app", z: 1, groups: [], x: 4, y: 5, w: 96, h: 50, angle: 0,
      content: "long\n".repeat(20), style: { autoFit: false },
    })
    store.setSelection([app])
    const selection = vi.spyOn(store, "getSelection").mockReturnValueOnce([app]).mockReturnValue([])
    const svg = await exportSelectionSvgWithApplets(store)
    expect(svg).toContain('viewBox="4 5 96 50" overflow="hidden"><text ')
    expect(svg).toContain('data-mini-app-caption="true"')
    expect(svg).toContain('<image x="16" y="25" width="72" height="20"')
    expect(selection).toHaveBeenCalledOnce()
  })

  it.each([true, false])("places the caption in its own node group, opaque cover above=%s", async (above) => {
    mockCaptionCanvas()
    const store = createCanvasStore()
    const card = { x: 0, y: 0, w: 96, h: 64, angle: 0, groups: [], content: "" }
    const mini = store.addNode({
      ...card, id: asNodeId("mini"), type: "mini-app", z: 10,
      data: { label: { markdown: "Compact <title>" } },
    })
    const cover = store.addNode({
      ...card, id: asNodeId("cover"), type: "rect", x: 12, y: 20, w: 36, h: 20,
      z: above ? 20 : 2, style: { backgroundColor: "#e61e28" },
    })
    store.setSelection([mini, cover])
    const before = [store.getNode(mini), store.getNode(cover)]
    const svg = await exportSelectionSvgWithApplets(store)
    const caption = svg.indexOf('data-mini-app-caption="true"')
    const shape = svg.indexOf('fill="#e61e28"')
    expect(caption).toBeGreaterThan(0)
    expect(shape).toBeGreaterThan(0)
    expect(caption < shape).toBe(above)
    expect(svg).toContain("<title>Compact &lt;title&gt;</title>")
    expect([store.getNode(mini), store.getNode(cover)]).toEqual(before)
    expect(store.getSelection()).toEqual([mini, cover])
  })

  it.each(["missing 2D context", "empty encode", "unavailable encode"] as const)(
    "keeps the neighboring vector and valid caption when one caption has %s",
    async (problem) => {
      mockCaptionCanvas()
      const brokenWidth = 144 // 96px compact node, 72px caption slot, export scale 2
      const validContext = document.createElement("canvas").getContext("2d")
      vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(function (this: HTMLCanvasElement) {
        return problem === "missing 2D context" && this.width === brokenWidth ? null : validContext
      })
      vi.mocked(HTMLCanvasElement.prototype.toDataURL).mockImplementation(function (this: HTMLCanvasElement) {
        if (this.width === brokenWidth) {
          if (problem === "empty encode") return "data:,"
          if (problem === "unavailable encode") throw new DOMException("Test encoder unavailable", "SecurityError")
        }
        return HREF
      })

      const store = createCanvasStore()
      const card = { x: 0, y: 0, w: 96, h: 64, angle: 0, groups: [], content: "" }
      const unavailable = store.addNode({
        ...card, id: asNodeId("unavailable"), type: "mini-app", z: 1, content: "Ordinary fallback",
        data: { label: { markdown: "Unavailable caption" } }, style: { autoFit: false },
      })
      const healthy = store.addNode({
        ...card, id: asNodeId("healthy"), type: "mini-app", x: 110, w: 104, z: 2,
        data: { label: { markdown: "Healthy caption" } },
      })
      const neighbor = store.addNode({
        ...card, id: asNodeId("neighbor"), type: "rect", x: 220, z: 3, style: { backgroundColor: "#e61e28" },
      })
      store.setSelection([unavailable, healthy, neighbor])

      const svg = await exportSelectionSvgWithApplets(store)
      expect(svg).toContain('fill="#e61e28"')
      expect(svg).toContain('viewBox="0 0 96 64" overflow="hidden"><text ')
      expect(svg).toContain("Ordinary fallback")
      expect(svg).toContain("<title>Healthy caption</title>")
      expect(svg).not.toContain("<title>Unavailable caption</title>")
      expect(svg).not.toContain('href="data:,"')
      expect(store.getSelection()).toEqual([unavailable, healthy, neighbor])
    },
  )

  it("leaves an ordinary widget export byte-identical", async () => {
    const store = createCanvasStore()
    const widget = store.addNode({
      id: asNodeId("widget"), type: "widget", z: 1, groups: [], x: 4, y: 5, w: 200, h: 70, angle: 0,
      content: "plain\n".repeat(20), style: { autoFit: false },
    })
    store.setSelection([widget])
    expect(await exportSelectionSvgWithApplets(store)).toBe(exportSelectionSvg(store))
  })
})
