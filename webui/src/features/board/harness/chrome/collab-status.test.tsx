import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { resetCollabConnState } from "../canvas/collab-reconnect"
import { useBoardAppStore } from "../store/board-app-store"
import { HarnessCollabStatus, JazzCollabStatus } from "./collab-status"

const setJazzConnection = useBoardAppStore.getState().setJazzConnection

afterEach(() => {
  cleanup()
  setJazzConnection(useBoardAppStore.getInitialState().jazzConnection)
  resetCollabConnState()
  clearAccountLocale()
})

it("does not render a Jazz status when the shared snapshot transport is live", () => {
  setJazzConnection("live")
  const { container } = render(<JazzCollabStatus />)
  expect(screen.queryByRole("status")).toBeNull()
  expect(container.firstChild).toBeNull()
})

it("does not render a status when the legacy transport is idle", () => {
  resetCollabConnState()
  const { container } = render(<HarnessCollabStatus />)
  expect(screen.queryByRole("status")).toBeNull()
  expect(container.firstChild).toBeNull()
})

it.each([
  ["connecting", "Connecting…", "Подключение…"],
  ["reconnecting", "Reconnecting…", "Переподключение…"],
] as const)("announces Jazz %s in English and Russian until the transport is live", (state, en, ru) => {
  clearAccountLocale()
  setJazzConnection(state)
  render(<JazzCollabStatus />)
  expect(screen.getByRole("status").textContent).toBe(en)
  expect(screen.getByRole("status").getAttribute("aria-live")).toBe("polite")
  act(() => applyAccountLocale("ru-RU", 1, localeSessionEpoch()))
  expect(screen.getByRole("status").textContent).toBe(ru)
  expect(screen.getByRole("status").getAttribute("aria-live")).toBe("polite")
  act(() => setJazzConnection("live"))
  expect(screen.queryByRole("status")).toBeNull()
})
