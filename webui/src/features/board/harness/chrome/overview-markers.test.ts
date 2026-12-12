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
