import { act, cleanup, render, screen, within } from "@testing-library/react"
import { createCanvasStore } from "@canvas-harness/core"
import { CanvasProvider } from "@canvas-harness/react"
import { renderToString } from "react-dom/server"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { useBoardAppStore } from "../harness/store/board-app-store"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { bindConfirmedBoardProjection } from "../view-data/confirmed-board"
import { CommunityPageSurface, type VerifiedPersonalPageSource } from "./community-page-surface"
import type { BoundPersonalPageRead, VerifiedPersonalPageBinding } from "./jazz-personal-page-bound-snapshot"
import { createVerifiedPersonalPagePollingSource } from "./jazz-personal-page-polling-source"

vi.mock("./schedule-supplement-flag", () => ({ scheduleSupplementEnabled: true }))

const boardId = "11111111-1111-4111-8111-111111111111"
const accountId = "viewer-a"
const id = (n: number) => n.toString(16).padStart(32, "0")
const frame = id(1), config = id(2), ride = id(3), applet = id(4)
const optional = "Optional photo notes"
let visibility: DocumentVisibilityState

function fixture() {
  const store = createCanvasStore({})
  useBoardAppStore.setState({
    boardId, rootId: null, boardVisibility: "private", boardRole: "viewer", canEdit: false, viewMode: "page",
  })
  const note = (nodeId: string, style: string, title: string, text: string, supplement?: string): JazzCanvasRecord => ({
    id: nodeId, boardId, kind: "node", version: 1, updatedBy: "organizer",
    payload: {
      id: nodeId, graphUid: boardId, parentId: null, type: "note",
      style: { type: style }, label: { markdown: title }, content: { markdown: text },
      properties: { nodePosition: { position: { x: 0, y: 0 } }, nodeSize: { size: { width: 10, height: 10 } } },
      ...(supplement ? { communityScheduleV1: { optionalDescription: supplement } } : {}),
    },
  })
  const writer = bindConfirmedBoardProjection(store, { boardId, rootId: null }, () => true)
  writer.publish({ board_id: boardId, role: "viewer", visibility: "private", entities: [
    note(frame, "slide", "Frame", ""),
    note(config, "text", "DIM0 Community Page", JSON.stringify({ template: "schedule", frameId: frame, timeZone: "UTC" })),
    note(ride, "text", "Canal ride", "Начало: 2026-12-28T15:00Z\nMeet at the south gate", optional),
    note(applet, "applet", "", "<Widget data={{ communityPage: true }}><div /></Widget>"),
  ] }, accountId)
  return (source: VerifiedPersonalPageSource, showPage = true) => <CanvasProvider store={store}>
    {showPage && <div data-testid="page"><CommunityPageSurface density="full" native verifiedPersonalPage={source} /></div>}
    <div data-testid="applet"><CommunityPageSurface density="preview" appletId={applet} verifiedPersonalPage={source} /></div>
    <div data-testid="board"><CommunityPageSurface density="full" verifiedPersonalPage={source} /></div>
  </CanvasProvider>
}

function viewer(membershipEpoch = "epoch-a") {
  const binding: VerifiedPersonalPageBinding = {
    accountId, boardId, canonicalPageId: "page", lifetimeId: "life", membershipEpoch, authorityRevision: {},
  }
  const polls = new Set<() => void>()
  const reads: { signal: AbortSignal; complete: (result: BoundPersonalPageRead | null) => void }[] = []
  const binds: object[] = []
  const port = createVerifiedPersonalPagePollingSource({ binding, rootId: null,
    schedule(run, delay) {
      expect(delay).toBe(2000)
      polls.add(run)
      return () => { polls.delete(run) }
    },
    read: signal => new Promise<BoundPersonalPageRead | null>(complete => { reads.push({ signal, complete }) }),
  })
  const source: VerifiedPersonalPageSource = {
    authorityRevision: port.authorityRevision,
    subscribe(scope, bind, emit) {
      binds.push(bind)
      return port.subscribe(scope, bind, emit)
    },
  }
  const settle = async (version: number, hide: boolean, read = reads.at(-1)) => {
    expect(read).toBeDefined()
    await act(async () => read!.complete({ binding, value: {
      membershipEpoch, version, rules: { hideOptionalDescription: hide, meetingPlace: "normal" },
    } }))
  }
  const poll = async () => {
    expect(polls.size).toBe(1)
    const [run] = polls
    polls.delete(run)
    await act(async () => run())
  }
  return { binding, source, reads, polls, binds, settle, poll }
}

function setVisibility(value: DocumentVisibilityState) {
  visibility = value
  document.dispatchEvent(new Event("visibilitychange"))
}
const flush = () => act(async () => { await Promise.resolve() })
const description = (surface = "page") => within(screen.getByTestId(surface)).queryByText(optional)

beforeEach(() => {
  visibility = "visible"
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility)
})
afterEach(() => {
  cleanup()
  useBoardAppStore.setState(useBoardAppStore.getInitialState())
  vi.restoreAllMocks()
})

it("initially hidden Page performs no personal work until it becomes visible", async () => {
  visibility = "hidden"
  const a = viewer()
  render(fixture()(a.source))
  await flush()
  expect(a.binds).toHaveLength(0)
  expect(a.reads).toHaveLength(0)
  expect(a.polls.size).toBe(0)
  expect(description()).not.toBeNull()

  await act(async () => setVisibility("visible"))
  expect(a.binds).toHaveLength(1)
  expect(a.reads).toHaveLength(1)
  await a.settle(1, true)
  expect(description()).toBeNull()
  expect(description("applet")).not.toBeNull()
  expect(description("board")).not.toBeNull()
})

