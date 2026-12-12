// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import type { JazzBillingSummary } from "../api/jazz-billing"
import { JazzBillingContext } from "../api/jazz-billing-context"
import { JazzBillingScreen } from "./jazz-billing-screen"

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }))
vi.mock("@/features/board/jazz/jazz-auth-client", () => ({ currentJazzIdentity: vi.fn() }))
vi.mock("../components/tier-badge", () => ({ TierBadge: ({ plan }: { plan: string }) => <span>{plan}</span> }))

const identity = { id: "subject-a", accountId: "11111111-1111-4111-8111-111111111111", name: "A" }
const end = "2027-01-19T12:30:00.000Z"
const view = (overrides: Partial<JazzBillingSummary> = {}) => (
  <JazzBillingContext.Provider value={{ status: "ready", identity, summary: {
    account_id: identity.accountId, billing_enabled: true, plan: "basic", status: "active",
    cancel_at_period_end: false, current_period_start: null, current_period_end: end,
    checkout_available: false, portal_available: false, owned_boards: 4, owned_board_limit: null,
    ...overrides,
  } }}>
    <JazzBillingScreen />
  </JazzBillingContext.Provider>
)

afterEach(() => {
  cleanup()
  clearAccountLocale()
  vi.unstubAllGlobals()
})

it("shows the recorded period, not a payment promise, and distinguishes cancellation from expiry", () => {
  const fetcher = vi.fn()
  vi.stubGlobal("fetch", fetcher)
  const { rerender } = render(view())
  expect(screen.getByText("Billing period end: " + new Date(end).toLocaleDateString("en"))).toBeTruthy()
  expect(screen.queryByText(/Other paid-tier quotas/)).toBeNull()
  act(() => applyAccountLocale("ru", 1, localeSessionEpoch()))
  const date = new Date(end).toLocaleDateString("ru")
  expect(screen.getByText("Конец расчётного периода: " + date)).toBeTruthy()
  rerender(view({ cancel_at_period_end: true }))
  expect(screen.getByText("Истекает " + date)).toBeTruthy()
  expect(screen.queryByText(/Конец расчётного периода/)).toBeNull()
  rerender(view({ cancel_at_period_end: true, plan: "free", status: "canceled" }))
  expect(screen.getByText("Истекла " + date)).toBeTruthy()
  rerender(view({ cancel_at_period_end: true, current_period_end: null }))
  expect(screen.getByText("Истекает в конце периода")).toBeTruthy()
  rerender(view({ billing_enabled: false }))
  expect(screen.getByText("Оплата отключена")).toBeTruthy()
  expect(screen.queryByText(/периода/)).toBeNull()
  expect(fetcher).not.toHaveBeenCalled()
})

it("never displays a stale free-tier date or an invalid period, or claims other quotas are disabled", () => {
  const { rerender } = render(view({ plan: "free", test_mode: true }))
  expect(screen.queryByText(/Billing period end:/)).toBeNull()
  expect(screen.getByText("Stripe test mode only. No live payments.")).toBeTruthy()
  rerender(view({ current_period_end: "invalid" }))
  expect(screen.queryByText(/Invalid Date|Billing period end:/)).toBeNull()
})
