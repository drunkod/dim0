import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { JazzBoardsPage } from "./jazz-boards-page"
import { JazzBillingScopeProvider } from "@/features/user-settings/api/jazz-billing-scope"
import { useJazzBilling } from "@/features/user-settings/api/jazz-billing-context"
import { type JazzBillingSummary } from "@/features/user-settings/api/jazz-billing"
import { offlineIdentityKey } from "./jazz-offline-identity"

const { nav, fixture, oauth } = vi.hoisted(() => ({
  nav: vi.fn(),
  oauth: vi.fn(() => false),
  fixture: {
    identity: { id: "subject-fixture", accountId: "11111111-1111-4111-8111-111111111111", name: "Fixture Owner" },
    unavailable: false,
  },
}))
const a = fixture.identity
const b = { id: "subject-b", accountId: "22222222-2222-4222-8222-222222222222", name: "Fixture B" }
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => nav }))
vi.mock("./jazz-auth-client", async (load) => ({
  ...await load<typeof import("./jazz-auth-client")>(),
  continueJazzOAuth: oauth,
}))
vi.mock("@/features/signin/components/jazz-logout-button", () => ({ JazzLogoutButton: () => null }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  nav.mockClear()
  oauth.mockClear()
  localStorage.removeItem(offlineIdentityKey)
  fixture.identity = a
  fixture.unavailable = false
})

function me() {
  return fixture.unavailable ? Response.json({}, { status: 503 }) :
    Response.json({ signedIn: true, ...fixture.identity })
}


function BillingStatus() {
  const { status, identity } = useJazzBilling()
  return <output aria-label="fixture billing status" data-account={identity?.accountId}>{status}</output>

}

it.each([
  { label: "Free at cap", owned: 5, shared: 3, enabled: true, blocked: true },
  { label: "Free with one slot", owned: 4, shared: 3, enabled: true, blocked: false },
  { label: "OSS", owned: 7, shared: 3, enabled: false, blocked: false },
])("$label uses owned count from the server, not the visible directory size", async ({ owned, shared, enabled, blocked }) => {
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", "1")
  const newBoardId = "22222222-2222-4222-8222-222222222222"
  const summary: JazzBillingSummary = {
    account_id: "11111111-1111-4111-8111-111111111111",
    billing_enabled: enabled, plan: enabled ? "free" : "plus", status: "active",
    cancel_at_period_end: false, current_period_start: null, current_period_end: null,
    checkout_available: false, portal_available: false,
    owned_boards: owned, owned_board_limit: enabled ? 5 : null,
  }
  const boardRows = Array.from({ length: owned + shared }, (_never, i) => ({
    board_id: "33333333-3333-4333-8333-" + String(i).padStart(12, "0"),
    title: "Fake board " + i,
    role: i < owned ? "owner" : i % 2 ? "editor" : "viewer",
  }))
  const post = vi.fn(() => Response.json({ board_id: newBoardId }))
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/patchboard-private/api/me") return me()
    if (url === "/patchboard-private/api/billing/summary") {
      expect(init?.headers).toEqual({ "X-Expected-Account-Id": summary.account_id })
      return Response.json(summary)
    }
    if (url === "/patchboard-private/api/boards") {
      expect(new Headers(init?.headers).get("x-expected-account-id")).toBe(a.accountId)
      return init?.method === "POST" ? post() : Response.json({ boards: boardRows })
    }
    throw new Error("Unexpected synthetic request: " + url)
  })
  vi.stubGlobal("fetch", fetcher)
  render(<JazzBillingScopeProvider active pathname="/boards"><BillingStatus/><JazzBoardsPage/></JazzBillingScopeProvider>)
  await waitFor(() => expect(screen.getByLabelText("fixture billing status").textContent).toBe("ready"))
  const create = screen.getByRole<HTMLButtonElement>("button", { name: "Create board" })
  const sharedLast = await screen.findByText(boardRows.at(-1)!.title, { exact: true })
  expect(sharedLast).toBeTruthy()
  expect(create.disabled).toBe(blocked)
  const warning = "Synced-board limit reached. Delete a synced board to continue."
  expect(Boolean(screen.queryByText(warning))).toBe(blocked)
  if (enabled) expect(screen.getByText("Synced boards: " + owned + " / 5")).toBeTruthy()
  else expect(screen.queryByText(/^Synced boards:/)).toBeNull()

  fireEvent.click(create)
  if (blocked) {
    // Check keyboard/form-submit path as well as native disabled button behavior.
    expect(create.form).toBeTruthy()
    fireEvent.submit(create.form!)
    expect(post).not.toHaveBeenCalled()
  } else {
    await waitFor(() => expect(nav).toHaveBeenCalledWith({ to: "/boards/$id", params: { id: newBoardId } }))
    expect(post).toHaveBeenCalledOnce()
  }
})

