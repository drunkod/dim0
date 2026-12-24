// QA UNRUN on this exact base: requires the separately reviewed native-full Chronicle loading source.
// This fixture uses only intercepted synthetic Chronicle responses; it never opens or changes a live Board.
import { act, cleanup, fireEvent, render, within } from "@testing-library/react"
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
  const positioned = (entry: JazzCanvasRecord): JazzCanvasRecord => ({
    ...entry,
    payload: { ...entry.payload, properties: {
      nodePosition: { position: { x: 0, y: 0 } },
      nodeSize: { size: { width: 100, height: 100 } },
    } },
  })
  const frame = positioned(note(frameId, "slide", "Frame", ""))
  const applet = note(appletId, "applet", "", "<Widget data={{ communityPage: true }}><div /></Widget>")
  const publish = (template: "chronicle" | "schedule", revision: number, records: JazzCanvasRecord[] = []) => {
    owner.publish({ board_id: boardId, role: "viewer", visibility: "private", entities: [
      { ...note(viewId, "text", "DIM0 Community Page", JSON.stringify({ template, frameId, timeZone: "UTC" })), version: revision },
      frame, applet, ...records,
    ] }, "viewer")
  }
  publish("chronicle", 1)
  const publishSchedule = () => {
    const event = note(id(4), "text", "Current Schedule card", "Начало: 2026-12-28T17:00:00Z\nMeet at the south gate.")
    publish("schedule", 2, [positioned({ ...event, version: 2 })])
  }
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
  return { area, status, publishSchedule }
}

function pendingReply() {
  let resolve!: (value: Response) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<Response>((finish, fail) => { resolve = finish; reject = fail })
  return { promise, resolve, reject }
}

function installFetch(...replies: Array<ReturnType<typeof pendingReply>>) {
  const next = replies.slice()
  const transport = vi.fn((target: string, init: RequestInit) => {
    expect(target).toBe("/patchboard-private/api/canvas/community-chronicle?board_id=" + boardId)
    expect(init).toMatchObject({ credentials: "same-origin", cache: "no-store",
      headers: { "X-Expected-Account-Id": "viewer" } })
    expect(init.method ?? "GET").toBe("GET")
    expect(init.body).toBeUndefined()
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

it.each([401, 403, 404])("shows native full Chronicle loading while pending and no retry after HTTP %s", async (httpStatus) => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true)
  const pending = pendingReply()
  const transport = installFetch(pending)
  const { area, status } = fixture()
  expect(transport).toHaveBeenCalledTimes(1)
  status("native", "loading")
  status("applet-card", "unavailable")
  status("applet-panel", "unavailable")
  const hint = "Try opening this page again later."
  expect(within(area("native")).queryByText(hint)).toBeNull()

  await act(async () => { pending.resolve(new Response(null, { status: httpStatus })) })
  expect(transport).toHaveBeenCalledTimes(1)
  for (const surface of names) {
    status(surface, "unavailable")
    const ui = within(area(surface))
    expect(ui.getByText("This page is not available yet.")).toBeTruthy()
    expect(ui.queryByRole("button")).toBeNull()
    expect(ui.queryByRole("link")).toBeNull()
    if (surface === "native") expect(ui.getByText(hint)).toBeTruthy()
    else expect(ui.queryByText(hint)).toBeNull()
  }
})

it.each(["503", "network"])("recovers a transient %s through one explicit native action shared with both Applet surfaces", async (failure) => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true)
  const pending = pendingReply(), next = pendingReply()
  const transport = installFetch(pending, next)
  const { area, status } = fixture()
  status("native", "loading")
  await act(async () => {
    if (failure === "503") pending.resolve(new Response(null, { status: 503 }))
    else pending.reject(new TypeError("fetch failed"))
  })
  for (const surface of names) {
    status(surface, "unavailable")
    const ui = within(area(surface))
    expect(ui.getByText("This page is not available yet.")).toBeTruthy()
    if (surface !== "native") expect(ui.queryByRole("button")).toBeNull()
  }
  expect(transport).toHaveBeenCalledTimes(1)
  const retry = within(area("native")).getByRole("button", { name: "Retry" })
  act(() => { fireEvent.click(retry); fireEvent.click(retry) })
  expect(transport).toHaveBeenCalledTimes(2)
  status("native", "loading")
  await act(async () => {
    next.resolve(Response.json({ viewId, revision: 1, timeZone: "UTC", rows: [
      { id: id(6), version: 3, fields: [
        { name: "title", value: "Recovered Chronicle card" },
        { name: "text", value: "Фаза: planned\nНачало: 2026-12-28T15:00:00Z" },
      ] },
    ] }))
  })
  for (const surface of names) {
    const row = within(area(surface)).getByRole("listitem")
    expect(row.getAttribute("data-entity-id")).toBe(id(6))
    expect(row.getAttribute("data-entity-version")).toBe("3")
    expect(within(row).getByText("Recovered Chronicle card")).toBeTruthy()
    expect(within(area(surface)).queryByRole("button", { name: "Retry" })).toBeNull()
  }
  expect(transport).toHaveBeenCalledTimes(2)
})

