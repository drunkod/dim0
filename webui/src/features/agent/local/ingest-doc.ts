/**
 * Ingest a parsed document into a board's local store (F2 B6).
 *
 * Chunk the OCR'd markdown, persist it as a document + chunks, and refresh the
 * board's search index so `doc_search` sees it immediately. Titles are unique
 * per board (enforced at the UI): a same-title upload REUSES the existing
 * document's id (override in place) so citations in earlier answers stay valid.
 * The `docId` is the stable internal handle; the title is the human/model label.
 */
import { generateUuid } from "@/lib/common"
import { getLocalStores } from "@/features/local-stores"
import { refreshDocIndex } from "@/features/board/search/use-doc-index"
import { chunkMarkdown } from "@/features/agent/engine/doc-chunk"


export type IngestResult = { docId: string | null; chunks: number; replaced: boolean }


/**
 * Persist a parsed document (markdown → chunks) on a board and reindex it.
 * Returns the (possibly reused) doc id, the chunk count, and whether it replaced
 * a same-title document.
 */
export const ingestDocument = async (opts: {
  boardId: string
  title: string
  markdown: string
  pages: number
  page_markdown?: string[]
  expectedExistingId?: string | null
  commit?: (doc: import("@/features/board/persist/local/idb").DocumentRecord, chunks: import("@/features/board/persist/local/idb").ChunkRecord[], existingId: string | null) => Promise<void>
  shouldRefresh?: () => boolean
}): Promise<IngestResult> => {
  const { docs } = await getLocalStores()
  const existing = await docs.findByTitle(opts.boardId, opts.title)
  if (opts.expectedExistingId !== undefined && (existing?.id ?? null) !== opts.expectedExistingId) throw new Error("Document changed during import")
  const docId = existing?.id ?? generateUuid()

  // Same page-bound chunking as Jazz write_document: no overlap across a
  // source page boundary; blank pages consume a page number but no chunk ID.
  // Never infer page identity from page count or a joined Markdown string.
  let parts: Array<{ index:number; text:string; page?:number }>
  if(opts.page_markdown===undefined)parts=chunkMarkdown(opts.markdown)
  else{
    if(!Array.isArray(opts.page_markdown)||!Number.isInteger(opts.pages)||opts.pages<1||opts.pages>30||
      opts.page_markdown.length!==opts.pages||opts.page_markdown.some(p=>typeof p!=="string")||
      opts.page_markdown.join("\n\n")!==opts.markdown||opts.markdown.length>200000)
      throw new Error("Page text must match the canonical document markdown")
    let index=0
    parts=opts.page_markdown.flatMap((page,pageIndex)=>chunkMarkdown(page).map(c=>({index:index++,text:c.text,page:pageIndex+1})))
    if(parts.length>300)throw new Error("Document exceeds the shared text limit")
  }
  const chunkRecords = parts.map((c) => ({
    chunkId: `${docId}#${c.index}`,
    docId,
    boardId: opts.boardId,
    index: c.index,
    text: c.text,
    ...(c.page===undefined?{}:{page:c.page}),
  }))

  // An unreadable PDF (no OCR text → no chunks) must NOT persist: it would save
  // an empty document and, on a same-name re-upload, replaceDocument would wipe
  // the existing good version's chunks. Leave any existing doc untouched.
  if (chunkRecords.length === 0) {
    return { docId: null, chunks: 0, replaced: false }
  }

  const doc = { id: docId, boardId: opts.boardId, title: opts.title, pages: opts.pages, createdAt: Date.now() }
  if (opts.commit) await opts.commit(doc, chunkRecords, existing?.id ?? null)
  else await docs.replaceDocument(doc, chunkRecords)
  if (!opts.commit || !opts.shouldRefresh || opts.shouldRefresh()) await refreshDocIndex(opts.boardId)

  return { docId, chunks: chunkRecords.length, replaced: existing !== undefined }
}
