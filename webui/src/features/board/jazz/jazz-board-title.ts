import type { ChatMessage } from "@/features/agent/types/chat"
import type { LlmClient } from "@/features/agent/engine/types"
import { describeBoardTitle } from "@/features/agent/local/describe-board"

export type JazzBoardTitle = {
  board_id: string
  title: string
  version: number
  origin: "default" | "user" | "auto"
}

export type JazzBoardTitleRename = {
  title: string
  expected_version: number
  request_id: string
  origin: "user" | "auto"
}

export class JazzBoardTitleError extends Error {
  readonly status:number
  constructor(status: number, message = "Board title request failed") {
    super(message)
    this.status=status
    this.name = "JazzBoardTitleError"
  }
}

const API_PATH = "/patchboard-private/api/board-title"
const changedEvent = "sashai:jazz-board-title-changed"

function validTitle(value: unknown): value is JazzBoardTitle {
  return !!value && typeof value === "object" &&
    typeof (value as JazzBoardTitle).board_id === "string" &&
    typeof (value as JazzBoardTitle).title === "string" &&
    Number.isSafeInteger((value as JazzBoardTitle).version) && (value as JazzBoardTitle).version > 0 &&
    ["default", "user", "auto"].includes((value as JazzBoardTitle).origin)
}

async function request(boardId: string, method: "GET" | "POST", body?: JazzBoardTitleRename, signal?: AbortSignal): Promise<JazzBoardTitle & { changed?: boolean }> {
  const response = await fetch(API_PATH + "?board_id=" + encodeURIComponent(boardId), {
    method,
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ board_id: boardId, ...body }) } : {}),
    credentials: "include",
    cache: "no-store",
    signal,
  })
  if (!response.ok) throw new JazzBoardTitleError(response.status)
  const value: unknown = await response.json()
  if (!validTitle(value) || value.board_id !== boardId || ("changed" in (value as object) && typeof (value as { changed?: unknown }).changed !== "boolean"))
    throw new JazzBoardTitleError(response.status)
  return value as JazzBoardTitle & { changed?: boolean }
}

/** Load the authorized canonical title for one board. */
export async function getJazzBoardTitle(boardId: string, signal?: AbortSignal): Promise<JazzBoardTitle> {
  return request(boardId, "GET", undefined, signal)
}

/** Rename against the caller's observed version and return only committed metadata. */
export function renameJazzBoardTitle(boardId: string, input: JazzBoardTitleRename): Promise<JazzBoardTitle & { changed: boolean }> {
  return request(boardId, "POST", input) as Promise<JazzBoardTitle & { changed: boolean }>
}

/** Notify local views to refresh title metadata without exposing the private title. */
export function announceJazzBoardTitleChanged(boardId: string): void {
  window.dispatchEvent(new CustomEvent(changedEvent, { detail: { boardId } }))
}

/** Best effort: infer only from a verified default title and CAS after rechecking. */
export async function maybeAutoLabelJazzBoard(
  boardId: string,
  messages: ChatMessage[],
  llm: LlmClient | null,
  verify: () => Promise<void>,
): Promise<void> {
  if (!llm) return
  try {
    await verify()
    const observed = await getJazzBoardTitle(boardId)
    if (observed.origin !== "default" || observed.title !== "Untitled board") return
    await verify()
    const title = await describeBoardTitle(messages, llm)
    if (!title) return
    await verify()
    const current = await getJazzBoardTitle(boardId)
    if (current.version !== observed.version || current.origin !== "default" || current.title !== "Untitled board") return
    await verify()
    const result = await renameJazzBoardTitle(boardId, {
      title, expected_version: observed.version, request_id: crypto.randomUUID(), origin: "auto",
    })
    if (result.changed) announceJazzBoardTitleChanged(boardId)
  } catch {
    // Board-title inference must never disrupt the assistant turn.
  }
}