it("shows only the current subject and quota after cross-tab session refresh", async () => {
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", "1")
  const visible = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible")
  const post = vi.fn(() => Response.json({ error: "fixture denies all writes" }, { status: 402 }))
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const who = fixture.identity
    if (url === "/patchboard-private/api/me") return me()
    if (url === "/patchboard-private/api/billing/summary") {
      expect(init?.headers).toEqual({ "X-Expected-Account-Id": who.accountId })
      const data: JazzBillingSummary = {
        account_id: who.accountId, billing_enabled: true, plan: "free", status: "active",
        cancel_at_period_end: false, current_period_start: null, current_period_end: null,
        checkout_available: false, portal_available: false,
        owned_boards: who === a ? 4 : 5, owned_board_limit: 5,
      }
      return Response.json(data)
    }
    if (url === "/patchboard-private/api/boards" && init?.method === "POST") return post()
    if (url === "/patchboard-private/api/boards") return Response.json({ boards: [{
      board_id: "44444444-4444-4444-8444-444444444444", role: "owner", title: who.name + " board",
    }] })
    throw new Error("Unexpected synthetic request: " + url)
  }))
  try {
    render(<JazzBillingScopeProvider active pathname="/boards"><BillingStatus/><JazzBoardsPage/></JazzBillingScopeProvider>)
    await screen.findByText("Synced boards: 4 / 5")
    await screen.findByText("Fixture Owner board")
    expect(screen.getByText(a.name, { exact: true })).toBeTruthy()
    fixture.identity = b
    act(() => window.dispatchEvent(new Event("focus")))
    await waitFor(() => {
      const probe = screen.getByLabelText("fixture billing status")
      expect(probe.textContent).toBe("ready")
      expect(probe.getAttribute("data-account")).toBe(b.accountId)
    })
    await screen.findByText("Fixture B board")
    const create = screen.getByRole<HTMLButtonElement>("button", { name: "Create board" })
    expect(post).not.toHaveBeenCalled()
    expect(screen.queryByText(a.name, { exact: true })).toBeNull()
    expect(screen.getByText("Synced boards: 5 / 5")).toBeTruthy()
    expect(create.disabled).toBe(true)
    expect(oauth).toHaveBeenCalledOnce()
  } finally { visible.mockRestore() }
})


function directory(identity: typeof a, title = identity.name + " board") {
  return Response.json({ boards: [{
    board_id: "44444444-4444-4444-8444-444444444444", role: "owner", title,
  }] })
}


function deferResponse() {
  let release!: (response: Response) => void
  const promise = new Promise<Response>(resolve => { release = resolve })
  return { promise, release }
}


/** Generate a verified quota response for the active synthetic account. */
function billingSummary(identity: typeof a, owned: number, enabled = true) {
  return Response.json({
    account_id: identity.accountId, billing_enabled: enabled, plan: "free", status: "active",
    cancel_at_period_end: false, current_period_start: null, current_period_end: null,
    checkout_available: false, portal_available: false, owned_boards: owned,
    owned_board_limit: enabled ? 5 : null,
  } satisfies JazzBillingSummary)
}


