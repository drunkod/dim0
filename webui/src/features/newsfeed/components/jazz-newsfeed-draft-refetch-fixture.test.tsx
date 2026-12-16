import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { JazzNewsfeedPanel } from "./jazz-newsfeed-panel"
import { jazzNewsletterRoot, NewsletterRequestError } from "../api/jazz-newsletters"
import type { JazzTopicSubscription } from "../api/jazz-subscriptions"

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }))
vi.mock("@/components/markdown/markdown-view", () => ({ MarkdownView: ({ content }: { content: string }) => <p>{content}</p> }))
vi.mock("@/features/agent/components/chat/actions/copy-answer", () => ({ CopyAnswer: () => null }))
vi.mock("./newsletter-board-actions", () => ({ NewsletterBoardActions: () => null }))
vi.mock("./jazz-subscription-info", () => ({ JazzSubscriptionInfo: () => null }))
vi.mock("./newsfeeds/card", () => ({ NewsletterCardSurface: () => null }))
vi.mock("./newsfeeds/create-new", () => ({ CreateNewsfeedTileSurface: () => null }))
vi.mock("./newsfeeds/grid", () => ({ NewsfeedGrid: () => null }))
vi.mock("./newsfeeds/top-panel", () => ({ TopViewPanel: () => null }))

const owner = { id: "fake-subject-a", accountId: "fake-account-a", name: "Synthetic Owner" }
const other = { id: "fake-subject-b", accountId: "fake-account-b", name: "Synthetic Other" }
const topicId = "11111111-1111-4111-8111-111111111111"
const issueId = "22222222-2222-4222-8222-222222222222"
const when = "2026-12-11T00:00:00Z"
const original = "Synthetic original newsletter"
const mine = "Unsaved synthetic article draft"
const root = "/patchboard-private/api/subscriptions/newsfeeds"
const failure = "Failed to load newsfeed"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function fixture() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  let readFailure: { status: number; code: string } | null = null
  let revision = 2
  const responses: string[] = []
  const denyMutation = vi.fn(() => { throw Error("No mutation permitted in this fixture") })
  const fetcher = vi.fn<typeof fetch>(async (url, init) => {
    if (init?.method !== "GET") return denyMutation()
    const accountId = new Headers(init.headers).get("x-expected-account-id")
    expect([owner.accountId, other.accountId]).toContain(accountId)
    const issue = { id: issueId, type: "newsfeed", subscriptionId: topicId, userUid: accountId,
      version: revision, status: "ready", failure: "", createdAt: when, updatedAt: when }
    if (url === root + "/capabilities") return Response.json({ accountId, available: false })
    if (url === root + "?subscription_id=" + topicId) return Response.json({ accountId, subscriptionId: topicId, issues: [issue] })
    if (url === root + "/read?subscription_id=" + topicId + "&issue_id=" + issueId) {
      responses.push(readFailure ? String(readFailure.status) + ":" + readFailure.code : "200")
      return readFailure
        ? Response.json({ error: readFailure.code }, { status: readFailure.status })
        : Response.json({ accountId, subscriptionId: topicId, issue: { ...issue, content: {
          markdown: accountId === owner.accountId ? (revision === 2 ? original : "Later canonical article") : "Other synthetic article",
        } } })
    }
    throw Error("Unexpected request")
  })
  vi.stubGlobal("fetch", fetcher)
  const detail = [...jazzNewsletterRoot(owner), topicId, "detail", issueId]
  const ui = (identity: typeof owner | null) => {
    const topic: JazzTopicSubscription = { id: topicId, type: "subscription", version: 1, userUid: identity?.accountId ?? "",
      label: { markdown: "Topic fixture" }, createdAt: when, updatedAt: when }
    return <QueryClientProvider client={client}>
      {identity && <JazzNewsfeedPanel key={JSON.stringify([identity.id, identity.accountId, topicId, issueId])}
        identity={identity} topic={topic} issueId={issueId} />}
    </QueryClientProvider>
  }
  async function mountAndEdit(change = true) {
    const view = render(ui(owner))
    await screen.findByText(original)
    fireEvent.click(screen.getByRole("button", { name: "Edit newsletter" }))
    if (change) fireEvent.change(screen.getByRole("textbox", { name: "Newsletter article" }), { target: { value: mine } })
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Newsletter article" }).value).toBe(change ? mine : original)
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save" }).disabled).toBe(false)
    return view
  }
  async function refetch(status: number, code: string) {
    readFailure = { status, code }
    await client.refetchQueries({ queryKey: detail, exact: true })
    const error = client.getQueryState(detail)?.error
    expect(error).toBeInstanceOf(NewsletterRequestError)
    expect(error).toMatchObject({ status, code })
    expect(denyMutation).not.toHaveBeenCalled()
  }
  async function read(status: number, code: string) {
    await act(async () => { await refetch(status, code) })
    await screen.findByText(failure)
  }
  function recover(nextRevision = 2) {
    revision = nextRevision
    readFailure = null
    fireEvent.click(screen.getByRole("button", { name: "Retry" }))
  }
  return { client, ui, read, refetch, recover, mountAndEdit, responses, denyMutation }
}

