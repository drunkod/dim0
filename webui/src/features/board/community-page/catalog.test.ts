import { describe, expect, it } from "vitest"
import type { ViewReadPort, ViewRow } from "../view-data/fields"
import { projectCatalog } from "./catalog"

const config = { template: "catalog", frameId: "frame" }
function port(...rows: ViewRow[]): ViewReadPort {
  return { rows: () => rows, get: id => rows.find(row => row.id === id) }
}
function note(id: string, value: string, x = 0): ViewRow {
  return { id, version: 3, type: "note", bounds: { x, y: 0, w: 2, h: 2 },
    fields: names => names.map(name => ({ name, value: name === "title" ? value : "Описание" })) }
}
const frame: ViewRow = { ...note("frame", ""), type: "frame", bounds: { x: 0, y: 0, w: 10, h: 10 } }

describe("catalog", () => {
  it("uses frame membership, sorts case-insensitive titles with IDs as tie breakers and yields only projected fields", () => {
    const data = port(note("b", "Я"), note("z", "Ёж"), note("a", "ёЖ"), note("outside", "А", 9), frame)
    expect(projectCatalog(config, data)?.map(block => block.entityId)).toEqual(["b", "a", "z"])
    expect(projectCatalog({ ...config, prefix: " Е\u0308 " }, data)).toEqual(
      ["a", "z"].map((id, i) => ({
        blockId: id, entityId: id, version: 3,
        fields: [{ name: "title", value: i ? "Ёж" : "ёЖ" }, { name: "text", value: "Описание" }],
      })),
    )
  })
  it("distinguishes empty matches from invalid configuration and missing sources", () => {
    const data = port(frame, note("note", "Запись"))
    expect(projectCatalog({ ...config, prefix: "не найдено" }, data)).toEqual([])
    expect(projectCatalog({ ...config, prefix: 4 }, data)).toBeNull()
    expect(projectCatalog({ ...config, unknown: true }, data)).toBeNull()
    expect(projectCatalog({ ...config, frameId: "note" }, data)).toBeNull()
    expect(projectCatalog(config, port())).toBeNull()
  })
})
