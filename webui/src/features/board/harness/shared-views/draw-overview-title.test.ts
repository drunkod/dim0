import { describe, expect, it, vi } from "vitest"
import type { Node, RenderEnv } from "@canvas-harness/core"
import { overviewMarkers } from "../chrome/overview-markers"
import { drawOverviewTitle } from "./draw-overview-title"

function fixture(title: string, w = 640, h = 500, zoom = 0.207513) {
  const ctx = {
    font: "", globalAlpha: 0.5, fillStyle: "", textAlign: "", textBaseline: "",
    save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), rect: vi.fn<(x: number, y: number, w: number, h: number) => void>(), clip: vi.fn(), fillText: vi.fn<(text: string, x: number, y: number) => void>(),
    measureText(value: string) {
      return { width: Array.from(value).length * Number.parseFloat(this.font.split(" ")[1] ?? "0") * 0.54 }
    },
  }
  const node = { w, h, data: { label: { markdown: title } } } as Node
  const env = { zoom, isMoving: false, isSelected: false, isHovered: false, isEditing: false,
    theme: (token: string) => token === "card-foreground" ? "#e5e7eb" : undefined } satisfies RenderEnv
  const draw = (top = 0) => drawOverviewTitle(ctx as unknown as CanvasRenderingContext2D, node, env, top)
  return { ctx, node, env, draw }
}

describe("low-zoom canonical card title", () => {
  it.each([0.22898, 0.207513])("keeps English and Cyrillic titles readable at zoom %f", zoom => {
    for (const title of ["02 · Configuration dependency graph", "03 · Проектирование отчётов"]) {
      const { ctx, node, draw } = fixture(title, 640, 500, zoom)
      const before = structuredClone(node)
      expect(draw()).toBe(true)
      expect(ctx.font).toBe("600 " + 12 / zoom + "px sans-serif")
      expect(ctx.fillStyle).toBe("#e5e7eb")
      expect(ctx.fillText.mock.calls.map(args => args[0]).join(" ")).toBe(title)
      expect(ctx.clip).toHaveBeenCalledOnce()
      expect(ctx.save).toHaveBeenCalledOnce()
      expect(ctx.restore).toHaveBeenCalledOnce()
      expect(node).toEqual(before)
    }
  })
  it.each([[100, 100, 0.2], [640, 100, 0.2], [640, 500, 1], [640, 500, 0]])("retains the original glyph for small or non-overview nodes", (w, h, z) => {
    const { ctx, draw } = fixture("Tiny title", w, h, z)
    expect(draw()).toBe(false)
    expect(ctx.fillText).not.toHaveBeenCalled()
  })
  it.each([[640, 500, 0.207513], [660, 435, 0.22898], [400, 180, 0.2]])(
    "keeps the first title glyph clear of the compact marker on a %dx%d card at %f", (w, h, z) => {
      const title = "02 · Граф"
      const { ctx, draw } = fixture(title, w, h, z)
      const bounds = { x: 0, y: 0, w, h }
      const [marker] = overviewMarkers([{ id: "graph", title, bounds }], { x: 0, y: 0, z })
      expect(draw()).toBe(true)
      const [x, y, width, height] = ctx.rect.mock.calls[0]!
      expect(x * z > marker!.x + 11 || y * z > marker!.y + 11).toBe(true)
      expect(x + width).toBeLessThan(w)
      expect(y + height).toBeLessThan(h)
      expect(ctx.fillText.mock.calls[0]![0]).toMatch(/^02/)
    },
  )
  it("uses the glyph when no title is authored", () => {
    const { ctx, draw } = fixture(" ")
    expect(draw()).toBe(false)
    expect(ctx.save).not.toHaveBeenCalled()
  })
  it("clips long words and reserves the folder/document silhouette", () => {
    const { ctx, node, env, draw } = fixture("LongTitle".repeat(90), 420, 230, 0.23)
    expect(draw(28)).toBe(true)
    const [x,y,w,h] = ctx.rect.mock.calls[0] as unknown as [number,number,number,number]
    expect(x).toBeGreaterThan(0)
    expect(y).toBeGreaterThan(28)
    expect(x+w).toBeLessThan(node.w)
    expect(y+h).toBeLessThan(node.h)
    expect(ctx.fillText.mock.calls.length).toBeLessThanOrEqual(4)
    for (const args of ctx.fillText.mock.calls) expect(ctx.measureText(String(args[0])).width).toBeLessThanOrEqual(w)
    expect(String(ctx.fillText.mock.calls.at(-1)?.[0])).toMatch(/…$/)
    expect(env.zoom).toBe(0.23)
  })
})
