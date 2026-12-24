import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import type { ConfirmedBoardProjection } from "../view-data/confirmed-board"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { configurationTitle, readAuthoring } from "./authoring"
import { PageConfigurationSummary } from "./page-configuration-summary"

const entityId = "11".repeat(16)
const configId = "22".repeat(16)
const raw = JSON.stringify({ blocks: [{ blockId: "meeting", entityId, fields: ["title", "text"] }] })
const row = (id: string, label: string, markdown: string): JazzCanvasRecord => ({
  id, version: 3, kind: "node", boardId: "board", updatedBy: "editor",
  payload: { type: "note", id, graphUid: "board", style: { type: "text" }, label: { markdown: label },
    content: { markdown } },
})
const data = (body: string, duplicate = false, missing = false): ConfirmedBoardProjection => ({
  boardId: "board", rootId: null, accountId: "owner", publicRead: false,
  records: [row(configId, configurationTitle, body), ...(!missing ? [row(entityId, "Meeting", "10:30")] : []),
    ...(duplicate ? [row("33".repeat(16), configurationTitle, body)] : [])],
})
afterEach(() => { cleanup(); clearAccountLocale() })
describe("confirmed configuration summary", () => {
  it("shows a localized compact summary with identity/version, never raw JSON or writes", () => {
    const source = data(raw)
    const before = JSON.stringify(source)
    render(<PageConfigurationSummary authoring={readAuthoring(source)} />)
    const region = screen.getByRole("region", { name: "Saved page configuration" })
    expect(region.getAttribute("data-page-config-id")).toBe(configId)
    expect(region.getAttribute("data-page-config-version")).toBe("3")
    expect(screen.getByRole("heading", { name: "Community program" })).toBeTruthy()
    expect(region.textContent).not.toContain(raw)
    expect(region.querySelector("button,input,textarea,[contenteditable=true]")).toBeNull()
    act(() => applyAccountLocale("ru", 1, localeSessionEpoch()))
    expect(screen.getByRole("heading", { name: "Программа сообщества" })).toBeTruthy()
    expect(screen.getByRole("region", { name: "Сохранённая настройка страницы" })).toBe(region)
    expect(JSON.stringify(source)).toBe(before)
  })
  it.each([data("{broken"), data(raw, true), data(raw, false, true), data(raw + " ".repeat(16000))])("does not present malformed, ambiguous, unavailable or oversized configuration as valid", snapshot => {
    render(<PageConfigurationSummary authoring={readAuthoring(snapshot)} />)
    expect(screen.queryByRole("region", { name: "Saved page configuration" })).toBeNull()
  })
})
