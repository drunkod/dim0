import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { clearAccountLocale, refreshAccountLocale } from "@/i18n"
import { createCanvasStore } from "@canvas-harness/core"
import { createPageViewTransition, PageViewTransitionContext } from "../canvas/page-view-transition"
import { useBoardKeyboard } from "../canvas/use-board-keyboard"
import { useBoardAppStore } from "../store/board-app-store"
import { HarnessChangeView, HarnessToolbar } from "./toolbar"

vi.mock("./toolbar-more", () => ({ HarnessToolbarMore: () => null }))

beforeEach(() => {
  useBoardAppStore.getState().setBoardScope({ boardId: "A" })
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
})
afterEach(() => {
  cleanup()
  clearAccountLocale()
  useBoardAppStore.getState().setBoardScope({})
  vi.unstubAllGlobals()
})

function openChangeView() {
  fireEvent.keyDown(screen.getByRole("button", { name: "Change view" }), { key: "Enter" })
}

describe("Community Page in the native Change view menu", () => {
  it("keeps the existing three options by default", async () => {
    render(<HarnessToolbar />)
    openChangeView()
    await screen.findByRole("menuitem", { name: "Board" })
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Board", "Files", "List"])
  })

  it.each([true, false])("updates accessible and visible names after a confirmed account locale (Page enabled=%s)", async enabled => {
    render(<HarnessChangeView allowCommunityPage={enabled} />)
    const trigger = screen.getByRole("button", { name: "Change view" })
    expect(trigger.textContent).toBe("Board")
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ locale: "ru-RU", version: 1 })))
    await act(() => refreshAccountLocale())
    expect(screen.getByRole("button", { name: "Сменить вид" })).toBe(trigger)
    expect(trigger.textContent).toBe("Доска")
    fireEvent.keyDown(trigger, { key: "Enter" })
    const files = await screen.findByRole("menuitem", { name: "Файлы" })
    expect(screen.getAllByRole("menuitem").map(item => item.textContent))
      .toEqual(enabled ? ["Доска", "Файлы", "Список", "Страница"] : ["Доска", "Файлы", "Список"])
    fireEvent.click(files)
    expect(useBoardAppStore.getState().viewMode).toBe("files")
    expect(trigger.textContent).toBe("Файлы")
  })

  it.each([
    { locale: "en", action: "Change view", board: "Board", files: "Files", page: "Page" },
    { locale: "ru", action: "Сменить вид", board: "Доска", files: "Файлы", page: "Страница" },
  ])("exposes the actual view before opening and after a keyboard selection ($locale)", async labels => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ locale: labels.locale, version: 1 })))
    await act(() => refreshAccountLocale())
    render(<HarnessChangeView allowCommunityPage />)
    const trigger = screen.getByRole("button", { name: labels.action, description: labels.board })
    act(() => trigger.focus())
    fireEvent.keyDown(trigger, { key: "Enter" })
    const board = await screen.findByRole("menuitem", { name: labels.board, current: true })
    const files = screen.getByRole("menuitem", { name: labels.files, current: false })
    expect(screen.getAllByRole("menuitem", { current: true })).toHaveLength(1)
    // Current has a separate decorative mark, not only a bolder/colored view icon.
    expect(board.querySelectorAll("svg").length).toBe(files.querySelectorAll("svg").length + 1)
    fireEvent.keyDown(board, { key: "ArrowDown" })
    await waitFor(() => expect(document.activeElement).toBe(files))
    fireEvent.keyDown(files, { key: "Enter" })
    expect(useBoardAppStore.getState().viewMode).toBe("files")
    expect(screen.getByRole("button", { name: labels.action, description: labels.files })).toBe(trigger)
    await waitFor(() => expect(document.activeElement).toBe(trigger))

    fireEvent.keyDown(trigger, { key: "Enter" })
    await screen.findByRole("menuitem", { name: labels.files, current: true })
    expect(screen.getByRole("menuitem", { name: labels.page, current: false })).toBeTruthy()
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" })
    await waitFor(() => expect(document.activeElement).toBe(trigger))
    expect(useBoardAppStore.getState().viewMode).toBe("files")
  })

  it("leaves Page buttons and native browser shortcuts alone", () => {
    useBoardAppStore.getState().setViewMode("page")
    const store = createCanvasStore()
    const redo = vi.spyOn(store, "redo")
    renderHook(() => useBoardKeyboard(store))
    render(<HarnessChangeView allowCommunityPage />)
    const trigger = screen.getByRole("button", { name: "Change view" })
    expect(fireEvent.keyDown(trigger, { key: " ", code: "Space" })).toBe(false)
    expect(screen.getByRole("menu")).toBeTruthy()
    expect(fireEvent.keyDown(window, { key: "y", ctrlKey: true })).toBe(true)
    fireEvent.keyDown(window, { key: "p" })
    expect(redo).not.toHaveBeenCalled()
    expect(useBoardAppStore.getState().tool).toBe("select")
  })

  it.each([true, false])("lets Change view dismiss without leaking menu keys to the canvas (Page enabled=%s)", async enabled => {
    const transition = createPageViewTransition()
    render(
      <PageViewTransitionContext.Provider value={transition}>
        <HarnessChangeView allowCommunityPage={enabled} />
      </PageViewTransitionContext.Provider>,
    )
    openChangeView()
    const menu = await screen.findByRole("menu")
    const canvasListener = vi.fn()
    window.addEventListener("keydown", canvasListener)
    try {
      fireEvent.keyDown(menu, { key: "Backspace" })
      fireEvent.keyDown(menu, { key: "Escape" })
      expect(screen.queryByRole("menu")).toBeNull()
      expect(canvasListener.mock.calls.map(([event]) => event.key)).toEqual(enabled ? [] : ["Backspace", "Escape"])
    } finally {
      window.removeEventListener("keydown", canvasListener)
    }
  })

  it("opens Page from the toolbar, returns from its same menu, and resets on scope change", async () => {
    const { rerender } = render(<HarnessToolbar allowCommunityPage />)
    openChangeView()
    fireEvent.click(await screen.findByRole("menuitem", { name: "Page" }))
    expect(useBoardAppStore.getState().viewMode).toBe("page")

    rerender(<HarnessChangeView allowCommunityPage />)
    openChangeView()
    fireEvent.click(await screen.findByRole("menuitem", { name: "Board" }))
    expect(useBoardAppStore.getState().viewMode).toBe("board")

    openChangeView()
    fireEvent.click(await screen.findByRole("menuitem", { name: "Page" }))
    expect(useBoardAppStore.getState().viewMode).toBe("page")
    act(() => useBoardAppStore.getState().setBoardScope({ boardId: "B" }))
    expect(useBoardAppStore.getState().viewMode).toBe("board")
  })
})