/** Mount the shipped scope provider and catalogue against an in-memory server boundary. */
function renderSession(callbacks: {
  read?: (identity: typeof a) => Response | Promise<Response>
  create?: (identity: typeof a) => Response | Promise<Response>
  summary?: (identity: typeof a) => Response | Promise<Response>
  enabled?: boolean
} = {}) {
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", "1")
  const visible = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible")
  const reads = vi.fn((identity: typeof a) => callbacks.read?.(identity) ?? directory(identity))
  const creates = vi.fn((identity: typeof a) => callbacks.create?.(identity) ?? Response.json({}, { status: 500 }))
  const summaries = vi.fn((identity: typeof a) =>
    callbacks.summary?.(identity) ?? billingSummary(identity, identity === b ? 5 : 4, callbacks.enabled !== false))
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    const identity = fixture.identity
    if (url === "/patchboard-private/api/me") return me()
    const expected = new Headers(init?.headers).get("x-expected-account-id")
    if (expected !== identity.accountId) return Response.json({ error: "ACCOUNT_CHANGED" }, { status: 403 })
    if (url === "/patchboard-private/api/billing/summary") return summaries(identity)
    if (url === "/patchboard-private/api/boards") return init?.method === "POST" ? creates(identity) : reads(identity)
    throw new Error("Unexpected synthetic request: " + url)
  })
  vi.stubGlobal("fetch", fetcher)
  render(<JazzBillingScopeProvider active pathname="/boards"><BillingStatus/><JazzBoardsPage/></JazzBillingScopeProvider>)
  return { reads, creates, summaries, fetcher, stop: () => visible.mockRestore() }
}


function changeSession(identity: typeof a) {
  fixture.identity = identity
  act(() => window.dispatchEvent(new StorageEvent("storage", { key: offlineIdentityKey })))
}


it("fences an old directory read immediately when the session changes", async () => {
  const pending = deferResponse()
  let delay = false
  const { reads, stop } = renderSession({ read: who => delay && who === a ? pending.promise : directory(who) })
  try {
    await screen.findByText("Fixture Owner board")
    const count = reads.mock.calls.length
    delay = true
    act(() => window.dispatchEvent(new Event("focus")))
    await waitFor(() => expect(reads.mock.calls.length).toBeGreaterThan(count))
    changeSession(b)
    expect(screen.queryByText(a.name, { exact: true })).toBeNull()
    expect(screen.queryByText("Fixture Owner board")).toBeNull()
    await screen.findByText("Fixture B board")
    await act(async () => pending.release(directory(a, "Late old-account board")))
    expect(screen.queryByText("Late old-account board")).toBeNull()
    expect(screen.getByText("Synced boards: 5 / 5")).toBeTruthy()
  } finally { stop() }
})


it("does not apply or retry a create response if the page changed A to B and back to A", async () => {
  const pending = deferResponse()
  const { creates, stop } = renderSession({ create: () => pending.promise })
  try {
    await screen.findByText("Synced boards: 4 / 5")
    fireEvent.change(screen.getByLabelText("Create a board"), { target: { value: "Only for A" } })
    fireEvent.click(screen.getByRole("button", { name: "Create board" }))
    await waitFor(() => expect(creates).toHaveBeenCalledExactlyOnceWith(a))
    changeSession(b)
    await screen.findByText("Synced boards: 5 / 5")
    expect(screen.getByLabelText<HTMLInputElement>("Create a board").value).toBe("Untitled board")
    changeSession(a)
    await screen.findByText("Synced boards: 4 / 5")
    await act(async () => pending.release(Response.json({ board_id: "33333333-3333-4333-8333-333333333333" }, { status: 201 })))
    expect(nav).not.toHaveBeenCalled()
    expect(creates).toHaveBeenCalledOnce()
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Create board" }).disabled).toBe(false)
  } finally { stop() }
})


