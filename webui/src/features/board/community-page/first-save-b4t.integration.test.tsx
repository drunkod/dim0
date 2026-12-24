import { createHash } from "node:crypto"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CommunityBoardAuthoring } from "./community-board-authoring"
import { JazzCanvasApiError, type JazzCanvasPatchReceipt, type JazzCanvasRecord } from "../jazz/jazz-canvas-api"

const mocks = vi.hoisted(() => {
  const snapshot = { accountId: "91b1719b-c5c7-4e51-8083-8d3b23143ee2", boardId: "fc1ca26a-4e76-47d0-81d1-1b9ed7d1c848", rootId: null, publicRead: false }
  const state = { boardId: snapshot.boardId, rootId: null, boardRole: "owner", boardVisibility: "private", canEdit: true, viewMode: "board" }
  const authoring = { current: null as JazzCanvasRecord | null, value: null as unknown, conflict: false, data: { rows: () => [{ id: "frame", type: "frame", fields: () => [{ value: "Frame" }] }] } }
  return { snapshot, state, authoring, eventEditor: null as ReturnType<typeof import("./authoring").readEventEditor>, write: vi.fn(), load: vi.fn(), reconcile: vi.fn(), create: vi.fn(), patch: vi.fn() }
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
vi.mock("./authoring", async (importOriginal) => {
  const { sameConfiguration } = await importOriginal<typeof import("./authoring")>()
  return {
    configurationId: async () => "page-id", configurationTitle: "Page", readAuthoring: () => ({ ...mocks.authoring }),
    readEventEditor: () => mocks.eventEditor, sameConfiguration, validatedBody: (value: unknown) => JSON.stringify(value),
  }
})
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
vi.mock("./template-transfer", () => ({ CommunityTemplateTransfer: () => null }))

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }))
function open() { click("Page settings"); click("Configure page") }
function setDraft(prefix: string) {
  fireEvent.change(screen.getByRole("combobox", { name: "Template" }), { target: { value: "catalog" } })
  fireEvent.change(screen.getByRole("combobox", { name: "Frame" }), { target: { value: "frame" } })
  fireEvent.change(screen.getByRole("textbox", { name: /Title prefix/ }), { target: { value: prefix } })
}
const prefix = () => (screen.getByRole("textbox", { name: /Title prefix/ }) as HTMLInputElement).value
beforeEach(() => {
  vi.clearAllMocks()
  mocks.patch.mockReset()
  mocks.load.mockResolvedValue({}); mocks.write.mockResolvedValue({})
})
afterEach(cleanup)


// readAuthoring returns a canonical JazzCanvasRecord; the summary also reads
// its payload. Keep fixture shape faithful rather than omitting required fields.
function configRecord(id: string, version: number, value: unknown): JazzCanvasRecord {
  const { boardId, accountId } = mocks.snapshot
  return { id, boardId, kind: "node", version, updatedBy: accountId,
    payload: { id, graphUid: boardId, version, type: "note", style: { type: "text" },
      label: { markdown: "DIM0 Community Page" }, content: { markdown: JSON.stringify(value) } } }
}
// Independent implementation of the ordinary server's receipt UUID derivation;
// do not let the test echo a UUID that was never tied to the dispatched command.
function receiptUuid(...parts: string[]) {
  const b = createHash("sha256").update(parts.join("\0")).digest().subarray(0, 16)
  b[6] = (b[6] & 15) | 80; b[8] = (b[8] & 63) | 128
  const h = b.toString("hex")
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-")
}
function exactReceipt(args: unknown[], replayed = false): JazzCanvasPatchReceipt {
  const [boardId, id, previousVersion, requestId, patch, accountId] =
    args as [string, string, number, string, { content_markdown: string }, string]
  const version = previousVersion + 1
  const receiptId = receiptUuid("dim0:canvas-patch:receipt:v1", boardId, accountId, requestId)
  return { id, boardId, kind: "node", version, updatedBy: accountId,
    payload: { id, graphUid: boardId, version, type: "note",
      style: { type: "text" }, content: { markdown: patch.content_markdown } },
    receiptId, eventId: receiptUuid("dim0:canvas-patch:event:v1", receiptId), previousVersion, replayed }
}
const existingNoteId = "18b1719bc5c74e5180838d3b23143ee2"
const priorExisting = { template: "catalog", frameId: "frame", prefix: "saved v8" }
const sentExisting = { ...priorExisting, prefix: "sent to board" }
const newerExisting = { ...priorExisting, prefix: "newer unsent draft" }
const configure = () => screen.getByRole("button", { name: "Configure page" }) as HTMLButtonElement
const save = () => screen.getByRole("button", { name: "Save view" }) as HTMLButtonElement
const setPrefix = (value: string) => fireEvent.change(screen.getByRole("textbox", { name: /Title prefix/ }), { target: { value } })

function existingV8() {
  const priorSnapshot = mocks.snapshot
  const prior = { current: mocks.authoring.current, value: mocks.authoring.value }
  const confirm = (version: number, value: typeof priorExisting) => {
    mocks.authoring.current = configRecord(existingNoteId, version, value)
    mocks.authoring.value = value
    mocks.snapshot = { ...mocks.snapshot }
  }
  confirm(8, priorExisting)
  return {
    confirm,
    restore: () => { mocks.snapshot = priorSnapshot; Object.assign(mocks.authoring, prior) },
    receipt: (): JazzCanvasPatchReceipt => exactReceipt(mocks.patch.mock.calls.at(-1)!),
  }
}

