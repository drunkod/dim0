import { act, cleanup, render, screen, within } from "@testing-library/react"
import { createCanvasStore } from "@canvas-harness/core"
import { CanvasProvider } from "@canvas-harness/react"
import { afterEach, expect, it } from "vitest"
import { useBoardAppStore } from "../harness/store/board-app-store"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { bindConfirmedBoardProjection } from "../view-data/confirmed-board"
import { CommunityPageSurface, type VerifiedPersonalPageSource } from "./community-page-surface"
import { savePersonalLayout } from "./personal-layout"

const id = (n: number) => n.toString(16).padStart(32, "0")
const boardA = "11111111-1111-4111-8111-111111111111"
const boardB = "22222222-2222-4222-8222-222222222222"
const frame = id(1), config = id(2), ride = id(3), applet = id(4)
const optional = "Optional café description"
const scopeA = { boardId: boardA, rootId: null, accountId: "viewer-a" }
const scopeB = { boardId: boardB, rootId: null, accountId: "viewer-b" }
const mark = (version: number) => ({ blockId: ride, entityId: ride, version })

function rows(boardId: string, version = 1, start = "2026-12-28T15:00Z"): JazzCanvasRecord[] {
  const note = (nodeId: string, style: string, title: string, text: string, revision = 1): JazzCanvasRecord => ({
    id: nodeId, boardId, kind: "node", version: revision, updatedBy: "organizer",
    payload: {
      id: nodeId, graphUid: boardId, type: "note",
      style: { type: style }, label: { markdown: title }, content: { markdown: text },
      properties: { nodePosition: { position: { x: 0, y: 0 } }, nodeSize: { size: { width: 10, height: 10 } } },
    },
  })
  return [
    note(frame, "slide", "Frame", ""),
    note(config, "text", "DIM0 Community Page", JSON.stringify({ template: "schedule", frameId: frame, timeZone: "UTC" })),
    note(ride, "text", "Canal ride", "Начало: " + start + "\n" + optional, version),
    note(applet, "applet", "", "<Widget data={{ communityPage: true }}><div /></Widget>"),
  ]
}

type Subscribe = VerifiedPersonalPageSource["subscribe"]
type Session = {
  scope: Parameters<Subscribe>[0]
  bind: Parameters<Subscribe>[1]
  emit: Parameters<Subscribe>[2]
  closed: boolean
}

function verified() {
  const calls: Session[] = []
  const source = {
    authorityRevision: {},
    subscribe(scope, bind, emit) {
      const session = { scope, bind, emit, closed: false }
      calls.push(session)
      return () => { session.closed = true }
    },
  } satisfies VerifiedPersonalPageSource
  return { source, calls, rotate: () => { source.authorityRevision = {} } }
}

function receive(session: Session, version = 1, bind = session.bind) {
  session.emit({
    personal: { bind, admitted: true, rules: { hideOptionalDescription: true, meetingPlace: "normal" } },
    optionalDescriptions: [mark(version)],
  })
}

function fixture(role: "owner" | "viewer" = "viewer") {
  const store = createCanvasStore({})
  function setScope(scope: Parameters<Subscribe>[0]) {
    useBoardAppStore.setState({
      boardId: scope.boardId, rootId: scope.rootId, boardVisibility: "private",
      boardRole: role, canEdit: role === "owner", viewMode: "page",
    })
    const writer = bindConfirmedBoardProjection(store, scope, () => true)
    const publish = (version = 1, start?: string) =>
      writer.publish({ board_id: scope.boardId, role, entities: rows(scope.boardId, version, start) }, scope.accountId)
    publish()
    return publish
  }
  const publishA = setScope(scopeA)
  function show(verifiedPersonalPage?: VerifiedPersonalPageSource) {
    return <CanvasProvider store={store}>
      <div data-testid="page-host"><CommunityPageSurface density="full" native verifiedPersonalPage={verifiedPersonalPage} /></div>
      <div data-testid="preview-host"><CommunityPageSurface density="preview" appletId={applet} verifiedPersonalPage={verifiedPersonalPage} /></div>
      <div data-testid="shared-host"><CommunityPageSurface density="full" verifiedPersonalPage={verifiedPersonalPage} /></div>
    </CanvasProvider>
  }
  return { publishA, setScope, show }
}

function surface(name: string) { return within(screen.getByTestId(name + "-host")) }
const present = (name: string) => expect(surface(name).queryByText(optional)).not.toBeNull()
const absent = (name: string) => expect(surface(name).queryByText(optional)).toBeNull()

afterEach(() => {
  cleanup()
  useBoardAppStore.setState(useBoardAppStore.getInitialState())
  window.localStorage.clear()
})

it("keeps the existing local personal controls when no verified source is supplied", () => {
  expect(savePersonalLayout(scopeA, { hideDetails: true })).toBe(true)
  const { show } = fixture()
  render(show())
  expect(surface("page").getByText("Personal view")).toBeTruthy()
  expect((surface("page").getByLabelText("Hide descriptions") as HTMLInputElement).checked).toBe(true)
  expect(surface("page").getByRole("heading", { name: "Canal ride" })).toBeTruthy()
  absent("page")
  present("preview")
  present("shared")
})

