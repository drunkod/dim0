import { act, cleanup, render, screen, within } from "@testing-library/react"
import { createCanvasStore } from "@canvas-harness/core"
import { CanvasProvider } from "@canvas-harness/react"
import { afterEach, expect, it, vi } from "vitest"
import { useBoardAppStore } from "../harness/store/board-app-store"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { bindConfirmedBoardProjection, readConfirmedBoardProjection } from "../view-data/confirmed-board"
import { CommunityPageSurface } from "./community-page-surface"
import type { BoundPersonalPageRead, VerifiedPersonalPageBinding } from "./jazz-personal-page-bound-snapshot"
import { createVerifiedPersonalPagePollingSource } from "./jazz-personal-page-polling-source"

vi.mock("./schedule-supplement-flag", () => ({ scheduleSupplementEnabled: true }))

const boardId = "11111111-1111-4111-8111-111111111111"
const id = (value: number) => value.toString(16).padStart(32, "0")
const frameId = id(1), configId = id(2), rideId = id(3), appletId = id(4)
const optional = "Photo arrival notes"
const place = "Сбор у южных ворот."
const originalTime = "2026-12-28T15:00:00.000Z"
const laterTime = "2026-12-28T17:00:00.000Z"

function rows(version: number, time: string): JazzCanvasRecord[] {
  const note = (nodeId: string, style: string, title: string, text: string, revision = 1, supplement?: string): JazzCanvasRecord => ({
    id: nodeId, boardId, kind: "node", version: revision, updatedBy: "organizer",
    payload: {
      id: nodeId, graphUid: boardId, parentId: null, type: "note",
      style: { type: style }, label: { markdown: title }, content: { markdown: text },
      properties: { nodePosition: { position: { x: 0, y: 0 } }, nodeSize: { size: { width: 10, height: 10 } } },
      ...(supplement === undefined ? {} : { communityScheduleV1: { optionalDescription: supplement } }),
    },
  })
  return [
    note(frameId, "slide", "Frame", ""),
    note(configId, "text", "DIM0 Community Page", JSON.stringify({ template: "schedule", frameId, timeZone: "UTC" })),
    note(rideId, "text", "Canal ride", "Начало: " + time.replace(".000", "") + "\n" + place, version, optional),
    note(appletId, "applet", "", "<Widget data={{ communityPage: true }}><div /></Widget>"),
  ]
}

function board(accountId: string) {
  const store = createCanvasStore({})
  const writer = bindConfirmedBoardProjection(store, { boardId, rootId: null }, () => true)
  const publish = (version = 1, time = originalTime) => writer.publish({
    board_id: boardId, role: "viewer", visibility: "private", entities: rows(version, time),
  }, accountId)
  publish()
  return { store, publish }
}

function viewer(accountId: string, epoch: string, lifetime = "lifetime-1") {
  const binding: VerifiedPersonalPageBinding = {
    accountId, boardId, canonicalPageId: "canonical-page", lifetimeId: lifetime,
    membershipEpoch: epoch, authorityRevision: {},
  }
  const polls = new Set<() => void>()
  const reads: { signal: AbortSignal; complete: (result: BoundPersonalPageRead | null) => void }[] = []
  const source = createVerifiedPersonalPagePollingSource({
    binding,
    rootId: null,
    schedule(run, delay) {
      expect(delay).toBe(2000)
      polls.add(run)
      return () => { polls.delete(run) }
    },
    read: signal => new Promise<BoundPersonalPageRead | null>(complete => {
      reads.push({ signal, complete })
    }),
  })
  const settle = async (version: number, hide: boolean, read = reads.at(-1)) => {
    expect(read).toBeDefined()
    await act(async () => read!.complete({ binding, value: {
      membershipEpoch: binding.membershipEpoch, version,
      rules: { hideOptionalDescription: hide, meetingPlace: hide ? "first" : "normal" },
    } }))
  }
  const poll = async () => {
    expect(polls.size).toBe(1)
    const [run] = polls
    polls.delete(run)
    await act(async () => run())
  }
  return { source, reads, polls, settle, poll }
}

