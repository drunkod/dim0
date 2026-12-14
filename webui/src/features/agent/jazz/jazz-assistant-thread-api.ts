import type { ChatMessage } from "../types/chat"
import { jazzChatKey, type JazzChatScope } from "./jazz-chat-history"
import { getLocalStores } from "@/features/local-stores"
import { currentJazzIdentity } from "@/features/board/jazz/jazz-auth-client"
import { jazzCommandWireBody, clearPendingJazzCommand, journalJazzCommand, type JazzThreadCommand, type PendingJazzCommand } from "./jazz-thread-command-journal"

const ROOT = "/patchboard-private/api/assistant/threads"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type Thread = { threadId: string; scopeKey: string; label: string; version: number; nextOrder: number; createdAtEpochMs: number; updatedAtEpochMs: number; deleted: boolean; attachedBoardId?: string | null }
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
    Number.isSafeInteger(thread.createdAtEpochMs) && Number.isSafeInteger(thread.updatedAtEpochMs) && typeof thread.deleted === "boolean" && (thread.attachedBoardId===undefined || thread.attachedBoardId===null || (thread.scopeKey==="global"&&typeof thread.attachedBoardId==="string"&&UUID.test(thread.attachedBoardId)))
}

/** Avoid applying an async response to a different visible conversation. */
export const isJazzThreadOriginSelected = (originId: string | null | undefined, selectedId: string | null): boolean => (originId ?? null) === selectedId

export class JazzThreadRequestError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`Assistant threads request failed (${status})`)
    this.name = "JazzThreadRequestError"
    this.status = status
  }
}

/** Reject malformed service responses rather than accepting partial private state. */
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const send = () => fetch(path, { ...init, credentials: "same-origin", cache: "no-store", redirect: "error", headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers } })
  const response = await send()
  if (!response.ok) throw new JazzThreadRequestError(response.status)
  const body: unknown = await response.json()
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid assistant threads response")
  return body as T
}

/** Send a journaled POST with identity checks around every attempt. */
async function sendJournaledRequest<T>(path: string, body: string, verify: () => Promise<void>, accountId: string): Promise<T> {
  const send = async () => {
    await verify()
    const response = await fetch(path, { method: "POST", body, credentials: "same-origin", cache: "no-store", redirect: "error", headers: { Accept: "application/json", "Content-Type": "application/json", "X-Expected-Account-Id": accountId } })
    await verify()
    return response
  }
  let response: Response
  try { response = await send() }
  catch (error) {
    if (error instanceof Error && error.message === "Account changed") throw error
    await verify()
    try { response = await send() }
    catch (retryError) {
      if (retryError instanceof Error && retryError.message === "Account changed") throw retryError
      throw new Error("Command outcome unknown; the immutable command remains pending")
    }
  }
  if (response.status === 409) {
    const body=await response.json().catch(()=>({})) as {error?:unknown}
    const code=typeof body.error==="string"&&["RECEIPT_STALE","STALE_STATE","REQUEST_ID_CONFLICT","THREAD_ID_CONFLICT"].includes(body.error)?body.error:"CONFLICT"
    throw new Error(code+": reconcile this conversation before retrying")
  }
  if(response.status===503)throw new Error("Command outcome unknown; the immutable command remains pending")
  if (!response.ok) throw new Error(`Assistant threads request failed (${response.status})`)
  const value: unknown = await response.json()
  await verify()
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid assistant threads response")
  return value as T
}

