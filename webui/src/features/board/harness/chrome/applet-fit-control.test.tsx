import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { CanvasProvider } from "@canvas-harness/react"
import { asNodeId, createCanvasStore, nodeAABB, type Node } from "@canvas-harness/core"
import { afterEach, describe, expect, it, vi } from "vitest"
import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { HarnessWrapRefCtx } from "../canvas/wrap-ref-context"
import { useBoardAppStore } from "../store/board-app-store"
import { AppletFitControl } from "./applet-fit-control"

const applet: Node = { id: asNodeId("preview"), type: "applet", x: 100, y: 200, w: 720, h: 440, z: 0, angle: 0, groups: [] }
const other: Node = { ...applet, id: asNodeId("other"), type: "rect", x: 2000 }

afterEach(() => {
  cleanup()
  clearAccountLocale()
  vi.restoreAllMocks()
})

function fixture(width: number, height: number) {
  const store = createCanvasStore()
  store.addNode(applet)
  store.addNode(other)
  store.setCamera({ x: -40, y: -40, z: 0.36 })
  store.setSelection([applet.id])
  const host = document.createElement("div")
  vi.spyOn(host, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, width, height))
  render(
    <CanvasProvider store={store}>
      <HarnessWrapRefCtx.Provider value={{ current: host }}>
        <AppletFitControl />
      </HarnessWrapRefCtx.Provider>
    </CanvasProvider>
  )
  return store
}

describe("Applet camera-only fit", () => {
  it.each([[1366, 850], [390, 844]])("fits the selected Applet for a Viewer at %i × %i without changing nodes", (width, height) => {
    // The control is not gated by authoring capability.
    const previous = useBoardAppStore.getState().canEdit
    useBoardAppStore.setState({ canEdit: false })
    try {
      const store = fixture(width, height)
      const before = structuredClone(store.getAllNodes())
      const originalSelection = store.getSelection()
      fireEvent.click(screen.getByRole("button", { name: "Fit Applet" }))
      const c = store.getCamera(), bounds = nodeAABB(applet)
      expect(c.z).toBeGreaterThan(0.36)
      expect(c.z).toBeLessThanOrEqual(1)
      expect((bounds.x - c.x) * c.z).toBeGreaterThanOrEqual(19.999)
      expect((bounds.x + bounds.w - c.x) * c.z).toBeLessThanOrEqual(width - 19.999)
      expect((bounds.y - c.y) * c.z).toBeGreaterThanOrEqual(23.999)
      expect((bounds.y + bounds.h - c.y) * c.z).toBeLessThanOrEqual(height - 23.999)
      expect(store.getAllNodes()).toEqual(before)
      expect(store.getSelection()).toEqual(originalSelection)
      expect(useBoardAppStore.getState().activeNodeSurface).toBeNull()
    } finally { useBoardAppStore.setState({ canEdit: previous }) }
  })

  it("localizes the visible and accessible label, and removes the action when another node or multiple nodes are selected", () => {
    const store = fixture(1366, 850)
    act(() => applyAccountLocale("ru", 1, localeSessionEpoch()))
    expect(screen.getByRole("button", { name: "Приблизить Applet" }).textContent).toBe("Приблизить Applet")
    act(() => store.setSelection([other.id]))
    expect(screen.queryByRole("button")).toBeNull()
    act(() => store.setSelection([applet.id, other.id]))
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("does not move the camera when host has no usable area", () => {
    const store = fixture(0, 0), before = store.getCamera()
    fireEvent.click(screen.getByRole("button", { name: "Fit Applet" }))
    expect(store.getCamera()).toEqual(before)
  })
})
