import type { ComponentProps } from "react"
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { SharedViewLanding } from "@/features/board/data/shared-view-landing"
import { currentJazzIdentity, savePendingJazzInvitation } from "@/features/board/jazz/jazz-auth-client"
import { readOfflineIdentity } from "@/features/board/jazz/jazz-offline-identity"
import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { PasskeyForm } from "./passkey-form"

// Exercise both real entry points, auth client, partition selector and view query.
// Replace only external ceremonies, fetch and router. All credentials are synthetic.
const auth = vi.hoisted(() => ({ signin: vi.fn(), signup: vi.fn() }))
vi.mock("better-auth/client", () => ({
  createAuthClient: () => ({ signIn: { passkey: auth.signin }, passkey: { addPasskey: auth.signup } }),
}))
vi.mock("@better-auth/passkey/client", () => ({ passkeyClient: () => ({}) }))
vi.mock("@tanstack/react-router", () => ({
  useRouterState: () => location.href,
  Link: ({ to, ...props }: ComponentProps<"a"> & { to: string }) => <a href={to} {...props} />,
}))
vi.mock("@/features/board/data/saved-view-api", async original => ({
  ...await original<typeof import("@/features/board/data/saved-view-api")>(), nativeSavedViewsEnabled: true,
}))

const ref = {
  boardId: "11111111-1111-4111-8111-111111111111",
  datasetId: "22222222-2222-4222-8222-222222222222",
  viewId: "33333333-3333-4333-8333-333333333333",
}
const bearer = "B".repeat(43)
const secret = "synthetic-session-only"
const origin = "https://dim0.test"
const shared = `/shared-view/${ref.boardId}/${ref.datasetId}/${ref.viewId}#share=${bearer}`
const replace = vi.fn()
const me = vi.fn<() => Promise<Response>>()
const identity = (id = "A") => Response.json({ signedIn: true, id, accountId: "account-" + id, name: "Fixture" })
const api = "/patchboard-private/api/"
const request = vi.fn(async (path: string, init?: RequestInit) => {
  if (path === api + "me") return me()
  if (path === api + "registration-intent") return Response.json({ context: "fixture" })
  if (path === api + "account/preferences") return Response.json({ locale: "en", version: 1 })
  if (path === api + "records/views/query" && JSON.parse(String(init?.body)).share_token === bearer)
    return Response.json({ ...ref, name: "Recipient grid", viewVersion: 1, columns: [], fields: [], rows: [], total: 0, nextCursor: null })
  throw new Error("Unexpected request")
})
const calls = () => request.mock.calls.map(([url, init]) => [init?.method ?? "GET", url])
const probe = ["GET", api + "me"]

function open(path: string) {
  vi.stubGlobal("location", Object.assign(new URL(path, origin), { replace }))
}
const methods = ["error", "warn", "info", "log", "debug"] as const
beforeEach(() => {
  vi.clearAllMocks()
  me.mockReset().mockResolvedValueOnce(Response.json({ signedIn: false }))
  vi.stubGlobal("fetch", request)
  for (const method of methods) vi.spyOn(console, method)
})
afterEach(() => {
  try {
    const logged = methods.map(key => vi.mocked(console[key]).mock.calls)
    const exposed = JSON.stringify([logged, document.body.innerHTML, localStorage],
      (_, value) => value instanceof Error ? String(value) : value)
    expect(exposed + JSON.stringify([sessionStorage, request.mock.calls, replace.mock.calls])).not.toContain(secret)
    const checks = request.mock.calls.filter(([url]) => url === api + "me")
    expect(JSON.stringify(checks)).not.toContain(bearer)
    // The existing pending invite belongs in sessionStorage until explicit Accept.
    expect(exposed).not.toContain(bearer)
  } finally {
    cleanup()
    clearAccountLocale()
    localStorage.clear()
    sessionStorage.clear()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

type Surface = "signin" | "signup" | "shared"
async function verify(surface: Surface, status: number, query = "") {
  open(surface === "shared" ? shared : "/" + surface + query)
  me.mockResolvedValueOnce(Response.json({ error: secret }, { status }))
  let unmount!: () => void
  await act(async () => {
    unmount = render(surface === "shared" ? <SharedViewLanding /> : <PasskeyForm mode={surface} />).unmount
  })
  const button = surface === "signup" ? "Create account with passkey" : "Sign in with passkey"
  const action = screen.getByRole("button", { name: button })
  const ceremony = surface === "signup" ? auth.signup : auth.signin
  const success = { data: { session: { userId: "A", token: secret }, user: { id: "A" } }, error: null }
  let finish!: () => void
  ceremony.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(success) }))
  await act(async () => action.click())
  expect(ceremony).toHaveBeenCalledTimes(1)
  expect(me).toHaveBeenCalledTimes(1) // Only the mount check until verification completes.
  await act(async () => finish())
  expect(me).toHaveBeenCalledTimes(2)
  expect(readOfflineIdentity()).toBeNull()
  expect(replace).not.toHaveBeenCalled()
  return { unmount }
}

