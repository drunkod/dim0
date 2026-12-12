import { afterEach, describe, expect, it, vi } from "vitest"
import { currentJazzIdentity } from "@/features/board/jazz/jazz-auth-client"
import { jazzChatKey, jazzThreadScope } from "./jazz-chat-history"
import { readScopedJazzThread } from "./jazz-assistant-thread-api"


const cache = vi.hoisted(() => ({ saveTranscript: vi.fn(), getMessages: vi.fn() }))
vi.mock("@/features/local-stores", () => ({ getLocalStores: async () => ({ chats: cache }) }))
vi.mock("@/features/board/jazz/jazz-auth-client", () => ({ currentJazzIdentity: vi.fn() }))


const identity = { id: "subject", accountId: "actor", name: "Fixture" }
const threadId = "96e53909-24ba-46e7-9c89-0d90dd010c01"
const boardId = "143e757e-cd10-4486-a14d-7725968a9758"


/** Answer only the selected account's authenticated thread read. */
function fixture(scopeKey: string) {
  const thread = { threadId, scopeKey, label: "Current", version: 6, nextOrder: 1,
    createdAtEpochMs: 3, updatedAtEpochMs: 8, deleted: false }
  const message = { id: "m2", role: "assistant", chatUid: threadId, createdAt: "2026-01-01T00:00:00Z",
    content: { markdown: "Current reply" }, properties: {} }
  const record = { thread, messages: [message] }
  const fetcher = vi.fn(async () => Response.json(record))
  vi.stubGlobal("fetch", fetcher)
  vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
  cache.getMessages.mockRejectedValue(new Error("Do not read stale history"))
  return { scope: jazzThreadScope(identity, scopeKey, threadId), record, fetcher }
}


describe("reopening authenticated Jazz history with a full local cache", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetAllMocks()
  })

  it.each([boardId, "global"])("returns only the live result for %s and retries caching on the next read", async key => {
    const { scope, record, fetcher } = fixture(key)
    cache.saveTranscript.mockRejectedValueOnce(new DOMException("Full", "QuotaExceededError"))
    await expect(readScopedJazzThread(scope, threadId)).resolves.toEqual(record)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(cache.saveTranscript).toHaveBeenCalledTimes(1)
    await expect(readScopedJazzThread(scope, threadId)).resolves.toEqual(record)
    expect(cache.saveTranscript).toHaveBeenCalledTimes(2)
    const chatKey = jazzChatKey(scope)
    expect(cache.saveTranscript).toHaveBeenLastCalledWith(chatKey, chatKey,
      [{ ...record.messages[0], chatUid: chatKey }], record.thread.label)
    expect(cache.getMessages).not.toHaveBeenCalled()
  })

  it("does not suppress an account change, a denied read, or another storage error", async () => {
    const { scope, fetcher } = fixture(boardId)
    vi.mocked(currentJazzIdentity).mockResolvedValueOnce(identity).mockResolvedValueOnce(null)
    await expect(readScopedJazzThread(scope, threadId)).rejects.toThrow("Conversation unavailable")
    fetcher.mockResolvedValueOnce(new Response(null, { status: 403 }))
    await expect(readScopedJazzThread(scope, threadId)).rejects.toThrow("403")
    expect(cache.saveTranscript).not.toHaveBeenCalled()
    cache.saveTranscript.mockRejectedValueOnce(new Error("Unexpected storage failure"))
    await expect(readScopedJazzThread(scope, threadId)).rejects.toThrow("Unexpected storage failure")
    expect(cache.getMessages).not.toHaveBeenCalled()
  })
})