function fixture() {
  useBoardAppStore.setState({
    boardId, rootId: null, boardVisibility: "private", boardRole: "viewer", canEdit: false, viewMode: "page",
  })
  const aBoard = board("viewer-a"), bBoard = board("viewer-b")
  const a = viewer("viewer-a", "epoch-a"), b = viewer("viewer-b", "epoch-b")
  const show = (currentA: ReturnType<typeof viewer> | null = a) => <>
    <CanvasProvider store={aBoard.store}>
      {currentA && <div data-testid="page-a"><CommunityPageSurface density="full" native verifiedPersonalPage={currentA.source} /></div>}
      <div data-testid="applet"><CommunityPageSurface density="preview" appletId={appletId} verifiedPersonalPage={a.source} /></div>
      <div data-testid="shared"><CommunityPageSurface density="full" verifiedPersonalPage={a.source} /></div>
    </CanvasProvider>
    <CanvasProvider store={bBoard.store}>
      <div data-testid="page-b"><CommunityPageSurface density="full" native verifiedPersonalPage={b.source} /></div>
    </CanvasProvider>
  </>
  return { a, b, aBoard, bBoard, show }
}

const surface = (name: string) => within(screen.getByTestId(name))
function expectRead(name: string, hasOptional: boolean, time = originalTime, version = 1) {
  const view = surface(name)
  expect(view.getByText(place)).toBeTruthy()
  expect(Boolean(view.queryByText(optional))).toBe(hasOptional)
  const ride = view.getByRole("listitem")
  expect(ride.getAttribute("data-entity-id")).toBe(rideId)
  expect(ride.getAttribute("data-entity-version")).toBe(String(version))
  expect(view.getByLabelText("Schedule time").querySelector("time")?.dateTime).toBe(time)
  expect(view.queryByRole("button", { name: "Configure page" })).toBeNull()
}

afterEach(() => {
  cleanup()
  useBoardAppStore.setState(useBoardAppStore.getInitialState())
})

it("applies the real typed Schedule supplement to Viewer A only and reads back A's reset", async () => {
  const { a, b, aBoard, bBoard, show } = fixture()
  render(show())
  await act(async () => {})
  expect(a.reads).toHaveLength(1)
  expect(b.reads).toHaveLength(1)
  const beforeA = structuredClone(readConfirmedBoardProjection(aBoard.store))
  const beforeB = structuredClone(readConfirmedBoardProjection(bBoard.store))
  for (const name of ["page-a", "page-b", "applet", "shared"]) expectRead(name, true)

  await a.settle(1, true)
  await b.settle(1, false)
  expectRead("page-a", false)
  for (const name of ["page-b", "applet", "shared"]) expectRead(name, true)
  expect(readConfirmedBoardProjection(aBoard.store)).toEqual(beforeA)
  expect(readConfirmedBoardProjection(bBoard.store)).toEqual(beforeB)

  act(() => { aBoard.publish(2, laterTime); bBoard.publish(2, laterTime) })
  expectRead("page-a", false, laterTime, 2)
  for (const name of ["page-b", "applet", "shared"]) expectRead(name, true, laterTime, 2)
  const afterEditA = structuredClone(readConfirmedBoardProjection(aBoard.store))
  const afterEditB = structuredClone(readConfirmedBoardProjection(bBoard.store))

  await a.poll()
  // The fake verified read supplies the outcome of an external reset; no in-Page write.
  await a.settle(2, false)
  for (const name of ["page-a", "page-b", "applet", "shared"]) expectRead(name, true, laterTime, 2)
  expect(readConfirmedBoardProjection(aBoard.store)).toEqual(afterEditA)
  expect(readConfirmedBoardProjection(bBoard.store)).toEqual(afterEditB)
  expect(b.reads).toHaveLength(1)
})

it("aborts A's pending read on navigation and keeps a remounted A and independent B unaffected", async () => {
  const { a, b, show } = fixture()
  const screenView = render(show())
  await act(async () => {})
  await a.settle(1, true)
  await b.settle(1, false)
  await a.poll()
  const retired = a.reads.at(-1)!
  expect(retired.signal.aborted).toBe(false)
  screenView.rerender(show(null))
  expect(retired.signal.aborted).toBe(true)
  expect(screen.queryByTestId("page-a")).toBeNull()
  expectRead("page-b", true)
  expectRead("applet", true)

  const returned = viewer("viewer-a", "epoch-a-next", "lifetime-2")
  screenView.rerender(show(returned))
  await act(async () => {})
  expectRead("page-a", true)
  await a.settle(2, true, retired)
  expectRead("page-a", true)
  expectRead("page-b", true)
  await returned.settle(0, false)
  expectRead("page-a", true)
  expectRead("page-b", true)
  expectRead("applet", true)
  expectRead("shared", true)
  expect(b.reads).toHaveLength(1)
})