it("binds the create request to the rendered account and refreshes on a changed session without retry", async () => {
  const { creates, fetcher, stop } = renderSession()
  try {
    await screen.findByText("Synced boards: 4 / 5")
    fixture.identity = b // no event yet: the server sees B, the page still legitimately renders A
    fireEvent.click(screen.getByRole("button", { name: "Create board" }))
    await screen.findByText("Synced boards: 5 / 5")
    const posts = fetcher.mock.calls.filter(([url, init]) => url.endsWith("/boards") && init?.method === "POST")
    expect(posts).toHaveLength(1)
    expect(new Headers(posts[0][1]?.headers).get("x-expected-account-id")).toBe(a.accountId)
    expect(creates).not.toHaveBeenCalled()
    expect(nav).not.toHaveBeenCalled()
  } finally { stop() }
})


it("keeps a same-account draft on focus and recovers from an unavailable identity read", async () => {
  const { reads, stop } = renderSession({ enabled: false })
  try {
    await screen.findByText("Fixture Owner board")
    fireEvent.change(screen.getByLabelText("Create a board"), { target: { value: "Keep on same account" } })
    const count = reads.mock.calls.length
    act(() => window.dispatchEvent(new Event("focus")))
    await waitFor(() => expect(reads.mock.calls.length).toBeGreaterThan(count))
    expect(screen.getByLabelText<HTMLInputElement>("Create a board").value).toBe("Keep on same account")
    fixture.unavailable = true
    act(() => window.dispatchEvent(new Event("focus")))
    await screen.findByText("Jazz sign-in unavailable")
    expect(screen.queryByText("Fixture Owner board")).toBeNull()
    expect(screen.queryByRole("button", { name: "Create board" })).toBeNull()
    fixture.unavailable = false
    act(() => window.dispatchEvent(new Event("focus")))
    await screen.findByText("Fixture Owner board")
    expect(screen.getByLabelText<HTMLInputElement>("Create a board").value).toBe("Keep on same account")
    expect(screen.queryByText(/^Synced boards:/)).toBeNull()
    expect(oauth).toHaveBeenCalledOnce()
  } finally { stop() }
})


