import { expect, it } from "vitest"
import { overviewMarkers } from "./overview-markers"

const items = [
  { id: "c", title: "Repeated", bounds: { x: 100, y: 120, w: 200, h: 120 } },
  { id: "a", title: "Repeated", bounds: { x: -300, y: -200, w: 80, h: 40 } },
  { id: "b", title: "Hidden", hidden: true, bounds: { x: 50, y: 50, w: 20, h: 20 } },
]
const camera = { x: -400, y: -300, z: 0.25 }

it("keeps numbers stable across camera changes and independent read order", () => {
  const marks = overviewMarkers(items, camera)
  expect(marks.map(m => [m.id, m.number])).toEqual([["a", 1], ["c", 2]])
  expect(marks[0]).toMatchObject({ x: 35, y: 30 })
  expect(overviewMarkers([...items].reverse(), camera)).toEqual(marks)
  const moved = overviewMarkers(items, { ...camera, x: -360 })
  expect(moved[0]).toMatchObject({ x: 25, y: 30, number: 1 })
  expect(items[0].id).toBe("c")
})
it("separates coincident tiny cards and hides numbering at normal zoom", () => {
  const marks = overviewMarkers([items[0], { ...items[0], id: "d" }], camera)
  expect(Math.abs(marks[0].y - marks[1].y)).toBeGreaterThanOrEqual(22)
  expect(overviewMarkers(items, { ...camera, z: 1 })).toEqual([])
})

it("keeps disjoint anchors beside a title at the same height while panning", () => {
  const band = [
    { id: "a", title: "01", bounds: { x: 100, y: 1000, w: 160, h: 120 } },
    { id: "b", title: "02 · Граф", bounds: { x: 310, y: 1000, w: 640, h: 500 } },
  ]
  for (const x of [0, 30]) {
    const marks = overviewMarkers(band, { x, y: 0, z: 0.2 })
    expect(marks.map(m => [m.number, m.x, m.y - m.top])).toEqual([[1, 35 - x * 0.2, 0], [2, 77 - x * 0.2, 0]])
  }
})

it("still separates close anchors across a column boundary", () => {
  const marks = overviewMarkers([
    { id: "a", title: "A", bounds: { x: 80, y: 1000, w: 160, h: 120 } },
    { id: "b", title: "B", bounds: { x: 90, y: 1000, w: 160, h: 120 } },
  ], { x: 0, y: 0, z: 0.2 })
  expect(marks.map(m => [m.x, m.y - m.top])).toEqual([[31, 0], [33, 24]])
})

it("allows for tabular digits, padding and rings on large boards", () => {
  for (const [number, separation, dy] of [[100, 28, 24], [1000, 35, 24], [1000, 42, 0]] as const) {
    const prefix = Array.from({ length: number - 1 }, (_, i) => ({
      id: "a" + i, title: "prior", bounds: { x: 2000 + i * 200, y: 2000, w: 160, h: 120 },
    }))
    const anchors = overviewMarkers([
      ...prefix,
      { id: "b", title: "A", bounds: { x: 100, y: 1000, w: 160, h: 120 } },
      { id: "c", title: "B", bounds: { x: 100 + separation * 5, y: 1000, w: 160, h: 120 } },
    ], { x: 0, y: 0, z: 0.2 })
    expect(anchors.slice(-2).map(m => [m.number, m.y - m.top])).toEqual([[number, 0], [number + 1, dy]])
  }
})
