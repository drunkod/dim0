import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import { JazzInviteLandingPage } from "./jazz-invite-landing-page"
import { redeemJazzInvite } from "./jazz-invite-lifecycle"
import { clearPendingJazzInvitation, currentJazzIdentity, redeemPendingJazzInvitation, savePendingJazzInvitation } from "./jazz-auth-client"
const boardId = "11111111-2222-4333-8444-555555555555"
vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({ id: boardId }),
  useLocation: ({ select }: { select: (v: { href: string }) => string }) => select({ href: window.location.href }),
}))
vi.mock("./jazz-auth-client", () => ({
  currentJazzIdentity: vi.fn(),
  redeemPendingJazzInvitation: vi.fn(),
  savePendingJazzInvitation: vi.fn(),
  clearPendingJazzInvitation: vi.fn(),
}))
afterEach(() => { cleanup(); clearAccountLocale(); vi.unstubAllGlobals(); vi.clearAllMocks(); history.replaceState(null, "", "/") })
function visit() {
  history.replaceState(null, "", "/jazz-invite/" + boardId + "?community=page#invite=" + "x".repeat(43))
  render(<JazzInviteLandingPage />)
}
test("a signed-out invite is generic and performs no preview or join", async () => {
  vi.mocked(currentJazzIdentity).mockResolvedValue(null)
  const fetcher = vi.fn()
  vi.stubGlobal("fetch", fetcher)
  visit()
  expect(await screen.findByRole("button", { name: "Sign in" })).toBeTruthy()
  expect(screen.getByRole("heading", { name: "Community page invitation" })).toBeTruthy()
  const signup = screen.getByRole("link", { name: "Create account" })
  expect(signup.getAttribute("href")).toBe("/signup")
  document.addEventListener("click", event => event.preventDefault(), { once: true })
  fireEvent.click(signup)
  expect(savePendingJazzInvitation).toHaveBeenCalledExactlyOnceWith(boardId, "x".repeat(43), "page")
  expect(fetcher).not.toHaveBeenCalled()
  expect(redeemPendingJazzInvitation).not.toHaveBeenCalled()
})
test("a signed-in invite shows an explicit acceptance without joining on load", async () => {
  vi.mocked(currentJazzIdentity).mockResolvedValue({ accountId: "test-account" } as NonNullable<Awaited<ReturnType<typeof currentJazzIdentity>>>)
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ role: "viewer" })))
  vi.stubGlobal("fetch", fetcher)
  visit()
  expect(await screen.findByRole("button", { name: "Accept invitation" })).toBeTruthy()
  expect(fetcher).toHaveBeenCalledExactlyOnceWith("/patchboard-private/api/invites/preview", expect.any(Object))
  expect(redeemPendingJazzInvitation).not.toHaveBeenCalled()
})

test("signed-in Russian Viewer sees localized explicit acceptance without joining", async () => {
  applyAccountLocale("ru-RU", 1, localeSessionEpoch())
  vi.mocked(currentJazzIdentity).mockResolvedValue({ accountId: "test-account" } as NonNullable<Awaited<ReturnType<typeof currentJazzIdentity>>>)
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ role: "viewer" })))
  vi.stubGlobal("fetch", fetcher)
  visit()
  expect(await screen.findByRole("button", { name: "Принять приглашение" })).toBeTruthy()
  expect(screen.getByText("Вы сможете только просматривать доску.")).toBeTruthy()
  expect(screen.getByRole("button", { name: "Отменить приглашение" })).toBeTruthy()
  expect(redeemPendingJazzInvitation).not.toHaveBeenCalled()
})

test.each([
  ["en", "Could not check your account or this invitation. Retry when connected.", "Retry invitation"],
  ["ru", "Не удалось проверить ваш аккаунт или приглашение. Повторите попытку после восстановления соединения.", "Повторить попытку"],
] as const)("%s: preview failure presents localized retry without joining", async (lang, message, retry) => {
  applyAccountLocale(lang, 1, localeSessionEpoch())
  vi.mocked(currentJazzIdentity).mockResolvedValue({ accountId: "test-account" } as NonNullable<Awaited<ReturnType<typeof currentJazzIdentity>>>)
  const fetcher = vi.fn().mockRejectedValue(new Error("offline"))
  vi.stubGlobal("fetch", fetcher)
  visit()
  expect((await screen.findByRole("alert")).textContent).toBe(message)
  expect(screen.getByRole("button", { name: retry })).toBeTruthy()
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(redeemPendingJazzInvitation).not.toHaveBeenCalled()
})

