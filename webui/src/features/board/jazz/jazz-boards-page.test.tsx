import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, it, expect, vi } from "vitest"
import { jazzBillingRefreshRevision, JazzBillingContext } from "@/features/user-settings/api/jazz-billing-context"
import { JazzBillingScopeProvider } from "@/features/user-settings/api/jazz-billing-scope"
import { JazzBoardsPage } from "./jazz-boards-page"

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}))
vi.mock("./jazz-auth-client", () => ({
  currentJazzIdentity: async () => identity,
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

const identity = { id: "subject-fixture", accountId: "11111111-1111-4111-8111-111111111111", name: "Fixture Owner" }
function page(owned: number, enabled = true) {
  return <JazzBillingContext.Provider value={{ status: "ready", identity, refreshRevision: jazzBillingRefreshRevision(), summary: {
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
  rerender(<JazzBillingContext.Provider value={{ status: next ? "checking" : "signed-out", identity: next, summary: null }}>
    <JazzBoardsPage />
  </JazzBillingContext.Provider>)
  expect(screen.queryByText(warning)).toBeNull()
  // A positively different billing identity blocks create independently of the old refusal.
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Create board" }).disabled).toBe(Boolean(next))
  expect(post).toHaveBeenCalledOnce()
})

it("holds an authoritative 402 across a deferred and failed summary refresh, then recovers with verified quota", async () => {
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible")
  const replies: Array<(response: Response) => void> = []
  const post = vi.fn(() => Response.json({ error: "SYNCED_BOARD_LIMIT_REACHED" }, { status: 402 }))
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") return post()
    if (url.endsWith("/billing/summary")) return new Promise<Response>(resolve => replies.push(resolve))
    return Response.json({ boards: [] })
  }))
  const usage = (owned: number) => Response.json({
    account_id: identity.accountId, billing_enabled: true, plan: "free", status: "active",
    cancel_at_period_end: false, current_period_start: null, current_period_end: null,
    checkout_available: false, portal_available: false, owned_boards: owned, owned_board_limit: 5,
  })
  const settle = async (position: number, response: Response) => {
    await waitFor(() => expect(replies[position]).toBeDefined())
    await act(async () => replies[position](response))
  }
  try {
    render(<JazzBillingScopeProvider active pathname="/boards"><JazzBoardsPage /></JazzBillingScopeProvider>)
    await settle(0, usage(4))
    const create = await screen.findByRole<HTMLButtonElement>("button", { name: "Create board" })
    expect(screen.getByText("Synced boards: 4 / 5")).toBeTruthy()
    act(() => window.dispatchEvent(new Event("sashai:jazz-board-title-changed")))
    await waitFor(() => expect(replies).toHaveLength(2))

    fireEvent.click(create)
    await screen.findByRole("alert")
    await waitFor(() => expect(replies).toHaveLength(3))
    await settle(1, usage(4)) // Pre-refusal request returns late; not fresh.
    fireEvent.click(create)
    fireEvent.submit(create.form!)
    expect(post).toHaveBeenCalledOnce()
    expect(create.disabled).toBe(true)

    await settle(2, new Response(null, { status: 503 }))
    const retry = await screen.findByRole("button", { name: "Retry connection" })
    expect(create.disabled).toBe(true)
    fireEvent.submit(create.form!)
    fireEvent.click(retry)
    await waitFor(() => expect(replies).toHaveLength(4))
    expect(create.disabled).toBe(true)
    expect(post).toHaveBeenCalledOnce()

    await settle(3, usage(5))
    expect(screen.queryByRole("alert")).toBeNull()
    expect(screen.getByText("Synced boards: 5 / 5")).toBeTruthy()
    expect(create.disabled).toBe(true)

    act(() => window.dispatchEvent(new Event("sashai:jazz-board-title-changed")))
    await settle(4, new Response(null, { status: 503 }))
    const retryAfterConfirmedLimit = await screen.findByRole("button", { name: "Retry connection" })
    expect(create.disabled).toBe(true)
    fireEvent.submit(create.form!)
    expect(post).toHaveBeenCalledOnce()

    fireEvent.click(retryAfterConfirmedLimit)
    await settle(5, usage(4))
    expect(screen.getByText("Synced boards: 4 / 5")).toBeTruthy()
    expect(create.disabled).toBe(false)
    expect(post).toHaveBeenCalledOnce()
  } finally { visibility.mockRestore() }
})
