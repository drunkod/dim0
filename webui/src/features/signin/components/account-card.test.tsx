import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { clearAccountLocale, refreshAccountLocale } from "@/i18n"
import { AccountCard } from "./account-card"


afterEach(() => {
  cleanup()
  clearAccountLocale()
  vi.unstubAllGlobals()
})


it.each([
  ["signin", "Welcome back!", "С возвращением!", "Войдите, чтобы продолжить работу"],
  ["signup", "Create your account", "Создайте аккаунт", "Организуйте свои чаты и доски"],
] as const)("keeps %s in English for guests and localizes the heading with the confirmed account preference", async (mode, en, ru, description) => {
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ locale: "ru-RU", version: 3 }))
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
  vi.stubGlobal("fetch", request)
  render(<AccountCard mode={mode}><button>Fixture</button></AccountCard>)
  expect(screen.getByRole("heading", { name: en, level: 1 })).toBeTruthy()
  await act(() => refreshAccountLocale())
  expect(screen.getByRole("heading", { name: ru, level: 1 })).toBeTruthy()
  expect(screen.getByText(description)).toBeTruthy()
  await act(() => refreshAccountLocale())
  expect(screen.getByRole("heading", { name: en, level: 1 })).toBeTruthy()
})


it("does not add an auth heading to the invitation review", () => {
  render(<AccountCard mode="invite"><p>Invitation review</p></AccountCard>)
  expect(screen.queryByRole("heading")).toBeNull()
  expect(screen.getByText("Invitation review")).toBeTruthy()
})
