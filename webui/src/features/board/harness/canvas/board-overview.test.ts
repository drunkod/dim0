import { describe, expect, it } from "vitest"
import { overviewCamera, usableScreen } from "./board-overview"

describe("overviewCamera", () => {
  for (const width of [430, 1192]) {
    it(`fits negative coordinates inside chrome at ${width}px`, () => {
      const area = { x: 24, y: 112, w: width - 48, h: 460 }
      const world = { x: -400, y: -300, w: 2400, h: 1200 }
      const result = overviewCamera(world, area)!
      const { x, y, z } = result.camera
      expect(result.limited).toBe(false)
      expect((world.x - x) * z).toBeGreaterThanOrEqual(area.x - 1e-8)
      expect((world.y - y) * z).toBeGreaterThanOrEqual(area.y - 1e-8)
      expect((world.x + world.w - x) * z).toBeLessThanOrEqual(area.x + area.w + 1e-8)
      expect((world.y + world.h - y) * z).toBeLessThanOrEqual(area.y + area.h + 1e-8)
    })
  }
  it("reports limited fits and defers zero-size mounts", () => {
    expect(overviewCamera({ x: 0, y: 0, w: 1e6, h: 1e6 }, { x: 0, y: 0, w: 100, h: 100 })?.limited).toBe(true)
    expect(overviewCamera({ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 0, h: 100 })).toBeNull()
  })
})


describe("board assistant safe area", () => {
  for (const [width, edge, rect, expected] of [
    [1192, "right", [800, 80, 380, 420], { x: 20, y: 24, w: 760, h: 708 }],
    [430, "right", [16, 64, 398, 300], { x: 20, y: 388, w: 390, h: 344 }],
    [1192, "bottom", [300, 600, 580, 150], { x: 20, y: 24, w: 1152, h: 552 }],
  ] as const) {
    it(`reserves a sibling ${edge} panel at ${width}px`, () => {
      const board = document.createElement("div")
      board.dataset.fitScope = ""
      const host = document.createElement("div")
      const panel = document.createElement("div")
      board.append(host, panel)
      host.getBoundingClientRect = () => new DOMRect(0, 0, width, 756)
      panel.dataset.fitEdge = edge
      if (edge === "right") panel.dataset.assistantAnswer = ""
      panel.getBoundingClientRect = () => new DOMRect(...rect)
      panel.getClientRects = () => [panel.getBoundingClientRect()] as unknown as DOMRectList
      expect(usableScreen(host)).toEqual(expected)
    })
  }
})
