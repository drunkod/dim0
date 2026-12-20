import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { useBoardAppStore } from "../../harness/store/board-app-store"
import { JazzBoardBreadcrumb } from "./jazz-board-breadcrumb"

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }))
vi.mock("./board-breadcrumb", () => ({ BoardPathTrail: () => <nav>editable path</nav>, CrumbIcon: () => null }))
vi.mock("../../jazz/jazz-board-title", () => ({
  getJazzBoardTitle: async () => ({ title: "City rides", version: 3 }),
  announceJazzBoardTitleChanged: vi.fn(), renameJazzBoardTitle: vi.fn(),
}))
vi.mock("../../jazz/jazz-canvas-api", () => ({ patchJazzCanvasMarkdown: vi.fn() }))
afterEach(() => {
  cleanup()
  useBoardAppStore.getState().setBoardScope({})
})

it("Page shows a refreshed board heading without edit or navigation even to an owner", async () => {
  const app = useBoardAppStore.getState()
  app.setBoardScope({ boardId: "A", rootId: "nested" })
  app.setBoardRole("owner")
  render(<JazzBoardBreadcrumb readOnlyTitle />)
  await screen.findByRole("heading", { name: "City rides" })
  expect(screen.queryByRole("button")).toBeNull()
  expect(screen.queryByRole("link")).toBeNull()
  expect(screen.queryByRole("navigation")).toBeNull()
  act(() => app.setBoardRole(null))
  expect(screen.queryByText("City rides")).toBeNull()
})
