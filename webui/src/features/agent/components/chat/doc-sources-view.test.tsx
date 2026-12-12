// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { DocSourcesView } from "./doc-sources-view"

const ports = vi.hoisted(() => ({
  navigate: vi.fn(), read: vi.fn(), setViewMode: vi.fn(),
  params: { id: "jazz-board" } as { id?: string },
  current: { boardId: "jazz-board", rootId: "old-folder" },
}))
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => ports.navigate, useParams: () => ports.params }))
vi.mock("@/features/board/harness/store/board-app-store", () => ({
  useBoardAppStore: Object.assign((select: (scope: object) => unknown) => select(ports.current), {
    getState: () => ({ ...ports.current, setViewMode: ports.setViewMode }),
  }),
}))
vi.mock("@/features/board/jazz/jazz-canvas-api", () => ({ getJazzCanvasEntity: ports.read }))
vi.mock("@/features/board/jazz/jazz-offline-identity", () => ({
  readOfflineIdentity: () => ({ subjectId: "owner", accountId: "account" }),
  sameOfflineIdentity: () => true,
}))
vi.mock("@/components/markdown/markdown-link", () => ({ REVEAL_SOURCE_EVENT: "reveal-source" }))

const source = { docId: "document", docTitle: "Source.pdf", passages: ["Page 2: sample"] }
const row = (parentId: string | null) => ({
  id: source.docId, boardId: "jazz-board", kind: "node", payload: { type: "document", parentId },
})
const open = () => fireEvent.click(screen.getByRole("button", { name: 'Find "Source.pdf" on board' }))
const search = (prev: Record<string, unknown>) => ports.navigate.mock.calls[0][0].search(prev)

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.resetAllMocks()
  ports.params.id = "jazz-board"
  ports.current.rootId = "old-folder"
})

it.each(["nested-pdf-folder", null])("finds the live document in its canonical folder (%s)", async (parent) => {
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", "1")
  ports.read.mockResolvedValue(row(parent))
  render(<DocSourcesView sources={[source]} messageId="message" />)
  expect(ports.read).not.toHaveBeenCalled()
  open()
  await waitFor(() => expect(ports.navigate).toHaveBeenCalledTimes(1))
  expect(ports.read).toHaveBeenCalledWith("jazz-board", "document", "account")
  expect(search({ root_id: "old-folder", keep: "chat" })).toEqual({ root_id: parent ?? undefined, center: "document", keep: "chat" })
})

it("does not navigate on a missing or stale canonical result", async () => {
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", "1")
  let finish!: (value: ReturnType<typeof row>) => void
  const first = new Promise<ReturnType<typeof row>>(resolve => { finish = resolve })
  ports.read.mockReturnValueOnce(first).mockResolvedValueOnce(null)
  render(<DocSourcesView sources={[source]} messageId="message" />)
  open()
  open()
  finish(row("stale-folder"))
  await first
  expect(ports.navigate).not.toHaveBeenCalled()
  expect(ports.setViewMode).not.toHaveBeenCalled()
})

it("does not query Jazz for a local chat", () => {
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", "1")
  ports.params.id = undefined
  render(<DocSourcesView sources={[source]} messageId="message" />)
  open()
  expect(ports.read).not.toHaveBeenCalled()
  expect(search({ root_id: "local-folder" })).toEqual({ root_id: "local-folder", center: "document" })
})
