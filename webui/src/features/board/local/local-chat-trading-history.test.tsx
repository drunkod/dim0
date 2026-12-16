import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { Chat } from "@/features/agent/components/chat-view"
import { JazzLocalAgentMode } from "@/features/agent/local/jazz-local-agent-mode"
import { useLocalMessagesStore } from "@/features/agent/store/local-messages-store"

const fixture = vi.hoisted(() => ({
  boardId: "local-fixture",
  chatId: "historical-chat",
  legacy: vi.fn(),
  messages: [{
    id: "saved-quote", role: "assistant", chatUid: "historical-chat", content: { markdown: "" },
    properties: { reasoning: { type: "reasoning", reasoning: [{
      type: "tool_call", id: "historical-stock-widget", name: "display_stock_widget", thought: "",
      output: { type: "display_stock_widget", symbol: "SYN" }, state: "completed", eventMessages: [],
    }] } },
  }],
}))
vi.mock("@tanstack/react-router", async original => ({
  ...await original<typeof import("@tanstack/react-router")>(),
  useSearch: () => ({}),
  useParams: () => ({ boardId: fixture.boardId }),
  useLocation: () => ({ pathname: "/local/" + fixture.boardId }),
  useNavigate: () => vi.fn(),
  useRouterState: () => ({ pathname: "/local/" + fixture.boardId }),
}))
vi.mock("@/routes", () => ({ BoardUrl: "/boards/$id" }))
vi.mock("@/features/agent/store/chat-persist", () => ({
  listLocalChats: async () => [{ id: fixture.chatId, boardId: fixture.boardId, label: "Historical quotes", updatedAt: 1 }],
  loadMessages: async () => fixture.messages,
  saveMessages: vi.fn(),
}))
vi.mock("@/features/agent/components/chat/input", () => ({ InputBar: () => null }))
vi.mock("@/features/agent/hooks/use-pending-board-prompt", () => ({ PendingPromptRunner: () => null }))
vi.mock("@/features/agent/components/chat/note-widget-preview", () => ({ NoteWidgetPreview: () => null }))
vi.mock("@/features/agent/components/chat/image-gen-view", () => ({ ImageGenView: () => null }))
vi.mock("@/features/agent/components/link-preview", () => ({ MiniLinkCard: () => null }))
vi.mock("@/components/markdown/markdown-view", () => ({ MarkdownView: () => null }))
vi.mock("@/api", () => ({ apiFetch: fixture.legacy }))
vi.mock("recharts", () => ({
  ResponsiveContainer: () => null, AreaChart: () => null, Area: () => null, Tooltip: () => null,
  ReferenceLine: () => null, XAxis: () => null, YAxis: () => null, CartesianGrid: () => null,
}))

afterEach(() => {
  cleanup()
  fixture.legacy.mockReset()
  useLocalMessagesStore.getState().reset()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const data = { trading_data: {
  points: [{ t: 1700000000, v: 101.11 }],
  snapshot: { ticker: "SYN", currency: "USD", price: 101.11, change: 1, change_pct: 1,
    prev_close: 100.11, as_of: "2023-11-14T22:13:20.000Z" },
} }

it.each([true, false])("restores a historical stock descriptor on the device-local chat surface (Jazz: %s)", async jazz => {
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", jazz ? "1" : "0")
  const fetcher = vi.fn(async () => Response.json(data))
  vi.stubGlobal("fetch", fetcher)
  fixture.legacy.mockResolvedValue({ data })
  const client = new QueryClient()
  try {
    const open = async () => {
      await useLocalMessagesStore.getState().openBoard(fixture.boardId)
      return render(<QueryClientProvider client={client}>
        <JazzLocalAgentMode.Provider value={jazz}>
          <Chat local initialBoardId={fixture.boardId} showHistoricalChats />
        </JazzLocalAgentMode.Provider>
      </QueryClientProvider>)
    }
    const view = await open()
    await screen.findByText("Display stock information", { exact: false })
    if (jazz) {
      const checkLocalDescriptor = () => {
        expect(fetcher).not.toHaveBeenCalled()
        expect(fixture.legacy).not.toHaveBeenCalled()
        expect(client.getQueryCache().findAll({ queryKey: ["trading"] })).toHaveLength(0)
        expect(screen.getByRole("region", { name: "Trading attachment" }).textContent).toContain("Trading attachment · SYN")
        expect(screen.getByText("Trading data unavailable")).toBeTruthy()
        expect(screen.queryByRole("button", { name: "SYN" })).toBeNull()
      }
      checkLocalDescriptor()
      view.unmount()
      useLocalMessagesStore.getState().reset()
      await open()
      checkLocalDescriptor()
    } else {
      await waitFor(() => expect(screen.getAllByText(/101\.11/).length).toBeGreaterThan(0))
      expect(fixture.legacy).toHaveBeenCalledWith({ path: "/finance/trading", method: "GET", params: { symbol: "SYN", range: "1d" } })
      expect(fetcher).not.toHaveBeenCalled()
    }
  } finally { client.clear() }
})
