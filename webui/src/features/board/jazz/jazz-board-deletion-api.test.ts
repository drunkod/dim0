import { afterEach, describe, expect, it, vi } from "vitest"
import { deleteJazzBoard, JazzBoardDeletionError } from "./jazz-board-deletion-api"

const boardId = "5a1bcf50-5978-4229-a79d-3dc475cb5c4e"
const requestId = "delete-request-1"

afterEach(() => vi.unstubAllGlobals())

describe("deleteJazzBoard", () => {
  it("posts same-origin JSON and validates the exact success response", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ boardId, deleted: true, replayed: false })))
    vi.stubGlobal("fetch", fetch)

    await expect(deleteJazzBoard(boardId, requestId)).resolves.toEqual({ boardId, deleted: true, replayed: false })
    expect(fetch).toHaveBeenCalledWith("/patchboard-private/api/boards/delete", {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ board_id: boardId, request_id: requestId }),
    })
  })

  it("allows retrying with the same request ID after an uncertain failure", async () => {
    const fetch = vi.fn()
      .mockRejectedValueOnce(new TypeError("connection lost"))
      .mockResolvedValueOnce(new Response(JSON.stringify({ boardId, deleted: true, replayed: true })))
    vi.stubGlobal("fetch", fetch)

    await expect(deleteJazzBoard(boardId, requestId)).rejects.toBeInstanceOf(JazzBoardDeletionError)
    await expect(deleteJazzBoard(boardId, requestId)).resolves.toEqual({ boardId, deleted: true, replayed: true })
    expect(JSON.parse(fetch.mock.calls[0][1].body).request_id).toBe(JSON.parse(fetch.mock.calls[1][1].body).request_id)
  })

  it.each([
    { boardId: "another-board", deleted: true, replayed: false },
    { boardId, deleted: false, replayed: false },
    { boardId, deleted: true, replayed: "false" },
    { boardId, deleted: true, replayed: false, extra: true },
  ])("rejects malformed or wrong-board success responses", async (body) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(body))))
    await expect(deleteJazzBoard(boardId, requestId)).rejects.toBeInstanceOf(JazzBoardDeletionError)
  })

  it("surfaces HTTP failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("denied", { status: 403 })))
    await expect(deleteJazzBoard(boardId, requestId)).rejects.toMatchObject({ status: 403 })
  })
})
