export type JazzDirectoryBoard = { board_id: string; title: string; role: string }


/** Current account's authorized board directory, optionally bound to a verified page session. */
export async function listJazzDirectory(signal?: AbortSignal, expectedAccountId?: string): Promise<JazzDirectoryBoard[]> {
  const response = await fetch("/patchboard-private/api/boards", {
    credentials: "include", cache: "no-store", signal,
    ...(expectedAccountId ? { headers: { "X-Expected-Account-Id": expectedAccountId } } : {}),
  })
  if (!response.ok) throw new Error("Cannot load your Jazz boards")
  const data = await response.json() as { boards: JazzDirectoryBoard[] }
  return data.boards
}
