import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, it, expect, vi } from "vitest"
import { JazzBillingContext } from "@/features/user-settings/api/jazz-billing-context"
import { JazzBoardsPage } from "./jazz-boards-page"

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}))
vi.mock("./jazz-auth-client", () => ({
  currentJazzIdentity: async () => ({
    id: "subject-fixture", accountId: "actor-fixture", name: "Fixture Owner",
  }),
  readPendingJazzInvitation: () => null,
  clearPendingJazzInvitation: () => {},
  continueJazzOAuth: () => false,
}))
vi.mock("@/features/signin/components/jazz-logout-button", () => ({
  JazzLogoutButton: () => null,
}))

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it("offers signed-in passkey users an Account settings link", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ boards: [] })))
  render(<JazzBoardsPage />)
  const link = await screen.findByRole("link", { name: "Account settings" })
  expect(link.getAttribute("href")).toBe("/settings")
})

const identity = { id: "subject-fixture", accountId: "actor-fixture", name: "Fixture Owner" }
function page(owned: number, enabled = true) {
  return <JazzBillingContext.Provider value={{ status: "ready", identity, summary: {
    account_id: identity.accountId, billing_enabled: enabled, plan: enabled ? "free" : "plus", status: "active",
    cancel_at_period_end: false, current_period_start: null, current_period_end: null,
    checkout_available: false, portal_available: false, owned_boards: owned, owned_board_limit: enabled ? 5 : null,
  } }}>
    <JazzBoardsPage />
  </JazzBillingContext.Provider>
}

it.each([true, false])("reconciles one 402 warning with refreshed usage without another create (billing: %s)", async enabled => {
  const post = vi.fn(() => Response.json({ error: "SYNCED_BOARD_LIMIT_REACHED" }, { status: 402 }))
  vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init?: RequestInit) =>
    init?.method === "POST" ? post() : Response.json({ boards: [] })))
  const warning = "Synced-board limit reached. Delete a synced board to continue."
  const { rerender } = render(page(4))
  const create = await screen.findByRole("button", { name: "Create board" }) as HTMLButtonElement
  fireEvent.click(create)
  await screen.findByText(warning)
  expect(screen.queryByText("Synced boards: 4 / 5")).toBeNull()

  rerender(page(5))
  expect(screen.getAllByText(warning)).toHaveLength(1)
  expect(screen.getByText("Synced boards: 5 / 5")).toBeDefined()
  expect(create.disabled).toBe(true)

  rerender(page(enabled ? 4 : 6, enabled))
  expect(screen.queryByText(warning)).toBeNull()
  expect(create.disabled).toBe(false)
  expect(post).toHaveBeenCalledOnce()
})

it.each([
  { ...identity, id: "another-subject" },
  { ...identity, accountId: "another-account" },
  null,
])("hides the old refusal while the billing identity changes without a new summary (%j)", async next => {
  const post = vi.fn(() => Response.json({ error: "SYNCED_BOARD_LIMIT_REACHED" }, { status: 402 }))
  vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init?: RequestInit) =>
    init?.method === "POST" ? post() : Response.json({ boards: [] })))
  const { rerender } = render(page(4))
  fireEvent.click(await screen.findByRole("button", { name: "Create board" }))
  const warning = "Synced-board limit reached. Delete a synced board to continue."
  await screen.findByText(warning)
  rerender(<JazzBillingContext.Provider value={{ status: "checking", identity: next, summary: null }}>
    <JazzBoardsPage />
  </JazzBillingContext.Provider>)
  expect(screen.queryByText(warning)).toBeNull()
  expect(post).toHaveBeenCalledOnce()
})
