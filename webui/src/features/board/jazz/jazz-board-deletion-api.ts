export type JazzBoardDeletion = {
  boardId: string
  deleted: true
  replayed: boolean
}

export class JazzBoardDeletionError extends Error {
  readonly status: number | null

  constructor(message = "Could not delete Jazz board", status: number | null = null) {
    super(message)
    this.name = "JazzBoardDeletionError"
    this.status = status
  }
}

function isDeletionResponse(value: unknown, boardId: string): value is {
  boardId: string
  deleted: true
  replayed: boolean
} {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false
  const result = value as Record<string, unknown>
  return Object.keys(result).length === 3 && result.boardId === boardId &&
    result.deleted === true && typeof result.replayed === "boolean"
}

/** Delete one owned Jazz board using an immutable request ID for safe retries. */
export async function deleteJazzBoard(boardId: string, requestId: string): Promise<JazzBoardDeletion> {
  let response: Response
  try {
    response = await fetch("/patchboard-private/api/boards/delete", {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ board_id: boardId, request_id: requestId }),
    })
  } catch {
    throw new JazzBoardDeletionError()
  }

  if (!response.ok) throw new JazzBoardDeletionError(undefined, response.status)

  let value: unknown
  try {
    value = await response.json()
  } catch {
    throw new JazzBoardDeletionError()
  }
  if (!isDeletionResponse(value, boardId)) throw new JazzBoardDeletionError()
  return value
}