it("applies admitted marked rules only to native full Page; shared edited time updates every view", () => {
  const { show, publishA } = fixture()
  const { source, calls } = verified()
  render(show(source))
  expect(calls.map(call => call.scope)).toEqual([scopeA])
  present("page"); present("preview"); present("shared")
  act(() => receive(calls[0]))
  absent("page"); present("preview"); present("shared")
  expect(surface("page").queryByText("Personal view")).toBeNull()
  act(() => publishA(2, "2026-12-28T17:00Z"))
  // Shared update invalidates an old composition marker; hide only once a current one arrives.
  present("page")
  act(() => receive(calls[0], 2))
  absent("page"); present("preview"); present("shared")
  for (const name of ["page", "preview", "shared"]) {
    expect(surface(name).getByRole("listitem").getAttribute("data-entity-id")).toBe(ride)
    expect(surface(name).getByLabelText("Schedule time").querySelector("time")?.dateTime).toBe("2026-12-28T17:00:00.000Z")
  }
})

it("ignores delayed callbacks after A → B → A, including matching record IDs and the same scope on return", () => {
  const { show, setScope } = fixture()
  const { source, calls } = verified()
  render(show(source))
  const old = calls[0]
  act(() => receive(old))
  absent("page")
  act(() => { setScope(scopeB) })
  expect(old.closed).toBe(true)
  expect(calls[1].scope).toEqual(scopeB)
  present("page")
  act(() => receive(old))
  present("page"); present("preview")
  act(() => receive(calls[1]))
  absent("page")
  act(() => { setScope(scopeA) })
  expect(calls[1].closed).toBe(true)
  expect(calls[2].scope).toEqual(scopeA)
  expect(calls[2].bind).not.toBe(old.bind)
  act(() => { receive(old); receive(calls[2], 1, old.bind) })
  present("page"); present("preview"); present("shared")
  act(() => receive(calls[2]))
  absent("page")
})

it("leaves an opted-in Page unpersonalized until verified data arrives, and clears on detach", () => {
  expect(savePersonalLayout(scopeA, { hideDetails: true })).toBe(true)
  const { show } = fixture()
  const first = verified(), next = verified()
  const { rerender, unmount } = render(show(first.source))
  present("page")
  expect(surface("page").queryByText("Personal view")).toBeNull()
  act(() => receive(first.calls[0]))
  absent("page")
  act(() => first.calls[0].emit(null))
  expect(first.calls[0].closed).toBe(true)
  present("page")
  act(() => receive(first.calls[0]))
  present("page")
  rerender(show(next.source))
  expect(first.calls[0].closed).toBe(true)
  present("page")
  act(() => receive(first.calls[0]))
  present("page")
  unmount()
  expect(next.calls[0].closed).toBe(true)
})

it("replaces a same-UI-scope subscription when the source authority revision rotates", () => {
  const { show } = fixture()
  const { source, calls, rotate } = verified()
  const { rerender } = render(show(source))
  const old = calls[0]
  act(() => receive(old))
  absent("page")
  act(() => old.emit(null))
  expect(old.closed).toBe(true)
  present("page")
  act(() => receive(old))
  present("page")
  rotate()
  rerender(show(source))
  present("page")
  expect(old.closed).toBe(true)
  expect(calls[1].scope).toEqual(scopeA)
  expect(calls[1].bind).not.toBe(old.bind)
  act(() => receive(old))
  present("page")
  act(() => receive(calls[1]))
  absent("page")
})

it("reconstructs the personal projection from a confirmed read on remount and reset, never local settings", () => {
  expect(savePersonalLayout(scopeA, { hideDetails: true })).toBe(true)
  const { show } = fixture()
  const { source, calls } = verified()
  const rendered = render(show(source))
  const previous = calls[0]
  act(() => receive(previous))
  absent("page"); present("preview"); present("shared")
  rendered.unmount()
  expect(previous.closed).toBe(true)

  render(show(source))
  const next = calls[1]
  expect(next.bind).not.toBe(previous.bind)
  present("page")
  act(() => receive(previous))
  present("page")
  act(() => receive(next))
  absent("page")
  // The trusted read reflects an external MCP reset. There is no Page authoring action.
  act(() => next.emit({
    personal: { bind: next.bind, admitted: true, rules: { hideOptionalDescription: false, meetingPlace: "normal" } },
    optionalDescriptions: [mark(1)],
  }))
  present("page"); present("preview"); present("shared")
  for (const name of ["page", "preview", "shared"]) {
    expect(surface(name).getByRole("listitem").getAttribute("data-entity-id")).toBe(ride)
    expect(surface(name).getByLabelText("Schedule time").querySelector("time")?.dateTime).toBe("2026-12-28T15:00:00.000Z")
  }
})

it("clears Viewer A state when only the account changes on the same board", () => {
  const { show, setScope } = fixture()
  const { source, calls } = verified()
  render(show(source))
  const previous = calls[0]
  act(() => receive(previous))
  absent("page")

  const otherViewer = { ...scopeA, accountId: scopeB.accountId }
  act(() => { setScope(otherViewer) })
  expect(previous.closed).toBe(true)
  expect(calls[1].scope).toEqual(otherViewer)
  present("page")
  act(() => receive(previous))
  present("page"); present("preview"); present("shared")
})

it("keeps opted-in Page read-only even for an Organizer, without changing the existing fallback", () => {
  const { show } = fixture("owner")
  const { source } = verified()
  const { rerender } = render(show())
  expect(surface("page").getByRole("button", { name: "Configure page" })).toBeTruthy()

  rerender(show(source))
  expect(surface("page").getByRole("heading", { name: "Canal ride" })).toBeTruthy()
  expect(surface("page").queryByRole("button", { name: "Configure page" })).toBeNull()
  expect(surface("page").queryByRole("button", { name: "Edit event" })).toBeNull()
  expect(surface("page").queryByText("Personal view")).toBeNull()
})
