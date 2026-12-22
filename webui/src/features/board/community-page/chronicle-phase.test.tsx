import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { ChroniclePhaseBadge } from "./chronicle-phase"

afterEach(() => { cleanup(); clearAccountLocale() })

describe("chronicle phase", () => {
  it.each([
    ["planned", "Preparation", "Подготовка"],
    ["live", "Live now", "Сейчас"],
    ["archived", "Archive", "Архив"],
  ] as const)("shows saved %s as a localized, non-live label", (phase, en, ru) => {
    render(<ChroniclePhaseBadge phase={phase} />)
    const badge = screen.getByText(en)
    act(() => applyAccountLocale("ru-RU", 1, localeSessionEpoch()))
    expect(screen.getByText(ru)).toBe(badge)
    expect(badge.tagName).toBe("SPAN")
    expect(badge.getAttribute("data-chronicle-phase")).toBe(phase)
    expect(badge.hasAttribute("aria-live")).toBe(false)
    expect(badge.hasAttribute("role")).toBe(false)
  })
})
