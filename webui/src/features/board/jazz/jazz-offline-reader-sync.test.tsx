import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { expect, it, vi } from "vitest"
import { InMemoryEngine } from "../persist/local/in-memory-engine"
import { JazzNoteOutbox } from "./jazz-note-outbox"
import { forgetOfflineIdentity } from "./jazz-offline-identity"
import { saveOfflineTitle } from "./jazz-offline-markdown"
import { JazzOfflineReader } from "./jazz-offline-reader"
import { backend, note, prepare, scope, second, setOnline, setup } from "./jazz-offline-cross-note-fixture"


vi.mock("./jazz-auth-client", () => ({ currentJazzIdentity: vi.fn() }))
vi.mock("./jazz-canvas-api", async original => ({
  ...await original<typeof import("./jazz-canvas-api")>(),
  loadJazzCanvas: vi.fn(), patchJazzCanvasMarkdown: vi.fn(), formatJazzCanvasEntity: vi.fn(),
}))
vi.mock("@/features/local-stores", async original => ({
  ...await original<typeof import("@/features/local-stores")>(), getLocalStores: vi.fn(),
}))
vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({ id: scope.boardId }), useSearch: () => ({}), Link: () => null,
}))
vi.mock("@/i18n", () => ({ useCopy: () => ({ t: (key: string) => key }) }))
vi.mock("@/components/ui/button", () => ({ Button: "button" }))
vi.mock("../harness/theme/use-board-theme", () => ({ useBoardTheme: () => ({}) }))
vi.mock("../harness/node-types", () => ({ boardNodeTypes: [] }))
vi.mock("../harness/persist/snapshot-load", () => ({ applyGraphToStore: vi.fn() }))
vi.mock("../harness/store/create-board-store", () => ({
  createBoardStore: () => ({ getAllNodes: () => [] }),
}))


it("waits for the last offline receipt before suggesting a refresh", async () => {
  const engine = new InMemoryEngine()
  const queue = new JazzNoteOutbox(engine)
  const success = "Draft synced — refresh offline copy"
  try {
    setup(engine)
    const record = await prepare(engine)
    const a = await saveOfflineTitle(record, scope, note.id, "First saved title")
    const b = await saveOfflineTitle(record, scope, second.id, "Second saved title")
    const server = backend([a, b])
    server.loseOnce(b.requestId)
    setOnline(true)

    const reader = render(<JazzOfflineReader />)
    await screen.findByText("Second saved title")
    await waitFor(() => expect(screen.queryByText("First saved title")).toBeNull())
    expect(await queue.list(scope)).toEqual([b])
    expect(screen.queryByText(success)).toBeNull()
    reader.unmount()

    render(<JazzOfflineReader />)
    await screen.findByText(success)
    expect(await queue.list(scope)).toEqual([])
    expect(server.calls).toEqual([a.requestId, b.requestId, b.requestId])
    expect(server.receipts.size).toBe(2)
    expect(server.current(note.id)).toMatchObject({ version: 2, payload: { label: { markdown: "First saved title" } } })
    expect(server.current(second.id)).toMatchObject({ version: 2, payload: { label: { markdown: "Second saved title" } } })
  } finally {
    cleanup()
    forgetOfflineIdentity()
    engine.close()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
