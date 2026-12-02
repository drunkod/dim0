import { describe, expect, it } from "vitest"
import { overviewCamera } from "./board-overview"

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