/** Convert local messages to the strict server contract; ordering remains the batch order. */
export function jazzThreadMessagesToWire(messages: readonly (ChatMessage & { order?: number })[], threadId: string): WireMessage[] {
  if (!UUID.test(threadId)) throw new Error("Invalid assistant thread ID")
  return messages.map(({ chatUid: _chatUid, streaming: _streaming, order: _order, ...message }) => {
    void _chatUid; void _streaming; void _order
    const wire = { ...message, chatUid: threadId }
    const inspect = (value: unknown): void => {
      if (Array.isArray(value)) { value.forEach(inspect); return }
      if (!value || typeof value !== "object") return
      for (const [key, nested] of Object.entries(value)) {
        if (/^(api.?key|provider.?key|authorization|token|access.?token|image_url|images|data.?url)$/i.test(key)) throw new Error("Sensitive assistant data cannot be sent")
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
  const key = jazzChatKey({...scope,conversationId:threadId})
  return messages.map(message => ({ ...message, chatUid: key }))
}

/** List server-authoritative threads for one Jazz board or the account-private global scope. */
export async function listJazzAssistantThreads(boardId: string, offset = 0): Promise<ListResult> {
  if (boardId !== "global" && !UUID.test(boardId)) throw new Error("Invalid assistant thread scope")
  const result = await request<ListResult>(`${ROOT}?scope_key=${encodeURIComponent(boardId)}${offset ? "&offset="+offset : ""}`)
  if (!Array.isArray(result.threads) || !result.threads.every(thread=>validThread(thread)&&thread.scopeKey===boardId) || (result.nextOffset !== null && !Number.isSafeInteger(result.nextOffset))) throw new Error("Invalid assistant threads response")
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
export async function mutateJazzAssistantThread(command: { threadId: string; expectedVersion: number; requestId: string; change: { kind: "merge"; messages: WireMessage[] } | { kind: "rename"; label: string } | { kind: "delete" } | {kind:"attach";boardId:string|null} }): Promise<MutationResult> {
  const result = await request<MutationResult>(`${ROOT}/mutate`, { method: "POST", body: JSON.stringify(command) })
  if (!validThread(result.thread) || result.thread.threadId !== command.threadId || typeof result.replayed !== "boolean") throw new Error("Invalid assistant thread response")
  return result
}

/** Send an immutable journal entry, retrying uncertain failures only under its original account. */
export async function sendJournaledJazzCommand(scope: JazzChatScope, command: JazzThreadCommand, existing?: PendingJazzCommand): Promise<MutationResult & { confirmed: true }> {
  const entry = existing ?? await journalJazzCommand(scope, command)
  if (entry.subjectId !== scope.subjectId || entry.accountId !== scope.accountId || entry.boardId !== scope.boardId) throw new Error("Account changed")
  if (entry.threadId !== command.threadId || entry.requestId !== command.requestId || entry.body !== jazzCommandWireBody(command)) throw new Error("A previous immutable command is pending")
  if (entry.body !== jazzCommandWireBody(entry.command)||entry.command.scopeKey!==scope.boardId) throw new Error("Journal command is corrupt")
  const verify = async () => {
    const identity = await currentJazzIdentity()
    if (!identity || identity.id !== entry.subjectId || identity.accountId !== entry.accountId || scope.boardId !== entry.boardId) throw new Error("Account changed")
  }
  await verify()
  const path = entry.command.change.kind === "create" ? ROOT : `${ROOT}/mutate`
  const send=()=>sendJournaledRequest<MutationResult>(path, entry.body, verify, entry.accountId)
  const lock="sashai-thread:"+[entry.subjectId,entry.accountId,entry.boardId,entry.threadId].map(encodeURIComponent).join(":")
  const result = navigator.locks ? await navigator.locks.request(lock,send) : await send()
  if (!validThread(result.thread) || result.thread.threadId !== entry.threadId || result.thread.scopeKey!==scope.boardId || result.thread.version!==("expectedVersion" in entry.command?entry.command.expectedVersion+1:1) || result.thread.deleted!==(entry.command.change.kind==="delete") || typeof result.replayed !== "boolean") throw new Error("Invalid assistant thread response")
  const change=entry.command.change
  if(change.kind==="attach"&&(result.thread.attachedBoardId??null)!==change.boardId)throw new Error("Invalid assistant attachment receipt")
  if(change.kind==="create"&&(result.thread.attachedBoardId??null)!==(change.attachedBoardId??null))throw new Error("Invalid assistant attachment receipt")
  await verify()
  await clearPendingJazzCommand(entry)
  return { ...result, confirmed: true }
}

/** An online read is authoritative; the account-keyed cache is never a fallback for server history. */
export async function readScopedJazzThread(scope: JazzChatScope, threadId: string) {
  const identity = await currentJazzIdentity()
  if (!identity || identity.id !== scope.subjectId || identity.accountId !== scope.accountId) throw new Error("Account changed")
  const result = await readJazzAssistantThread(threadId)
  const after = await currentJazzIdentity()
  if (!after || after.id !== scope.subjectId || after.accountId !== scope.accountId || result.thread.scopeKey !== scope.boardId || result.thread.deleted)
    throw new Error("Conversation unavailable")
  const messages = jazzThreadMessagesFromWire(result.messages,scope,threadId)
  const key = jazzChatKey({...scope,conversationId:threadId})
  const { chats } = await getLocalStores()
  try {
    await chats.saveTranscript(key, key, messages, result.thread.label)
  } catch (error) {
    // A verified online transcript can still open on a full device. Never
    // load an older projection or suppress failures in the command journal.
    if (!(error instanceof DOMException && error.name === "QuotaExceededError")) throw error
  }
  return result
}
