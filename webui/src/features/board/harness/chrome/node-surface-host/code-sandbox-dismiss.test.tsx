// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { setNodeSurfaceNavigator, useBoardAppStore } from "../../store/board-app-store"
import { NodeSurfaceHost } from "./host"

const fixture = vi.hoisted(() => {
  const snapshot = () => ({ id: "code-card", content: "# previous", data: { version: 3 } })
  let current: ReturnType<typeof snapshot> | undefined
  return {
    reset: () => { current = snapshot() },
    get: (id: string) => current?.id === id ? current : undefined,
    set: (patch: Partial<ReturnType<typeof snapshot>>) => { if (current) current = { ...current, ...patch } },
    write: vi.fn(),
    updateNote: vi.fn(),
    execute: vi.fn(),
  }
})

vi.mock("@canvas-harness/react", () => ({
  useCanvasStore: () => ({ getNode: fixture.get, updateNode: fixture.write }),
  useNode: fixture.get,
}))
vi.mock("@/features/board/api/update-note", () => ({ updateNote: fixture.updateNote }))
vi.mock("@/features/board/api/execute-code-note", () => ({
  DEFAULT_CODE_LANGUAGE: "python",
  isRunnable: () => true,
  executeCodeNote: fixture.execute,
}))
vi.mock("@/features/board/components/flow/code-area", () => ({
  CodeArea: ({ value, onChange }: { value: string; onChange: (value: string) => void }) =>
    <textarea aria-label="Code source" value={value} onChange={(event) => onChange(event.target.value)} />,
}))
vi.mock("@/components/ui/select", () => ({
  Select: () => null,
  SelectContent: () => null,
  SelectItem: () => null,
  SelectTrigger: () => null,
  SelectValue: () => null,
}))
vi.mock("./applet-panel", () => ({ AppletPanel: () => null }))
vi.mock("./mini-app-panel", () => ({ MiniAppPanel: () => null }))
vi.mock("./sheet-panel", () => ({ SheetPanel: () => null }))
vi.mock("./widget-panel", () => ({ WidgetPanel: () => null }))

describe("saved Jazz code draft dismissal", () => {
  const navigate = vi.fn()
  beforeEach(() => {
    vi.useFakeTimers()
    fixture.reset()
    fixture.write.mockImplementation((_id: string, patch: { content: string }) => fixture.set(patch))
    useBoardAppStore.getState().setBoardScope({ boardId: "board", rootId: "folder" })
    useBoardAppStore.getState().openNodeSurface("code-card", "code-sandbox")
    setNodeSurfaceNavigator(() => {}, navigate)
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.clearAllMocks()
    setNodeSurfaceNavigator(() => {}, () => {})
    useBoardAppStore.getState().setBoardScope({})
  })

  it.each(["button", "Escape", "backdrop", "breadcrumb"])("flushes once before %s dismissal", (via) => {
    const { container } = render(<NodeSurfaceHost jazzMode />)
    const source = screen.getByRole("textbox", { name: "Code source" })
    fireEvent.change(source, { target: { value: "# updated" } })
    expect(fixture.write).not.toHaveBeenCalled()

    if (via === "button") fireEvent.click(screen.getByRole("button", { name: "Close" }))
    else if (via === "Escape") fireEvent.keyDown(window, { key: "Escape" })
    else if (via === "backdrop") {
      const backdrop = container.querySelector("div[aria-hidden=true]")
      if (!backdrop) throw Error("Backdrop is missing")
      fireEvent.click(backdrop)
    } else act(() => useBoardAppStore.getState().closeNodeSurface())

    expect(fixture.write).toHaveBeenCalledExactlyOnceWith("code-card", { content: "# updated" })
    expect(navigate).toHaveBeenCalledExactlyOnceWith("board")
    expect(fixture.write.mock.invocationCallOrder[0]).toBeLessThan(navigate.mock.invocationCallOrder[0])
    act(() => vi.advanceTimersByTime(250))
    expect(fixture.write).toHaveBeenCalledTimes(1)
    expect(fixture.updateNote).not.toHaveBeenCalled()
    expect(fixture.execute).not.toHaveBeenCalled()
  })

  it("does not overwrite a newer canvas revision during dismissal", () => {
    render(<NodeSurfaceHost jazzMode />)
    fireEvent.change(screen.getByRole("textbox", { name: "Code source" }), { target: { value: "# local" } })
    fixture.set({ content: "# peer", data: { version: 4 } })
    fireEvent.click(screen.getByRole("button", { name: "Close" }))
    expect(fixture.write).not.toHaveBeenCalled()
    expect(fixture.get("code-card")?.content).toBe("# peer")
  })
})
