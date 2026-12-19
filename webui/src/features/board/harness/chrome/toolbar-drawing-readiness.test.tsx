import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createCanvasStore } from "@canvas-harness/core"
import { useEffectiveEditingTool } from "../canvas/use-editing-tool-affordance"
import { useBoardKeyboard } from "../canvas/use-board-keyboard"
import { useBoardAppStore } from "../store/board-app-store"
import { HarnessToolbar } from "./toolbar"

vi.mock("./toolbar-more", () => ({ HarnessToolbarMore: () => null }))
const app = () => useBoardAppStore.getState()
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement
const press = (key: string) => fireEvent.keyDown(window, { key })
beforeEach(() => {
  app().setBoardScope({ boardId: "drawing-test" })
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(() => {
  cleanup()
  app().setBoardScope({})
  vi.unstubAllGlobals()
})

it.each([false, true])("Viewer cannot switch from Pan to Pen or open its settings (responsive=%s)", responsiveWeb => {
  app().setBoardRole("viewer")
  app().setCanEdit(false)
  const store = createCanvasStore()
  renderHook(() => useBoardKeyboard(store))
  render(<HarnessToolbar responsiveWeb={responsiveWeb} />)
  fireEvent.click(button("Pan"))
  const pen = button("Pen")
  fireEvent.click(pen)
  expect({ tool: app().tool, open: Boolean(screen.queryByRole("dialog")), pressed: pen.getAttribute("aria-pressed") })
    .toEqual({ tool: "pan", open: false, pressed: "false" })
  press("b")
  expect(app().tool).toBe("pan")
  expect(pen.disabled).toBe(true)
  expect(pen.getAttribute("aria-description")).toMatch(/editing access/i)
})

it.each([false, true])("Viewer cannot open Shapes or arm a shape from Pan (responsive=%s)", responsiveWeb => {
  app().setBoardRole("viewer")
  app().setCanEdit(false)
  const store = createCanvasStore()
  renderHook(() => useBoardKeyboard(store))
  render(<HarnessToolbar responsiveWeb={responsiveWeb} />)
  fireEvent.click(button("Pan"))
  const shapes = button("Add shape")
  fireEvent.keyDown(shapes, { key: "Enter" })
  expect(shapes.getAttribute("aria-expanded")).toBe("false")
  expect(screen.queryByRole("menu")).toBeNull()
  for (const key of ["s", "r", "o", "d"]) {
    press(key)
    expect(app().tool).toBe("pan")
    expect(app().chromeDialog).toBeNull()
  }
  expect(shapes.disabled).toBe(true)
  expect(shapes.getAttribute("aria-description")).toMatch(/editing access/i)
})

it("Editor keeps Pan until ready, then can choose Pen and Shapes", () => {
  app().setBoardRole("member")
  let ready = false
  const store = createCanvasStore()
  renderHook(() => useBoardKeyboard(store, () => ready))
  const { rerender } = render(<HarnessToolbar noteCreationAllowed={false} />)
  fireEvent.click(button("Pan"))
  const pen = button("Pen")
  const shapes = button("Add shape")
  fireEvent.click(pen)
  expect(app().tool).toBe("pan")
  for (const key of ["b", "s", "r", "o", "d"]) {
    press(key)
    expect(app().tool).toBe("pan")
    expect(app().chromeDialog).toBeNull()
  }
  expect(pen.disabled && shapes.disabled).toBe(true)
  ready = true
  rerender(<HarnessToolbar noteCreationAllowed />)
  expect(app().tool).toBe("pan")
  for (const [key, tool] of [["b", "ink"], ["r", "rect"], ["o", "ellipse"], ["d", "diamond"]]) {
    press(key)
    expect(app().tool).toBe(tool)
  }
  fireEvent.click(pen)
  expect(pen.getAttribute("aria-pressed")).toBe("true")
  expect(screen.getByRole("dialog")).toBeTruthy()
  act(() => app().setCanEdit(false))
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(pen.getAttribute("aria-pressed")).toBe("false")
  act(() => app().setCanEdit(true))
  expect(screen.queryByRole("dialog")).toBeNull()
  press("s")
  expect(screen.getByRole("menu")).toBeTruthy()
  fireEvent.click(screen.getByRole("menuitem", { name: /layered card/i }))
  expect(app().tool).toBe("layered-rect")
  expect(screen.queryByRole("menu")).toBeNull()
})

it("losing edit readiness closes Shapes without resetting Pan; no stale menu on recovery", () => {
  const store = createCanvasStore()
  renderHook(() => useBoardKeyboard(store))
  const { rerender } = render(<HarnessToolbar />)
  fireEvent.click(button("Pan"))
  press("s")
  expect(screen.getByRole("menu")).toBeTruthy()
  rerender(<HarnessToolbar noteCreationAllowed={false} />)
  expect(screen.queryByRole("menu")).toBeNull()
  expect(app().chromeDialog).toBeNull()
  expect(app().tool).toBe("pan")
  rerender(<HarnessToolbar />)
  expect(screen.queryByRole("menu")).toBeNull()
  act(() => app().setChromeDialog("notes-search"))
  rerender(<HarnessToolbar noteCreationAllowed={false} />)
  expect(app().chromeDialog).toBe("notes-search")
})

it.each([["ink", "select"], ["layered-rect", "select"], ["pan", "pan"], ["select", "select"]])(
  "effective canvas tool clears only invalid editing state: %s → %s",
  (chosen, after) => {
    const store = createCanvasStore()
    const { result, rerender } = renderHook(({ ready }) => {
      const current = useBoardAppStore(s => s.tool)
      return useEffectiveEditingTool(store, current, true, ready)
    }, { initialProps: { ready: true } })
    act(() => app().setTool(chosen))
    expect(result.current).toBe(chosen)
    rerender({ ready: false })
    expect(result.current).toBe(after)
    expect(app().tool).toBe(after)
    rerender({ ready: true })
    expect(result.current).toBe(after)
  },
)
