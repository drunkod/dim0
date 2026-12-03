import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createCanvasStore } from "@canvas-harness/core"
import { useBoardAppStore } from "../store/board-app-store"
import { useBoardKeyboard } from "../canvas/use-board-keyboard"
import { HarnessToolbar } from "./toolbar"

vi.mock("./toolbar-more", () => ({ HarnessToolbarMore: () => null }))
beforeEach(() => {
  useBoardAppStore.getState().setBoardScope({ boardId: "A", rootId: null })
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
})
afterEach(() => {
  cleanup()
  useBoardAppStore.getState().setBoardScope({})
  vi.unstubAllGlobals()
})

describe("Note readiness affordance", () => {
  it.each([false, true])("disables Note in the existing toolbar (responsiveWeb=%s)", responsiveWeb => {
    const { rerender } = render(<HarnessToolbar responsiveWeb={responsiveWeb} noteCreationAllowed={false} />)
    const note = screen.getByRole("button", { name: "Note", exact: true }) as HTMLButtonElement
    expect(note.disabled).toBe(true)
    expect(note.getAttribute("aria-pressed")).toBe("false")
    fireEvent.click(note)
    expect(useBoardAppStore.getState().tool).toBe("select")
    rerender(<HarnessToolbar responsiveWeb={responsiveWeb} noteCreationAllowed />)
    expect(note.disabled).toBe(false)
    fireEvent.click(note)
    expect(useBoardAppStore.getState().tool).toBe("sheet")
    expect(note.getAttribute("aria-pressed")).toBe("true")
  })

  it("uses the current gate on N without queuing a blocked shortcut", () => {
    let allowed = false
    const store = createCanvasStore()
    renderHook(() => useBoardKeyboard(store, () => allowed))
    fireEvent.keyDown(window, { key: "n" })
    expect(useBoardAppStore.getState().tool).toBe("select")
    allowed = true
    expect(useBoardAppStore.getState().tool).toBe("select")
    fireEvent.keyDown(window, { key: "n" })
    expect(useBoardAppStore.getState().tool).toBe("sheet")
    allowed = false
    fireEvent.keyDown(window, { key: "n" })
    expect(useBoardAppStore.getState().tool).toBe("select")
    fireEvent.keyDown(window, { key: "p" })
    expect(useBoardAppStore.getState().tool).toBe("pan")
  })

  it("keeps local and legacy callers without a gate unchanged", () => {
    const store = createCanvasStore()
    renderHook(() => useBoardKeyboard(store))
    fireEvent.keyDown(window, { key: "n" })
    expect(useBoardAppStore.getState().tool).toBe("sheet")
    render(<HarnessToolbar local />)
    expect((screen.getByRole("button", { name: "Note", exact: true }) as HTMLButtonElement).disabled).toBe(false)
    act(() => useBoardAppStore.getState().setTool("select"))
  })
})
