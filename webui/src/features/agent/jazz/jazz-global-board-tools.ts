import type { Tool } from "../engine/types"
import { jazzBoardTools } from "./board-tools"

// Match the existing canvas role mapping. A directory row alone does not grant
// a write: every tool dispatch rechecks association and server authorization.
export const globalBoardWritable = (role: string) =>
  role === "owner" || role === "editor" || role === "admin"

/** A deliberately bounded subset of the existing native board tool contract.
 * No global chat may use a board from the canvas store or model arguments. */
export function globalBoardTools(boardId: string, role: string, guard: (write: boolean) => Promise<void>): Tool[] {
  return jazzBoardTools(boardId, null, globalBoardWritable(role), () => {}).filter(
    tool => tool.name === "doc_search" || tool.name === "search_notes" || tool.name === "get_canvas_entity" || tool.name === "edit_note",
  ).map(tool => ({
    ...tool,
    run: async (args, ctx) => {
      const write = tool.name === "edit_note"
      await guard(write)
      // The original tool validates the arguments and calls the exact same
      // versioned Jazz service as the board composer. No new mutation path.
      const result = await tool.run(args, ctx)
      await guard(write)
      return result
    },
  }))
}
