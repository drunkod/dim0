import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { asNodeId, createCanvasStore, type CanvasStore } from "@canvas-harness/core"
import { isGenerationActive } from "../harness/canvas/generation-barrier"
import { createDefaultNote } from "@/features/board/types/note"
import { useJazzCanvasSync } from "./use-jazz-canvas-sync"
import { JazzCanvasApiError, type JazzCanvasRecord, type JazzCanvasSnapshot } from "./jazz-canvas-api"

const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  update: vi.fn(),
  subscribe: vi.fn(),
}))
vi.mock("./jazz-canvas-api", async importOriginal => ({
  ...await importOriginal<typeof import("./jazz-canvas-api")>(),
  loadJazzCanvas: mocks.load,
  updateJazzCanvasEntity: mocks.update,
  subscribeJazzCanvas: mocks.subscribe,
}))

const boardId = "board"
function record(id: string, version: number, x = 0): JazzCanvasRecord {
  const note = createDefaultNote({ boardId, nodeType: "rectangle" })
  return { id, boardId, kind: "node", version, updatedBy: "actor",
    payload: { ...note, id, label: { markdown: id }, properties: {
      ...note.properties, nodePosition: { type: "position", position: { x, y: 0 } },
    } },
  }
}
function snap(revision: number, active: boolean, entities: JazzCanvasRecord[],
  role: JazzCanvasSnapshot["role"] = "member"): JazzCanvasSnapshot {
  return { board_id: boardId, role, entities, generation: { revision, active } }
}
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

describe("ordered Jazz snapshot refresh", () => {
  let root: Root
  let container: HTMLDivElement
  let store: CanvasStore
  let invalidate: () => void
  const callbacks = { onReady: vi.fn(), onRole: vi.fn(), onError: vi.fn(), onAccessRemoved: vi.fn() }
  const tick = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
  const ids = () => store.getAllNodes().map(node => String(node.id)).sort()

  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    mocks.load.mockReset()
    mocks.update.mockReset()
    mocks.subscribe.mockImplementation((_board: string, onSnapshot: () => void) => {
      invalidate = onSnapshot
      return () => {}
    })
    container = document.createElement("div")
    document.body.appendChild(container)
    root = createRoot(container)
    store = createCanvasStore()
  })
  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.useRealTimers()
  })
  async function mount(initial: JazzCanvasSnapshot) {
    mocks.load.mockResolvedValueOnce(initial)
    function Probe() { useJazzCanvasSync(store, boardId, true, null, callbacks); return null }
    await act(async () => { root.render(<Probe />) })
    expect(callbacks.onReady).toHaveBeenCalledTimes(1)
  }

  it("Viewer keeps terminal entities and inactive barrier when older partial response arrives last", async () => {
    const a = record("a", 1)
    const b = record("b", 1, 2000)
    await mount(snap(1, true, [a], "viewer"))
    expect(isGenerationActive(store)).toBe(true)
    const held = deferred<JazzCanvasSnapshot>()
    mocks.load.mockReturnValueOnce(held.promise)
    await act(async () => { invalidate() })
    expect(mocks.load).toHaveBeenCalledTimes(2)
    mocks.load.mockResolvedValueOnce(snap(2, false, [a, b], "viewer"))
    await tick(1500)
    expect(ids()).toEqual(["a", "b"])
    expect(isGenerationActive(store)).toBe(false)
    await act(async () => { held.resolve(snap(1, true, [a], "viewer")) })
    expect(ids()).toEqual(["a", "b"])
    expect(isGenerationActive(store)).toBe(false)
    expect(callbacks.onError).not.toHaveBeenCalled()
  })

  it("post-write refresh supersedes a held pre-write poll including equal-generation versions", async () => {
    const a = record("a", 1)
    await mount(snap(1, true, [a]))
    const held = deferred<JazzCanvasSnapshot>()
    mocks.load.mockReturnValueOnce(held.promise)
    await tick(1500)
    expect(mocks.load).toHaveBeenCalledTimes(2)
    const updated = record("a", 2, 250)
    const b = record("b", 1, 2000)
    mocks.update.mockResolvedValueOnce(updated)
    mocks.load.mockResolvedValueOnce(snap(2, false, [updated, b]))
    await act(async () => { store.updateNode(asNodeId("a"), { x: 250 }) })
    await tick(100)
    expect(mocks.update).toHaveBeenCalledTimes(1)
    expect(mocks.update.mock.calls[0]?.[2]).toBe(1)
    expect(mocks.load).toHaveBeenCalledTimes(3)
    expect(ids()).toEqual(["a", "b"])
    expect(store.getNode(asNodeId("a"))?.x).toBe(250)
    expect(isGenerationActive(store)).toBe(false)
    await act(async () => { held.resolve(snap(1, true, [a])) })
    expect(ids()).toEqual(["a", "b"])
    expect(store.getNode(asNodeId("a"))?.x).toBe(250)
    expect(isGenerationActive(store)).toBe(false)
    // The local CAS version must also survive the late response.
    mocks.update.mockResolvedValueOnce(record("a", 3, 300))
    mocks.load.mockResolvedValueOnce(snap(2, false, [record("a", 3, 300), b]))
    await act(async () => { store.updateNode(asNodeId("a"), { x: 300 }) })
    await tick(100)
    expect(mocks.update.mock.calls[1]?.[2]).toBe(2)
  })

  it("equal-revision stale response cannot resurrect a removed entity or old coordinates", async () => {
    const a = record("a", 1)
    const b = record("b", 1)
    await mount(snap(2, false, [a, b]))
    const held = deferred<JazzCanvasSnapshot>()
    mocks.load.mockReturnValueOnce(held.promise)
    await act(async () => { invalidate() })
    mocks.load.mockResolvedValueOnce(snap(2, false, [record("a", 2, 250)]))
    await tick(1500)
    await act(async () => { held.resolve(snap(2, false, [a, b])) })
    expect(ids()).toEqual(["a"])
    expect(store.getNode(asNodeId("a"))?.x).toBe(250)
  })

  it("a later request cannot regress an already applied generation revision", async () => {
    const a = record("a", 1)
    const b = record("b", 1)
    await mount(snap(2, false, [a, b]))
    mocks.load.mockResolvedValueOnce(snap(1, true, [a]))
    await act(async () => { invalidate() })
    expect(ids()).toEqual(["a", "b"])
    expect(isGenerationActive(store)).toBe(false)
  })

  it("fresh authorization failure clears the board even with an older response in flight", async () => {
    const a = record("a", 1)
    await mount(snap(2, false, [a]))
    const held = deferred<JazzCanvasSnapshot>()
    mocks.load.mockReturnValueOnce(held.promise)
    await act(async () => { invalidate() })
    mocks.load.mockRejectedValueOnce(new JazzCanvasApiError(403, "load"))
    await tick(1500)
    expect(callbacks.onAccessRemoved).toHaveBeenCalledWith(403)
    expect(ids()).toEqual([])
    await act(async () => { held.resolve(snap(2, false, [a])) })
    expect(ids()).toEqual([])
  })
})