it("hide cancels a settled timer, neutralizes the Page and uses a fresh visible activation without lowering the floor", async () => {
  const a = viewer()
  render(fixture()(a.source))
  await flush()
  await a.settle(5, true)
  expect(description()).toBeNull()
  const oldActivation = a.binds[0]
  const oldSignal = a.reads[0].signal
  const oldTimer = [...a.polls][0]
  expect(a.polls.size).toBe(1)

  act(() => {
    setVisibility("hidden")
    expect(oldSignal.aborted).toBe(true)
    expect(a.polls.size).toBe(0)
  })
  expect(description()).not.toBeNull()
  act(() => oldTimer())
  expect(a.reads).toHaveLength(1)

  await act(async () => setVisibility("visible"))
  expect(a.reads).toHaveLength(2)
  expect(a.binds[1]).not.toBe(oldActivation)
  expect(a.reads[1].signal).not.toBe(oldSignal)
  expect(a.source.authorityRevision).toBe(a.binding.authorityRevision)
  expect(description()).not.toBeNull()
  await a.settle(4, true)
  expect(description()).not.toBeNull()
  await a.poll()
  await a.settle(6, true)
  expect(description()).toBeNull()
})

it("hide aborts a pending GET immediately and a late old activation cannot affect the new floor", async () => {
  const a = viewer()
  render(fixture()(a.source))
  await flush()
  expect(a.reads).toHaveLength(1)
  const pending = a.reads[0]
  act(() => {
    setVisibility("hidden")
    expect(pending.signal.aborted).toBe(true)
  })
  expect(a.polls.size).toBe(0)
  await act(async () => setVisibility("visible"))
  expect(a.reads).toHaveLength(2)
  await a.settle(2, false)
  await a.settle(99, true, pending)
  expect(description()).not.toBeNull()
  await a.poll()
  await a.settle(3, true)
  expect(description()).toBeNull()
})

it("authority changed while hidden only resumes the new verified source", async () => {
  const first = viewer("old-epoch"), current = viewer("new-epoch")
  const show = fixture()
  const view = render(show(first.source))
  await flush()
  const pending = first.reads[0]
  act(() => setVisibility("hidden"))
  view.rerender(show(current.source))
  await flush()
  expect(first.reads).toHaveLength(1)
  expect(current.reads).toHaveLength(0)
  expect(pending.signal.aborted).toBe(true)

  await act(async () => setVisibility("visible"))
  expect(first.binds).toHaveLength(1)
  expect(current.binds).toHaveLength(1)
  expect(current.reads).toHaveLength(1)
  await first.settle(99, true, pending)
  expect(description()).not.toBeNull()
  await current.settle(0, true)
  expect(description()).toBeNull()
})

it("visibility does not reopen a terminal source with unchanged authority", async () => {
  let terminate = () => {}
  const subscribe: VerifiedPersonalPageSource["subscribe"] = vi.fn((_scope, _bind, emit) => {
    terminate = () => emit(null)
    return () => {}
  })
  const source = { authorityRevision: {}, subscribe }
  render(fixture()(source))
  expect(subscribe).toHaveBeenCalledTimes(1)
  act(() => terminate())
  act(() => setVisibility("hidden"))
  await act(async () => setVisibility("visible"))
  expect(subscribe).toHaveBeenCalledTimes(1)
  expect(description()).not.toBeNull()
})

it("Board and Applet never register personal visibility listeners or begin reads", async () => {
  const a = viewer()
  const add = vi.spyOn(document, "addEventListener")
  render(fixture()(a.source, false))
  await flush()
  expect(add.mock.calls.some(([name]) => name === "visibilitychange")).toBe(false)
  expect(a.binds).toHaveLength(0)
  expect(a.reads).toHaveLength(0)
  expect(description("applet")).not.toBeNull()
  expect(description("board")).not.toBeNull()
})

it("an eligible mounted Page alone owns and releases its visibility listener", async () => {
  const a = viewer()
  const add = vi.spyOn(document, "addEventListener")
  const remove = vi.spyOn(document, "removeEventListener")
  const { unmount } = render(fixture()(a.source))
  await flush()
  const attached = add.mock.calls.filter(([name]) => name === "visibilitychange")
  expect(attached).toHaveLength(1)
  unmount()
  expect(remove.mock.calls.some(([name, callback]) =>
    name === "visibilitychange" && callback === attached[0][1])).toBe(true)
  expect(a.reads[0].signal.aborted).toBe(true)
})

it("SSR is neutral and does not touch browser visibility or subscribe", () => {
  const a = viewer()
  const add = vi.spyOn(document, "addEventListener")
  vi.mocked(Object.getOwnPropertyDescriptor(document, "visibilityState")!.get!)
    .mockImplementation(() => { throw new Error("SSR read browser visibility") })
  const markup = renderToString(fixture()(a.source))
  expect(markup).not.toBe("")
  expect(a.binds).toHaveLength(0)
  expect(a.reads).toHaveLength(0)
  expect(add.mock.calls.some(([name]) => name === "visibilitychange")).toBe(false)
})
