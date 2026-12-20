// @vitest-environment jsdom
import type { NodeId } from "@canvas-harness/core"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { AppletNodeView } from "./view"

const fixture = vi.hoisted(() => ({
  source: "",
  mounted: true,
  projection: null as string | null,
  state: vi.fn(),
}))

vi.mock("@canvas-harness/react", () => ({
  useCanvasStore: () => ({}),
  useNode: () => ({ content: fixture.source }),
  useSelection: () => [],
}))
vi.mock("@/features/applet/render", () => ({
  AppletRenderer: () => <div>Legacy Applet snapshot</div>,
  deleteAppletState: vi.fn(),
  useAppletInitialState: (id: string, active: boolean) => {
    fixture.state(id, active)
    return { stateLoaded: true, saveStatus: "idle" }
  },
}))
vi.mock("@/features/board/community-page/feature", () => ({ communityPageEnabled: true }))
vi.mock("@/features/board/community-page/model", () => ({
  isCommunityPageAppletSource: (source: string) => source.includes("communityPage"),
}))
vi.mock("@/features/board/community-page/community-page-surface", () => ({
  CommunityPageSurface: ({ appletId, density }: { appletId: string; density: string }) => (
    <div data-testid="shared-page" data-applet-id={appletId} data-density={density}>
      {fixture.projection ?? "Preview unavailable"}
    </div>
  ),
}))
vi.mock("@/features/board/harness/graph/subtree", () => ({ removeNodeSubtree: vi.fn() }))
vi.mock("../../store/board-app-store", () => ({
  useBoardAppStore: (pick: (state: { canEdit: boolean }) => unknown) => pick({ canEdit: false }),
}))
vi.mock("../../shared-views", () => ({
  createDeferredMount: () => () => ({ shouldMount: fixture.mounted, isInView: fixture.mounted }),
  NodeTitleCaption: () => null,
  NodeTrafficLights: () => null,
  useStopCanvasGesture: vi.fn(),
}))

afterEach(() => {
  cleanup()
  fixture.source = ""
  fixture.mounted = true
  fixture.projection = null
  vi.clearAllMocks()
})

describe("live Community Page Applet host", () => {
  const id = "applet-id" as NodeId

  it("uses the shared preview only when mounted and never falls back when scope is lost", () => {
    fixture.source = '<Widget data={{ communityPage: { noteIds: ["note-1"], linkIds: [] } }} />'
    fixture.mounted = false
    const { rerender } = render(<AppletNodeView id={id} />)
    expect(screen.queryByTestId("shared-page")).toBeNull()

    fixture.mounted = true
    fixture.projection = "Authorized note"
    rerender(<AppletNodeView id={id} />)
    const page = screen.getByTestId("shared-page")
    expect(page.dataset).toMatchObject({ appletId: id, density: "preview" })
    expect(page.textContent).toBe("Authorized note")
    expect(fixture.state).toHaveBeenLastCalledWith(id, false)

    fixture.projection = null
    rerender(<AppletNodeView id={id} />)
    expect(screen.queryByText("Authorized note")).toBeNull()
    expect(screen.queryByText("Legacy Applet snapshot")).toBeNull()
    expect(screen.getByText("Preview unavailable")).toBeTruthy()
  })

  it("uses the existing persisted renderer for ordinary Applet JSX", () => {
    fixture.source = "<Widget />"
    render(<AppletNodeView id={id} />)
    expect(screen.queryByTestId("shared-page")).toBeNull()
    expect(screen.getByText("Legacy Applet snapshot")).toBeTruthy()
    expect(fixture.state).toHaveBeenLastCalledWith(id, true)
  })
})
