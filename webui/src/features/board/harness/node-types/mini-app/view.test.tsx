import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { asNodeId, createCanvasStore, type CanvasStore, type NodeId } from "@canvas-harness/core"
import { MiniAppView } from "./view"

const fixture = vi.hoisted(() => ({
  store: null as CanvasStore | null,
  local: true,
  canEdit: true,
  report: undefined as ((height: number) => void) | undefined,
}))
vi.mock("@canvas-harness/react", () => ({
  useCanvasStore: () => fixture.store!,
  useNode: (id: NodeId) => fixture.store!.getNode(id),
  useSelection: () => [],
}))
vi.mock("@/features/board/lib/use-is-local-board", () => ({ useIsLocalBoard: () => fixture.local }))
vi.mock("@/features/board/harness/graph/subtree", () => ({ removeNodeSubtree: vi.fn() }))
vi.mock("../../store/board-app-store", () => ({
  useBoardAppStore: (select: (state: { canEdit: boolean; openNodeSurface: () => void }) => unknown) =>
    select({ canEdit: fixture.canEdit, openNodeSurface: () => {} }),
}))
vi.mock("../../shared-views", () => ({
  createDeferredMount: () => () => ({ shouldMount: true, isInView: true }),
  NodeTitleCaption: () => null,
  NodeTrafficLights: () => null,
}))
vi.mock("@/features/mini-app", () => ({
  MiniAppMount: ({ onContentHeightChange }: { onContentHeightChange?: (height: number) => void }) => {
    fixture.report = onContentHeightChange
    return null
  },
  prefetchMiniAppRuntime: vi.fn(),
}))

describe("mini-app sizing by board transport", () => {
  let host: HTMLDivElement
  let root: Root
  let store: CanvasStore
  const id = asNodeId("card")
  const neighbor = asNodeId("neighbor")
  beforeEach(() => {
    vi.useFakeTimers()
    host = document.createElement("div")
    document.body.appendChild(host)
    root = createRoot(host)
    store = createCanvasStore()
    fixture.store = store
    fixture.report = undefined
    fixture.canEdit = true
    store.addNode({ id, type: "mini-app", x: 0, y: 0, w: 330, h: 284, angle: 0.4, z: 0, groups: [], content: "fixture" })
    store.addNode({ id: neighbor, type: "rect", x: 0, y: 310, w: 330, h: 40, angle: 0, z: 0, groups: [] })
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.unstubAllEnvs()
    vi.useRealTimers()
  })
  function render(local: boolean, jazz: string) {
    fixture.local = local
    vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", jazz)
    act(() => root.render(<MiniAppView id={id} />))
  }
  function report(height: number) {
    act(() => { fixture.report?.(height); vi.advanceTimersByTime(32) })
  }

  for (const [mode, local, jazz] of [["local in Jazz build", true, "1"], ["legacy", false, "0"]] as const) {
    it(`${mode}: rotated card grows despite a neighboring row, retains cap and grow-only behavior`, () => {
      render(local, jazz)
      expect(fixture.report).toBeTypeOf("function")
      report(700)
      expect(store.getNode(id)?.h).toBe(748)
      expect(store.getNode(id)?.angle).toBe(0.4)
      expect(store.getNode(neighbor)?.y).toBe(310)
      report(300)
      expect(store.getNode(id)?.h).toBe(748)
      report(3000)
      expect(store.getNode(id)?.h).toBe(1200)
    })
    it(`${mode}: unrotated card uses original growth calculation with a neighbor`, () => {
      store.updateNode(id, { angle: 0 })
      render(local, jazz)
      report(700)
      expect(store.getNode(id)?.h).toBe(748)
      expect(store.getNode(neighbor)?.y).toBe(310)
    })
  }
  it("Jazz editable board never subscribes to iframe geometry changes", () => {
    render(false, "1")
    expect(fixture.report).toBeUndefined()
    report(700)
    expect(store.getNode(id)?.h).toBe(284)
    expect(store.getNode(neighbor)?.y).toBe(310)
  })
})
