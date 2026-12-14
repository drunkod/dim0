// Isolate the two production chat entry points; no auth overrides or test-only consent.
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createRootRoute, createRoute, createRouter, RouterProvider } from "@tanstack/react-router"
import { ThemeProvider } from "@/components/theme-provider"
import { JazzBoardAssistant } from "@/features/agent/jazz/jazz-board-assistant"
import { JazzGlobalChatScreen } from "@/features/agent/jazz/jazz-global-chat-screen"
import { ToolConfirmDialog } from "@/features/agent/components/chat/tool-confirm-dialog"
import { setCanvasStoreRef } from "@/features/board/harness/canvas-store-ref"
import { createBoardStore } from "@/features/board/harness/store/create-board-store"
import { useBoardAppStore } from "@/features/board/harness/store/board-app-store"


const boardId = location.pathname.split("/")[2]
if (location.pathname.startsWith("/boards/")) {
  useBoardAppStore.setState({ boardId, boardRole: "viewer", canEdit: false })
  setCanvasStoreRef(createBoardStore())
}

const root = createRootRoute()
const board = createRoute({
  getParentRoute: () => root, path: "/boards/$boardId/chats/$threadId",
  component: () => <><JazzBoardAssistant boardId={boardId}/><ToolConfirmDialog/></>,
})
const globalChat = createRoute({
  getParentRoute: () => root, path: "/chats/$threadId", component: JazzGlobalChatScreen,
})
const router = createRouter({ routeTree: root.addChildren([board, globalChat]) })

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={new QueryClient()}>
    <ThemeProvider><RouterProvider router={router}/></ThemeProvider>
  </QueryClientProvider>
)
