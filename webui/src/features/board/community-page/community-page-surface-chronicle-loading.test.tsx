// QA UNRUN on this exact base: requires the separately reviewed native-full Chronicle loading source.
// This fixture uses only intercepted synthetic Chronicle responses; it never opens or changes a live Board.
import { act, cleanup, render, within } from "@testing-library/react"
import { createCanvasStore } from "@canvas-harness/core"
import { CanvasProvider } from "@canvas-harness/react"
import { afterEach, expect, it, vi } from "vitest"
import { useBoardAppStore } from "../harness/store/board-app-store"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { bindConfirmedBoardProjection } from "../view-data/confirmed-board"
import { CommunityPageSurface } from "./community-page-surface"

const boardId = "11111111-1111-4111-8111-111111111111"
const id = (n: number) => n.toString(16).padStart(32, "0")
const viewId = id(1), frameId = id(2), appletId = id(3)
const names = ["native", "applet-card", "applet-panel"] as const
const stopOwners: Array<() => void> = []

function fixture() {
  useBoardAppStore.setState({
    boardId, rootId: null, boardVisibility: "private", boardRole: "viewer", canEdit: false, viewMode: "page",
  })
  const store = createCanvasStore({})
  const owner = bindConfirmedBoardProjection(store, { boardId, rootId: null }, () => true)
  stopOwners.push(owner.close)
  const note = (noteId: string, type: string, title: string, text: string): JazzCanvasRecord => ({
    id: noteId, boardId, kind: "node", version: 1, updatedBy: "organizer",
    payload: {
      id: noteId, graphUid: boardId, parentId: null, type: "note",
      style: { type }, label: { markdown: title }, content: { markdown: text },
    },
  })
  owner.publish({ board_id: boardId, role: "viewer", visibility: "private", entities: [
    note(viewId, "text", "DIM0 Community Page", JSON.stringify({ template: "chronicle", frameId, timeZone: "UTC" })),
    note(frameId, "slide", "Frame", ""),
    note(appletId, "applet", "", "<Widget data={{ communityPage: true }}><div /></Widget>"),
  ] }, "viewer")
  const mounted = render(<CanvasProvider store={store}>
    <div data-testid="native"><CommunityPageSurface density="full" native /></div>
    <div data-testid="applet-card"><CommunityPageSurface density="preview" appletId={appletId} /></div>
    <div data-testid="applet-panel"><CommunityPageSurface density="full" appletId={appletId} /></div>
  </CanvasProvider>)
  const area = (surface: typeof names[number]) => mounted.getByTestId(surface)
  const status = (surface: typeof names[number], state: "loading" | "unavailable") => {
    const visible = within(area(surface)).getAllByRole("status")
    expect(visible).toHaveLength(1)
    expect(visible[0].getAttribute("data-community-page")).toBe(state)
  }
  return { area, status }
}

function pendingReply() {
  let resolve!: (value: Response) => void
  const promise = new Promise<Response>(finish => { resolve = finish })
  return { promise, resolve }
}

function installFetch(...replies: Array<ReturnType<typeof pendingReply>>) {
  const next = replies.slice()
  const transport = vi.fn((target: string) => {
    expect(target).toBe("/patchboard-private/api/canvas/community-chronicle?board_id=" + boardId)
    const reply = next.shift()
    if (!reply) throw new Error("Unexpected request in synthetic Chronicle render fixture")
    return reply.promise
  })
  vi.stubGlobal("fetch", transport)
  return transport
}

afterEach(() => {
  cleanup()
  stopOwners.splice(0).forEach(stop => stop())
  useBoardAppStore.setState(useBoardAppStore.getInitialState())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it("shows only native full Chronicle loading while pending and removes it on terminal response", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true)
  const pending = pendingReply()
  const transport = installFetch(pending)
  const { status } = fixture()
  expect(transport).toHaveBeenCalledTimes(1)
  status("native", "loading")
  status("applet-card", "unavailable")
  status("applet-panel", "unavailable")

  await act(async () => { pending.resolve(new Response(null, { status: 403 })) })
  expect(transport).toHaveBeenCalledTimes(1)
  for (const surface of names) status(surface, "unavailable")
})

it("stays neutral offline, ignores the superseded Chronicle read and renders a confirmed empty model", async () => {
  let online = true
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online)
  const previous = pendingReply(), current = pendingReply()
  const transport = installFetch(previous, current)
  const { area, status } = fixture()
  expect(transport).toHaveBeenCalledTimes(1)
  status("native", "loading")

  await act(async () => {
    online = false
    window.dispatchEvent(new Event("offline"))
  })
  expect(transport).toHaveBeenCalledTimes(1)
  for (const surface of names) status(surface, "unavailable")

  await act(async () => {
    online = true
    window.dispatchEvent(new Event("online"))
  })
  expect(transport).toHaveBeenCalledTimes(2)
  status("native", "loading")
  status("applet-card", "unavailable")
  status("applet-panel", "unavailable")

  await act(async () => {
    previous.resolve(Response.json({ viewId, revision: 1, timeZone: "UTC", rows: [
      { id: id(4), version: 1, fields: [
        { name: "title", value: "Superseded Chronicle card" },
        { name: "text", value: "Фаза: planned\nНачало: 2026-12-28T15:00:00Z" },
      ] },
    ] }))
  })
  expect(transport).toHaveBeenCalledTimes(2)
  for (const surface of names) expect(within(area(surface)).queryByText("Superseded Chronicle card")).toBeNull()
  status("native", "loading")

  await act(async () => { current.resolve(Response.json({ viewId, revision: 1, timeZone: "UTC", rows: [] })) })
  expect(transport).toHaveBeenCalledTimes(2)
  for (const surface of names) {
    expect(area(surface).querySelector('[data-community-template="chronicle"]')).not.toBeNull()
    expect(within(area(surface)).getByRole("status").textContent).toBe("No records yet.")
    expect(area(surface).querySelector('[data-community-page="loading"],[data-community-page="unavailable"]')).toBeNull()
  }
})
