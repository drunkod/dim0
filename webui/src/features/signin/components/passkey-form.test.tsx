import type { ReactNode } from "react"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { PasskeyForm } from "./passkey-form"


const auth = vi.hoisted(() => ({
  currentJazzIdentity: vi.fn(),
  signInToJazz: vi.fn(),
  createJazzAccount: vi.fn(),
  continueJazzOAuth: vi.fn(),
  readPendingJazzInvitation: vi.fn(),
  IdentityUnavailable: class extends Error {},
  JazzSessionPending: class extends Error {
    controller = new AbortController()
    signal = this.controller.signal
    cancel = () => this.controller.abort()
    retry = vi.fn()
  },
}))


vi.mock("@/features/board/jazz/jazz-auth-client", () => auth)
vi.mock("@tanstack/react-router", () => ({
  useRouterState: () => location.href,
  Link: ({ children, onClick }: { children: ReactNode; onClick: () => void }) =>
    <a onClick={onClick}>{children}</a>,
}))


const replace = vi.fn()
const identity = { id: "p", name: "Person", accountId: "a" }
const retry = "Check session again"


/** Intercept only navigation; exercise the form's actual destination selection. */
function visit(path: string) {
  const { href, origin, search } = new URL(path, "https://dim0.example")
  vi.stubGlobal("location", { href, origin, search, replace })
}


beforeEach(() => {
  vi.resetAllMocks()
  visit("/signin")
  auth.currentJazzIdentity.mockResolvedValue(null)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})


/** Start one explicit ceremony only after the mount check has completed. */
async function start(mode: "signup" | "signin" = "signin") {
  const form = render(<PasskeyForm mode={mode} />)
  const button = screen.getByRole("button") as HTMLButtonElement
  await waitFor(() => expect(button.disabled).toBe(false))
  fireEvent.click(button)
  return form
}


test("registration retries only the identity check and follows a validated deep link once", async () => {
  visit("/signup?next=%2Fchats%2Froom%3Fid%3D9%23post")
  const pending = new auth.JazzSessionPending()
  auth.createJazzAccount.mockRejectedValueOnce(pending)
  let release!: () => void
  pending.retry.mockImplementation(() => new Promise(resolve => { release = () => resolve(identity) }))
  await start("signup")
  const button = await screen.findByRole("button", { name: retry })
  expect(screen.getByRole("status").textContent).toBe("Passkey verified. We could not check your session.")
  expect(pending.retry).not.toHaveBeenCalled()
  act(() => { button.click(); button.click() })
  expect(pending.retry).toHaveBeenCalledTimes(1)
  expect(replace).not.toHaveBeenCalled()
  await act(async () => release())
  expect(replace.mock.calls).toEqual([["https://dim0.example/chats/room?id=9#post"]])
  expect(auth.createJazzAccount).toHaveBeenCalledTimes(1)
  expect(auth.signInToJazz).not.toHaveBeenCalled()
  expect(auth.currentJazzIdentity).toHaveBeenCalledTimes(1)
})


test("another transient outage stays manual; OAuth wins over an invitation and next", async () => {
  visit("/signin?client_id=client&sig=fixture&next=/chats")
  auth.readPendingJazzInvitation.mockReturnValue({ boardId: "board", token: "secret" })
  auth.continueJazzOAuth.mockReturnValue(true)
  const first = new auth.JazzSessionPending()
  const second = new auth.JazzSessionPending()
  auth.signInToJazz.mockRejectedValueOnce(first)
  first.retry.mockRejectedValueOnce(second)
  second.retry.mockResolvedValueOnce(identity)
  await start()
  const button = await screen.findByRole("button", { name: retry })
  await act(async () => button.click())
  expect(auth.continueJazzOAuth).not.toHaveBeenCalled()
  expect(second.retry).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole("button", { name: retry }))
  await waitFor(() => expect(auth.continueJazzOAuth).toHaveBeenCalledTimes(1))
  expect(auth.signInToJazz).toHaveBeenCalledTimes(1)
  expect(first.retry).toHaveBeenCalledTimes(1)
  expect(second.retry).toHaveBeenCalledTimes(1)
  expect(replace).not.toHaveBeenCalled()
})


