import { describe, expect, it } from "vitest"
import type { ViewReadPort, ViewRow } from "../view-data/fields"
import { projectSchedule } from "./schedule"

const config = { template: "schedule", frameId: "frame", timeZone: "Europe/Amsterdam" }
const frame: ViewRow = {
  id: "frame", version: 1, type: "frame", bounds: { x: 0, y: 0, w: 20, h: 20 }, fields: () => [],
}

function note(version: number, title: string, body: string, optionalScheduleDescription?: string): ViewRow {
  return {
    id: "ride", version, type: "note", bounds: { x: 1, y: 1, w: 4, h: 4 },
    ...(optionalScheduleDescription === undefined ? {} : { optionalScheduleDescription }),
    fields: names => names.map(name => ({ name, value: name === "title" ? title : body })),
  }
}

function port(...notes: ViewRow[]): ViewReadPort {
  const rows = [frame, ...notes]
  return { rows: () => rows, get: id => rows.find(row => row.id === id) }
}

describe("shared schedule record lifecycle", () => {
  it("adds, edits, and removes the same event while preserving current identity, version, title, text, and optional description", () => {
    expect(projectSchedule(config, port())).toEqual([])

    const created = projectSchedule(config, port(note(1, "Wednesday ride",
      "Начало: 2027-04-14T18:00+02:00\nMeet by the south gate\nBring lights", "Route notes")))
    expect(created).toEqual([{
      blockId: "ride", entityId: "ride", version: 1,
      fields: [
        { name: "title", value: "Wednesday ride" },
        { name: "text", value: "Meet by the south gate\nBring lights" },
        { name: "optionalDescription", value: "Route notes" },
      ],
      timing: { start: "2027-04-14T16:00:00.000Z", timeZone: "Europe/Amsterdam" },
    }])

    const edited = projectSchedule(config, port(note(2, "Thursday ride",
      "Начало: 2027-04-15T19:30+02:00\nMeet at the station", "Weather update")))
    expect(edited).toEqual([{
      blockId: "ride", entityId: "ride", version: 2,
      fields: [
        { name: "title", value: "Thursday ride" },
        { name: "text", value: "Meet at the station" },
        { name: "optionalDescription", value: "Weather update" },
      ],
      timing: { start: "2027-04-15T17:30:00.000Z", timeZone: "Europe/Amsterdam" },
    }])
    expect(edited?.[0].entityId).toBe(created?.[0].entityId)
    expect(edited?.[0].version).toBeGreaterThan(created?.[0].version ?? 0)

    expect(projectSchedule(config, port())).toEqual([])
  })
})
