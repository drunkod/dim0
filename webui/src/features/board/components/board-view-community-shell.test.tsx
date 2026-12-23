import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { BoardView } from "./board-view"

const fixture = vi.hoisted(() => ({ pathname: "/boards/A", enabled: true }))
vi.mock("../community-page/feature", () => ({ get communityPageEnabled() { return fixture.enabled } }))
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => ({}), useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { location: { pathname: fixture.pathname, search: "" }, subscribe: () => () => {} } }),
  useRouterState: ({ select }: { select: (state: { location: typeof fixture }) => string }) => select({ location: fixture }),
}))
vi.mock("../harness/canvas", () => ({
  HarnessCanvas: ({ onCanvasRoute }: { onCanvasRoute: boolean }) => <div data-testid="canvas" data-board-route={onCanvasRoute} />,
}))
vi.mock("../harness/canvas/use-sync-engine", () => ({ useBrowserAgentActive: () => false }))
vi.mock("@/features/agent/local/seed-transcripts", () => ({ seedTranscriptsFromServer: vi.fn() }))
vi.mock("@/features/agent/store/local-messages-store", () => ({ useLocalMessagesStore: () => vi.fn() }))
vi.mock("@/features/agent/jazz/jazz-board-assistant", () => ({ JazzBoardAssistant: () => <div>assistant</div> }))
vi.mock("@/features/agent/components/chat/tool-confirm-dialog", () => ({ ToolConfirmDialog: () => <div>tool dialog</div> }))
vi.mock("./flow/floating-assistant/floating-assistant", () => ({ FloatingAssistant: () => <div>legacy composer</div> }))
vi.mock("./flow/copilot-sheet", () => ({ CopilotSheet: () => <div>legacy drawer</div> }))

afterEach(() => {
  cleanup()
  useBoardAppStore.getState().setBoardScope({})
  vi.unstubAllEnvs()
  fixture.pathname = "/boards/A"
  fixture.enabled = true
})

it("Page drops board-level AI controls, keeps the same canvas host, and restores them on exit", () => {
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", "1")
  const app = useBoardAppStore.getState()
  app.setBoardScope({ boardId: "A" })
  app.setBoardRole("owner")
  const { rerender } = render(<BoardView />)
  const host = screen.getByTestId("canvas")
  expect(screen.getByText("assistant")).toBeTruthy()
  act(() => app.setViewMode("page"))
  expect(screen.getByTestId("canvas")).toBe(host)
  expect(screen.queryByText("assistant")).toBeNull()
  expect(screen.queryByText("tool dialog")).toBeNull()

  // Direct links still own their surface even if the previous route was in Page.
  fixture.pathname = "/boards/A/chats/t"
  rerender(<BoardView />)
  expect(screen.getByText("assistant")).toBeTruthy()
  expect(host.getAttribute("data-board-route")).toBe("false")
  expect(host.parentElement?.getAttribute("aria-hidden")).toBe("true")

  fixture.pathname = "/boards/A"
  fixture.enabled = false
  rerender(<BoardView />)
  expect(screen.getByText("assistant")).toBeTruthy()
  fixture.enabled = true
  act(() => app.setViewMode("board"))
  expect(screen.getByText("tool dialog")).toBeTruthy()
})
