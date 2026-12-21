import { describe, expect, it } from "vitest"
import type { ViewReadPort, ViewRow } from "../view-data/fields"
import { projectSchedule } from "./schedule"

const conf = { template: "schedule", frameId: "frame", timeZone: "America/New_York" }
const frame: ViewRow = {
  id: "frame", version: 1, type: "frame", bounds: { x: 0, y: 0, w: 15, h: 15 }, fields: () => [],
}
function note(id: string, body: string, x = 1): ViewRow {
  return { id, version: 4, type: "note", bounds: { x, y: 1, w: 2, h: 2 },
    fields: names => names.map(name => ({ name, value: name === "title" ? id : body })) }
}
function port(...notes: ViewRow[]): ViewReadPort {
  const rows = [frame, ...notes]
  return { rows: () => rows, get: id => rows.find(row => row.id === id) }
}
describe("schedule", () => {
  it("sorts normalized instants and stable IDs, including explicit offsets around DST", () => {
    const rows = projectSchedule(conf, port(
      note("late", "Начало: 2027-11-07T01:30-05:00\nКонец: 2027-11-07T02:05:00-05:00\nОписание"),
      note("b", "Начало: 2027-11-07T05:30Z"),
      note("a", "Начало: 2027-11-07T01:30-04:00"),
      note("outside", "Начало: 2027-11-07T05:00Z", 14)))
    expect(rows?.map(row => row.entityId)).toEqual(["a", "b", "late"])
    expect(rows?.[2]).toMatchObject({ entityId: "late", version: 4, timing: {
      start: "2027-11-07T06:30:00.000Z", end: "2027-11-07T07:05:00.000Z", timeZone: "America/New_York",
    }, fields: [{ name: "title", value: "late" }, { name: "text", value: "Описание" }] })
  })
  it("rejects normalized-invalid dates, times, absent offsets, and backwards or invalid ends", () => {
    const bad = ["2027-02-29T10:00Z", "2027-01-15T24:00Z", "2027-01-15T10:00", "2027-01-15T10:00+01:60",
      "2027-01-15T10:00Z\nКонец: 2027-01-15T09:00Z", "2027-01-15T10:00Z\nКонец: завтра"]
    expect(projectSchedule(conf, port(...bad.map((value, i) => note(String(i), "Начало: " + value))))).toEqual([])
    expect(projectSchedule({ ...conf, timeZone: "+05:00" }, port())).toBeNull()
    expect(projectSchedule({ ...conf, timeZone: "Invalid/Zone" }, port())).toBeNull()
    expect(projectSchedule({ ...conf, frameId: "missing" }, port())).toBeNull()
    expect(projectSchedule({ ...conf, extra: true }, port())).toBeNull()
  })
})