test.each([
  ["en", "Accept invitation", "Retry invitation", "Could not join board (HTTP 503). Retry or cancel the invitation."],
  ["ru", "Принять приглашение", "Повторить попытку", "Не удалось присоединиться к доске (HTTP 503). Повторите попытку или отмените приглашение."],
] as const)("%s: HTTP retry preserves code and retries only on click", async (lang, accept, retry, message) => {
  applyAccountLocale(lang, 1, localeSessionEpoch())
  vi.mocked(currentJazzIdentity).mockResolvedValue({ accountId: "test-account" } as NonNullable<Awaited<ReturnType<typeof currentJazzIdentity>>>)
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ role: "viewer" })))
  vi.stubGlobal("fetch", fetcher)
  vi.mocked(redeemPendingJazzInvitation).mockResolvedValue({ status: "retryable", message: "Could not join board (HTTP 503). Retry or cancel the invitation." })
  visit()
  fireEvent.click(await screen.findByRole("button", { name: accept }))
  expect((await screen.findByRole("alert")).textContent).toBe(message)
  expect(redeemPendingJazzInvitation).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole("button", { name: retry }))
  expect(redeemPendingJazzInvitation).toHaveBeenCalledTimes(2)
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(savePendingJazzInvitation).toHaveBeenCalledTimes(2)
  expect(savePendingJazzInvitation).toHaveBeenLastCalledWith(boardId, "x".repeat(43))
})

test.each([
  ["en", "Accept invitation", "Invitation service unavailable."],
  ["ru", "Принять приглашение", "Сервис приглашений недоступен."],
] as const)("%s: empty retry message uses the localized fallback", async (lang, accept, fallback) => {
  applyAccountLocale(lang, 1, localeSessionEpoch())
  vi.mocked(currentJazzIdentity).mockResolvedValue({ accountId: "test-account" } as NonNullable<Awaited<ReturnType<typeof currentJazzIdentity>>>)
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ role: "viewer" }))))
  vi.mocked(redeemPendingJazzInvitation).mockResolvedValue({ status: "retryable", message: "" })
  visit()
  fireEvent.click(await screen.findByRole("button", { name: accept }))
  expect((await screen.findByRole("alert")).textContent).toBe(fallback)
})

test.each(["en", "ru"] as const)("%s: unknown retry details stay unchanged", async lang => {
  applyAccountLocale(lang, 1, localeSessionEpoch())
  vi.mocked(currentJazzIdentity).mockResolvedValue({ accountId: "test-account" } as NonNullable<Awaited<ReturnType<typeof currentJazzIdentity>>>)
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ role: "viewer" }))))
  vi.mocked(redeemPendingJazzInvitation).mockResolvedValue({ status: "retryable", message: "Unrecognized service detail" })
  visit()
  fireEvent.click(await screen.findByRole("button", { name: lang === "ru" ? "Принять приглашение" : "Accept invitation" }))
  expect((await screen.findByRole("alert")).textContent).toBe("Unrecognized service detail")
})

test.each([
  ["en", "Accept invitation", "Retry invitation"],
  ["ru", "Принять приглашение", "Повторить попытку"],
] as const)("%s: unexpected thrown error stays raw and can be retried", async (lang, accept, retry) => {
  applyAccountLocale(lang, 1, localeSessionEpoch())
  vi.mocked(currentJazzIdentity).mockResolvedValue({ accountId: "test-account" } as NonNullable<Awaited<ReturnType<typeof currentJazzIdentity>>>)
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ role: "viewer" })))
  vi.stubGlobal("fetch", fetcher)
  vi.mocked(redeemPendingJazzInvitation).mockRejectedValue(new Error("Unexpected service failure"))
  visit()
  fireEvent.click(await screen.findByRole("button", { name: accept }))
  expect((await screen.findByRole("alert")).textContent).toBe("Unexpected service failure")
  expect(redeemPendingJazzInvitation).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole("button", { name: retry }))
  expect(redeemPendingJazzInvitation).toHaveBeenCalledTimes(2)
  expect(fetcher).toHaveBeenCalledTimes(1)
})

const invalidMessages = {
  incomplete: ["This invitation URL is incomplete. Ask the owner to create a new link.", "Ссылка приглашения неполная. Попросите владельца создать новую ссылку."],
  preview: ["This invitation has expired or been revoked. Ask the owner for a fresh link.", "Срок действия приглашения истёк или оно отозвано. Попросите владельца создать новую ссылку."],
  join: ["Invitation expired or revoked. Ask the owner for a fresh link.", "Срок действия приглашения истёк или оно отозвано. Попросите владельца создать новую ссылку."],
} as const