function doubleCheck(label = "Check session again") {
  const button = screen.getByRole("button", { name: label })
  act(() => { button.click(); button.click() })
}

describe.each(["signin", "shared"] as const)("%s with real Jazz auth", surface => {
  test.each([401, 403])("a %i after verification is terminal, not a read retry", async status => {
    await verify(surface, status)
    expect(screen.getByRole("alert")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Check session again" })).toBeNull()
    expect(calls()).toEqual([probe, probe])
  })

  test.each(["unmount", "swap"] as const)("late session A cannot finish after %s", async reason => {
    const { unmount } = await verify(surface, 500)
    let release!: (response: Response) => void
    me.mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
    doubleCheck()
    expect(calls()).toEqual([probe, probe, probe])
    if (reason === "unmount") unmount()
    else {
      me.mockResolvedValueOnce(identity("B"))
      await act(async () => { await currentJazzIdentity() })
    }
    await act(async () => release(identity()))
    expect(readOfflineIdentity()).toEqual(reason === "swap" ? { subjectId: "B", accountId: "account-B" } : null)
    expect(calls()).toEqual(reason === "swap" ? [probe, probe, probe, probe] : [probe, probe, probe])
    expect(replace).not.toHaveBeenCalled()
    expect(auth.signin).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole("table")).toBeNull()
    expect(screen.queryByRole("button", { name: "Check session again" })).toBeNull()
  })
})

test("translated manual check opens only the original shared view after one 500", async () => {
  await verify("shared", 500)
  expect(calls()).toEqual([probe, probe])
  act(() => applyAccountLocale("ru", 1, localeSessionEpoch()))
  expect(screen.getByText("Ключ доступа подтверждён. Не удалось проверить сессию.")).toBeTruthy()
  me.mockResolvedValueOnce(identity())
  doubleCheck("Проверить сессию снова")
  await screen.findByText("Recipient grid")
  expect(readOfflineIdentity()).toEqual({ subjectId: "A", accountId: "account-A" })
  expect(location.href).toBe(origin + shared)
  expect(replace).not.toHaveBeenCalled()
  expect(auth.signin).toHaveBeenCalledTimes(1)
  expect(calls().slice(0, 3)).toEqual([probe, probe, probe])
  expect(calls().slice(3).sort()).toEqual([["GET", api + "account/preferences"], ["POST", api + "records/views/query"]])
  expect(JSON.stringify(sessionStorage)).not.toContain(bearer)
})

test.each([
  ["signup", "/chats", true, "/jazz-invite/" + ref.boardId + "#invite=" + bearer],
  ["signin", "/chats/42?from=link#message", false, "/chats/42?from=link#message"],
  ["signin", "//outside.invalid/boards/42", false, "/boards"],
] as const)("one ceremony for %s with next=%s; invitation stays review-only", async (mode, next, invite, target) => {
  if (invite) savePendingJazzInvitation(ref.boardId, bearer)
  await verify(mode, 500, "?next=" + encodeURIComponent(next))
  me.mockResolvedValueOnce(identity())
  await act(async () => doubleCheck())
  expect(readOfflineIdentity()).toEqual({ subjectId: "A", accountId: "account-A" })
  expect(replace).toHaveBeenCalledTimes(1)
  expect(new URL(replace.mock.calls[0][0], origin).href).toBe(origin + target)
  expect(auth.signin.mock.calls.length + auth.signup.mock.calls.length).toBe(1)
  expect(calls()).toEqual(mode === "signup" ? [probe, ["POST", api + "registration-intent"], probe, probe] : [probe, probe, probe])
})

test("switch to a local app origin cannot turn a pending check into remote access", async () => {
  await verify("signin", 500)
  open("tauri://localhost/local")
  await act(async () => doubleCheck())
  expect(calls()).toEqual([probe, probe])
  expect(replace).not.toHaveBeenCalled()
  expect(readOfflineIdentity()).toBeNull()
})


