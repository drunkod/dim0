import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { act, cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { createViewReadPort } from "../view-data/fields"
import { projectCommunityPage } from "./model"
import { projectSchedule } from "./schedule"
import { applyPersonalLayout, loadPersonalLayout, savePersonalLayout } from "./personal-layout"
import { ParticipantPage } from "./participant-page"

afterEach(() => { cleanup(); clearAccountLocale() })

describe("participant page onboarding", () => {
  it("explains how to configure a blank full page only with explicit setup state", () => {
    applyAccountLocale("ru-RU", 1, localeSessionEpoch())
    render(<ParticipantPage model={null} density="full" setupNeeded />)
    const status = screen.getByRole("status")
    expect(status.getAttribute("data-community-page")).toBe("setup-needed")
    expect(status.textContent).toContain("Страница ещё не настроена")
    expect(status.textContent).toContain("Сменить вид → Доска")
    expect(status.textContent).toContain("Настроить страницу")
  })

  it.each([
    ["en-US", "This page is not available yet.", "Try opening this page again later.", "No records yet."],
    ["ru-RU", "Страница пока недоступна.", "Попробуйте открыть эту страницу снова позднее.", "Пока нет записей."],
  ] as const)("keeps unavailable states neutral and offers the full Page a recovery hint in %s", (locale, title, hint, empty) => {
    applyAccountLocale(locale, 1, localeSessionEpoch())
    const { rerender } = render(<ParticipantPage model={null} density="full" />)
    const status = screen.getByRole("status")
    expect(within(status).getByText(title)).toBeTruthy()
    expect(within(status).getByText(hint)).toBeTruthy()
    expect(screen.queryByRole("button")).toBeNull()
    expect(screen.queryByRole("link")).toBeNull()
    expect(screen.queryByText(empty)).toBeNull()
    rerender(<ParticipantPage model={null} density="preview" previewAppletId="test" setupNeeded />)
    expect(screen.getByRole("status").textContent).toBe(title)
    expect(screen.queryByText(hint)).toBeNull()
    expect(screen.queryByText(/Configure page|Настроить страницу/)).toBeNull()
    rerender(<ParticipantPage model={null} density="full" previewAppletId="test" setupNeeded />)
    expect(screen.getByRole("status").textContent).toBe(title)
    expect(screen.queryByText(hint)).toBeNull()
    rerender(<ParticipantPage model={{ blocks: [] }} density="full" />)
    expect(screen.getByRole("status").textContent).toBe(empty)
    expect(screen.queryByText(hint)).toBeNull()
  })

  it("prefers an available model even if setup was requested", () => {
    applyAccountLocale("ru-RU", 1, localeSessionEpoch())
    render(<ParticipantPage model={{ blocks: [] }} density="full" setupNeeded />)
    expect(screen.getByRole("status").textContent).toContain("Пока нет записей")
    expect(screen.queryByText(/Настроить страницу/)).toBeNull()
  })
})

it("rerenders both surfaces in the confirmed UI language without translating content or IDs", () => {
  const block = { blockId: "setup", entityId: "stable-record", version: 3,
    fields: [{ name: "title" as const, value: "Board" }, { name: "text" as const, value: "Привет" }] }
  render(<><ParticipantPage model={{ blocks: [block] }} density="full" />
    <ParticipantPage model={{ blocks: [block] }} density="preview" previewAppletId="applet" /></>)
  expect(screen.getAllByRole("heading", { name: "Community program" })).toHaveLength(2)
  expect(screen.getByRole("region", { name: "Participant page preview" })).toBeTruthy()
  act(() => applyAccountLocale("ru-RU", 1, localeSessionEpoch()))
  expect(screen.getAllByRole("heading", { name: "Программа сообщества" })).toHaveLength(2)
  expect(screen.getByRole("region", { name: "Предпросмотр страницы участника" })).toBeTruthy()
  expect(screen.getAllByRole("heading", { name: "Board" })).toHaveLength(2)
  expect(screen.getAllByText("Привет")).toHaveLength(2)
  expect(screen.getAllByRole("listitem").map(row => row.getAttribute("data-entity-id")))
    .toEqual(["stable-record", "stable-record"])
})

it("keeps sparse official queue ranks on the same records after personal reverse, board switch and remount", () => {
  const accountId = "viewer"
  const id = (n: number) => n.toString(16).padStart(32, "0")
  const frameId = id(1), configId = id(2), appletId = id(3), alpha = id(4), omega = id(5)
  function fixture(boardId: string, a: number, z: number) {
    const row = (entityId: string, type: string, title: string, text: string): JazzCanvasRecord => ({
      id: entityId, boardId, kind: "node", version: 3, updatedBy: "organizer",
      payload: {
        id: entityId, graphUid: boardId, type: "note",
        style: { type }, label: { markdown: title }, content: { markdown: text },
        properties: { nodePosition: { position: { x: 0, y: 0 } }, nodeSize: { size: { width: 10, height: 10 } } },
      },
    })
    return { boardId, rootId: null, accountId, publicRead: false, records: [
      row(frameId, "slide", "Frame", ""),
      row(configId, "text", "DIM0 Community Page", JSON.stringify({ template: "performance-queue", frameId })),
      row(appletId, "applet", "", "<Widget data={{ communityPage: true }}><div /></Widget>"),
      row(omega, "text", "Lighthouse", "Порядок: " + z + "\nSecond"),
      row(alpha, "text", "", "Порядок: " + a + "\nFirst"),
    ] }
  }
  const main = fixture("board-main", 2, 7), other = fixture("board-other", 4, 9)
  const before = JSON.stringify([main.records, other.records])
  const storage = {
    getItem: (key: string) => window.localStorage.getItem(key),
    setItem: (key: string, val: string) => window.localStorage.setItem(key, val),
  }
  function show(snapshot: typeof main, withApplet = false) {
    const page = projectCommunityPage(snapshot)!
    const scope = { accountId, boardId: snapshot.boardId, rootId: snapshot.rootId }
    const model = applyPersonalLayout(page, loadPersonalLayout(scope, storage))
    return <><ParticipantPage model={model} density="full" />
      {withApplet && <ParticipantPage model={projectCommunityPage(snapshot, appletId)} density="preview" previewAppletId={appletId} />}</>
  }
  function ranked(region: string, ids: string[], ranks: number[]) {
    const items = within(screen.getByRole("region", { name: region })).getAllByRole("listitem")
    expect(items.map(item => item.getAttribute("data-entity-id"))).toEqual(ids)
    for (const [i, item] of items.entries()) {
      expect(within(item).getByText("Number " + ranks[i])).toBeTruthy()
      expect(within(item).getByText(String(ranks[i]), { selector: '[aria-hidden="true"]' })).toBeTruthy()
    }
  }
  try {
    const { rerender, unmount } = render(show(main, true))
    ranked("Page", [alpha, omega], [2, 7])
    ranked("Participant page preview", [alpha, omega], [2, 7])
    expect(within(screen.getByRole("region", { name: "Page" })).getByRole("heading", { name: "2" })).toBeTruthy()
    expect(savePersonalLayout({ accountId, boardId: main.boardId, rootId: null }, { order: "reverse" }, storage)).toBe(true)
    rerender(show(main, true))
    ranked("Page", [omega, alpha], [7, 2])
    ranked("Participant page preview", [alpha, omega], [2, 7])
    rerender(show(other))
    ranked("Page", [alpha, omega], [4, 9])
    unmount()
    // Fresh mount reads only the original board's persisted personal display choice.
    render(show(main, true))
    ranked("Page", [omega, alpha], [7, 2])
    ranked("Participant page preview", [alpha, omega], [2, 7])
    expect(JSON.stringify([main.records, other.records])).toBe(before)
  } finally { window.localStorage.clear() }
})

it("keeps position-based numbering on numbered blocks without an official rank", () => {
  render(<ParticipantPage density="full" model={{ template: "performance-queue", blocks: [
    { blockId: "a", entityId: "a", version: 1, fields: [{ name: "title", value: "" }] },
    { blockId: "b", entityId: "b", version: 1, fields: [{ name: "title", value: "B" }] },
  ] }} />)
  const items = screen.getAllByRole("listitem")
  expect(items).toHaveLength(2)
  for (const [index, item] of items.entries()) {
    expect(within(item).getByText("Number " + (index + 1))).toBeTruthy()
    expect(within(item).getByText(String(index + 1), { selector: '[aria-hidden="true"]' })).toBeTruthy()
  }
  expect(screen.getByRole("heading", { name: "1" })).toBeTruthy()
})

it("labels an untitled schedule entry without inventing a queue number or a missing heading", () => {
  const startsAt = "2026-12-24T10:30:00Z"
  const untitled = { blockId: "ride", entityId: "same-ride", version: 7,
    timing: { start: startsAt, timeZone: "UTC" },
    fields: [{ name: "title" as const, value: "" }, { name: "text" as const, value: "Meet at south gate" }] }
  const omittedTitle = { blockId: "body-only", entityId: "another-record", version: 8,
    fields: [{ name: "text" as const, value: "Bring water" }] }
  const model = { template: "schedule", blocks: [untitled, omittedTitle] }
  render(<><ParticipantPage model={model} density="full" />
    <ParticipantPage model={model} density="preview" previewAppletId="applet" /></>)

  function check(heading: string) {
    for (const surface of screen.getAllByRole("region")) {
      const [ride, bodyOnly] = within(surface).getAllByRole("listitem")
      expect(within(ride).getByRole("heading", { name: heading, level: 2 })).toBeTruthy()
      expect(within(ride).queryByText(/^(?:Number|Номер) 1$/)).toBeNull()
      expect(ride.getAttribute("data-entity-id")).toBe("same-ride")
      expect(ride.getAttribute("data-entity-version")).toBe("7")
      expect(ride.querySelector("time")?.getAttribute("datetime")).toBe(startsAt)
      expect(within(ride).getByText("Meet at south gate")).toBeTruthy()
      expect(within(bodyOnly).queryByRole("heading")).toBeNull()
    }
  }

  expect(screen.getAllByRole("region")).toHaveLength(2)
  check("Untitled")
  act(() => applyAccountLocale("ru-RU", 1, localeSessionEpoch()))
  check("Без названия")
})

// Both ordinary surfaces render the same projected record. Supplemental text
// may look like a schedule marker; only the required note text provides timing.
it("preserves shared schedule details and timing when a supplement is removed", () => {
  const boardId = "community-board"
  const row = (id: string, type: string, title: string, text: string, version: number): JazzCanvasRecord => ({
    id, boardId, kind: "node", version, updatedBy: "organizer",
    payload: {
      id, graphUid: boardId, type: "note",
      style: { type }, label: { markdown: title }, content: { markdown: text },
      properties: { nodePosition: { position: { x: 0, y: 0 } }, nodeSize: { size: { width: 10, height: 10 } } },
    },
  })
  const frame = row("frame", "slide", "Frame", "", 1)
  const requiredText = "Начало: 2027-04-14T18:00+02:00\nКонец: 2027-04-14T19:00+02:00\nMeet at south gate"
  const optionalDescription = "Начало: 2027-04-14T21:00+02:00"
  const original = row("same-ride", "text", "Wednesday ride", requiredText, 7)
  const withSupplement = { ...original, payload: { ...original.payload,
    communityScheduleV1: { optionalDescription } } }
  const withoutSupplement = { ...original, version: 8 }

  function show(record: JazzCanvasRecord) {
    const template = "schedule"
    const blocks = projectSchedule({ template, frameId: frame.id, timeZone: "Europe/Amsterdam" },
      createViewReadPort([frame, record], undefined, true))
    expect(blocks).not.toBeNull()
    const model = { template, blocks: blocks! }
    return <><ParticipantPage model={model} density="full" />
      <ParticipantPage model={model} density="preview" previewAppletId="applet" /></>
  }
  function expectEvent(version: number) {
    const regions = ["Page", "Participant page preview"]
    for (const name of regions) {
      const item = within(screen.getByRole("region", { name })).getByRole("listitem")
      expect(item.getAttribute("data-entity-id")).toBe("same-ride")
      expect(item.getAttribute("data-entity-version")).toBe(String(version))
      expect(within(item).getByRole("heading", { name: "Wednesday ride" })).toBeTruthy()
      expect(within(item).getByText("Meet at south gate")).toBeTruthy()
      expect(Array.from(item.querySelectorAll("time"), time => time.dateTime)).toEqual([
        "2027-04-14T16:00:00.000Z", "2027-04-14T17:00:00.000Z",
      ])
    }
  }

  const { rerender } = render(show(withSupplement))
  expectEvent(7)
  expect(screen.getAllByText(optionalDescription)).toHaveLength(2)
  rerender(show(withoutSupplement))
  expectEvent(8)
  expect(screen.queryByText(optionalDescription)).toBeNull()
})