function openRideEditor() {
  const original = mocks.snapshot
  const originalState = mocks.state
  const originalAuthoring = { current: mocks.authoring.current, value: mocks.authoring.value }
  const originalEditor = mocks.eventEditor
  const prior = { template: "schedule", frameId: "frame", timeZone: "Asia/Yekaterinburg" }
  const ride = { id: "ride", title: "Ride", version: 3, markdown: "Начало: 2027-01-15T10:00:00+05:00\n\nOld note" }
  const other = { ...ride, id: "other", title: "Another ride" }
  const publish = (role: "owner" | "member" | "viewer" = "owner", event: typeof ride | null = ride, configVersion = 8) => {
    mocks.snapshot = { ...mocks.snapshot, nativeRole: role } as typeof mocks.snapshot
    mocks.authoring.current = configRecord(existingNoteId, configVersion, prior)
    mocks.authoring.value = prior
    mocks.eventEditor = { template: "schedule", timeZone: prior.timeZone, choices: event ? [event, other] : [other] }
  }
  publish()
  const view = render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
  click("Page settings"); click("Edit event")
  fireEvent.change(screen.getByLabelText("Event"), { target: { value: ride.id } })
  const time = () => screen.getByLabelText<HTMLInputElement>("Scheduled start")
  fireEvent.change(time(), { target: { value: "2027-01-15T10:30" } })
  const saveEventButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save event" })
  return { view, publish, ride, other, time, saveEventButton, redraw: () => view.rerender(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />), restore: () => {
    mocks.snapshot = original; mocks.state = originalState; Object.assign(mocks.authoring, originalAuthoring); mocks.eventEditor = originalEditor
  } }
}

