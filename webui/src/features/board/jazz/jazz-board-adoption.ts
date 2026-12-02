import type { BoardContent } from "@/features/board/model"
import type { CanvasPayload } from "./jazz-canvas-api"
import { nodeToNote } from "../harness/convert/node-to-note"
import { edgeToLink } from "../harness/convert/edge-to-link"

export type JazzAdoptionCommand = {
  boardId: string
  actorId: string
  title: string
  requestId: string
  capturedSeq: number
  entities: Array<{ kind: "node" | "link"; payload: CanvasPayload }>
}

export type JazzAdoptionReceipt = {
  boardId: string
  adopted: true
  capturedSeq: number
  entityCount: number
}

export type JazzAdoptionOutcome =
  | { status: "adopted"; receipt: JazzAdoptionReceipt }
  | { status: "blocked"; reason: "fence-unavailable" | "newer-local-edits"; message: string }
  | { status: "failed"; error: unknown }

export type JazzAdoptionJournal = { command: JazzAdoptionCommand; contentFingerprint: string; state: "pending" | "confirmed" }

export type JazzBoardAdoptionDependencies = {
  boardId: string
  actorId: string
  title: string
  hasExclusiveWriterFence: () => boolean
  withWriterFence: <T>(run: () => Promise<T>) => Promise<T>
  flushPersistence: () => Promise<void>
  capture: () => Promise<{ content: BoardContent; seq: number }>
  current: () => Promise<{ content: BoardContent; seq: number }>
  requestId: () => string
  loadJournal: () => Promise<JazzAdoptionJournal | undefined>
  saveJournal: (journal: JazzAdoptionJournal) => Promise<void>
  send: (command: JazzAdoptionCommand) => Promise<JazzAdoptionReceipt>
  confirmRegistryFlip: (receipt: JazzAdoptionReceipt) => Promise<void>
}

const stableJson = (value: unknown) => JSON.stringify(value)

/** Convert every captured harness entity into the lossless Dim0 wire snapshot. */
export function jazzAdoptionPayload(content: BoardContent, boardId: string): JazzAdoptionCommand["entities"] {
  const nodes = new Map(content.nodes.map(node => [String(node.id), node]))
  const entities: JazzAdoptionCommand["entities"] = []
  for (const node of content.nodes) {
    const note = nodeToNote(node)
    const payload = { ...note, graphUid: boardId } as CanvasPayload
    if (note.type === "document") throw new Error("Document nodes are not supported by Jazz board adoption yet")
    if (node.type === "image" || node.type === "icon" || (node.data?.src && String(node.data.src).startsWith("asset:")))
      throw new Error("Asset-backed nodes are not supported by Jazz board adoption yet")
    entities.push({ kind: "node", payload })
  }
  for (const edge of content.edges) {
    const link = edgeToLink(edge, nodes)
    entities.push({ kind: "link", payload: { ...link, graphUid: boardId } as CanvasPayload })
  }
  if (entities.length !== content.nodes.length + content.edges.length)
    throw new Error("The canvas snapshot contains entities that could not be adopted")
  return entities
}

/** Adopt a frozen final capture while a caller-provided exclusive writer fence is held. */
export async function adoptCapturedJazzBoard(deps: JazzBoardAdoptionDependencies): Promise<JazzAdoptionOutcome> {
  if (!deps.hasExclusiveWriterFence()) return {
    status: "blocked", reason: "fence-unavailable",
    message: "Adoption requires a genuine exclusive local writer fence; board registry remains local.",
  }
  try {
    return await deps.withWriterFence(async () => {
      await deps.flushPersistence()
      let journal = await deps.loadJournal()
      if (!journal) {
        const finalCapture = await deps.capture()
        if (finalCapture.content.nodes.some(node => node.data?.parentId != null && !finalCapture.content.nodes.some(candidate => String(candidate.id) === String(node.data?.parentId))))
          throw new Error("This local snapshot contains a nested page whose parent is missing")
        const command: JazzAdoptionCommand = Object.freeze({
          boardId: deps.boardId, actorId: deps.actorId, title: deps.title.trim(),
          requestId: deps.requestId(), capturedSeq: finalCapture.seq,
          entities: jazzAdoptionPayload(finalCapture.content, deps.boardId),
        })
        journal = { command, contentFingerprint: stableJson(finalCapture.content), state: "pending" }
        await deps.saveJournal(journal)
      }
      const receipt = await deps.send(journal.command)
      const latest = await deps.current()
      if (latest.seq !== journal.command.capturedSeq ||
          stableJson(latest.content) !== journal.contentFingerprint) {
        return { status: "blocked", reason: "newer-local-edits",
          message: "Local content changed after the confirmed capture. Keep this board local and reconcile before retrying." }
      }
      await deps.saveJournal({ ...journal, state: "confirmed" })
      await deps.confirmRegistryFlip(receipt)
      return { status: "adopted", receipt }
    })
  } catch (error) {
    return { status: "failed", error }
  }
}
