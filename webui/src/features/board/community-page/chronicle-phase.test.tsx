import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { ChroniclePhaseBadge } from "./chronicle-phase"

afterEach(cleanup)

describe("chronicle phase", () => {
  it.each([
    ["planned", "Подготовка"],
    ["live", "Сейчас"],
    ["archived", "Архив"],
  ] as const)("shows saved %s as a localized, non-live label", (phase, label) => {
    render(<ChroniclePhaseBadge phase={phase} />)
    const badge = screen.getByText(label)
    expect(badge.tagName).toBe("SPAN")
    expect(badge.getAttribute("data-chronicle-phase")).toBe(phase)
    expect(badge.hasAttribute("aria-live")).toBe(false)
    expect(badge.hasAttribute("role")).toBe(false)
  })
})