describe("Ordinary event write outcome", () => {
  it("rejects a confirmed Viewer before dispatch even while the mounted chrome still says owner", async () => {
    const f = openRideEditor()
    try {
      f.publish("viewer") // canonical producer publishes before the stale chrome updates/render
      click("Save event")
      await waitFor(() => expect(mocks.patch).not.toHaveBeenCalled())
      expect(await screen.findByText("Event editing access or the active board changed.")).toBeTruthy()
      expect(f.time().value).toContain("10:30")
    } finally { f.restore() }
  })
  it("does not offer a fresh Save or drop the attempted time after transport loss, reselection, event close and sheet close", async () => {
    mocks.patch.mockRejectedValue(new TypeError("Failed to fetch"))
    const f = openRideEditor()
    try {
      click("Save event")
      await waitFor(() => expect(screen.getByText(/original event save is unconfirmed/i)).toBeTruthy())
      expect(f.time().value).toContain("10:30")
      expect(f.saveEventButton().disabled).toBe(true)
      fireEvent.submit(screen.getByRole("form", { name: "Event editor" }))
      fireEvent.change(screen.getByLabelText("Event"), { target: { value: f.other.id } })
      expect(f.time().value).toContain("10:30")
      click("Cancel"); click("Edit event")
      expect(f.time().value).toContain("10:30")
      expect(f.saveEventButton().disabled).toBe(true)
      click("Page settings"); click("Page settings"); click("Edit event")
      expect(f.time().value).toContain("10:30")
      expect(f.saveEventButton().disabled).toBe(true)
      fireEvent.submit(screen.getByRole("form", { name: "Event editor" }))
      expect(mocks.patch).toHaveBeenCalledTimes(1)
    } finally { f.restore() }
  })
  it("retries only the exact command and waits for the confirmed projection after a verified receipt", async () => {
    mocks.patch.mockRejectedValueOnce(new TypeError("Lost acknowledgement"))
      .mockImplementationOnce(async (...args) => exactReceipt(args, true))
    const f = openRideEditor()
    try {
      click("Save event")
      const retry = await screen.findByRole("button", { name: "Retry original event save" })
      const original = mocks.patch.mock.calls[0]
      fireEvent.click(retry)
      await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(2))
      expect(mocks.patch.mock.calls[1]).toEqual(original)
      expect(await screen.findByText(/waiting for the saved event on the board/i)).toBeTruthy()
      expect(f.saveEventButton().disabled).toBe(true)
      const body = original[4].content_markdown as string
      f.publish("owner", { ...f.ride, version: 4, markdown: body }); f.redraw()
      expect(await screen.findByText(/original event save was confirmed/i)).toBeTruthy()
      expect(f.saveEventButton().disabled).toBe(true) // old form still needs explicit reselect
      fireEvent.change(screen.getByLabelText("Event"), { target: { value: f.ride.id } })
      expect(f.saveEventButton().disabled).toBe(false)
    } finally { f.restore() }
  })
  it("does not confuse a receipt mismatch or later unrelated Board version with a proven event save", async () => {
    mocks.patch.mockImplementationOnce(async (...args) => ({ ...exactReceipt(args), receiptId: "foreign-receipt" }))
    const f = openRideEditor()
    try {
      click("Save event")
      await screen.findByRole("button", { name: "Retry original event save" })
      f.publish("owner", { ...f.ride, version: 4 }); f.redraw()
      expect(f.saveEventButton().disabled).toBe(true)
      expect(screen.getByText(/original event save is unconfirmed/i)).toBeTruthy()
      mocks.patch.mockRejectedValueOnce(new JazzCanvasApiError(409,"patch","Canvas version conflict"))
      fireEvent.click(screen.getByRole("button", { name: "Retry original event save" }))
      await waitFor(() => expect(screen.queryByRole("button", { name: "Retry original event save" })).toBeNull())
      expect(screen.getByText(/save not confirmed/i)).toBeTruthy()
      expect(f.saveEventButton().disabled).toBe(true)
      expect(mocks.patch).toHaveBeenCalledTimes(2)
    } finally { f.restore() }
  })
  it("keeps the captured time-zone and draft when the configuration is replaced and never dispatches a stale retry", async () => {
    mocks.patch.mockRejectedValueOnce(new TypeError("Lost acknowledgement"))
    const f = openRideEditor()
    try {
      click("Save event")
      const retry = await screen.findByRole("button", { name: "Retry original event save" })
      f.publish("owner", f.ride, 9)
      fireEvent.click(retry) // live pre-dispatch check; rendered old control
      expect(mocks.patch).toHaveBeenCalledTimes(1)
      mocks.eventEditor = { template: "chronicle", timeZone: "UTC", choices: [] }
      f.redraw()
      expect(screen.queryByRole("button", {name: "Retry original event save"})).toBeNull()
      click("Cancel"); click("Edit event")
      // The mocked copy function returns keys, not localized parameters. The
      // retained time's wall-clock value and Schedule fields prove the old zone/template.
      expect(screen.queryByLabelText("Phase")).toBeNull()
      expect(f.time().value).toContain("10:30")
      expect(f.time().readOnly).toBe(true)
      expect(f.saveEventButton().disabled).toBe(true)
      expect(mocks.patch).toHaveBeenCalledTimes(1)
    } finally { f.restore() }
  })
  it("rejects original replay from stale chrome after the live role changes to Viewer", async () => {
    mocks.patch.mockRejectedValueOnce(new TypeError("Lost acknowledgement"))
    const f = openRideEditor()
    try {
      click("Save event")
      const retry = await screen.findByRole("button", { name: "Retry original event save" })
      f.publish("viewer")
      fireEvent.click(retry)
      expect(mocks.patch).toHaveBeenCalledTimes(1)
      f.redraw()
      expect(screen.queryByRole("form", { name: "Event editor" })).toBeNull()
    } finally { f.restore() }
  })
  it("accepts a faithful first receipt and does not permit new commands while its projection is behind", async () => {
    mocks.patch.mockImplementationOnce(async (...args) => exactReceipt(args))
    const f = openRideEditor()
    try {
      click("Save event")
      await screen.findByText(/waiting for the saved event on the board/i)
      await waitFor(() => expect(screen.queryByRole("form", { name: "Event editor" })).toBeNull())
      click("Edit event")
      expect(f.saveEventButton().disabled).toBe(true)
      fireEvent.submit(screen.getByRole("form", { name: "Event editor" }))
      expect(mocks.patch).toHaveBeenCalledTimes(1)
      const body = mocks.patch.mock.calls[0][4].content_markdown as string
      f.publish("owner", { ...f.ride, version: 4, markdown: body }); f.redraw()
      expect(await screen.findByText(/original event save was confirmed/i)).toBeTruthy()
      expect(f.saveEventButton().disabled).toBe(true)
      fireEvent.change(screen.getByLabelText("Event"), { target: { value: f.ride.id } })
      expect(f.saveEventButton().disabled).toBe(false)
    } finally { f.restore() }
  })
  it.each(["configuration", "removed prior event"] as const)("never reopens a settled acknowledged attempt after %s changes", async change => {
    mocks.patch.mockImplementation(async (...args) => exactReceipt(args))
    const f = openRideEditor()
    try {
      click("Save event")
      await screen.findByText(/waiting for the saved event on the board/i)
      await waitFor(() => expect(screen.queryByRole("form", { name: "Event editor" })).toBeNull())
      const original = mocks.patch.mock.calls[0]
      const committed = { ...f.ride, version: 4, markdown: original[4].content_markdown as string }
      // The keyed owner must see the separately confirmed row even with the sheet closed.
      click("Page settings")
      f.publish("owner", committed); f.redraw()
      f.publish("owner", change === "configuration" ? committed : null, 9); f.redraw()
      click("Page settings")
      expect(screen.queryByText(/reload the board before editing again/i)).toBeNull()
      click("Edit event")
      fireEvent.change(screen.getByLabelText("Event"), { target: { value: f.other.id } })
      fireEvent.change(f.time(), { target: { value: "2027-01-15T11:30" } })
      expect(f.saveEventButton().disabled).toBe(false)
      expect(mocks.patch).toHaveBeenCalledTimes(1)
      click("Save event")
      await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(2))
      const next = mocks.patch.mock.calls[1]
      expect(next[1]).toBe(f.other.id)
      expect(next[2]).toBe(f.other.version)
      expect(next[3]).not.toBe(original[3])
      expect(next[4].content_markdown).toContain("06:30:00Z")
      await waitFor(() => expect(screen.queryByRole("form", { name: "Event editor" })).toBeNull())
    } finally { f.restore() }
  })

  it("keeps a definitive rejection settled after a fresh row and later configuration/removal", async () => {
    mocks.patch.mockRejectedValueOnce(new JazzCanvasApiError(409,"patch","Canvas version conflict"))
      .mockImplementation(async (...args) => exactReceipt(args))
    const f = openRideEditor()
    try {
      click("Save event")
      await screen.findByText(/event changed in another window/i)
      expect(f.time().value).toContain("10:30")
      expect(f.saveEventButton().disabled).toBe(true)
      click("Cancel"); click("Page settings")
      // Rejection alone is insufficient; first observe a newer canonical eligible event.
      f.publish("owner", { ...f.ride, version: 4 }); f.redraw()
      f.publish("owner", null, 9); f.redraw()
      click("Page settings"); click("Edit event")
      expect(screen.queryByText(/original event save was confirmed/i)).toBeNull()
      fireEvent.change(screen.getByLabelText("Event"), { target: { value: f.other.id } })
      fireEvent.change(f.time(), { target: { value: "2027-01-15T11:30" } })
      expect(f.saveEventButton().disabled).toBe(false)
      expect(mocks.patch).toHaveBeenCalledTimes(1)
      click("Save event")
      await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(2))
      expect(mocks.patch.mock.calls[1][1]).toBe(f.other.id)
      expect(mocks.patch.mock.calls[1][3]).not.toBe(mocks.patch.mock.calls[0][3])
      await waitFor(() => expect(screen.queryByRole("form", { name: "Event editor" })).toBeNull())
    } finally { f.restore() }
  })

  it.each(["acknowledged", "rejected", "unknown", "blocked"] as const)("never settles %s from a changed context without the required evidence", async kind => {
    if (kind === "acknowledged") mocks.patch.mockImplementationOnce(async (...args) => exactReceipt(args))
    else if (kind === "rejected") mocks.patch.mockRejectedValueOnce(new JazzCanvasApiError(409,"patch","Canvas version conflict"))
    else {
      mocks.patch.mockRejectedValueOnce(new TypeError("Lost acknowledgement"))
      if (kind === "blocked") mocks.patch.mockRejectedValueOnce(new JazzCanvasApiError(409,"patch","Canvas version conflict"))
    }
    const f = openRideEditor()
    try {
      click("Save event")
      if (kind === "acknowledged") {
        await screen.findByText(/waiting for the saved event on the board/i)
        await waitFor(() => expect(screen.queryByRole("form", { name: "Event editor" })).toBeNull())
      } else if (kind === "rejected") {
        await screen.findByText(/event changed in another window/i)
        click("Cancel")
      } else {
        const retry = await screen.findByRole("button", { name: "Retry original event save" })
        if (kind === "blocked") {
          fireEvent.click(retry)
          await waitFor(() => expect(screen.queryByRole("button", { name: "Retry original event save" })).toBeNull())
        }
        click("Cancel")
      }
      click("Page settings")
      const body = mocks.patch.mock.calls[0][4].content_markdown as string
      // Even matching bytes at the next version are not enough to settle unknown/blocked.
      // Ack/rejected must first observe the required row in the eligible original context.
      if (kind === "unknown" || kind === "blocked") {
        f.publish("owner", { ...f.ride, version: 4, markdown: body }); f.redraw()
      }
      f.publish("owner", { ...f.ride, version: 4, markdown: body }, 9); f.redraw()
      click("Page settings"); click("Edit event")
      expect(f.time().value).toContain("10:30")
      expect(f.saveEventButton().disabled).toBe(true)
      expect(screen.queryByRole("button", { name: "Retry original event save" })).toBeNull()
      fireEvent.submit(screen.getByRole("form", { name: "Event editor" }))
      expect(mocks.patch).toHaveBeenCalledTimes(kind === "blocked" ? 2 : 1)
    } finally { f.restore() }
  })

  it("treats a documented first version rejection separately from an unknown ACK", async () => {
    mocks.patch.mockRejectedValueOnce(new JazzCanvasApiError(409,"patch","Canvas version conflict"))
    const f = openRideEditor()
    try {
      click("Save event")
      await screen.findByText(/event changed in another window/i)
      expect(screen.queryByRole("button", { name: "Retry original event save" })).toBeNull()
      expect(f.saveEventButton().disabled).toBe(true)
      fireEvent.submit(screen.getByRole("form", { name: "Event editor" }))
      expect(mocks.patch).toHaveBeenCalledTimes(1)
      f.publish("owner", { ...f.ride, version: 4 }); f.redraw()
      fireEvent.change(screen.getByLabelText("Event"), { target: { value: f.ride.id } })
      expect(f.saveEventButton().disabled).toBe(false)
    } finally { f.restore() }
  })
})

