// @vitest-environment jsdom
import { createCanvasStore, type NodeId } from "@canvas-harness/core"
import { act, cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { CommunityPageSurface } from "@/features/board/community-page/community-page-surface"
import { bindCommunityPageProjection } from "@/features/board/community-page/projection"
import type { JazzCanvasRecord } from "@/features/board/jazz/jazz-canvas-api"
import { AppletPanel } from "../../chrome/node-surface-host/applet-panel"
import { useBoardAppStore } from "../../store/board-app-store"
import { AppletNodeView } from "./view"


const boardId = "11111111-1111-4111-8111-111111111111"
const id = (n: number) => n.toString(16).padStart(32, "0")
const trip = id(1), finish = id(2), edge = id(3), applet = id(4)
const bound = `<Widget data={{ communityPage: { noteIds: ["${trip}", "${finish}"], linkIds: ["${edge}"] } }}><div>JSX fallback</div></Widget>`
const fixture = vi.hoisted(() => ({
  source: "",
  mounted: true,
  enabled: true,
  state: vi.fn(),
  interpret: vi.fn(),
}))
let store: ReturnType<typeof createCanvasStore>
let owner: ReturnType<typeof bindCommunityPageProjection>


vi.mock("@canvas-harness/react", () => ({
  useCanvasStore: () => store,
  useNode: () => ({ content: fixture.source }),
  useSelection: () => [],
}))
vi.mock("@/features/applet/render", () => ({
  AppletRenderer: (props: unknown) => {
    fixture.interpret(props)
    return <div>Ordinary JSX</div>
  },
  deleteAppletState: vi.fn(),
  useAppletInitialState: (id: string, active = true) => {
    fixture.state(id, active)
    return { stateLoaded: true, saveStatus: "idle", initialState: { local: "ordinary state" } }
  },
}))
vi.mock("@/features/board/community-page/feature", () => ({
  get communityPageEnabled() { return fixture.enabled },
}))
vi.mock("@/features/board/components/flow/code-area", () => ({
  CodeArea: ({ value }: { value: string }) => <textarea aria-label="Source" readOnly value={value} />,
}))
vi.mock("@/features/board/harness/graph/subtree", () => ({ removeNodeSubtree: vi.fn() }))
vi.mock("../../shared-views", () => ({
  createDeferredMount: () => () => ({ shouldMount: fixture.mounted, isInView: fixture.mounted }),
  NodeTitleCaption: () => null,
  NodeTrafficLights: () => null,
  useStopCanvasGesture: vi.fn(),
}))


/** Publish confirmed changes through the real projection, not a rerender with new host props. */
function publish(time: string, version: number, source = bound, tripTitle = "Start") {
  const row = (key: string, kind: "node" | "link", payload: JazzCanvasRecord["payload"]): JazzCanvasRecord => ({
    id: key, boardId, kind, version: key === trip ? version : 1, updatedBy: "editor",
    payload: { ...payload, id: key, graphUid: boardId },
  })
  const note = (key: string, type: string, title: string, text: string) => row(key, "node", {
    type: "note", style: { type }, label: { markdown: title }, content: { markdown: text },
    properties: { privateNote: "not a page field" },
  })
  owner.publish({ board_id: boardId, role: "member", entities: [
    note(applet, "applet", "Applet", source), note(trip, "text", tripTitle, time),
    note(finish, "text", "Finish", "Park"), note(id(5), "text", "Unbound", "Not part of this page"),
    row(edge, "link", { type: "link", source: trip, target: finish }),
  ] }, "editor")
}


/** Mount both real host entry points; the native page is the participant reference. */
function Hosts() {
  return (
    <>
      <div data-testid="card"><AppletNodeView id={applet as NodeId} /></div>
      <div data-testid="inspect"><AppletPanel nodeId={applet} onClose={() => {}} /></div>
      <div data-testid="page"><CommunityPageSurface density="full" /></div>
    </>
  )
}


beforeEach(() => {
  fixture.source = bound
  fixture.mounted = true
  fixture.enabled = true
  useBoardAppStore.getState().setBoardScope({ boardId })
    useBoardAppStore.getState().setBoardVisibility("private")
    useBoardAppStore.getState().setBoardRole("owner")
  store = createCanvasStore({})
  owner = bindCommunityPageProjection(store, { boardId, rootId: null }, () => true)
})


afterEach(() => {
  cleanup()
  owner.close()
  useBoardAppStore.getState().setBoardScope({})
  vi.clearAllMocks()
})


describe("community Page Applet host boundary", () => {
  it("localizes the deferred Community card without changing generic Applet copy", () => {
    fixture.mounted = false
    const noFetch = vi.fn()
    vi.stubGlobal("fetch", noFetch)
    clearAccountLocale()
    try {
      const { rerender } = render(<AppletNodeView id={applet as NodeId} />)
      expect(screen.getByText("Loading…")).toBeTruthy()
      act(() => applyAccountLocale("ru-RU", 1, localeSessionEpoch()))
      expect(screen.getByText("Загрузка…")).toBeTruthy()
      expect(screen.queryByText("Loading…")).toBeNull()
      expect(fixture.state).not.toHaveBeenCalled()
      expect(fixture.interpret).not.toHaveBeenCalled()
      expect(noFetch).not.toHaveBeenCalled()

      fixture.source = '<Widget data={{ label: "ordinary" }}><div /></Widget>'
      rerender(<AppletNodeView id={applet as NodeId} />)
      expect(screen.getByText("Loading…")).toBeTruthy()
      expect(screen.queryByText("Загрузка…")).toBeNull()
      expect(noFetch).not.toHaveBeenCalled()
    } finally {
      cleanup()
      clearAccountLocale()
      vi.unstubAllGlobals()
    }
  })

  it("uses the participant renderer in both hosts, reacts in place and never hydrates or executes JSX", () => {
    publish("10:00", 1)
    render(<Hosts />)
    const surfaces = ["card", "inspect", "page"].map(name => screen.getByTestId(name))
    const cards = surfaces.map(area => within(area).getByText("10:00").closest("li"))
    expect(cards.every(card => card?.dataset.entityId === trip)).toBe(true)
    act(() => publish("10:30", 2))
    for (const [index, area] of surfaces.entries()) {
      const row = within(area).getByText("10:30").closest("li")
      expect(row).toBe(cards[index])
      expect(row?.dataset.entityVersion).toBe("2")
      expect(area.textContent).not.toMatch(/10:00|Not part of this page|not a page field/)
    }
    expect(screen.getByRole("textbox", { name: "Source" })).toHaveProperty("value", bound)
    act(() => owner.clear())
    expect(screen.queryAllByText("10:30")).toHaveLength(0)
    expect(surfaces.every(area => !!area.querySelector('[data-community-page="unavailable"]'))).toBe(true)
    expect(fixture.state).not.toHaveBeenCalled()
    expect(fixture.interpret).not.toHaveBeenCalled()
  })

  it("keeps a maximum-length unbroken record title wrappable in every shared presentation", () => {
    const title = "A".repeat(240)
    publish("10:00", 3, bound, title)
    // The card is narrow; jsdom checks text and wrap policy, not physical geometry.
    render(<div style={{ width: 240 }}><Hosts /></div>)
    for (const name of ["card", "inspect", "page"]) {
      const area = screen.getByTestId(name)
      const heading = within(area).getByRole("heading", { name: title, level: 2 })
      expect(heading.textContent).toBe(title)
      expect(heading.classList.contains("break-words")).toBe(true)
      const row = heading.closest("li")
      expect(row?.dataset.entityId).toBe(trip)
      expect(row?.dataset.entityVersion).toBe("3")
    }
  })

  it("never substitutes a different canonical Applet and still defers off-screen previews", () => {
    publish("10:00", 1)
    fixture.mounted = false
    const { rerender } = render(<AppletNodeView id={applet as NodeId} />)
    expect(screen.queryByText("10:00")).toBeNull()
    fixture.mounted = true
    rerender(<AppletNodeView id={id(9) as NodeId} />)
    expect(screen.getByText("This page is not available yet.")).toBeTruthy()
    expect(screen.queryByText("10:00")).toBeNull()
    expect(fixture.interpret).not.toHaveBeenCalled()
    expect(fixture.state).not.toHaveBeenCalled()
  })

  it.each(["ordinary source", "feature off"] as const)("preserves ordinary Applets in both hosts: %s", mode => {
    fixture.enabled = mode !== "feature off"
    if (fixture.enabled) fixture.source = '<Widget data={{ label: "communityPage" }}><div /></Widget>'
    publish("10:00", 1)
    render(<Hosts />)
    for (const name of ["card", "inspect"]) {
      const area = screen.getByTestId(name)
      expect(within(area).getByText("Ordinary JSX")).toBeTruthy()
      expect(within(area).queryByText("10:00")).toBeNull()
    }
    expect(fixture.state).toHaveBeenCalledWith(applet, true)
    for (const [props] of fixture.interpret.mock.calls) {
      expect(props).toMatchObject({ source: fixture.source, initialState: { local: "ordinary state" } })
      expect(JSON.stringify(props)).not.toMatch(/10:00|not a page field/)
    }
  })
})