test.each(["en", "ru"] as const)("incomplete invitation is localized in %s without a request", async locale => {
  if (locale === "ru") applyAccountLocale("ru-RU", 1, localeSessionEpoch())
  const fetcher = vi.fn()
  vi.stubGlobal("fetch", fetcher)
  history.replaceState(null, "", "/jazz-invite/" + boardId + "#invite=short")
  render(<JazzInviteLandingPage />)
  expect(await screen.findByText(invalidMessages.incomplete[locale === "ru" ? 1 : 0])).toBeTruthy()
  expect(screen.queryByRole("button", { name: locale === "ru" ? "Повторить попытку" : "Retry invitation" })).toBeNull()
  expect(screen.getByRole("button", { name: locale === "ru" ? "На главную" : "Back home" })).toBeTruthy()
  expect(screen.getByRole("heading", { name: locale === "ru" ? "Это приглашение недействительно" : "This invitation isn't usable" })).toBeTruthy()
  expect(currentJazzIdentity).not.toHaveBeenCalled()
  expect(fetcher).not.toHaveBeenCalled()
  expect(redeemPendingJazzInvitation).not.toHaveBeenCalled()
})

test.each(["en", "ru"] as const)("preview 404 is localized in %s", async locale => {
  if (locale === "ru") applyAccountLocale("ru-RU", 1, localeSessionEpoch())
  vi.mocked(currentJazzIdentity).mockResolvedValue({ accountId: "test-account" } as NonNullable<Awaited<ReturnType<typeof currentJazzIdentity>>>)
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 404 }))
  vi.stubGlobal("fetch", fetcher)
  visit()
  expect(await screen.findByText(invalidMessages.preview[locale === "ru" ? 1 : 0])).toBeTruthy()
  expect(screen.queryByRole("button", { name: locale === "ru" ? "Повторить попытку" : "Retry invitation" })).toBeNull()
  expect(screen.getByRole("button", { name: locale === "ru" ? "На главную" : "Back home" })).toBeTruthy()
  expect(screen.getByRole("heading", { name: locale === "ru" ? "Это приглашение недействительно" : "This invitation isn't usable" })).toBeTruthy()
  expect(fetcher).toHaveBeenCalledExactlyOnceWith("/patchboard-private/api/invites/preview", expect.any(Object))
  expect(clearPendingJazzInvitation).toHaveBeenCalledExactlyOnceWith({ boardId, token: "x".repeat(43) })
  expect(redeemPendingJazzInvitation).not.toHaveBeenCalled()
})

test.each(["en", "ru"] as const)("redemption 404 is localized in %s after acceptance", async locale => {
  if (locale === "ru") applyAccountLocale("ru-RU", 1, localeSessionEpoch())
  vi.mocked(currentJazzIdentity).mockResolvedValue({ accountId: "test-account" } as NonNullable<Awaited<ReturnType<typeof currentJazzIdentity>>>)
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ role: "viewer" }))))
  const clearIfCurrent = vi.fn()
  vi.mocked(redeemPendingJazzInvitation).mockImplementation(() =>
    redeemJazzInvite({ boardId, token: "x".repeat(43) }, async () => ({ ok: false, status: 404 }), clearIfCurrent))
  visit()
  const accept = await screen.findByRole("button", { name: locale === "ru" ? "Принять приглашение" : "Accept invitation" })
  expect(redeemPendingJazzInvitation).not.toHaveBeenCalled()
  fireEvent.click(accept)
  expect(await screen.findByText(invalidMessages.join[locale === "ru" ? 1 : 0])).toBeTruthy()
  expect(screen.queryByRole("button", { name: locale === "ru" ? "Повторить попытку" : "Retry invitation" })).toBeNull()
  expect(screen.getByRole("button", { name: locale === "ru" ? "На главную" : "Back home" })).toBeTruthy()
  expect(screen.getByRole("heading", { name: locale === "ru" ? "Это приглашение недействительно" : "This invitation isn't usable" })).toBeTruthy()
  expect(redeemPendingJazzInvitation).toHaveBeenCalledTimes(1)
  expect(clearIfCurrent).toHaveBeenCalledExactlyOnceWith({ boardId, token: "x".repeat(43) })
})
