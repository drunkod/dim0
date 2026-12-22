import { describe, expect, it } from "vitest"
import { readEventDraft, serializeEventDraft } from "./event-editor-codec"

const zone = "America/New_York"
describe("event editor codec", () => {
  it("preserves the two different repeated DST instants when unchanged", () => {
    for (const [offset, utc] of [["04", "05"], ["05", "06"]]) {
      const body = "Начало: 2027-11-07T01:30:12-" + offset + ":00\nОписание"
      const draft = readEventDraft("schedule", zone, body)
      expect(draft.planned).toBe("2027-11-07T01:30:12")
      expect(serializeEventDraft("schedule", zone, draft, body)).toEqual({
        ok: true, markdown: "Начало: 2027-11-07T" + utc + ":30:12Z\nОписание",
      })
      expect(serializeEventDraft("schedule", zone, draft).ok).toBe(false)
    }
  })
  it("rejects a DST gap and converts a valid changed wall time", () => {
    const draft = readEventDraft("schedule", zone, "Обычная заметка")
    expect(serializeEventDraft("schedule", zone, { ...draft, planned: "2027-03-14T02:30" }).ok).toBe(false)
    expect(serializeEventDraft("schedule", zone, { ...draft, planned: "2027-03-14T03:30" })).toEqual({
      ok: true, markdown: "Начало: 2027-03-14T07:30:00Z\nОбычная заметка",
    })
  })
  it("uses the same optional leading blank lines as the chronicle projection", () => {
    const standard = "Фаза: planned\nНачало: 2027-01-15T10:00:00+05:00\nПодробности"
    const spaced = " \r\n\r\n" + standard
    const base = readEventDraft("chronicle", "Asia/Yekaterinburg", standard)
    expect(readEventDraft("chronicle", "Asia/Yekaterinburg", spaced)).toEqual(base)
    expect(serializeEventDraft("chronicle", "Asia/Yekaterinburg", base, spaced)).toEqual(
      serializeEventDraft("chronicle", "Asia/Yekaterinburg", base, standard))
  })
  it("normalizes chronicle metadata and requires valid actual start and finish", () => {
    const body = "Фаза: archived\nНачало: 2027-05-01T10:00+05:00\nСтарт: 2027-05-01T10:07+05:00\nФиниш: 2027-05-01T11:00+05:00\nИтоги"
    const tz = "Asia/Yekaterinburg"
    const draft = readEventDraft("chronicle", tz, body)
    expect(serializeEventDraft("chronicle", tz, draft, body)).toEqual({
      ok: true, markdown: "Фаза: archived\nНачало: 2027-05-01T05:00:00Z\nСтарт: 2027-05-01T05:07:00Z\nФиниш: 2027-05-01T06:00:00Z\nИтоги",
    })
    expect(serializeEventDraft("chronicle", tz, { ...draft, finished: "2027-05-01T10:06" }, body).ok).toBe(false)
    expect(serializeEventDraft("chronicle", tz, { ...draft, started: "" }, body).ok).toBe(false)
    expect(serializeEventDraft("chronicle", tz, { ...draft, description: "x".repeat(16000) }, body).ok).toBe(false)
  })
})
