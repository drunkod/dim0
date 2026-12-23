import { isTemporaryPersonalPageBootstrapStatus, temporaryPersonalPageBootstrap } from "../community-page/jazz-personal-page-session-bootstrap.ts"

export type JazzDirectoryBoard = { board_id: string; title: string; role: string }


function fetchJazzDirectory(signal?: AbortSignal, expectedAccountId?: string) {
  const session: RequestInit = expectedAccountId === undefined ? { credentials: "include" } : {
    credentials: "same-origin", redirect: "error", headers: { "X-Expected-Account-Id": expectedAccountId },
  }
  return fetch("/patchboard-private/api/boards", { ...session, cache: "no-store", signal })
}


/** Current account's authorized board directory. Never fall back to stale legacy lists. */
export async function listJazzDirectory(signal?: AbortSignal): Promise<JazzDirectoryBoard[]> {
  const response = await fetchJazzDirectory(signal)
  if (!response.ok) throw new Error("Cannot load your Jazz boards")
  const data = await response.json() as { boards: JazzDirectoryBoard[] }
  return data.boards
}


/** Raw, account-bound Viewer/Editor proof for one selected private Page. */
export async function readJazzPersonalPageDirectoryRole(
  boardId: string, expectedAccountId: string, signal: AbortSignal,
): Promise<"viewer" | "editor" | null | typeof temporaryPersonalPageBootstrap> {
  const accountUuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
  if (signal.aborted || expectedAccountId.length !== 36 || !accountUuid.test(expectedAccountId)) return null
  try {
    const response = await fetchJazzDirectory(signal, expectedAccountId)
    if (signal.aborted) return null
    if (isTemporaryPersonalPageBootstrapStatus(response.status)) return temporaryPersonalPageBootstrap
    if (response.status !== 200) return null
    const data = await response.json() as { boards?: JazzDirectoryBoard[] } | null
    const boards = data?.boards
    if (signal.aborted || !Array.isArray(boards)) return null
    const matches = boards.filter(board => board?.board_id === boardId)
    const role = matches.length === 1 ? matches[0].role : null
    return role === "viewer" || role === "editor" ? role : null
  } catch { return null }
}
