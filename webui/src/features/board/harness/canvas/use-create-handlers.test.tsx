import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createCanvasStore } from "@canvas-harness/core"
import type { CanvasCreateDragEvent } from "@canvas-harness/react"
import { useBoardAppStore } from "../store/board-app-store"
import { useCreateHandlers } from "./use-create-handlers"
import type { StyleMemoryApi } from "./use-style-memory"

vi.mock("@/store", () => ({ useAppStore: (select: (s: { userPlan: string }) => unknown) => select({ userPlan: "free" }) }))
const memory: StyleMemoryApi = {
  getNodeStyle: () => undefined, getEdgeStyle: () => undefined,
  getEdgePathStyle: () => undefined, getEdgeStoredColors: () => undefined,
}
const ptr = (type: string, pointerId = 1) =>
  ({ type, pointerId, button: 0 } as PointerEvent)
const drag = (type = "pointerup", pointerId = 1): CanvasCreateDragEvent => ({
  tool: "sheet", rect: { x: 10, y: 20, w: 340, h: 230 }, native: ptr(type, pointerId),
})
beforeEach(() => {
  useBoardAppStore.getState().setBoardScope({ boardId: "A", rootId: null })
  useBoardAppStore.setState({ boardRole: "owner", canEdit: true, tool: "sheet" })
})
afterEach(() => {
  cleanup()
  useBoardAppStore.getState().setBoardScope({})
})
describe("Jazz canvas shape admission", () => {
  it("requires a real admitted pointerdown, rechecks hydration and consumes the ticket exactly once", () => {
    let allowed = false
    const store = createCanvasStore()
    const { result } = renderHook(() => useCreateHandlers(store, "A", null, memory, () => allowed))
    const h = result.current
    act(() => h.handleCreateDrag(drag()))
    act(() => h.beginCreateDrag(ptr("pointerdown")))
    allowed = true
    act(() => h.handleCreateDrag(drag()))
    expect(store.getAllNodes()).toHaveLength(0)
    act(() => h.beginCreateDrag(ptr("pointerdown")))
    act(() => h.handleCreateDrag(drag()))
    act(() => h.handleCreateDrag(drag()))
    expect(store.getAllNodes()).toHaveLength(1)
    expect(store.getAllNodes()[0]).toMatchObject({ type: "sheet", x: 10, y: 20, w: 340, h: 230 })
  })

  it.each(["role", "permission", "board", "folder", "tool"] as const)("cancels a drag on %s transition even when restored before completion", change => {
    const store = createCanvasStore()
    const allowed = () => true
    const { result } = renderHook(() => useCreateHandlers(store, "A", null, memory, allowed))
    const h = result.current
    act(() => h.beginCreateDrag(ptr("pointerdown")))
    act(() => {
      if (change === "role") useBoardAppStore.setState({ boardRole: "viewer" })
      if (change === "permission") useBoardAppStore.setState({ canEdit: false })
      if (change === "board") useBoardAppStore.setState({ boardId: "B" })
      if (change === "folder") useBoardAppStore.setState({ rootId: "folder" })
      if (change === "tool") useBoardAppStore.setState({ tool: "select" })
      useBoardAppStore.setState({ boardId: "A", rootId: null, boardRole: "owner", canEdit: true, tool: "sheet" })
      h.handleCreateDrag(drag())
    })
    expect(store.getAllNodes()).toHaveLength(0)
    act(() => result.current.beginCreateDrag(ptr("pointerdown")))
    act(() => result.current.handleCreateDrag(drag()))
    expect(store.getAllNodes()).toHaveLength(1)
  })

  it("rejects pointercancel, mismatched pointers, and a live gate loss at completion", () => {
    let allowed = true
    const store = createCanvasStore()
    const getter = () => allowed
    const { result } = renderHook(() => useCreateHandlers(store, "A", null, memory, getter))
    const h = result.current
    act(() => { h.beginCreateDrag(ptr("pointerdown")); h.handleCreateDrag(drag("pointercancel")) })
    act(() => { h.beginCreateDrag(ptr("pointerdown")); h.handleCreateDrag(drag("pointerup", 2)) })
    act(() => { h.beginCreateDrag(ptr("pointerdown")); h.cancelCreateDrag(); h.handleCreateDrag(drag()) })
    act(() => { h.beginCreateDrag(ptr("pointerdown")); allowed = false; h.handleCreateDrag(drag()) })
    expect(store.getAllNodes()).toHaveLength(0)
  })

  it("preserves the original local/legacy handler without a Jazz gate", () => {
    const store = createCanvasStore()
    const { result } = renderHook(() => useCreateHandlers(store, "A", null, memory))
    act(() => result.current.handleCreateDrag(drag()))
    expect(store.getAllNodes()).toHaveLength(1)
  })
})
