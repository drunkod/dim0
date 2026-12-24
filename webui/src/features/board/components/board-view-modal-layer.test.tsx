import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { BoardView } from "./board-view"

vi.mock("../community-page/feature", () => ({ communityPageEnabled: true }))
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => ({}), useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { location: { pathname: "/boards/A", search: "" }, subscribe: () => () => {} } }),
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => string }) =>
    select({ location: { pathname: "/boards/A" } }),
}))
vi.mock("../harness/canvas", async () => {
  // Use the real modal primitive, not an inline stand-in for the portal.
  const { Sheet, SheetTrigger, SheetContent, SheetTitle, SheetDescription } = await import("@/components/ui/sheet")
  return { HarnessCanvas: () => <Sheet>
    <SheetTrigger>Page settings</SheetTrigger>
    <SheetContent side="right" className="w-[min(94vw,42rem)] overflow-y-auto">
      <SheetTitle>Page settings</SheetTitle>
      <SheetDescription>Choose what the community sees.</SheetDescription>
      <button type="button">Show JSON</button>
    </SheetContent>
  </Sheet> }
})
vi.mock("../harness/canvas/use-sync-engine", () => ({ useBrowserAgentActive: () => false }))
vi.mock("@/features/agent/local/seed-transcripts", () => ({ seedTranscriptsFromServer: vi.fn() }))
vi.mock("@/features/agent/store/local-messages-store", () => ({ useLocalMessagesStore: () => vi.fn() }))
vi.mock("@/features/agent/jazz/jazz-board-assistant", async () => {
  const { useState } = await import("react")
  const { FloatingIslandView } = await import("./flow/floating-assistant/floating-island-view")
  return { JazzBoardAssistant: () => {
    const [draft, setDraft] = useState("")
    return <FloatingIslandView native input={draft} setInput={setDraft} handleKeyDown={() => {}}
      isStreaming={false} hasModel hasMessageContext={false} hasActiveSurface={false}
      onOpenFullSheet={() => {}} settingsControl={null} />
  } }
})
vi.mock("@/features/agent/components/chat/tool-confirm-dialog", () => ({ ToolConfirmDialog: () => null }))
vi.mock("./flow/floating-assistant/floating-assistant", () => ({ FloatingAssistant: () => null }))
vi.mock("./flow/copilot-sheet", () => ({ CopilotSheet: () => null }))

afterEach(() => {
  cleanup()
  useBoardAppStore.getState().setBoardScope({})
  vi.unstubAllEnvs()
})

it("contains the actual floating composer below the page-settings modal portal without remounting its draft", async () => {
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", "1")
  const app = useBoardAppStore.getState()
  app.setBoardScope({ boardId: "A" })
  app.setBoardRole("owner")
  app.setViewMode("board")
  const { container } = render(<BoardView />)
  const root = container.querySelector("[data-fit-scope]")!
  const composer = screen.getByLabelText<HTMLTextAreaElement>("Ask this board")
  const island = composer.closest("[data-coachmark='ai-island']")!
  const trigger = screen.getByRole<HTMLButtonElement>("button", { name: "Page settings" })
  expect(root.classList.contains("isolate")).toBe(true)
  expect(root.contains(island)).toBe(true)
  expect(island.classList.contains("z-[60]")).toBe(true)
  expect(root.contains(trigger)).toBe(true)
  fireEvent.change(composer, { target: { value: "A retained assistant draft" } })
  trigger.focus()
  fireEvent.click(trigger)
  const modal = await screen.findByRole("dialog", { name: "Page settings" })
  const backdrop = document.querySelector("[data-slot=sheet-overlay]")!
  expect(document.body.contains(modal)).toBe(true)
  expect(container.contains(modal)).toBe(false)
  expect(root.contains(modal)).toBe(false)
  expect(root.contains(backdrop)).toBe(false)
  expect(modal.classList.contains("z-50")).toBe(true)
  expect(backdrop.classList.contains("z-50")).toBe(true)
  // Base UI 1.4.1 hides outside content via its actual modal focus manager.
  await waitFor(() => expect(island.closest('[aria-hidden="true"]')).not.toBeNull())
  expect(island.isConnected).toBe(true)
  expect(composer.value).toBe("A retained assistant draft")
  const show = screen.getByRole("button", { name: "Show JSON" })
  show.focus()
  expect(document.activeElement).toBe(show)
  fireEvent.keyDown(show, { key: "Escape", code: "Escape" })
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Page settings" })).toBeNull())
  await waitFor(() => expect(document.activeElement).toBe(trigger))
  expect(screen.getByLabelText("Ask this board")).toBe(composer)
  expect(composer.value).toBe("A retained assistant draft")
})
