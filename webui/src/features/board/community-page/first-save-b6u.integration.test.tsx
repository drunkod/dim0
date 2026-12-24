import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CommunityBoardAuthoring } from "./community-board-authoring"

const mocks = vi.hoisted(() => {
  const snapshot = { accountId: "91b1719b-c5c7-4e51-8083-8d3b23143ee2", boardId: "fc1ca26a-4e76-47d0-81d1-1b9ed7d1c848", rootId: null, publicRead: false }
  const state = { boardId: snapshot.boardId, rootId: null, boardRole: "owner", boardVisibility: "private", canEdit: true, viewMode: "board" }
  const authoring = { current: null, value: null, conflict: false, data: { rows: () => [{ id: "frame", type: "frame", fields: () => [{ value: "Frame" }] }] } }
  return { snapshot, state, authoring, write: vi.fn(), load: vi.fn(), reconcile: vi.fn(), create: vi.fn() }
})
vi.mock("@canvas-harness/react", () => ({ useCanvasStore: () => ({}) }))
vi.mock("@/i18n", async importOriginal => ({
  ...await importOriginal<typeof import("@/i18n")>(),
  useCopy: () => ({ t: (s: string) => s, language: "en" }),
}))
vi.mock("@/components/ui/sheet", async () => {
  const React = await import("react")
  const Context = React.createContext<() => void>(() => {})
  return {
    Sheet: ({ children, open, onOpenChange }: any) => <Context.Provider value={() => onOpenChange(!open)}>{children}</Context.Provider>,
    SheetTrigger: ({ children }: any) => <button onClick={React.useContext(Context)}>{children}</button>,
    SheetContent: ({ children }: any) => <div>{children}</div>,
    SheetHeader: ({ children }: any) => <div>{children}</div>,
    SheetTitle: ({ children }: any) => <div>{children}</div>,
  }
})
vi.mock("../harness/store/board-app-store", () => {
  const useBoardAppStore = Object.assign((selector: any) => selector(mocks.state), { getState: () => mocks.state })
  return { useBoardAppStore }
})
vi.mock("../view-data/confirmed-board", () => ({ useConfirmedBoardProjection: () => mocks.snapshot, readConfirmedBoardProjection: () => mocks.snapshot }))
vi.mock("./authoring", () => ({
  configurationId: async () => "page-id", configurationTitle: "Page", readAuthoring: () => mocks.authoring,
  readEventEditor: () => null, sameConfiguration: () => true, validatedBody: (value: unknown) => JSON.stringify(value),
}))
vi.mock("../jazz/jazz-canvas-api", () => ({
  JazzCanvasApiError: class JazzCanvasApiError extends Error { status: number; operation: string; code: string; constructor(status: number, operation = "write", code = "") { super(code); this.status = status; this.operation = operation; this.code = code } },
  writeJazzNote: (...args: unknown[]) => mocks.write(...args), loadJazzCanvas: (...args: unknown[]) => mocks.load(...args),
  createJazzBoardPageFirst: (...args: unknown[]) => mocks.create(...args),
  patchJazzCanvasMarkdown: vi.fn(), patchJazzScheduleSupplement: vi.fn(),
}))
vi.mock("./first-save-reconciliation", async (importOriginal) => ({
  ...await importOriginal<typeof import("./first-save-reconciliation")>(),
  reconcileFirstPageSave: (...args: unknown[]) => mocks.reconcile(...args),
}))
vi.mock("./preview-control", () => ({ CommunityPreviewControl: () => null }))
vi.mock("./queue-rank-editor", () => ({ QueueRankSection: () => null }))
vi.mock("./event-editor", () => ({ CommunityEventEditor: () => null }))
vi.mock("./template-transfer", () => ({ CommunityTemplateTransfer: () => null }))

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }))
function open() { click("Page settings"); click("Configure page") }
function setDraft(prefix: string) {
  fireEvent.change(screen.getByRole("combobox", { name: "Template" }), { target: { value: "catalog" } })
  fireEvent.change(screen.getByRole("combobox", { name: "Frame" }), { target: { value: "frame" } })
  fireEvent.change(screen.getByRole("textbox", { name: /Title prefix/ }), { target: { value: prefix } })
}
const prefix = () => (screen.getByRole("textbox", { name: /Title prefix/ }) as HTMLInputElement).value
beforeEach(() => { vi.clearAllMocks(); mocks.load.mockResolvedValue({}); mocks.write.mockResolvedValue({}) })
afterEach(cleanup)

describe("B6U retained draft in the mounted form", () => {
  it("reopens the input edited after a matching reconciliation check", async () => {
    mocks.write.mockRejectedValueOnce(new Error("lost response"))
    mocks.reconcile.mockReturnValue({ result: "matching", authoring: mocks.authoring })
    render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
    open()
    setDraft("sent")
    click("Save view")
    await screen.findByRole("alert")
    click("Check saved page")
    await screen.findByText(/latest input is still in the form/i)
    fireEvent.change(screen.getByRole("textbox", { name: /Title prefix/ }), { target: { value: "edited after check" } })
    expect(prefix()).toBe("edited after check")
    click("Close and keep draft")
    click("Configure page")
    expect(prefix()).toBe("edited after check")
    expect(mocks.write).toHaveBeenCalledTimes(1)
  })

  it("does not erase a newer generation when an older save finishes after reopening", async () => {
    let finish: () => void = () => { throw new Error("save did not start") }
    const pending = new Promise<void>(resolve => { finish = resolve })
    mocks.write.mockReturnValueOnce(pending)
    render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
    open()
    setDraft("old")
    click("Save view")
    await waitFor(() => expect(mocks.write).toHaveBeenCalledTimes(1))
    click("Page settings")
    click("Page settings")
    click("Configure page")
    setDraft("new generation")
    expect(prefix()).toBe("new generation")
    await act(async () => { finish(); await pending })
    expect(prefix()).toBe("new generation")
    click("Close and keep draft")
    click("Configure page")
    expect(prefix()).toBe("new generation")
    expect(mocks.write).toHaveBeenCalledTimes(1)
  })
})
