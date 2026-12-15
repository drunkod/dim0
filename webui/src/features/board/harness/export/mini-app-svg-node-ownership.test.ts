import { asEdgeId, asNodeId, createCanvasStore, exportSelectionSvg, type Node } from "@canvas-harness/core"
import { describe, expect, it } from "vitest"

import { miniAppSvgTextRanges } from "./mini-app-svg-node-ownership"


/** Coincident by design, including rotation and (unless overridden) source. */
function card(id: string, type: string, z = 1): Node {
  return {
    id: asNodeId(id), type, groups: [], z, x: -40, y: 30, w: 200, h: 70, angle: Math.PI / 16,
    content: "**Repeated** <text> & </g> [label](url)\n".repeat(20), style: { autoFit: false },
  }
}


/** Use the vendored renderer itself, with no mock groups or text layout. */
function render(nodes: readonly Node[], edge = false) {
  const store = createCanvasStore()
  for (const n of nodes) store.addNode(n)
  if (edge) {
    store.addEdge({
      id: asEdgeId("line"), pathStyle: "straight", groups: [], z: -100,
      source: { nodeId: nodes[0].id, localOffset: { x: 10, y: 20 } },
      target: { nodeId: nodes[1].id, localOffset: { x: 180, y: 50 } },
    })
  }
  store.setSelection(nodes.map(n => n.id))
  return exportSelectionSvg(store, { transparentBackground: edge })
}


describe("core 0.2.1 top-level SVG node ownership", () => {
  it("uses frame precedence and code-unit id ties even for byte-identical groups", () => {
    const app = card("Z", "mini-app")
    const widget = card("a", "widget")
    const frame = card("frame", "frame", 99)
    const back = card("back", "mini-app", -2)
    const nodes = Object.freeze([widget, app, back, frame])
    const svg = render(nodes, true)
    const blocks = [...svg.matchAll(/<text [\s\S]*?<\/text>/g)]
    expect(blocks).toHaveLength(4)
    expect(new Set(blocks.map(b => b[0])).size).toBe(1)
    expect(svg).toContain("</g><path d=\"M")
    expect(miniAppSvgTextRanges(svg, nodes)).toEqual([
      { node: back, start: blocks[1].index, end: blocks[1].index! + blocks[1][0].length },
      { node: app, start: blocks[2].index, end: blocks[2].index! + blocks[2][0].length },
    ])
    expect(nodes).toEqual([widget, app, back, frame])
  })

  it("consumes a nested icon as opaque SVG and never claims its own dashed rect and text", () => {
    const app = card("app", "mini-app", 5)
    const nested = render([app]).replace("#0f172a", "currentColor")
    const icon = {
      ...card("icon", "icon"), data: { src: nested }, style: { autoFit: false, iconColor: "orange" },
    }
    const nodes = [icon, app, { ...card("shape", "rect"), content: "" }]
    const svg = render(nodes)
    expect(svg).toContain(nested.replace("currentColor", "orange"))
    expect(miniAppSvgTextRanges(svg, nodes)).toEqual([
      { node: app, start: svg.lastIndexOf("<text "), end: svg.lastIndexOf("</text>") + 7 },
    ])
    expect(miniAppSvgTextRanges(svg.replace("orange", "blue"), nodes)).toBeNull()
  })

  it("accounts for built-ins, empty groups and whitespace without allocating false ranges", () => {
    const types = ["tag", "capsule", "thought-cloud", "layered-rect", "layered-ellipse",
      "layered-diamond", "ellipse", "diamond", "soft-diamond", "text", "image", "icon", "ink"]
    const other = types.map(type => ({ ...card(type, type), angle: 0, content: "" }))
    const blank = { ...card("blank", "mini-app"), content: " \n" }
    const image = { ...card("png", "image"), content: "", data: { src: "data:image/png;base64,AAAA" } }
    const nodes = [...other, blank, image]
    expect(miniAppSvgTextRanges(render(nodes), nodes)).toEqual([])
    expect(miniAppSvgTextRanges(render(other), other)).toEqual([])
  })

  it("checks escaped styles and text alignment even when titles and bounds match", () => {
    const app = card("A", "mini-app")
    const peer = card("B", "widget")
    peer.style = { autoFit: false, strokeColor: 'a<"&b', textColor: 'c>"&d', textAlign: "right" }
    const svg = render([peer, app])
    expect(svg).toContain('stroke="a&lt;&quot;&amp;b"')
    expect(svg).toContain('fill="c&gt;&quot;&amp;d"')
    expect(miniAppSvgTextRanges(svg, [app, peer])).toHaveLength(1)
    expect(miniAppSvgTextRanges(svg, [app, { ...peer, z: -1 }])).toBeNull()
    expect(miniAppSvgTextRanges(svg.replace("c&gt;", "x&gt;"), [app, peer])).toBeNull()
    expect(miniAppSvgTextRanges(svg.replace('text-anchor="end"', 'text-anchor="start"'), [app, peer])).toBeNull()
  })

  it("rejects stale snapshots or malformed groups atomically, including after a valid first match", () => {
    const app = card("A", "mini-app")
    const peer = { ...card("b", "widget"), content: "other" }
    const nodes = [app, peer]
    const svg = render(nodes)
    expect(miniAppSvgTextRanges(svg, nodes)).toHaveLength(1)
    for (const changed of [
      { x: peer.x + 1 }, { angle: 0 }, { z: -1 }, { w: 0 }, { z: NaN }, { id: app.id }, { content: "stale" },
    ]) {
      expect(miniAppSvgTextRanges(svg, [app, { ...peer, ...changed }])).toBeNull()
    }
    expect(miniAppSvgTextRanges(svg, [app])).toBeNull()
    for (const malformed of [
      svg.replace("translate(", "scale("), svg.replace('stroke-dasharray="4 4"', ""),
      svg.replace("</text>", "</text><text/>"), svg.replace("</g></g>", "<g/></g></g>"),
      svg.replace("</g></svg>", "</g>"), svg.replace("</g></svg>", "<g></g></g></svg>"),
    ]) {
      expect(miniAppSvgTextRanges(malformed, nodes)).toBeNull()
    }
  })
})
