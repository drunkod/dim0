import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { asNodeId, createCanvasStore } from "@canvas-harness/core"
import { useViewportPersistence } from "./use-viewport-persistence"
import { usePresentationMode } from "./use-presentation-mode"
import { setGenerationActive } from "./generation-barrier"
import { loadViewport, saveViewport, viewportScopeKey } from "./viewport-storage"
import { useBoardAppStore } from "../store/board-app-store"

describe("overview and manual camera persistence", () => {
  let host: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  let resize: () => void
  const key = viewportScopeKey("fixture", null)
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    localStorage.clear()
    vi.useFakeTimers()
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { resize = callback }
      observe() {}
      disconnect() {}
    })
    host = document.createElement("div")
    document.body.append(host)
    vi.spyOn(host, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 430, 756))
    root = createRoot(host)
    useBoardAppStore.setState({ viewMode: "board", presentationMode: false, activeNodeSurface: null })
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  it("refits on sheet mount and removal while preserving manual pan", async () => {
    const store = createCanvasStore()
    const wrap = { current: host }
    const board = document.createElement("div")
    board.dataset.fitScope = ""
    document.body.append(board)
    board.append(host)
    const sheet = document.createElement("div")
    sheet.dataset.fitPortal = ""
    sheet.dataset.fitEdge = "right"
    sheet.getBoundingClientRect = () => new DOMRect(300, 0, 130, 756)
    sheet.getClientRects = () => [sheet.getBoundingClientRect()] as unknown as DOMRectList
    function Probe() { useViewportPersistence(store, "fixture", null, true, wrap); return null }
    try {
      store.addNode({ id: asNodeId("one"), type: "rect", x: 0, y: 0, w: 800, h: 200, z: 0, angle: 0, groups: [] })
      act(() => root.render(<Probe />))
      act(() => vi.advanceTimersByTime(250))
      const initial = store.getCamera()
      await act(async () => { document.body.append(sheet) })
      act(() => vi.advanceTimersByTime(250))
      expect(store.getCamera().z).toBeLessThan(initial.z)
      await act(async () => { sheet.remove() })
      act(() => vi.advanceTimersByTime(250))
      expect(store.getCamera()).toEqual(initial)
      const manual = { x: 40, y: 20, z: 0.8 }
      act(() => store.setCamera(manual))
      await act(async () => { document.body.append(sheet) })
      act(() => vi.advanceTimersByTime(250))
      expect(store.getCamera()).toEqual(manual)
    } finally {
      sheet.remove()
      document.body.append(host)
      board.remove()
    }
  })
  it("keeps a saved manual camera after mount and lets explicit Fit board clear it", () => {
    const store = createCanvasStore()
    let fit = () => {}
    function Probe() { fit = useViewportPersistence(store, "fixture", null, true, { current: host }).fit; return null }
    saveViewport(key, { x: 10, y: 20, z: 0.9 })
    act(() => root.render(<Probe />))
    act(() => { vi.advanceTimersByTime(250) })
    expect(store.getCamera()).toEqual({ x: 10, y: 20, z: 0.9 })
    act(() => fit())
    expect(loadViewport(key)).toBeNull()
  })
  it("defers automatic camera changes until generation completes and preserves manual pan", () => {
    const store = createCanvasStore()
    const wrap = { current: host }
    function Probe() { useViewportPersistence(store, "fixture", null, true, wrap); return null }
    act(() => root.render(<Probe />))
    const cameraEvents = vi.fn()
    const off = store.subscribe("camera", cameraEvents)
    act(() => setGenerationActive(store, true))
    act(() => store.addNode({ id: asNodeId("one"), type: "rect", x: 0, y: 0, w: 800, h: 500, z: 0, angle: 0, groups: [] }))
    act(() => vi.advanceTimersByTime(500))
    expect(store.getCamera()).toEqual({ x: 0, y: 0, z: 1 })
    expect(cameraEvents).not.toHaveBeenCalled()
    act(() => setGenerationActive(store, false))
    act(() => vi.advanceTimersByTime(250))
    expect(store.getCamera().z).toBeLessThan(1)
    expect(cameraEvents).toHaveBeenCalledTimes(1)
    act(() => setGenerationActive(store, true))
    act(() => store.setCamera({ x: 50, y: 80, z: 0.8 }))
    act(() => vi.advanceTimersByTime(250))
    expect(loadViewport(key)).toEqual({ x: 50, y: 80, z: 0.8 })
    act(() => store.addNode({ id: asNodeId("two"), type: "rect", x: 1200, y: 900, w: 200, h: 100, z: 0, angle: 0, groups: [] }))
    act(() => vi.advanceTimersByTime(500))
    act(() => setGenerationActive(store, false))
    act(() => vi.advanceTimersByTime(500))
    expect(store.getCamera()).toEqual({ x: 50, y: 80, z: 0.8 })
    expect(cameraEvents).toHaveBeenCalledTimes(2)
    off()
  })
  it("keeps a manual camera after presentation restores its snapshot", () => {
    const store = createCanvasStore()
    const wrap = { current: host }, renderer = { current: null }
    const add = (id: string, x: number, type: "rect" | "frame" = "rect") =>
      store.addNode({ id: asNodeId(id), type, x, y: 100, w: 400, h: 200, z: 0, angle: 0, groups: [] })
    function Probe() {
      const overview = useViewportPersistence(store, "fixture", null, true, wrap)
      usePresentationMode(store, wrap, renderer, overview.restorePresentation)
      return null
    }
    act(() => { add("slide", 0, "frame"); add("far", 1300); root.render(<Probe />) })
    act(() => vi.advanceTimersByTime(250))
    act(() => store.setCamera({ x: 50, y: 80, z: 0.8 }))
    act(() => vi.advanceTimersByTime(250))
    const before = { ...store.getCamera() }
    act(() => useBoardAppStore.getState().setPresentationMode(true))
    act(() => vi.advanceTimersByTime(250))
    act(() => useBoardAppStore.getState().setPresentationMode(false))
    act(() => vi.advanceTimersByTime(250))
    expect(store.getCamera()).toEqual(before)
    expect(loadViewport(key)).toEqual(before)
  })
  it("restores the selected overview or manual camera after presentation and viewport resize", () => {
    const store = createCanvasStore()
    const wrap = { current: host }, renderer = { current: null }
    const add = (id: string, x: number, type: "rect" | "frame" = "rect") =>
      store.addNode({ id: asNodeId(id), type, x, y: 100, w: 400, h: 200, z: 0, angle: 0, groups: [] })
    function Probe() {
      const overview = useViewportPersistence(store, "fixture", null, true, wrap)
      usePresentationMode(store, wrap, renderer, overview.restorePresentation)
      return null
    }
    act(() => { add("slide", 0, "frame"); add("far", 1300); root.render(<Probe />) })
    act(() => vi.advanceTimersByTime(250))
    const before = { ...store.getCamera() }
    act(() => useBoardAppStore.getState().setPresentationMode(true))
    act(() => vi.advanceTimersByTime(250))
    act(() => useBoardAppStore.getState().setPresentationMode(false))
    act(() => vi.advanceTimersByTime(250))
    expect(store.getCamera()).toEqual(before)
    vi.mocked(host.getBoundingClientRect).mockReturnValue(new DOMRect(0, 0, 1192, 756))
    act(() => { resize(); vi.advanceTimersByTime(250) })
    expect(store.getCamera()).not.toEqual(before)
  })
})
