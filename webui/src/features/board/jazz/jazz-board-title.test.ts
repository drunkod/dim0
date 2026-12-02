import { afterEach, describe, expect, it, vi } from "vitest"
import { announceJazzBoardTitleChanged, getJazzBoardTitle, maybeAutoLabelJazzBoard, renameJazzBoardTitle, JazzBoardTitleError } from "./jazz-board-title"
import type { LlmClient } from "@/features/agent/engine/types"
import type { ChatMessage } from "@/features/agent/types/chat"

const boardId = "5a1bcf50-5978-4229-a79d-3dc475cb5c4e"
const message = { id: "m1", role: "user", content: { markdown: "Plan a research project" }, chatUid: "c1", properties: {} } as ChatMessage
const title = (overrides = {}) => ({ board_id: boardId, title: "Untitled board", version: 1, origin: "default", ...overrides })

afterEach(() => vi.unstubAllGlobals())

describe("Jazz board title API", () => {
  it("uses the private route, credentials, no-store, and validates response identity", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(title()), { status: 200 }))
    vi.stubGlobal("fetch", fetch)
    await expect(getJazzBoardTitle(boardId)).resolves.toEqual(title())
    expect(fetch).toHaveBeenCalledWith(`/patchboard-private/api/board-title?board_id=${boardId}`, expect.objectContaining({ credentials: "include", cache: "no-store" }))
    fetch.mockResolvedValueOnce(new Response(JSON.stringify(title({ board_id: "other" })), { status: 200 }))
    await expect(getJazzBoardTitle(boardId)).rejects.toBeInstanceOf(JazzBoardTitleError)
  })

  it("posts versioned manual title writes and dispatches a title-free event", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(title({ title: "Plan", version: 2, origin: "user", changed: true })), { status: 200 }))
    vi.stubGlobal("fetch", fetch)
    const event = vi.fn()
    window.addEventListener("sashai:jazz-board-title-changed", event)
    const result = await renameJazzBoardTitle(boardId, { title: "Plan", expected_version: 1, request_id: "r1", origin: "user" })
    announceJazzBoardTitleChanged(boardId)
    window.removeEventListener("sashai:jazz-board-title-changed", event)
    expect(result.changed).toBe(true)
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toMatchObject({ board_id: boardId, expected_version: 1 })
    expect(event.mock.calls[0]![0].detail).toEqual({ boardId })
  })

  it("rechecks before auto rename and treats a stale auto rename as best effort", async () => {
    let release!: () => void
    const waiting = new Promise<void>(resolve => { release = resolve })
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(title()), { status: 200 }))
      .mockImplementationOnce(async () => {
        await waiting
        return new Response(JSON.stringify(title({ version: 2, title: "Human title", origin: "user" })), { status: 200 })
      })
    vi.stubGlobal("fetch", fetch)
    const llm: LlmClient = { complete: async () => ({ kind: "text", text: "Generated" }) }
    const work = maybeAutoLabelJazzBoard(boardId, [message], llm, async () => {})
    await Promise.resolve()
    release()
    await work
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls[1]![1]!.method).toBe("GET")
  })
})