it("keeps the unsaved draft accessible on a retryable detail error without allowing save", async () => {
  const f = fixture()
  try {
    await f.mountAndEdit()
    await f.read(503, "NEWSLETTER_TEMPORARILY_UNAVAILABLE")
    const field = screen.queryByRole<HTMLTextAreaElement>("textbox", { name: "Newsletter article" })
    const save = screen.queryByRole<HTMLButtonElement>("button", { name: "Save" })
    expect(field?.value).toBe(mine)
    expect(field?.readOnly).toBe(true)
    expect(screen.queryByText(original)).toBeNull()
    expect(!save || save.disabled).toBe(true)
    f.recover()
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save" }).disabled).toBe(false))
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Newsletter article" }).value).toBe(mine)
    expect(f.denyMutation).not.toHaveBeenCalled()
  } finally { f.client.clear() }
})

it("the current draft is not lost from memory by a transient error if the same issue recovers", async () => {
  const f = fixture()
  try {
    await f.mountAndEdit()
    await f.read(503, "NEWSLETTER_TEMPORARILY_UNAVAILABLE")
    f.recover()
    const field = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Newsletter article" })
    expect(field.value).toBe(mine)
    expect(f.responses).toEqual(["200", "503:NEWSLETTER_TEMPORARILY_UNAVAILABLE", "200"])
    expect(f.denyMutation).not.toHaveBeenCalled()
  } finally { f.client.clear() }
})

it.each([
  { status: 404, code: "ISSUE_NOT_FOUND" },
  { status: 404, code: "TOPIC_NOT_FOUND" },
  { status: 401, code: "AUTH_REQUIRED" },
  { status: 403, code: "ACCOUNT_CHANGED" },
])("hides draft and Save on typed $status $code", async ({ status, code }) => {
  const f = fixture()
  try {
    await f.mountAndEdit()
    await f.read(status, code)
    expect(screen.queryByRole("textbox", { name: "Newsletter article" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull()
    expect(screen.queryByText(original)).toBeNull()
    await f.read(503, "NEWSLETTER_TEMPORARILY_UNAVAILABLE")
    expect(screen.queryByRole("textbox", { name: "Newsletter article" })).toBeNull()
    expect(f.denyMutation).not.toHaveBeenCalled()
  } finally { f.client.clear() }
})

it("does not restore the old draft across an account boundary with the same topic and article IDs", async () => {
  const f = fixture()
  try {
    const view = await f.mountAndEdit()
    await f.read(503, "NEWSLETTER_TEMPORARILY_UNAVAILABLE")
    view.rerender(f.ui(null))
    expect(screen.queryByRole("textbox", { name: "Newsletter article" })).toBeNull()
    view.rerender(f.ui(other))
    // Retry the new subject's independently scoped GET; there is never a mutation.
    await screen.findByText(failure)
    f.recover()
    await screen.findByText("Other synthetic article")
    expect(screen.queryByRole("textbox", { name: "Newsletter article" })).toBeNull()
    expect(screen.queryByText(original)).toBeNull()
    expect(f.denyMutation).not.toHaveBeenCalled()
  } finally { f.client.clear() }
})

it("never displays the untouched canonical article as a recovered draft", async () => {
  const f = fixture()
  try {
    await f.mountAndEdit(false)
    await f.read(503, "NEWSLETTER_TEMPORARILY_UNAVAILABLE")
    expect(screen.queryByRole("textbox", { name: "Newsletter article" })).toBeNull()
    expect(screen.queryByText(original)).toBeNull()
    expect(f.denyMutation).not.toHaveBeenCalled()
  } finally { f.client.clear() }
})

it("a newer canonical revision requires explicit review before Save is available", async () => {
  const f = fixture()
  try {
    await f.mountAndEdit()
    await f.read(503, "NEWSLETTER_TEMPORARILY_UNAVAILABLE")
    f.recover(3)
    await screen.findByText("Later canonical article")
    const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Newsletter article" })
    expect(field.value).toBe(mine)
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save" }).disabled).toBe(true)
    fireEvent.click(screen.getByRole("button", { name: "Use latest version for this draft" }))
    expect(field.value).toBe(mine)
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save" }).disabled).toBe(false)
    expect(f.denyMutation).not.toHaveBeenCalled()
  } finally { f.client.clear() }
})

it("never restores a draft after hard denial followed immediately by a temporary failure", async () => {
  const f = fixture()
  try {
    await f.mountAndEdit()
    // Both results reach the exact detail cache before React commits a render.
    await act(async () => {
      await f.refetch(403, "ACCOUNT_CHANGED")
      await f.refetch(503, "NEWSLETTER_TEMPORARILY_UNAVAILABLE")
    })
    await screen.findByText(failure)
    expect(screen.queryByRole("textbox", { name: "Newsletter article" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull()
    f.recover()
    await screen.findByText(original)
    expect(screen.queryByRole("textbox", { name: "Newsletter article" })).toBeNull()
    expect(f.denyMutation).not.toHaveBeenCalled()
  } finally { f.client.clear() }
})

it.each([
  [503, "NEWSLETTER_TEMPORARILY_UNAVAILABLE"],
  [401, "AUTH_REQUIRED"],
  [403, "ACCOUNT_CHANGED"],
  [404, "ISSUE_NOT_FOUND"],
] as const)("checks the live detail before a stale Save submits after %s %s", async (status, code) => {
  const f = fixture()
  try {
    await f.mountAndEdit()
    const save = screen.getByRole("button", { name: "Save" })
    await act(async () => {
      await f.refetch(status, code)
      fireEvent.click(save)
    })
    await screen.findByText(failure)
    expect(f.denyMutation).not.toHaveBeenCalled()
  } finally { f.client.clear() }
})
