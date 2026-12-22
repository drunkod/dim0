import { describe, expect, it } from "vitest"
import { projectChronicle } from "./chronicle"

const start = "Начало: 2027-01-15T10:00+05:00"
const actual = "Старт: 2027-01-15T10:05+05:00"
const finish = (minute: string) => "Финиш: 2027-01-15T11:" + minute + "+05:00"
const row = (id: string, phase: string, metadata: string[], version = 1) => ({
  id, version, fields: [{ name: "title" as const, value: id }, { name: "text" as const,
    value: ["Фаза: " + phase, ...metadata, "Описание"].join("\n") }],
})
const read = (...rows: ReturnType<typeof row>[]) => projectChronicle({ timeZone: "Asia/Yekaterinburg", rows })
describe("chronicle projection", () => {
  it("uses explicit phase and keeps the same entity across transitions", () => {
    const planned = read(row("a", "planned", [start]))[0]
    const live = read(row("a", "live", [start, actual], 2))[0]
    const archive = read(row("a", "archived", [start, actual, finish("00")], 3))[0]
    expect([planned, live, archive].map(block => [block.entityId, block.phase, block.version])).toEqual(
      [["a", "planned", 1], ["a", "live", 2], ["a", "archived", 3]])
    expect(archive.timing).toEqual({ start: "2027-01-15T05:05:00.000Z",
      scheduledStart: "2027-01-15T05:00:00.000Z", end: "2027-01-15T06:00:00.000Z", timeZone: "Asia/Yekaterinburg" })
    expect(archive.fields[1].value).toBe("Описание")
  })
  it("ignores leading blank lines but keeps metadata strict and description intact", () => {
    const source = row("a", "planned", [start], 4)
    const wrap = (prefix: string) => ({
      ...source, fields: [source.fields[0], {
        ...source.fields[1], value: prefix + source.fields[1].value.replace(/\n/g, "\r\n"),
      }],
    })
    expect(read(wrap(" \t\r\n\r\n\t\n"))).toEqual(read(source))
    expect(read(wrap("Не метаданные\r\n"))).toEqual([])
    expect(read(wrap(" "))).toEqual([])
    expect(read(row("b", "planned", ["", start]))).toEqual([])
  })
  it("orders live, planned and archived groups; archived newest finish first", () => {
    expect(read(row("a", "planned", [start]), row("d", "archived", [start, actual, finish("00")]),
      row("e", "archived", [start, actual, finish("30")]), row("c", "live", [start, actual]),
      row("b", "live", [start, actual])).map(block => block.entityId)).toEqual(["b", "c", "a", "e", "d"])
  })
  it("drops invalid metadata, unknown phases, and missing DTO fields", () => {
    expect(read(row("a", "archived", [start, actual, "Финиш: 2027-01-15T10:04+05:00"]),
      row("b", "live", [start]), row("c", "planned", ["Начало: 2027-02-29T10:00Z"]),
      row("d", "future", [start]), { id: "e", version: 1, fields: [] })).toEqual([])
    expect(projectChronicle({ timeZone: "+05:00", rows: [row("f", "planned", [start])] })).toEqual([])
  })
})
