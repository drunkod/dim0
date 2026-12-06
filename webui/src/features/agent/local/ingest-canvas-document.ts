import type { CanvasStore, OpBatch } from "@canvas-harness/core"
import { getCanvasStoreRef } from "@/features/board/harness/canvas-store-ref"
import { buildDocumentNodeBatch } from "@/features/board/harness/agent/doc-node"
import { getBoardPersistenceRef } from "@/features/board/persist/local/board-persistence-ref"
import { useBoardAppStore } from "@/features/board/harness/store/board-app-store"
import { ingestDocument, type IngestResult } from "./ingest-doc"

/** Import document data and its canvas pointer as one local durability unit. */
export const ingestCanvasDocument = async (opts: {
  store: CanvasStore
  boardId: string
  rootId: string | null
  title: string
  markdown: string
  pages: number
  page_markdown?: string[]
  expectedExistingId: string | null
  beforeCommit?: () => void
}): Promise<IngestResult> => {
  const persistence = getBoardPersistenceRef()
  const inScope = (): boolean => getBoardPersistenceRef() === persistence && getCanvasStoreRef() === opts.store &&
    useBoardAppStore.getState().boardId === opts.boardId && useBoardAppStore.getState().rootId === opts.rootId &&
    useBoardAppStore.getState().canEdit && persistence?.belongsToBoard(opts.boardId) === true
  if (!persistence || !inScope()) throw new Error("Board context changed")
  return ingestDocument({
    ...opts,
    shouldRefresh: inScope,
    commit: async (doc, chunks, existingId) => {
      opts.beforeCommit?.()
      if (!inScope()) throw new Error("Board context changed")
      const batch: OpBatch | null = existingId === null ? buildDocumentNodeBatch(opts.store, { docId: doc.id, title: doc.title, boardId: opts.boardId, rootId: opts.rootId }) : null
      await persistence.commitDocumentImport(doc, chunks, existingId, batch, opts.beforeCommit)
      // Already durable: hydrate without emitting another history write. The
      // history-id subscriber deliberately rewrites IDs for undo/redo.
      if (batch && inScope()) opts.store.applyBatch({ ...batch, origin: "remote" })
    },
  })
}
