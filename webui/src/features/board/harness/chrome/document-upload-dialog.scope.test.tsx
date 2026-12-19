import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useBoardAppStore } from "../store/board-app-store"
import { DocumentUploadDialog } from "./document-upload-dialog"

const { parse } = vi.hoisted(() => ({ parse: vi.fn<(id: string, key: string, file: File) => Promise<boolean>>().mockResolvedValue(true) }))
vi.mock("../canvas/use-parse-document", () => ({
  useHarnessParseDocument: (_store: unknown, id: string, _root: unknown, _confirm: unknown, key: string) =>
    (file: File) => parse(id, key, file),
}))
vi.mock("@canvas-harness/react", () => ({ useCanvasStore: () => ({ getAllNodes: () => [] }) }))
vi.mock("@/features/board/lib/use-is-local-board", () => ({ useIsLocalBoard: () => false }))
vi.mock("@/features/agent/local/use-device-local-pdf", () => ({ useDeviceLocalPdfRelay: () => false }))
vi.mock("@/i18n", () => ({ useCopy: () => ({ t: (key: string) => key }) }))

const originalBoard = useBoardAppStore.getState().boardId
const go = (boardId: string) => act(() => { useBoardAppStore.setState({ boardId }) })
function choosePdf() {
  const file = new File(["sample"], "sample.pdf", { type: "application/pdf" })
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!
  fireEvent.change(input, { target: { files: [file] } })
  return file
}
const submit = () => screen.getByRole<HTMLButtonElement>("button", { name: "Upload & Parse" })
function capabilities() {
  const requests = new Map<string, (response: Response) => void>()
  vi.stubGlobal("fetch", vi.fn((url: string) => new Promise<Response>(resolve => {
    requests.set(new URL(url, "http://localhost").searchParams.get("board_id")!, resolve)
  })))
  return async (id: string, managed: boolean) => {
    const reply = requests.get(id)
    expect(reply).toBeDefined()
    await act(async () => { reply!(Response.json({ provider: "mistral", managed, byok: true })) })
  }
}

beforeEach(() => {
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", "1")
  go("A")
})
afterEach(() => {
  cleanup()
  useBoardAppStore.setState({ boardId: originalBoard })
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe("Jazz PDF upload scope while the dialog stays open", () => {
  it.each([false, true])("does not reuse A's parser on B (one-upload key on A: %s)", async (withKey) => {
    const respond = capabilities()
    render(<DocumentUploadDialog open onOpenChange={vi.fn()} />)
    choosePdf()
    await respond("A", true)
    expect(submit().disabled).toBe(false)
    if (withKey) fireEvent.change(screen.getByLabelText("Optional Mistral key for this upload"), { target: { value: "fixture-A" } })
    go("B")
    const bFile = choosePdf()
    expect(submit().disabled).toBe(true)
    fireEvent.click(submit())
    expect(parse).not.toHaveBeenCalled()
    await respond("B", false)
    const key = screen.getByLabelText<HTMLInputElement>("Mistral API key for this upload")
    expect(key.value).toBe("")
    expect(submit().disabled).toBe(true)
    fireEvent.change(key, { target: { value: "fixture-B" } })
    fireEvent.click(submit())
    await waitFor(() => expect(parse).toHaveBeenCalledTimes(1))
    expect(parse).toHaveBeenCalledWith("B", "fixture-B", bFile)
  })

  it("ignores A's late response; B's own managed response enables its chosen PDF", async () => {
    const respond = capabilities()
    render(<DocumentUploadDialog open onOpenChange={vi.fn()} />)
    choosePdf()
    go("B")
    const bFile = choosePdf()
    await respond("A", true)
    expect(submit().disabled).toBe(true)
    expect(parse).not.toHaveBeenCalled()
    await respond("B", true)
    expect(submit().disabled).toBe(false)
    fireEvent.click(submit())
    await waitFor(() => expect(parse).toHaveBeenCalledTimes(1))
    expect(parse).toHaveBeenCalledWith("B", "", bFile)
  })
})
