import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { ParticipantPage } from "./participant-page"

afterEach(() => { cleanup(); clearAccountLocale() })

describe("participant page onboarding", () => {
  it("explains how to configure a blank full page only with explicit setup state", () => {
    applyAccountLocale("ru-RU", 1, localeSessionEpoch())
    render(<ParticipantPage model={null} density="full" setupNeeded />)
    const status = screen.getByRole("status")
    expect(status.getAttribute("data-community-page")).toBe("setup-needed")
    expect(status.textContent).toContain("Страница ещё не настроена")
    expect(status.textContent).toContain("Change view → Board")
    expect(status.textContent).toContain("Настроить страницу")
  })

  it("keeps unavailable and preview states generic", () => {
    applyAccountLocale("ru-RU", 1, localeSessionEpoch())
    const { rerender } = render(<ParticipantPage model={null} density="full" />)
    expect(screen.getByRole("status").textContent).toContain("Страница пока недоступна")
    rerender(<ParticipantPage model={null} density="preview" previewAppletId="test" setupNeeded />)
    expect(screen.getByRole("status").textContent).toContain("Страница пока недоступна")
    expect(screen.queryByText(/Настроить страницу/)).toBeNull()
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
