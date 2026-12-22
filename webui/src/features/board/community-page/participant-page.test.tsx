import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { ParticipantPage } from "./participant-page"

afterEach(cleanup)

describe("participant page onboarding", () => {
  it("explains how to configure a blank full page only with explicit setup state", () => {
    render(<ParticipantPage model={null} density="full" setupNeeded />)
    const status = screen.getByRole("status")
    expect(status.getAttribute("data-community-page")).toBe("setup-needed")
    expect(status.textContent).toContain("Страница ещё не настроена")
    expect(status.textContent).toContain("Change view → Board")
    expect(status.textContent).toContain("Настроить страницу")
  })

  it("keeps unavailable and preview states generic", () => {
    const { rerender } = render(<ParticipantPage model={null} density="full" />)
    expect(screen.getByRole("status").textContent).toContain("Страница пока недоступна")
    rerender(<ParticipantPage model={null} density="preview" previewAppletId="test" setupNeeded />)
    expect(screen.getByRole("status").textContent).toContain("Страница пока недоступна")
    expect(screen.queryByText(/Настроить страницу/)).toBeNull()
  })

  it("prefers an available model even if setup was requested", () => {
    render(<ParticipantPage model={{ blocks: [] }} density="full" setupNeeded />)
    expect(screen.getByRole("status").textContent).toContain("Пока нет записей")
    expect(screen.queryByText(/Настроить страницу/)).toBeNull()
  })
})