test("a pending invitation returns to manual review, never straight into the board", async () => {
  visit("/signin?next=/chats")
  const pending = new auth.JazzSessionPending()
  auth.signInToJazz.mockRejectedValueOnce(pending)
  pending.retry.mockResolvedValueOnce(identity)
  auth.readPendingJazzInvitation.mockReturnValue({ boardId: "board", token: "secret" })
  await start()
  fireEvent.click(await screen.findByRole("button", { name: retry }))
  await waitFor(() => expect(replace.mock.calls).toEqual([["https://dim0.example/jazz-invite/board#invite=secret"]]))
  expect(document.body.textContent).not.toContain("secret")
})


test("a failed ceremony never offers session retry or renders raw provider details", async () => {
  auth.signInToJazz.mockRejectedValueOnce(new Error("provider secret"))
  await start()
  expect((await screen.findByRole("alert")).textContent).not.toContain("secret")
  expect(screen.queryByRole("button", { name: retry })).toBeNull()
  expect(auth.continueJazzOAuth).not.toHaveBeenCalled()
})


test("a rejected session recheck clears pending without repeating registration", async () => {
  const pending = new auth.JazzSessionPending()
  auth.createJazzAccount.mockRejectedValueOnce(pending)
  pending.retry.mockRejectedValueOnce(new Error("denied"))
  await start("signup")
  fireEvent.click(await screen.findByRole("button", { name: retry }))
  await screen.findByRole("alert")
  expect(screen.getByRole("button", { name: "Create account with passkey" })).toBeTruthy()
  expect(auth.createJazzAccount).toHaveBeenCalledTimes(1)
  expect(replace).not.toHaveBeenCalled()
})


test("an account change discards an outstanding retry even if it later resolves", async () => {
  const pending = new auth.JazzSessionPending()
  auth.signInToJazz.mockRejectedValueOnce(pending)
  let release!: () => void
  pending.retry.mockImplementation(() => new Promise(resolve => { release = () => resolve(identity) }))
  await start()
  fireEvent.click(await screen.findByRole("button", { name: retry }))
  act(() => pending.cancel())
  expect(screen.queryByRole("button", { name: retry })).toBeNull()
  await act(async () => release())
  expect(replace).not.toHaveBeenCalled()
  expect(auth.continueJazzOAuth).not.toHaveBeenCalled()
})


test("navigating away before a ceremony settles discards its pending result", async () => {
  const pending = new auth.JazzSessionPending()
  let reject!: () => void
  auth.signInToJazz.mockImplementation(() => new Promise((_, fail) => { reject = () => fail(pending) }))
  await start()
  fireEvent.click(screen.getByText("Back to local boards"))
  expect(auth.signInToJazz.mock.calls[0][0].aborted).toBe(true)
  await act(async () => reject())
  expect(pending.signal.aborted).toBe(true)
  expect(screen.queryByRole("button", { name: retry })).toBeNull()
  expect(replace).not.toHaveBeenCalled()
})


test("mount identity follows only a safe return and does not start a passkey", async () => {
  visit("/signin?next=//elsewhere.example/chats")
  auth.currentJazzIdentity.mockResolvedValueOnce(identity)
  render(<PasskeyForm mode="signin" />)
  await waitFor(() => expect(replace.mock.calls).toEqual([["/boards"]]))
  expect(auth.signInToJazz).not.toHaveBeenCalled()
})


test("Back from the page cache starts a fresh mount check, not a stale retry", async () => {
  const pending = new auth.JazzSessionPending()
  auth.signInToJazz.mockRejectedValueOnce(pending)
  await start()
  await screen.findByRole("button", { name: retry })
  act(() => { window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })) })
  expect(auth.signInToJazz.mock.calls[0][0].aborted).toBe(true)
  act(() => { window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })) })
  await waitFor(() => expect(auth.currentJazzIdentity).toHaveBeenCalledTimes(2))
  expect(screen.queryByRole("button", { name: retry })).toBeNull()
  const button = screen.getByRole("button", { name: "Sign in with passkey" }) as HTMLButtonElement
  await waitFor(() => expect(button.disabled).toBe(false))
  expect(pending.retry).not.toHaveBeenCalled()
  expect(auth.signInToJazz).toHaveBeenCalledTimes(1)
  expect(replace).not.toHaveBeenCalled()
})
