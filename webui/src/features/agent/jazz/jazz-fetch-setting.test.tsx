import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { JazzFetchSetting } from "./jazz-fetch-setting"


afterEach(() => {
  cleanup()
  clearAccountLocale()
  vi.restoreAllMocks()
})


it("explains the scope of Fetch approval without granting it", () => {
  const change = vi.fn()
  const view = render(<JazzFetchSetting available enabled={false} onChange={change} />)
  const box = screen.getByRole<HTMLInputElement>("checkbox", { name: "Enable URL fetch" })
  const hint = document.getElementById(box.getAttribute("aria-describedby")!)
  expect(hint?.textContent).toContain("one fetch or all fetches for this request")
  expect(hint?.textContent).toContain("Link previews need separate approval")
  fireEvent.click(box)
  expect(change).toHaveBeenCalledExactlyOnceWith(true)

  view.rerender(<JazzFetchSetting available enabled disabled onChange={change} />)
  expect(box.disabled).toBe(true)
  expect(box.checked).toBe(true)
  view.rerender(<JazzFetchSetting available={false} enabled onChange={change} />)
  expect(box.disabled).toBe(true)
  expect(box.checked).toBe(false)
  expect(hint?.textContent).toBe("URL fetch is unavailable.")
  expect(change).toHaveBeenCalledTimes(1)
})


it("reflects network changes without writing settings and allows turning Fetch off offline", () => {
  applyAccountLocale("ru", 1, localeSessionEpoch())
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true)
  const change = vi.fn()
  const view = render(<JazzFetchSetting available enabled onChange={change} />)
  const box = screen.getByRole<HTMLInputElement>("checkbox", { name: "Включить загрузку страниц по ссылке" })
  online.mockReturnValue(false)
  fireEvent(window, new Event("offline"))
  expect(screen.getByText("Загрузка страниц недоступна без сети.")).toBeTruthy()
  expect(change).not.toHaveBeenCalled()
  fireEvent.click(box)
  expect(change).toHaveBeenCalledExactlyOnceWith(false)
  view.rerender(<JazzFetchSetting available enabled={false} onChange={change} />)
  expect(box.disabled).toBe(true)

  online.mockReturnValue(true)
  fireEvent(window, new Event("online"))
  expect(box.disabled).toBe(false)
  expect(screen.getByText(/одну загрузку или все загрузки/)).toBeTruthy()
  expect(change).toHaveBeenCalledTimes(1)
})
