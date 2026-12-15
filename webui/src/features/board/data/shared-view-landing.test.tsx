import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { offlineIdentityKey, readOfflineIdentity } from "../jazz/jazz-offline-identity"
import { sharedViewUrl } from "./saved-view-api"
import { SharedViewLanding } from "./shared-view-landing"


const ceremony = vi.hoisted(() => ({ signIn: vi.fn(), create: vi.fn() }))
vi.mock("better-auth/client", () => ({
  createAuthClient: () => ({ passkey: { addPasskey: ceremony.create }, signIn: { passkey: ceremony.signIn } }),
}))
vi.mock("@better-auth/passkey/client", () => ({ passkeyClient: () => ({}) }))
vi.mock("@tanstack/react-router", () => ({ useRouterState: () => location.href }))
vi.mock("./saved-view-api", async original => ({
  ...await original<typeof import("./saved-view-api")>(), nativeSavedViewsEnabled: true,
}))


const view = {
  boardId: "00000000-0000-4000-8000-000000000001",
  datasetId: "00000000-0000-4000-8000-000000000002",
  viewId: "00000000-0000-4000-8000-000000000003",
}
const shareToken = "x".repeat(43)
const url = sharedViewUrl({ ...view, shareToken })
const identity = { signedIn: true, id: "subject", name: "Reader", accountId: "account" }
const retry = { name: "Check session again" }
const login = { name: "Sign in with passkey" }
const network = vi.fn<typeof fetch>()
const api = "/patchboard-private/api/"
const me = "GET " + api + "me"
const requests = () => network.mock.calls.map(([path, init]) => (init?.method ?? "GET") + " " + path)


beforeEach(() => {
  history.replaceState(null, "", url)
  const verified = { data: { session: { userId: identity.id }, user: { id: identity.id } }, error: null }
  ceremony.signIn.mockReset().mockResolvedValue(verified)
  ceremony.create.mockReset().mockResolvedValue(verified)
  network.mockReset().mockResolvedValueOnce(Response.json({ signedIn: false }))
  vi.stubGlobal("fetch", network)
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  history.replaceState(null, "", "/")
  vi.unstubAllGlobals()
})


/** Finish one explicit passkey operation; fail only the following identity read. */
async function pending(create = false) {
  if (create) network.mockResolvedValueOnce(Response.json({ context: "fixture" }))
  network.mockResolvedValueOnce(new Response(null, { status: 503 }))
  const mounted = render(<SharedViewLanding />)
  fireEvent.click(await screen.findByRole("button", create ? { name: "Create account with passkey" } : login))
  const button = await screen.findByRole("button", retry)
  expect(screen.getAllByRole("button")).toHaveLength(1)
  expect(screen.getByText("Passkey verified. We could not check your session.")).toBeTruthy()
  expect(location.href).toBe(url)
  expect(document.body.textContent).not.toContain(shareToken)
  expect(JSON.stringify(network.mock.calls)).not.toContain(shareToken)
  expect(requests()).toEqual([me, ...(create ? ["POST " + api + "registration-intent"] : []), me])
  return { ...mounted, button }
}


test.each([false, true])("only retry /me before reading the exact saved view (create=%s)", async create => {
  const { button } = await pending(create)
  const before = requests()
  let release!: (response: Response) => void
  network.mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
  fireEvent.click(button)
  fireEvent.click(button)
  expect((button as HTMLButtonElement).disabled).toBe(true)
  expect(requests()).toEqual([...before, me])
  await act(async () => release(new Response(null, { status: 502 })))
  expect(requests()).toEqual([...before, me])
  expect(readOfflineIdentity()).toBeNull()

  network.mockResolvedValueOnce(Response.json(identity))
    .mockResolvedValueOnce(Response.json({ locale: "en", version: 1 }))
    .mockResolvedValueOnce(Response.json({
      ...view, viewVersion: 1, name: "Shared rows", columns: [], fields: [], rows: [], total: 0, nextCursor: null,
    }))
  fireEvent.click(screen.getByRole("button", retry))
  await screen.findByRole("table")
  expect(requests()).toEqual([...before, me, me, "GET " + api + "account/preferences", "POST " + api + "records/views/query"])
  expect(JSON.stringify(network.mock.calls.slice(0, -1))).not.toContain(shareToken)
  expect(JSON.parse(String(network.mock.calls.at(-1)?.[1]?.body))).toEqual({
    board_id: view.boardId, dataset_id: view.datasetId, view_id: view.viewId, page_size: 1, share_token: shareToken,
  })
  expect(location.href).toBe(url)
  expect(ceremony.create).toHaveBeenCalledTimes(create ? 1 : 0)
  expect(ceremony.signIn).toHaveBeenCalledTimes(create ? 0 : 1)
})


test.each([{ signedIn: false }, { ...identity, id: "other" }])("requires explicit sign-in on denial or subject swap: %j", async result => {
  const { button } = await pending()
  network.mockResolvedValueOnce(Response.json(result))
  fireEvent.click(button)
  await screen.findByRole("button", login)
  expect(screen.queryByRole("button", retry)).toBeNull()
  expect(requests()).toEqual([me, me, me])
  expect(readOfflineIdentity()).toBeNull()
  expect(ceremony.signIn).toHaveBeenCalledTimes(1)
})


test("another tab replacing the identity invalidates the pending check", async () => {
  await pending()
  act(() => { window.dispatchEvent(new StorageEvent("storage", { key: offlineIdentityKey })) })
  await screen.findByRole("button", login)
  expect(screen.queryByRole("button", retry)).toBeNull()
  expect(requests()).toEqual([me, me])
})


test.each(["unmount", "replace link"])("ignore late identity, including offline/locale writes, after %s", async change => {
  const { button, unmount, rerender } = await pending()
  let release!: (response: Response) => void
  network.mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
  fireEvent.click(button)
  await waitFor(() => expect(requests()).toEqual([me, me, me]))
  if (change === "unmount") unmount()
  else {
    history.replaceState(null, "", location.pathname)
    rerender(<SharedViewLanding />)
    await screen.findByText("Saved view link is invalid.")
  }
  await act(async () => release(Response.json(identity)))
  expect(requests()).toEqual([me, me, me])
  expect(readOfflineIdentity()).toBeNull()
  expect(screen.queryByRole("table")).toBeNull()
})


test("restoring a frozen page fences a late read and checks the session anew", async () => {
  const { button } = await pending()
  let release!: (response: Response) => void
  network.mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
  fireEvent.click(button)
  act(() => { window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })) })
  await act(async () => release(Response.json(identity)))
  expect(readOfflineIdentity()).toBeNull()
  expect(requests()).toEqual([me, me, me])
  network.mockResolvedValueOnce(Response.json({ signedIn: false }))
  act(() => { window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })) })
  await screen.findByRole("button", login)
  expect(requests()).toEqual([me, me, me, me])
  expect(ceremony.signIn).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole("table")).toBeNull()
})
