import { cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createCanvasStore } from "@canvas-harness/core"
import { useBoardAppStore } from "../store/board-app-store"
import { useBoardKeyboard } from "../canvas/use-board-keyboard"
import { HarnessToolbar } from "./toolbar"

vi.mock("./toolbar-more", () => ({ HarnessToolbarMore: () => null }))
const app = () => useBoardAppStore.getState()
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement
beforeEach(() => {
  app().setBoardScope({ boardId: "test" })
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(() => {
  cleanup()
  app().setBoardScope({})
  vi.unstubAllGlobals()
})

it.each([false, true])("Viewer keeps Pan on Eraser click or E (responsive=%s)", responsiveWeb => {
  app().setBoardRole("viewer")
  app().setCanEdit(false)
  const store = createCanvasStore()
  renderHook(() => useBoardKeyboard(store))
  render(<HarnessToolbar responsiveWeb={responsiveWeb} />)
  fireEvent.click(button("Pan"))
  const eraser = button("Eraser")
  fireEvent.click(eraser)
  expect(app().tool).toBe("pan")
  fireEvent.keyDown(window, { key: "e" })
  expect(app().tool).toBe("pan")
  expect(eraser.disabled).toBe(true)
  expect(eraser.getAttribute("aria-description")).toMatch(/editing access/i)
  expect(eraser.getAttribute("aria-pressed")).toBe("false")
})

it("Editor can choose Eraser by button and E, only after this board is ready", () => {
  app().setBoardRole("member")
  app().setCanEdit(true)
  let ready = false
  const store = createCanvasStore()
  renderHook(() => useBoardKeyboard(store, () => ready))
  const { rerender } = render(<HarnessToolbar noteCreationAllowed={false} />)
  fireEvent.click(button("Pan"))
  fireEvent.keyDown(window, { key: "e" })
  expect(app().tool).toBe("pan")
  expect(button("Eraser").disabled).toBe(true)
  ready = true
  rerender(<HarnessToolbar noteCreationAllowed />)
  expect(app().tool).toBe("pan")
  const eraser = button("Eraser")
  expect(eraser.disabled).toBe(false)
  fireEvent.click(eraser)
  expect(eraser.getAttribute("aria-pressed")).toBe("true")
  fireEvent.click(button("Pan"))
  fireEvent.keyDown(window, { key: "e" })
  expect(app().tool).toBe("eraser")
})
