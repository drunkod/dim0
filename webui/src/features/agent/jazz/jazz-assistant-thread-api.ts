import type { ChatMessage } from "../types/chat"
import type { JazzChatScope } from "./jazz-chat-history"

const ROOT = "/patchboard-private/api/assistant/threads"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type Thread = { threadId: string; scopeKey: string; label: string; version: number; nextOrder: number; createdAtEpochMs: number; updatedAtEpochMs: number; deleted: boolean }
type ListResult = { threads: Thread[]; nextOffset: number | null }
type ReadResult = { thread: Thread; messages: ChatMessage[] }
type MutationResult = { thread: Thread; replayed: boolean }
type WireMessage = Omit<ChatMessage, "chatUid" | "streaming"> & { chatUid: string }

/** Validate every server-owned thread field before exposing it to UI state. */
const validThread = (value: unknown): value is Thread => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false
  const thread = value as Record<string, unknown>
  return typeof thread.threadId === "string" && UUID.test(thread.threadId) &&
    typeof thread.scopeKey === "string" && typeof thread.label === "string" && thread.label.length <= 120 &&
    Number.isSafeInteger(thread.version) && Number.isSafeInteger(thread.nextOrder) &&
    Number.isSafeInteger(thread.createdAtEpochMs) && Number.isSafeInteger(thread.updatedAtEpochMs) && typeof thread.deleted === "boolean"
}

/** Avoid applying an async response to a different visible conversation. */
export const isJazzThreadOriginSelected = (originId: string | null, selectedId: string | null): boolean => originId === selectedId

/** Reject malformed service responses rather than accepting partial private state. */
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, credentials: "same-origin", cache: "no-store", redirect: "error", headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers } })
  if (!response.ok) throw new Error(`Assistant threads request failed (${response.status})`)
  const body: unknown = await response.json()
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid assistant threads response")
  return body as T
}

/** Convert local messages to the strict server contract; ordering remains the batch order. */
export function jazzThreadMessagesToWire(messages: readonly (ChatMessage & { order?: number })[], threadId: string): WireMessage[] {
  if (!UUID.test(threadId)) throw new Error("Invalid assistant thread ID")
  return messages.map(({ chatUid: _chatUid, streaming: _streaming, order: _order, ...message }) => {
    const wire = { ...message, chatUid: threadId }
    const inspect = (value: unknown): void => {
      if (Array.isArray(value)) { value.forEach(inspect); return }
      if (!value || typeof value !== "object") return
      for (const [key, nested] of Object.entries(value)) {
        if (/api.?key|provider.?key|authorization|token|image|data.?url/i.test(key)) throw new Error("Sensitive assistant data cannot be sent")
        inspect(nested)
      }
    }
    inspect(wire)
    return wire
  })
}

/** Restore local chat keys while preserving every server-owned message field. */
export function jazzThreadMessagesFromWire(messages: readonly ChatMessage[], scope: JazzChatScope, threadId: string): ChatMessage[] {
  if (!UUID.test(threadId)) throw new Error("Invalid assistant thread ID")
  const key = "jazz-assistant:v2:" + [scope.subjectId, scope.accountId, scope.boardId, threadId].map(encodeURIComponent).join(":")
  return messages.map(message => ({ ...message, chatUid: key }))
}

/** List server-authoritative threads for one Jazz board. */
export async function listJazzAssistantThreads(boardId: string): Promise<ListResult> {
  if (!UUID.test(boardId)) throw new Error("Invalid assistant thread scope")
  const result = await request<ListResult>(`${ROOT}?scope_key=${encodeURIComponent(boardId)}`)
  if (!Array.isArray(result.threads) || !result.threads.every(validThread) || (result.nextOffset !== null && !Number.isSafeInteger(result.nextOffset))) throw new Error("Invalid assistant threads response")
  return result
}

/** Create a thread with an immutable retry identity. */
export async function createJazzAssistantThread(input: { threadId: string; scopeKey: string; label: string; requestId: string }): Promise<{ thread: Thread; replayed: boolean }> {
  const result = await request<{ thread: Thread; replayed: boolean }>(ROOT, { method: "POST", body: JSON.stringify(input) })
  if (!validThread(result.thread) || result.thread.threadId !== input.threadId || typeof result.replayed !== "boolean") throw new Error("Invalid assistant thread response")
  return result
}

/** Read the complete authoritative transcript for one thread. */
export async function readJazzAssistantThread(threadId: string): Promise<ReadResult> {
  if (!UUID.test(threadId)) throw new Error("Invalid assistant thread ID")
  const result = await request<ReadResult>(`${ROOT}/read?thread_id=${encodeURIComponent(threadId)}`)
  if (!validThread(result.thread) || result.thread.threadId !== threadId || !Array.isArray(result.messages) || result.messages.some(message => !message || typeof message !== "object" || typeof message.id !== "string" || message.chatUid !== threadId)) throw new Error("Invalid assistant thread response")
  return result
}

/** Apply one caller-versioned command; callers must retain the exact command on retry. */
export async function mutateJazzAssistantThread(command: { threadId: string; expectedVersion: number; requestId: string; change: { kind: "merge"; messages: WireMessage[] } | { kind: "rename"; label: string } | { kind: "delete" } }): Promise<MutationResult> {
  const result = await request<MutationResult>(`${ROOT}/mutate`, { method: "POST", body: JSON.stringify(command) })
  if (!validThread(result.thread) || result.thread.threadId !== command.threadId || typeof result.replayed !== "boolean") throw new Error("Invalid assistant thread response")
  return result
}
