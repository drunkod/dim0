import type { ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { markdown, object } from "../view-data/fields"
import { configurationRows, readAuthoring } from "./authoring"
import { inQueueFrame, readQueueHeader, writeQueueRank } from "./queue-rank"

// Ordinary canvasFieldPatchSchema limits UTF-16 string length (Zod .max(16000)).
export const rankMarkdownLimit = 16_000

export type RankScope = Pick<ConfirmedBoardProjection, "boardId" | "rootId" | "accountId">
type State = { boardId: string | null; rootId: string | null; boardVisibility: string | null; boardRole: string | null; viewMode: "board" | "files" | "list" | "page"; canEdit: boolean }
type Selected = { id: string; version: number }
export type RankEditBase = { configuration: Selected }

/** Editor-only, same accepted layer and same frame as the queue descriptor; includes unranked notes. */
export function readQueueSource(snapshot: ConfirmedBoardProjection) {
  if (snapshot.publicRead) return null
  const state = readAuthoring(snapshot)
  const config = object(state.value)
  if (state.conflict || !state.current || config?.template !== "performance-queue" ||
      Object.keys(config).length !== 2 || typeof config.frameId !== "string") return null
  const frame = state.data.get(config.frameId)
  if (!frame?.bounds || frame.type !== "frame") return null
  const bounds = frame.bounds
  const choices = Array.from(state.data.rows()).filter(row => inQueueFrame(row, bounds)).map(row => {
    const fields = row.fields(["title", "text"])
    return { id: row.id, version: row.version, bounds: row.bounds, title: fields[0].value, rank: readQueueHeader(fields[1].value)?.rank ?? null }
  })
  return { configuration: { id: state.current.id, version: state.current.version }, choices }
}

/** Recheck current authenticated scope + configuration + membership; the server enforces the final CAS. */
export function prepareRankPatch(expected: RankScope, base: RankEditBase, target: Selected, input: string,
  current: ConfirmedBoardProjection | null, state: State) {
  if (!current || current.publicRead || current.nativeRole === "viewer" || current.boardId !== expected.boardId || current.rootId !== expected.rootId ||
      current.accountId !== expected.accountId || state.boardId !== expected.boardId || state.rootId !== expected.rootId ||
      state.viewMode !== "board" || !state.canEdit || state.boardVisibility !== "private" || (state.boardRole !== "owner" && state.boardRole !== "member")) return null
  const live = readQueueSource(current)
  if (!live || live.configuration.id !== base.configuration.id || live.configuration.version !== base.configuration.version ||
      !live.choices.some(item => item.id === target.id && item.version === target.version)) return null
  const persisted = configurationRows(current).find(item => item.id === target.id && item.version === target.version)
  if (!persisted) return null
  // Use the full original content rather than the clipped 2000-character display field.
  const originalMarkdown = markdown(persisted.payload.content)
  const content = writeQueueRank(originalMarkdown, input)
  return content === null ? null : { boardId: current.boardId, id: persisted.id, version: persisted.version,
    accountId: current.accountId, originalMarkdown, patch: { content_markdown: content } }
}
