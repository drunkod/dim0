// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  createJazzAccount, currentJazzIdentity, JazzSessionPending, signInToJazz, signOutOfJazz,
} from "./jazz-auth-client"
import { offlineIdentityKey } from "./jazz-offline-identity"


const provider = vi.hoisted(() => ({ signIn: vi.fn(), register: vi.fn(), signOut: vi.fn() }))
vi.mock("better-auth/client", () => ({
  createAuthClient: () => ({
    signIn: { passkey: provider.signIn }, passkey: { addPasskey: provider.register }, signOut: provider.signOut,
  }),
}))
vi.mock("@better-auth/passkey/client", () => ({ passkeyClient: () => ({}) }))
vi.mock("@/i18n", () => ({ clearAccountLocale: vi.fn() }))


const request = vi.fn()
const identity = { id: "subject-A", name: "Fixture", accountId: "account-A" }
const verified = { data: { session: { userId: identity.id, token: "private-token" }, user: { id: identity.id } }, error: null }
const me = "/patchboard-private/api/me"
const options = { credentials: "include", cache: "no-store", signal: expect.any(AbortSignal) }
const storage = { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() }
const signedIn = () => Response.json({ signedIn: true, ...identity })
const outage = () => new Response(null, { status: 503 })


beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal("window", Object.assign(new EventTarget(), {
    location: new URL("https://example.test/"), localStorage: storage,
  }))
  vi.stubGlobal("fetch", request)
  storage.getItem.mockReturnValue(JSON.stringify({ subjectId: "previous", accountId: "previous-account" }))
  provider.signIn.mockResolvedValue(verified)
  provider.register.mockResolvedValue(verified)
  provider.signOut.mockResolvedValue({ error: null })
})
afterEach(() => vi.unstubAllGlobals())


async function pending(operation: Promise<unknown>) {
  const error = await operation.catch((cause: unknown) => cause)
  expect(error).toBeInstanceOf(JazzSessionPending)
  return error as JazzSessionPending
}


async function terminal(operation: Promise<unknown>) {
  await expect(operation).rejects.toBeInstanceOf(Error)
  await expect(operation).rejects.not.toBeInstanceOf(JazzSessionPending)
}


describe("passkey identity continuation", () => {
  it("only retries the failed GET once, without retaining credentials or selecting a partition prematurely", async () => {
    request.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(signedIn())
    const retry = await pending(signInToJazz())
    expect(request.mock.calls).toEqual([[me, options]])
    expect(storage.setItem).not.toHaveBeenCalled()
    expect(storage.removeItem).not.toHaveBeenCalled()
    expect(JSON.stringify(retry) + String(retry)).not.toMatch(/private-token|subject-A/)
    const result = retry.retry()
    await terminal(retry.retry())
    expect(await result).toEqual(identity)
    expect(provider.signIn).toHaveBeenCalledOnce()
    expect(request.mock.calls).toEqual([[me, options], [me, options]])
    expect(storage.setItem).toHaveBeenCalledExactlyOnceWith(offlineIdentityKey,
      JSON.stringify({ subjectId: identity.id, accountId: identity.accountId }))
  })

  it("renews only the manual read after repeated 5xx, never an intent or registration", async () => {
    request.mockResolvedValueOnce(Response.json({ context: "fixture-intent" }))
      .mockResolvedValueOnce(outage()).mockResolvedValueOnce(outage()).mockResolvedValueOnce(signedIn())
    const first = await pending(createJazzAccount())
    const next = await pending(first.retry())
    expect(next).not.toBe(first)
    await terminal(first.retry())
    expect(await next.retry()).toEqual(identity)
    expect(provider.register).toHaveBeenCalledExactlyOnceWith({
      context: "fixture-intent", createSession: true, name: "SashAI passkey",
    })
    expect(request.mock.calls).toEqual([
      ["/patchboard-private/api/registration-intent", expect.objectContaining({ method: "POST" })],
      [me, options], [me, options], [me, options],
    ])
  })

  it.each([
    { error: { code: "AUTH_CANCELLED" } },
    { error: { status: 503 }, data: verified.data },
    { error: null, data: null },
    { error: null, data: { user: verified.data.user } },
    { error: null, data: { session: verified.data.session } },
    { error: null, data: { session: verified.data.session, user: { id: "other" } } },
  ])("rejects cancellation, failure or incomplete proof before reading /me (%#)", async result => {
    provider.signIn.mockResolvedValueOnce(result)
    await terminal(signInToJazz())
    expect(request).not.toHaveBeenCalled()
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it("does not turn a failed registration intent, ceremony or normal identity lookup into a continuation", async () => {
    request.mockResolvedValueOnce(outage()).mockResolvedValueOnce(outage())
    await terminal(createJazzAccount())
    provider.signIn.mockRejectedValueOnce(new TypeError("Failed to fetch"))
    await terminal(signInToJazz())
    await terminal(currentJazzIdentity())
    expect(provider.register).not.toHaveBeenCalled()
    expect(request).toHaveBeenCalledTimes(2)
  })

  it.each([401, 403, 200])("clears the old offline partition on explicit denial (%i)", async status => {
    request.mockResolvedValueOnce(outage()).mockResolvedValueOnce(Response.json({ signedIn: false }, { status }))
    const retry = await pending(signInToJazz())
    await terminal(retry.retry())
    expect(storage.removeItem).toHaveBeenCalledExactlyOnceWith(offlineIdentityKey)
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it.each([
    () => new Response(null, { status: 429 }),
    () => new Response("broken"),
    () => Response.json({ signedIn: true, ...identity, accountId: " " }),
    () => Response.json({ signedIn: true, ...identity, id: "subject-B", accountId: "account-B" }),
  ])("never accepts incomplete, changed or non-transient identity results (%#)", async response => {
    request.mockResolvedValueOnce(outage()).mockResolvedValueOnce(response())
    const retry = await pending(signInToJazz())
    await terminal(retry.retry())
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it("blocks a different subject on the first read too", async () => {
    request.mockResolvedValueOnce(Response.json({ signedIn: true, ...identity, id: "other" }))
    await terminal(signInToJazz())
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it("stops a late first ceremony result when the owner leaves", async () => {
    const owner = new AbortController()
    const result = signInToJazz(owner.signal)
    owner.abort()
    await terminal(result)
    expect(request).not.toHaveBeenCalled()
  })

  it.each(["leave", "cancel", "logout", "another tab", "new ceremony"])("fences an in-flight read on %s", async trigger => {
    let finish!: (response: Response) => void
    const late = new Promise<Response>(resolve => { finish = resolve })
    request.mockResolvedValueOnce(outage()).mockReturnValueOnce(late)
    const owner = new AbortController()
    const retry = await pending(signInToJazz(owner.signal))
    const result = retry.retry()
    if (trigger === "leave") owner.abort()
    if (trigger === "cancel") retry.cancel()
    if (trigger === "logout") await signOutOfJazz()
    if (trigger === "another tab") window.dispatchEvent(Object.assign(new Event("storage"), { key: offlineIdentityKey }))
    if (trigger === "new ceremony") {
      provider.signIn.mockResolvedValueOnce({ error: { code: "AUTH_CANCELLED" } })
      await terminal(signInToJazz())
    }
    expect(retry.signal.aborted).toBe(true)
    expect(request.mock.calls[1][1].signal).toBe(retry.signal)
    finish(signedIn())
    await terminal(result)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
})
