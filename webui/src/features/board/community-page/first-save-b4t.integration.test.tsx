import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CommunityBoardAuthoring } from "./community-board-authoring"

const mocks = vi.hoisted(() => {
  const snapshot = { accountId: "91b1719b-c5c7-4e51-8083-8d3b23143ee2", boardId: "fc1ca26a-4e76-47d0-81d1-1b9ed7d1c848", rootId: null, publicRead: false }
  const state = { boardId: snapshot.boardId, rootId: null, boardRole: "owner", boardVisibility: "private", canEdit: true, viewMode: "board" }
  const authoring = { current: null as { id: string; version: number } | null, value: null as unknown, conflict: false, data: { rows: () => [{ id: "frame", type: "frame", fields: () => [{ value: "Frame" }] }] } }
  return { snapshot, state, authoring, write: vi.fn(), load: vi.fn(), reconcile: vi.fn(), create: vi.fn(), patch: vi.fn() }
})
vi.mock("@canvas-harness/react", () => ({ useCanvasStore: () => ({}) }))
vi.mock("@/i18n", () => ({ useCopy: () => ({ t: (s: string) => s }) }))
vi.mock("@/components/ui/sheet", async () => {
  const React = await import("react")
  const Context = React.createContext<() => void>(() => {})
  return {
    Sheet: ({ children, onOpenChange }: any) => <Context.Provider value={() => onOpenChange(true)}>{children}</Context.Provider>,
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
  JazzCanvasApiError: class JazzCanvasApiError extends Error {
    status: number
    operation: string
    code: string
    constructor(status: number, operation = "write", code = "") {
      super(code)
      this.status = status
      this.operation = operation
      this.code = code
    }
  },
  writeJazzNote: (...args: unknown[]) => mocks.write(...args), loadJazzCanvas: (...args: unknown[]) => mocks.load(...args),
  createJazzBoardPageFirst: (...args: unknown[]) => mocks.create(...args),
  patchJazzCanvasMarkdown: (...args: unknown[]) => mocks.patch(...args), patchJazzScheduleSupplement: vi.fn(),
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

describe("B4T first-save form integration", () => {
  it("blocks reopening existing Page settings after a successful patch until the confirmed Board catches up", async () => {
    const savedSnapshot = mocks.snapshot
    const savedAuthoring = { current: mocks.authoring.current, value: mocks.authoring.value }
    const configId = "existing-page"
    const older = { template: "catalog", frameId: "frame", prefix: "old existing" }
    const newer = { ...older, prefix: "confirmed newer" }
    mocks.authoring.current = { id: configId, version: 7 }
    mocks.authoring.value = older
    mocks.patch.mockResolvedValueOnce({
      id: configId, boardId: mocks.snapshot.boardId, kind: "node",
      payload: { id: configId, graphUid: mocks.snapshot.boardId, version: 8, type: "note",
        content: { markdown: JSON.stringify(newer) } },
      version: 8, updatedBy: mocks.snapshot.accountId, receiptId: "receipt", eventId: "event",
      previousVersion: 7, replayed: false,
    })
    try {
      const { rerender } = render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      open()
      expect(prefix()).toBe("old existing")
      fireEvent.change(screen.getByRole("textbox", { name: /Title prefix/ }), { target: { value: "confirmed newer" } })
      click("Save view")
      await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1))
      await waitFor(() => expect(screen.queryByRole("button", { name: "Save view" })).toBeNull())
      const configure = screen.getByRole("button", { name: "Configure page" }) as HTMLButtonElement
      expect(configure.disabled).toBe(true)
      fireEvent.click(configure)
      expect(screen.queryByRole("button", { name: "Save view" })).toBeNull()
      mocks.authoring.current = { id: configId, version: 8 }
      mocks.authoring.value = newer
      mocks.snapshot = { ...mocks.snapshot }
      rerender(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      expect((screen.getByRole("button", { name: "Configure page" }) as HTMLButtonElement).disabled).toBe(false)
      click("Configure page")
      expect(prefix()).toBe("confirmed newer")
      expect(mocks.patch).toHaveBeenCalledTimes(1)
      expect(mocks.write).not.toHaveBeenCalled()
      expect(mocks.create).not.toHaveBeenCalled()
    } finally {
      mocks.snapshot = savedSnapshot
      mocks.authoring.current = savedAuthoring.current
      mocks.authoring.value = savedAuthoring.value
    }
  })


  it("removes a mounted first-Save draft when confirmed Viewer supersedes stale authoring chrome", () => {
    const original = mocks.snapshot
    const author = { ...original, nativeRole: "member" as const }
    const viewer = { ...original, nativeRole: "viewer" as const }
    mocks.snapshot = author
    try {
      expect(mocks.state).toMatchObject({ boardRole: "owner", canEdit: true })
      const { rerender } = render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      open(); setDraft("unsent first Save")
      expect(prefix()).toBe("unsent first Save")
      expect(screen.getByRole("button", { name: "Save view" })).toBeTruthy()

      mocks.snapshot = viewer
      rerender(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      expect(mocks.state).toMatchObject({ boardRole: "owner", canEdit: true })
      expect(screen.queryByRole("button", { name: "Page settings" })).toBeNull()
      expect(screen.queryByRole("button", { name: "Save view" })).toBeNull()
      expect(screen.queryByRole("textbox", { name: /Title prefix/ })).toBeNull()
      expect(mocks.write).not.toHaveBeenCalled()
      expect(mocks.create).not.toHaveBeenCalled()
    } finally {
      mocks.snapshot = original
    }
  })

  it("stock explicit-off mount sends exactly one legacy save", async () => {
    render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
    open(); setDraft("stock"); click("Save view")
    await waitFor(() => expect(mocks.write).toHaveBeenCalledTimes(1))
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it("omitted capability is unknown, retains input and never dispatches legacy", async () => {
    render(<CommunityBoardAuthoring />)
    open(); setDraft("unsent"); click("Save view")
    expect((await screen.findByRole("alert")).textContent).toMatch(/capability/i)
    expect(prefix()).toBe("unsent")
    expect(mocks.write).not.toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it("confirmed capability dispatches only the receipt-aware path", async () => {
    mocks.create.mockResolvedValueOnce({ kind: "conflict" })
    const value = { enabled: true as const, boardId: mocks.snapshot.boardId, accountId: mocks.snapshot.accountId, layerId: null }
    render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "confirmed", value }} />)
    open(); setDraft("confirmed"); click("Save view")
    expect((await screen.findByRole("alert")).textContent).toMatch(/configuration changed/i)
    expect(mocks.create).toHaveBeenCalledTimes(1)
    expect(mocks.write).not.toHaveBeenCalled()
    expect(prefix()).toBe("confirmed")
  })

  it("retry after absent read and 409 keeps draft and reports conflict", async () => {
    const { JazzCanvasApiError } = await import("../jazz/jazz-canvas-api")
    mocks.write.mockRejectedValueOnce(new Error("lost response")).mockRejectedValueOnce(new JazzCanvasApiError(409, "write", "VERSION_CONFLICT"))
    mocks.reconcile.mockReturnValue({ result: "absent" })
    render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
    open(); setDraft("retry draft"); click("Save view")
    await screen.findByRole("alert")
    click("Check saved page")
    await screen.findByText(/page was not found/i)
    click("Save view")
    await waitFor(() => expect(mocks.write).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/configuration changed in another window/i))
    expect(prefix()).toBe("retry draft")
    expect((screen.getByRole("button", { name: "Save view" }) as HTMLButtonElement).disabled).toBe(true)
    click("Cancel"); click("Configure page")
    expect(prefix()).toBe("retry draft")
    expect((screen.getByRole("button", { name: "Save view" }) as HTMLButtonElement).disabled).toBe(true)
    click("Save view")
    expect(mocks.write).toHaveBeenCalledTimes(2)
  })

  it("keeps newer unsent input across matching read and form reopen", async () => {
    mocks.write.mockRejectedValueOnce(new Error("lost response"))
    mocks.reconcile.mockReturnValue({ result: "matching", authoring: mocks.authoring })
    render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
    open(); setDraft("sent"); click("Save view")
    await screen.findByRole("alert")
    fireEvent.change(screen.getByRole("textbox", { name: /Title prefix/ }), { target: { value: "newer unsent" } })
    click("Check saved page")
    await screen.findByText(/latest input is still in the form/i)
    expect(prefix()).toBe("newer unsent")
    click("Cancel"); click("Configure page")
    expect(prefix()).toBe("newer unsent")
    expect(mocks.write).toHaveBeenCalledTimes(1)
  })
})
