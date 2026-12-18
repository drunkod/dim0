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
    const note = screen.getByRole("button", { name: "Note" }) as HTMLButtonElement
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
    expect((screen.getByRole("button", { name: "Note" }) as HTMLButtonElement).disabled).toBe(false)
    act(() => useBoardAppStore.getState().setTool("select"))
  })
})

describe("canvas Text affordance", () => {
  it.each([false, true])("Viewer keeps navigation and Editor can activate Text (responsiveWeb=%s)", responsiveWeb => {
    const app = () => useBoardAppStore.getState()
    const setEditor = (editable: boolean) => act(() => {
      app().setBoardRole(editable ? "member" : "viewer")
      app().setCanEdit(editable)
    })
    setEditor(false)
    const store = createCanvasStore()
    renderHook(() => useBoardKeyboard(store))
    render(<HarnessToolbar responsiveWeb={responsiveWeb} />)
    const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement
    const text = button("Text")
    expect(text.disabled).toBe(true)
    expect(text.getAttribute("aria-description")).toMatch(/editing access/i)
    fireEvent.click(button("Pan"))
    fireEvent.click(text)
    fireEvent.keyDown(window, { key: "t" })
    expect(app().tool).toBe("pan")
    expect(text.getAttribute("aria-pressed")).toBe("false")
    fireEvent.keyDown(window, { key: "v" })
    expect(app().tool).toBe("select")

    setEditor(true)
    expect(text.disabled).toBe(false)
    fireEvent.click(text)
    expect(text.getAttribute("aria-pressed")).toBe("true")
    fireEvent.click(button("Select"))
    fireEvent.keyDown(window, { key: "t" })
    expect(app().tool).toBe("text")
    setEditor(false)
    expect(text.getAttribute("aria-pressed")).toBe("false")
  })

  it("does not queue Text before the Jazz scope is ready", () => {
    let ready = false
    const store = createCanvasStore()
    renderHook(() => useBoardKeyboard(store, () => ready))
    const { rerender } = render(<HarnessToolbar noteCreationAllowed={false} />)
    const text = screen.getByRole("button", { name: "Text" }) as HTMLButtonElement
    fireEvent.keyDown(window, { key: "t" })
    expect(useBoardAppStore.getState().tool).toBe("select")
    expect(text.disabled).toBe(true)
    ready = true
    rerender(<HarnessToolbar noteCreationAllowed />)
    expect(text.getAttribute("aria-pressed")).toBe("false")
    fireEvent.keyDown(window, { key: "t" })
    expect(text.getAttribute("aria-pressed")).toBe("true")
  })
})
