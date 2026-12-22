import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { readPendingJazzInvitation, savePendingJazzInvitation } from "./jazz-auth-client"
import { JazzInviteLandingPage } from "./jazz-invite-landing-page"


const boardId = "22222222-2222-4222-8222-222222222222"
const token = "x".repeat(43)
const assign = vi.fn()
const replace = vi.fn()
const calls: string[] = []
let signedIn = false
let role: "editor" | "viewer" = "viewer"

vi.mock("@tanstack/react-router", () => ({ useParams: () => ({ id: boardId }) }))


/** Stub the browser navigation and HTTP boundary, not the pending-invitation lifecycle. */
beforeEach(() => {
  signedIn = false
  role = "viewer"
  calls.length = 0
  assign.mockClear()
  replace.mockClear()
  sessionStorage.clear()
  const url = new URL("/share/join/" + boardId + "#invite=" + token, "https://dim0.example")
  history.replaceState(null, "", url.pathname + url.hash)
  vi.stubGlobal("location", Object.assign(url, { assign, replace }))
  vi.stubGlobal("fetch", vi.fn(async (path: string) => {
    calls.push(path)
    if (path.endsWith("/invites/preview")) return Response.json({ role })
    if (path.endsWith("/me")) return Response.json(signedIn
      ? { signedIn, id: "p", name: "Person", accountId: "a" } : { signedIn })
    if (path.endsWith("/join") && signedIn) return Response.json({})
    throw new Error("Unexpected request: " + path)
  }))
})

afterEach(() => {
  cleanup()
  clearAccountLocale()
  vi.unstubAllGlobals()
})


test.each([
  ["Sign in", "/signin"],
  ["Create an account", "/signup"],
])("%s keeps the invitation in this tab without joining", async (label, destination) => {
  const guest = render(<JazzInviteLandingPage />)
  const button = await screen.findByRole("button", { name: label })
  expect(screen.getByText("This link grants view-only access to the board.")).toBeTruthy()
  expect(readPendingJazzInvitation()).toBeNull()
  fireEvent.click(button)
  expect(assign.mock.calls).toEqual([[destination]])
  expect(readPendingJazzInvitation()).toEqual({ boardId, token })
  expect(calls).toEqual(["/patchboard-private/api/invites/preview", "/patchboard-private/api/me"])

  // Simulate the auth route returning to this same invitation in the same tab.
  guest.unmount()
  signedIn = true
  render(<JazzInviteLandingPage />)
  const accept = await screen.findByRole("button", { name: "Accept invitation" })
  expect(calls).not.toContain("/patchboard-private/api/join")
  fireEvent.click(accept)
  await waitFor(() => expect(replace.mock.calls).toEqual([["/boards/" + boardId]]))
  expect(calls.filter(p => p.endsWith("/join"))).toHaveLength(1)
  expect(readPendingJazzInvitation()).toBeNull()
})


test("the localized guest choices preserve the editor preview; cancelling does not join", async () => {
  role = "editor"
  applyAccountLocale("ru", 1, localeSessionEpoch())
  savePendingJazzInvitation(boardId, token)
  render(<JazzInviteLandingPage />)
  await screen.findByRole("button", { name: "Создать аккаунт" })
  expect(screen.getByRole("button", { name: "Войти" })).toBeTruthy()
  expect(screen.getByText("Ссылка даёт право просматривать и редактировать доску.")).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "Отменить приглашение" }))
  expect(replace.mock.calls).toEqual([["/boards"]])
  expect(assign).not.toHaveBeenCalled()
  expect(readPendingJazzInvitation()).toBeNull()
  expect(calls).toEqual(["/patchboard-private/api/invites/preview", "/patchboard-private/api/me"])
})
