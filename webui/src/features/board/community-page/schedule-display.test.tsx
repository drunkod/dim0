import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { ScheduleDisplay } from "./schedule-display"

afterEach(() => { cleanup(); clearAccountLocale() })

describe("schedule display", () => {
  const start = "2027-01-15T17:30:00Z"
  it("names the schedule time group in English and Russian without changing the saved times", () => {
    const end = "2027-01-15T20:01:00Z"
    const timing = { start, end, timeZone: "UTC" }
    const { rerender } = render(<ScheduleDisplay timing={timing} compact={false} />)
    const dates = (name: string) => Array.from(
      screen.getByRole("group", { name }).querySelectorAll("time"), item => item.dateTime,
    )
    expect(dates("Schedule time")).toEqual([start, end])

    act(() => applyAccountLocale("ru-RU", 1, localeSessionEpoch()))
    rerender(<ScheduleDisplay timing={timing} compact />)
    expect(dates("Время по расписанию")).toEqual([start, end])
  })

  it("uses the chosen zone instead of the host and shows the end date across midnight", () => {
    const end = "2027-01-15T20:01:00Z"
    const { container } = render(<ScheduleDisplay timing={{ start, end, timeZone: "Asia/Yekaterinburg" }} compact={false} />)
    const en = Array.from(container.querySelectorAll("time"))
    expect(en.map(t => [t.dateTime, t.textContent])).toEqual([
      [start, expect.stringMatching(/January 15, 2027.*22:30/)],
      [end, expect.stringMatching(/January 16, 2027.*01:01/)],
    ])
    act(() => applyAccountLocale("ru-RU", 1, localeSessionEpoch()))
    const times = Array.from(container.querySelectorAll("time"))
    expect(times.map(t => [t.dateTime, t.textContent])).toEqual([
      [start, expect.stringMatching(/15 января 2027.*22:30/)],
      [end, expect.stringMatching(/16 января 2027.*01:01/)],
    ])
  })

  it("renders identical dates and times in compact and full mode; omits repeated end date", () => {
    const timing = { start, end: "2027-01-15T21:00:00+02:00", timeZone: "Europe/London" }
    const { container, rerender } = render(<ScheduleDisplay timing={timing} compact={false} />)
    const full = Array.from(container.querySelectorAll("time")).map(t => t.outerHTML)
    expect(container.querySelectorAll("time")[1].textContent).toBe("19:00")
    rerender(<ScheduleDisplay timing={timing} compact />)
    expect(Array.from(container.querySelectorAll("time")).map(t => t.outerHTML)).toEqual(full)
  })

  it("disambiguates repeated local clock times across a DST offset change in both views", () => {
    const timing = { start: "2027-11-07T05:30:00Z", end: "2027-11-07T06:30:00Z", timeZone: "America/New_York" }
    const { container, rerender } = render(<ScheduleDisplay timing={timing} compact={false} />)
    const verify = () => expect(Array.from(container.querySelectorAll("time")).map(t => [t.dateTime, t.textContent])).toEqual([
      [timing.start, expect.stringMatching(/01:30.*GMT-4/)],
      [timing.end, expect.stringMatching(/01:30.*GMT-5/)],
    ])
    verify()
    rerender(<ScheduleDisplay timing={timing} compact />)
    verify()
    act(() => applyAccountLocale("ru-RU", 1, localeSessionEpoch()))
    verify()
  })

  it.each([
    { start, timeZone: "Mars/Olympus" },
    { start: "2027-01-15T17:30:00", timeZone: "UTC" },
    { start: "2027-02-29T17:30:00Z", timeZone: "UTC" },
    { start, end: "2027-01-15T16:30:00Z", timeZone: "UTC" },
    { start, end: "", timeZone: "UTC" },
  ])("returns nothing for invalid timing %o", timing => {
    const { container } = render(<ScheduleDisplay timing={timing} compact />)
    expect(container.innerHTML).toBe("")
  })
})