describe("B4T first-save form integration", () => {
  it("blocks a mounted event draft after the confirmed Page configuration changes; reopening takes the fresh context", async () => {
    const savedSnapshot = mocks.snapshot
    const savedAuthoring = { current: mocks.authoring.current, value: mocks.authoring.value }
    const savedEditor = mocks.eventEditor
    const prior = { template: "schedule", frameId: "frame", timeZone: "Asia/Yekaterinburg" }
    const latest = { ...prior, timeZone: "UTC" }
    const event = { id: "event", version: 3, title: "Ride", markdown: "Начало: 2027-01-15T10:00:00+05:00\n\nOld note" }
    const newerEvent = { ...event, version: 4, markdown: "Начало: 2027-01-15T06:00:00Z\n\nNew note" }
    const confirm = (version: number, config: typeof prior, choice: typeof event) => {
      mocks.authoring.current = configRecord(existingNoteId, version, config)
      mocks.authoring.value = config
      mocks.eventEditor = { template: "schedule", timeZone: config.timeZone, choices: [choice] }
      mocks.snapshot = { ...mocks.snapshot }
    }
    confirm(8, prior, event)
    try {
      const { rerender } = render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      click("Page settings"); click("Edit event")
      const description = () => screen.getByLabelText<HTMLTextAreaElement>("Description")
      fireEvent.change(description(), { target: { value: "My old-context draft" } })
      confirm(9, latest, newerEvent)
      rerender(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      expect(screen.getByLabelText<HTMLInputElement>("Scheduled start").value).toMatch(/^2027-01-15T10:00(?::00)?$/)
      expect(description().value).toBe("My old-context draft")
      expect(screen.getByLabelText<HTMLSelectElement>("Event").disabled).toBe(true)
      expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save event" }).disabled).toBe(true)
      expect(screen.getByRole("status").textContent).toContain("Close the form and open it again")
      fireEvent.submit(screen.getByRole("form", { name: "Event editor" }))
      expect(mocks.patch).not.toHaveBeenCalled()
      expect(description().value).toBe("My old-context draft")
      click("Cancel"); click("Edit event")
      expect(screen.getByLabelText<HTMLInputElement>("Scheduled start").value).toMatch(/^2027-01-15T06:00(?::00)?$/)
      expect(description().value).toContain("New note")
      expect(screen.getByLabelText<HTMLSelectElement>("Event").disabled).toBe(false)
      expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save event" }).disabled).toBe(false)
      fireEvent.change(description(), { target: { value: "Fresh view edit" } })
      click("Save event")
      await waitFor(() => expect(mocks.patch).toHaveBeenCalledOnce())
      expect(mocks.patch.mock.calls[0].slice(0, 3)).toEqual([mocks.snapshot.boardId, event.id, 4])
    } finally {
      mocks.snapshot = savedSnapshot; Object.assign(mocks.authoring, savedAuthoring); mocks.eventEditor = savedEditor
    }
  })

  it("blocks reopening existing Page settings after a successful patch until the confirmed Board catches up", async () => {
    const savedSnapshot = mocks.snapshot
    const savedAuthoring = { current: mocks.authoring.current, value: mocks.authoring.value }
    const configId = "38b1719bc5c74e5180838d3b23143ee2"
    const older = { template: "catalog", frameId: "frame", prefix: "old existing" }
    const newer = { ...older, prefix: "confirmed newer" }
    mocks.authoring.current = configRecord(configId, 7, older)
    mocks.authoring.value = older
    mocks.patch.mockImplementationOnce(async (...args) => exactReceipt(args))
    try {
      const { rerender } = render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      open()
      expect(prefix()).toBe("old existing")
      fireEvent.change(screen.getByRole("textbox", { name: /Title prefix/ }), { target: { value: "confirmed newer" } })
      click("Save view")
      await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1))
      // Await the closed editor, not just the temporary Saving… button label.
      const configure = await screen.findByRole<HTMLButtonElement>("button", { name: "Configure page" })
      expect(configure.disabled).toBe(true)
      fireEvent.click(configure)
      expect(screen.queryByRole("button", { name: "Save view" })).toBeNull()
      mocks.authoring.current = configRecord(configId, 8, newer)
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


  // QA UNRUN on this base; existing-update source is reviewed independently.
  it("keeps a reopened existing Page draft and sends no second update before ACK and confirmed revision", async () => {
    const existing = existingV8()
    let acknowledge!: (value: JazzCanvasPatchReceipt) => void
    const pending = new Promise<JazzCanvasPatchReceipt>(resolve => { acknowledge = resolve })
    mocks.patch.mockReturnValueOnce(pending).mockImplementationOnce(async (...args) => exactReceipt(args))
    try {
      const { rerender } = render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      open()
      expect(prefix()).toBe(priorExisting.prefix)
      setPrefix(sentExisting.prefix)
      click("Save view")
      await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1))
      expect(mocks.patch).toHaveBeenCalledWith(
        mocks.snapshot.boardId, existingNoteId, 8, expect.any(String),
        { content_markdown: JSON.stringify(sentExisting) }, mocks.snapshot.accountId,
      )

      click("Page settings")
      expect(screen.queryByRole("form", { name: "Page settings" })).toBeNull()
      click("Page settings")
      expect(configure().disabled).toBe(false)
      click("Configure page")
      expect(prefix()).toBe(sentExisting.prefix)
      setPrefix(newerExisting.prefix)
      expect(screen.getByRole("status").textContent).toBe("Saving…")
      expect(save().disabled).toBe(true)
      fireEvent.submit(screen.getByRole("form", { name: "Page settings" }))
      expect(mocks.patch).toHaveBeenCalledTimes(1)

      await act(async () => { acknowledge(existing.receipt()); await pending })
      await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Loading…"))
      expect(prefix()).toBe(newerExisting.prefix)
      expect(save().disabled).toBe(true)
      fireEvent.submit(screen.getByRole("form", { name: "Page settings" }))
      expect(mocks.patch).toHaveBeenCalledTimes(1)

      // Independent v9 projection describes the acknowledged Save, not the newer draft.
      existing.confirm(9, sentExisting)
      rerender(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      await act(async () => { await Promise.resolve() })
      expect(prefix()).toBe(newerExisting.prefix)
      expect(save().disabled).toBe(false)
      expect(mocks.patch).toHaveBeenCalledTimes(1)

      click("Save view")
      await waitFor(() => expect(mocks.patch).toHaveBeenNthCalledWith(
        2, mocks.snapshot.boardId, existingNoteId, 9, expect.any(String),
        { content_markdown: JSON.stringify(newerExisting) }, mocks.snapshot.accountId,
      ))
      await act(async () => { await Promise.resolve() })
      expect(mocks.patch).toHaveBeenCalledTimes(2)
      expect(mocks.write).not.toHaveBeenCalled()
      expect(mocks.create).not.toHaveBeenCalled()
    } finally { existing.restore() }
  })

  it.each(["wrong Note", "link kind", "wrong receipt", "wrong actor", "wrong body"] as const)("does not treat a mismatched existing Page ACK as committed (%s)", async mismatch => {
    const existing = existingV8()
    mocks.patch.mockImplementationOnce(async (...args) => {
      const receipt = exactReceipt(args)
      if (mismatch === "wrong Note") return { ...receipt, id: "28b1719bc5c74e5180838d3b23143ee2" }
      if (mismatch === "link kind") return { ...receipt, kind: "link" }
      if (mismatch === "wrong receipt") return { ...receipt, receiptId: "95af7d25-fd55-465d-87eb-20e4afff802b" }
      if (mismatch === "wrong actor") return { ...receipt, updatedBy: "different actor" }
      return { ...receipt, payload: { ...receipt.payload, content: { markdown: "different body" } } }
    })
    try {
      render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      open()
      setPrefix(sentExisting.prefix)
      click("Save view")
      expect((await screen.findByRole("alert")).textContent).toContain(
        "Could not verify the saved page. Your input is still in the form.",
      )
      expect(prefix()).toBe(sentExisting.prefix)
      expect(save().disabled).toBe(true)
      expect(screen.getByRole("button", { name: "Retry original save" })).toBeTruthy()
      expect(mocks.patch).toHaveBeenCalledTimes(1)
      expect(mocks.write).not.toHaveBeenCalled()
      expect(mocks.create).not.toHaveBeenCalled()
    } finally { existing.restore() }
  })

  it.each(["lost ACK", "wrong Note", "link kind"] as const)("keeps an unresolved existing Page Save blocked even before the version changes (%s)", async failure => {
    const existing = existingV8()
    if (failure === "lost ACK") mocks.patch.mockRejectedValueOnce(new Error("response lost after dispatch"))
    else mocks.patch.mockImplementationOnce(async (...args) => failure === "wrong Note"
      ? { ...exactReceipt(args), id: "28b1719bc5c74e5180838d3b23143ee2" } : { ...exactReceipt(args), kind: "link" })
    try {
      render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      open()
      setPrefix(sentExisting.prefix)
      click("Save view")
      await screen.findByRole("alert")
      expect(prefix()).toBe(sentExisting.prefix)
      // No new requestId or another PATCH: an old projection is not a readback
      // showing that the previous command failed.
      fireEvent.submit(screen.getByRole("form", { name: "Page settings" }))
      await act(async () => { await Promise.resolve() })
      expect(mocks.patch).toHaveBeenCalledTimes(1)
      expect(save().disabled).toBe(true)
      click("Close and keep draft"); click("Configure page")
      expect(prefix()).toBe(sentExisting.prefix)
      expect(save().disabled).toBe(true)
      expect(screen.queryByRole("button", { name: "Discard stale draft" })).toBeNull()
      expect(screen.getByText(/original save is unconfirmed/i)).toBeTruthy()
      fireEvent.submit(screen.getByRole("form", { name: "Page settings" }))
      expect(mocks.patch).toHaveBeenCalledTimes(1)
    } finally { existing.restore() }
  })

  it("retains the captured base even when a previously untouched form was submitted and its ACK was lost", async () => {
    const existing = existingV8()
    mocks.patch.mockRejectedValueOnce(new Error("lost ACK"))
    try {
      const { rerender } = render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      open()
      expect(prefix()).toBe(priorExisting.prefix)
      click("Save view")
      await screen.findByRole("alert")
      click("Close and keep draft")
      existing.confirm(9, { ...priorExisting, prefix: "different editor's saved v9" })
      rerender(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      click("Configure page")
      expect(prefix()).toBe(priorExisting.prefix)
      expect(save().disabled).toBe(true)
      expect(screen.queryByRole("button", { name: "Discard stale draft" })).toBeNull()
      fireEvent.submit(screen.getByRole("form", { name: "Page settings" }))
      expect(mocks.patch).toHaveBeenCalledTimes(1)
    } finally { existing.restore() }
  })

  it.each([true, false])("only explicitly retries the exact original request, keeps newer input and waits for its confirmed projection (replayed=%s)", async replayed => {
    const existing = existingV8()
    mocks.patch.mockRejectedValueOnce(new Error("lost ACK"))
      .mockImplementationOnce(async (...args) => exactReceipt(args, replayed))
      .mockImplementationOnce(async (...args) => exactReceipt(args))
    try {
      const { rerender } = render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      open(); setPrefix(sentExisting.prefix); click("Save view")
      await screen.findByRole("alert")
      const original = mocks.patch.mock.calls[0]
      setPrefix(newerExisting.prefix)
      click("Close and keep draft"); click("Configure page")
      expect(prefix()).toBe(newerExisting.prefix)
      expect(save().disabled).toBe(true)
      click("Retry original save")
      await screen.findByText(/original save was confirmed/i)
      expect(mocks.patch.mock.calls).toEqual([original, original])
      expect(prefix()).toBe(newerExisting.prefix)
      expect(save().disabled).toBe(true)
      expect(screen.queryByRole("button", { name: "Retry original save" })).toBeNull()
      existing.confirm(9, sentExisting)
      rerender(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      expect(save().disabled).toBe(false)
      click("Save view")
      await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(3))
      const [boardId, id, version, requestId, patch] = mocks.patch.mock.calls[2]
      expect([boardId, id, version]).toEqual([mocks.snapshot.boardId, existingNoteId, 9])
      expect(requestId).not.toBe(original[3])
      expect(patch).toEqual({ content_markdown: JSON.stringify(newerExisting) })
    } finally { existing.restore() }
  })

  it("keeps the original outcome unverified if the exact retry receives a canonical version conflict", async () => {
    const existing = existingV8()
    mocks.patch.mockRejectedValueOnce(new Error("lost ACK"))
      .mockRejectedValueOnce(new JazzCanvasApiError(409, "patch", "Canvas version conflict"))
    try {
      const { rerender } = render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      open(); setPrefix(sentExisting.prefix); click("Save view")
      await screen.findByRole("alert")
      const original = mocks.patch.mock.calls[0]
      existing.confirm(9, { ...priorExisting, prefix: "different editor" })
      rerender(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      click("Retry original save")
      await waitFor(() => expect(screen.queryByRole("button", { name: "Retry original save" })).toBeNull())
      expect(mocks.patch.mock.calls).toEqual([original, original])
      expect(save().disabled).toBe(true)
      expect(prefix()).toBe(sentExisting.prefix)
      expect(screen.queryByRole("button", { name: "Discard stale draft" })).toBeNull()
      expect(screen.getByText(/could not be verified.*reload the board/i)).toBeTruthy()
      fireEvent.submit(screen.getByRole("form", { name: "Page settings" }))
      expect(mocks.patch).toHaveBeenCalledTimes(2)
    } finally { existing.restore() }
  })

  it("does not dispatch a retry from an old control after the verified account changes", async () => {
    const existing = existingV8()
    mocks.patch.mockRejectedValueOnce(new Error("lost ACK"))
    try {
      render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      open(); setPrefix(sentExisting.prefix); click("Save view")
      await screen.findByRole("alert")
      expect(screen.getByRole("button", { name: "Retry original save" })).toBeTruthy()
      // Confirmed account changed before React repainted the old control.
      mocks.snapshot = { ...mocks.snapshot, accountId: "different-account" }
      click("Retry original save")
      expect(mocks.patch).toHaveBeenCalledTimes(1)
      expect(prefix()).toBe(sentExisting.prefix)
      expect((await screen.findByRole("alert")).textContent).toContain("Configuration access or the active board changed.")
    } finally { existing.restore() }
  })

  it.each(["missing", "ambiguous", "replacement", "changed-preimage"] as const)("does not offer retry without the verified original target (%s)", async boundary => {
    const existing = existingV8()
    const conflict = mocks.authoring.conflict
    mocks.patch.mockRejectedValueOnce(new Error("lost ACK"))
    try {
      const { rerender } = render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      open(); setPrefix(sentExisting.prefix); click("Save view")
      await screen.findByRole("alert")
      if (boundary === "missing") mocks.authoring.current = null
      if (boundary === "ambiguous") mocks.authoring.conflict = true
      if (boundary === "replacement") mocks.authoring.current = configRecord("different-id", 8, priorExisting)
      if (boundary === "changed-preimage") existing.confirm(8, { ...priorExisting, prefix: "different preimage" })
      mocks.snapshot = { ...mocks.snapshot }
      rerender(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      expect(screen.queryByRole("button", { name: "Retry original save" })).toBeNull()
      expect(save().disabled).toBe(true)
      expect(prefix()).toBe(sentExisting.prefix)
      fireEvent.submit(screen.getByRole("form", { name: "Page settings" }))
      expect(mocks.patch).toHaveBeenCalledTimes(1)
    } finally { existing.restore(); mocks.authoring.conflict = conflict }
  })

  it.each(["editor", "sheet"] as const)("retains the original configuration version after closing the %s and a different editor saves", async closed => {
    const existing = existingV8()
    const newer = { ...priorExisting, prefix: "different editor's saved v9" }
    try {
      mocks.patch.mockImplementationOnce(async (...args) => exactReceipt(args))
      const { rerender } = render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      open()
      setPrefix("my unsaved draft")
      if (closed === "editor") click("Close and keep draft")
      else click("Page settings")
      existing.confirm(9, newer)
      rerender(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      if (closed === "sheet") click("Page settings")
      click("Configure page")
      expect(prefix()).toBe("my unsaved draft")
      // Even a direct form submit must not dispatch the stale full configuration.
      fireEvent.submit(screen.getByRole("form", { name: "Page settings" }))
      await act(async () => { await Promise.resolve() })
      expect(mocks.patch).not.toHaveBeenCalled()
      click("Save view")
      expect(mocks.patch).not.toHaveBeenCalled()
      expect(mocks.write).not.toHaveBeenCalled()
      expect(mocks.create).not.toHaveBeenCalled()
      expect(prefix()).toBe("my unsaved draft")
      expect(save().disabled).toBe(true)
      expect(screen.getByText(/configuration changed on the board/i)).toBeTruthy()
      click("Close and keep draft")
      click("Configure page")
      expect(prefix()).toBe("my unsaved draft")
      expect(save().disabled).toBe(true)
      click("Discard stale draft")
      click("Configure page")
      expect(prefix()).toBe(newer.prefix)
      expect(save().disabled).toBe(false)
      setPrefix("intentional new edit")
      click("Save view")
      await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1))
      expect(mocks.patch.mock.calls[0].slice(0, 3)).toEqual([mocks.snapshot.boardId, existingNoteId, 9])
    } finally { existing.restore() }
  })

  it("opens the fresh confirmed version without a conflict when the closed form had no local edits", () => {
    const existing = existingV8()
    const newer = { ...priorExisting, prefix: "different editor's v9" }
    try {
      const { rerender } = render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      open()
      expect(prefix()).toBe(priorExisting.prefix)
      click("Close and keep draft")
      existing.confirm(9, newer)
      rerender(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      click("Configure page")
      expect(prefix()).toBe(newer.prefix)
      expect(save().disabled).toBe(false)
      expect(mocks.patch).not.toHaveBeenCalled()
    } finally { existing.restore() }
  })

  it("reopens a newer local draft on the exact confirmed revision of its own pending Save", async () => {
    const existing = existingV8()
    let acknowledge!: (value: JazzCanvasPatchReceipt) => void
    const pending = new Promise<JazzCanvasPatchReceipt>(resolve => { acknowledge = resolve })
    mocks.patch.mockReturnValueOnce(pending).mockImplementationOnce(async (...args) => exactReceipt(args))
    try {
      const { rerender } = render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      open()
      setPrefix(sentExisting.prefix)
      click("Save view")
      await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1))
      click("Page settings"); click("Page settings"); click("Configure page")
      setPrefix(newerExisting.prefix)
      click("Close and keep draft")
      await act(async () => { acknowledge(existing.receipt()); await pending })
      await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Loading…"))
      existing.confirm(9, sentExisting)
      rerender(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      click("Configure page")
      expect(prefix()).toBe(newerExisting.prefix)
      expect(save().disabled).toBe(false)
      expect(screen.queryByRole("button", { name: "Discard stale draft" })).toBeNull()
      click("Save view")
      await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(2))
      expect(mocks.patch.mock.calls[1].slice(0, 3)).toEqual([mocks.snapshot.boardId, existingNoteId, 9])
    } finally { existing.restore() }
  })

  it("keeps a stale draft when a previous existing-config Save had an unverifiable result", async () => {
    const existing = existingV8()
    mocks.patch.mockImplementationOnce(async (...args) => ({ ...exactReceipt(args), id: "28b1719bc5c74e5180838d3b23143ee2" }))
    try {
      const { rerender } = render(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      open()
      setPrefix(sentExisting.prefix)
      click("Save view")
      expect((await screen.findByRole("alert")).textContent).toContain("Could not verify the saved page")
      click("Close and keep draft")
      existing.confirm(9, { ...priorExisting, prefix: "another confirmed value" })
      rerender(<CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />)
      click("Configure page")
      expect(prefix()).toBe(sentExisting.prefix)
      fireEvent.submit(screen.getByRole("form", { name: "Page settings" }))
      await act(async () => { await Promise.resolve() })
      expect(mocks.patch).toHaveBeenCalledTimes(1)
      expect(save().disabled).toBe(true)
      expect(screen.queryByRole("button", { name: "Discard stale draft" })).toBeNull()
    } finally { existing.restore() }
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
    click("Close and keep draft"); click("Configure page")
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
    click("Close and keep draft"); click("Configure page")
    expect(prefix()).toBe("newer unsent")
    expect(mocks.write).toHaveBeenCalledTimes(1)
  })
})