it("rejects a stale native action after leaving Page even while Applet holds the same resource", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true)
  const pending = pendingReply()
  const transport = installFetch(pending)
  const { area, status } = fixture()
  await act(async () => { pending.resolve(new Response(null, { status: 503 })) })
  const retry = within(area("native")).getByRole("button", { name: "Retry" })
  act(() => {
    useBoardAppStore.setState({ viewMode: "board" })
    fireEvent.click(retry)
  })
  expect(transport).toHaveBeenCalledOnce()
  status("applet-card", "unavailable")
  status("applet-panel", "unavailable")
})

it("does not deliver an explicitly retried read after the projection switches to the current Schedule", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true)
  const pending = pendingReply(), retryResponse = pendingReply()
  const transport = installFetch(pending, retryResponse)
  const { area, publishSchedule } = fixture()
  await act(async () => { pending.resolve(new Response(null, { status: 503 })) })
  fireEvent.click(within(area("native")).getByRole("button", { name: "Retry" }))
  expect(transport).toHaveBeenCalledTimes(2)
  const signal = transport.mock.calls[1][1].signal
  await act(async () => { publishSchedule() })
  expect(signal?.aborted).toBe(true)
  await act(async () => {
    retryResponse.resolve(Response.json({ viewId, revision: 1, timeZone: "UTC", rows: [
      { id: id(6), version: 3, fields: [
        { name: "title", value: "Old retried result" },
        { name: "text", value: "Фаза: planned\nНачало: 2026-12-28T15:00:00Z" },
      ] },
    ] }))
  })
  for (const surface of names) {
    expect(within(area(surface)).queryByText("Old retried result")).toBeNull()
    const row = within(area(surface)).getByRole("listitem")
    expect(row.getAttribute("data-entity-id")).toBe(id(4))
    expect(row.getAttribute("data-entity-version")).toBe("2")
  }
  expect(transport).toHaveBeenCalledTimes(2)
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

// QA UNRUN: confirmed same-board template replacement during a pending Chronicle request.
it("shows the current Schedule on Page and Applet even if the previous Chronicle reply arrives later", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true)
  const previous = pendingReply()
  const transport = installFetch(previous)
  const { area, status, publishSchedule } = fixture()
  status("native", "loading")
  expect(transport).toHaveBeenCalledTimes(1)

  act(() => publishSchedule())
  const scheduleRow = (surface: typeof names[number]) => {
    const host = area(surface)
    expect(host.querySelector('[data-community-template="schedule"]')).not.toBeNull()
    expect(host.querySelector('[data-community-page="loading"],[data-community-page="unavailable"]')).toBeNull()
    expect(within(host).queryByText("Obsolete Chronicle card")).toBeNull()
    const row = within(host).getByRole("listitem")
    expect(row.getAttribute("data-entity-id")).toBe(id(4))
    expect(row.getAttribute("data-entity-version")).toBe("2")
    expect(within(row).getByText("Meet at the south gate.")).toBeTruthy()
    expect(row.querySelector("time")?.getAttribute("datetime")).toBe("2026-12-28T17:00:00.000Z")
    return row
  }
  const currentRows = names.map(scheduleRow)
  expect(transport).toHaveBeenCalledTimes(1)

  await act(async () => {
    previous.resolve(Response.json({ viewId, revision: 1, timeZone: "UTC", rows: [
      { id: id(5), version: 1, fields: [
        { name: "title", value: "Obsolete Chronicle card" },
        { name: "text", value: "Фаза: planned\nНачало: 2026-12-28T15:00:00Z" },
      ] },
    ] }))
  })
  for (const [index, surface] of names.entries()) expect(scheduleRow(surface)).toBe(currentRows[index])
  expect(transport).toHaveBeenCalledTimes(1)
})