it("keeps B's quota refusal and retries scoped when A's own rejected create arrives late", async () => {
  const delayedA = deferResponse()
  const bRefreshes = Array.from({ length: 4 }, () => deferResponse())
  const newBoardId = "55555555-5555-4555-8555-555555555555"
  const denial = () => Response.json({ error: "SYNCED_BOARD_LIMIT_REACHED" }, { status: 402 })
  let bPosts = 0
  let bSummaryReads = 0
  const { creates, summaries, fetcher, stop } = renderSession({
    create: who => who === a ? delayedA.promise : ++bPosts === 1
      ? denial()
      : Response.json({ board_id: newBoardId }, { status: 201 }),
    summary: who => who === a ? billingSummary(a, 4)
      : bRefreshes[bSummaryReads++ - 1]?.promise ?? billingSummary(b, 4),
  })
  const title = () => screen.getByLabelText<HTMLInputElement>("Create a board")
  const submit = () => screen.getByRole<HTMLButtonElement>("button", { name: "Create board" })
  const bSummaries = () => summaries.mock.calls.filter(([who]) => who === b).length
  const posts = () => fetcher.mock.calls.filter(([url, init]) => url.endsWith("/boards") && init?.method === "POST")
  const expectOnlyPosts = (accounts: string[]) => {
    expect(posts().map(([,init]) => new Headers(init?.headers).get("x-expected-account-id"))).toEqual(accounts)
  }
  const settleB = async (position: number, response: Response) => {
    await waitFor(() => expect(bSummaries()).toBe(position + 2))
    await act(async () => bRefreshes[position].release(response))
  }

  try {
    await screen.findByText("Synced boards: 4 / 5")
    fireEvent.change(title(), { target: { value: "A's local title" } })
    fireEvent.click(submit())
    await waitFor(() => expect(creates).toHaveBeenCalledExactlyOnceWith(a))
    changeSession(b)
    await screen.findByText("Fixture B board")
    await screen.findByText("Synced boards: 4 / 5")
    expect(title().value).toBe("Untitled board")
    fireEvent.change(title(), { target: { value: "B's ordinary new board" } })
    fireEvent.click(submit())
    const warning = "Synced-board limit reached. Delete a synced board to continue."
    await screen.findByText(warning)
    await waitFor(() => expect(bSummaries()).toBe(2))

    await act(async () => delayedA.release(denial()))
    expect(screen.getAllByRole("alert").map(node => node.textContent)).toEqual([warning])
    expect(screen.queryByText(a.name, { exact: true })).toBeNull()
    expect(title().value).toBe("B's ordinary new board")
    expect(bSummaries()).toBe(2)
    fireEvent.submit(submit().form!)
    expectOnlyPosts([a.accountId, b.accountId])
    expect(submit().disabled).toBe(true)
    expect(nav).not.toHaveBeenCalled()

    await settleB(0, new Response(null, { status: 503 }))
    const retry = await screen.findByRole("button", { name: "Retry connection" })
    fireEvent.click(retry)
    await waitFor(() => expect(bSummaries()).toBe(3))
    expectOnlyPosts([a.accountId, b.accountId])
    await settleB(1, billingSummary(b, 5))
    expect(screen.getByText("Synced boards: 5 / 5")).toBeTruthy()
    expect(submit().disabled).toBe(true)

    act(() => window.dispatchEvent(new Event("sashai:jazz-board-title-changed")))
    await settleB(2, new Response(null, { status: 503 }))
    fireEvent.submit(submit().form!)
    expectOnlyPosts([a.accountId, b.accountId])
    expect(submit().disabled).toBe(true)
    fireEvent.click(await screen.findByRole("button", { name: "Retry connection" }))
    await settleB(3, billingSummary(b, 4))
    expect(screen.queryByText(warning)).toBeNull()
    expect(title().value).toBe("B's ordinary new board")
    expect(submit().disabled).toBe(false)
    expectOnlyPosts([a.accountId, b.accountId])
    fireEvent.click(submit())
    await waitFor(() => expect(nav).toHaveBeenCalledExactlyOnceWith({ to: "/boards/$id", params: { id: newBoardId } }))
    expectOnlyPosts([a.accountId, b.accountId, b.accountId])
    expect(JSON.parse(String(posts()[2][1]?.body))).toEqual({ title: "B's ordinary new board", title_origin: "user" })
  } finally { stop() }
})


it("does not finalize B's own pending create or display an error when A's prior request fails", async () => {
  const oldA = deferResponse()
  const currentB = deferResponse()
  const newBoardId = "66666666-6666-4666-8666-666666666666"
  const { creates, stop } = renderSession({
    summary: who => billingSummary(who, 4),
    create: who => who === a ? oldA.promise : currentB.promise,
  })
  try {
    await screen.findByText("Synced boards: 4 / 5")
    fireEvent.click(screen.getByRole("button", { name: "Create board" }))
    await waitFor(() => expect(creates).toHaveBeenCalledExactlyOnceWith(a))
    changeSession(b)
    await screen.findByText("Fixture B board")
    await screen.findByText("Synced boards: 4 / 5")
    fireEvent.click(screen.getByRole("button", { name: "Create board" }))
    await waitFor(() => expect(creates).toHaveBeenNthCalledWith(2, b))
    await act(async () => oldA.release(new Response(null, { status: 500 })))
    expect(screen.queryByRole("alert")).toBeNull()
    const creating = screen.getByRole<HTMLButtonElement>("button", { name: "Creating…" })
    expect(creating.disabled).toBe(true)
    fireEvent.submit(creating.form!)
    expect(creates).toHaveBeenCalledTimes(2)
    expect(nav).not.toHaveBeenCalled()
    await act(async () => currentB.release(Response.json({ board_id: newBoardId }, { status: 201 })))
    expect(nav).toHaveBeenCalledExactlyOnceWith({ to: "/boards/$id", params: { id: newBoardId } })
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Create board" }).disabled).toBe(false)
  } finally { stop() }
})