describe("initial session check", () => {
  const accountRetry = "Check account again"
  const accountError = "Unable to check account."
  const transient = () => Response.json({ error: secret }, { status: 503 })

  test.each(["signin", "signup"] as const)("rechecks a transient initial %s read once and resumes the same destination", async mode => {
    open("/" + mode + "?next=%2Fchats%2Froom%3Fid%3D9")
    let finish!: (response: Response) => void
    me.mockReset().mockResolvedValueOnce(transient()).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    await act(async () => { render(<PasskeyForm mode={mode} />) })
    expect(screen.getByRole("alert").textContent).toBe(accountError)
    expect(screen.queryByText("Passkey verified. We could not check your session.")).toBeNull()
    expect(calls()).toEqual([probe])
    expect(screen.queryByRole("button", { name: /with passkey/i })).toBeNull()

    doubleCheck(accountRetry)
    expect(calls()).toEqual([probe, probe])
    expect(screen.getByRole<HTMLButtonElement>("button", { name: accountRetry }).disabled).toBe(true)
    await act(async () => finish(identity()))

    expect(calls()).toEqual([probe, probe])
    expect(auth.signin).not.toHaveBeenCalled()
    expect(auth.signup).not.toHaveBeenCalled()
    expect(replace).toHaveBeenCalledExactlyOnceWith(origin + "/chats/room?id=9")
  })

  test("a repeated transport outage waits for another click; confirmed sign-out restores passkey", async () => {
    open("/signup")
    me.mockReset().mockRejectedValueOnce(new TypeError("fixture transport unavailable"))
      .mockResolvedValueOnce(transient()).mockResolvedValueOnce(Response.json({ signedIn: false }))
    await act(async () => { render(<PasskeyForm mode="signup" />) })
    expect(calls()).toEqual([probe])
    await act(async () => screen.getByRole("button", { name: accountRetry }).click())
    expect(calls()).toEqual([probe, probe])
    expect(screen.getByRole("alert").textContent).toBe(accountError)
    await act(async () => screen.getByRole("button", { name: accountRetry }).click())
    expect(calls()).toEqual([probe, probe, probe])
    expect(screen.queryByRole("button", { name: accountRetry })).toBeNull()
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Create account with passkey" }).disabled).toBe(false)
    expect(screen.queryByRole("alert")).toBeNull()
    expect(auth.signin).not.toHaveBeenCalled()
    expect(auth.signup).not.toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
  })

  test.each([401, 403, 429, 200])("does not offer retry or navigate after an initial terminal HTTP %i", async status => {
    open("/signin")
    me.mockReset().mockResolvedValueOnce(Response.json({ signedIn: true, id: "incomplete" }, { status }))
    await act(async () => { render(<PasskeyForm mode="signin" />) })
    expect(calls()).toEqual([probe])
    expect(screen.getByRole("alert").textContent).toBe(accountError)
    expect(screen.queryByRole("button", { name: accountRetry })).toBeNull()
    expect(screen.getByRole("button", { name: "Sign in with passkey" })).toBeTruthy()
    expect(auth.signin).not.toHaveBeenCalled()
    expect(auth.signup).not.toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
    expect(readOfflineIdentity()).toBeNull()
  })

  test("late initial recheck cannot finish when the account page is replaced", async () => {
    open("/signin?next=%2Fchats%2Foriginal")
    let finish!: (response: Response) => void
    me.mockReset().mockResolvedValueOnce(transient()).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce(Response.json({ signedIn: false }))
    let unmount!: () => void
    await act(async () => { unmount = render(<PasskeyForm mode="signin" />).unmount })
    await act(async () => screen.getByRole("button", { name: accountRetry }).click())
    const signal = request.mock.calls[1][1]?.signal
    expect(signal?.aborted).toBe(false)
    unmount()
    open("/signup?next=%2Fchats%2Fother")
    await act(async () => { render(<PasskeyForm mode="signup" />) })
    expect(signal?.aborted).toBe(true)
    await act(async () => finish(identity()))
    expect(calls()).toEqual([probe, probe, probe])
    expect(replace).not.toHaveBeenCalled()
    expect(readOfflineIdentity()).toBeNull()
    expect(auth.signin).not.toHaveBeenCalled()
    expect(auth.signup).not.toHaveBeenCalled()
  })

  test("a superseded initial failure cannot offer a read retry", async () => {
    open("/signin")
    let finish!: (response: Response) => void
    me.mockReset().mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce(Response.json({ signedIn: false }))
    await act(async () => { render(<PasskeyForm mode="signin" />) })
    await act(async () => { await currentJazzIdentity() })
    await act(async () => finish(transient()))
    expect(calls()).toEqual([probe, probe])
    expect(screen.getByRole("alert").textContent).toBe(accountError)
    expect(screen.queryByRole("button", { name: accountRetry })).toBeNull()
    expect(replace).not.toHaveBeenCalled()
    expect(auth.signin).not.toHaveBeenCalled()
    expect(auth.signup).not.toHaveBeenCalled()
  })

  test("translates initial account retry without calling it a verified passkey session", async () => {
    open("/signin")
    applyAccountLocale("ru", 1, localeSessionEpoch())
    me.mockReset().mockResolvedValueOnce(transient())
    await act(async () => { render(<PasskeyForm mode="signin" />) })
    expect(screen.getByRole("button", { name: "Повторить проверку аккаунта" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Проверить сессию снова" })).toBeNull()
    expect(calls()).toEqual([probe])
  })
})
