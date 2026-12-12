import { useEffect, useRef, useState } from "react"
import { useNavigate, useParams } from "@tanstack/react-router"
import { ChevronDownIcon, DocumentFileIcon } from "@/components/icons"
import { REVEAL_SOURCE_EVENT } from "@/components/markdown/markdown-link"
import { useBoardAppStore } from "@/features/board/harness/store/board-app-store"
import { getJazzCanvasEntity } from "@/features/board/jazz/jazz-canvas-api"
import { readOfflineIdentity, sameOfflineIdentity } from "@/features/board/jazz/jazz-offline-identity"
import { centerNoteSearch } from "@/features/board/utils/center-note"
import { docAnchorId, type DocSource } from "../../utils/doc-sources"


/**
 * One cited document. The row jumps to the doc node on the board (the node's id
 * IS the docId, so `?center=<docId>` centers it via useCenterFromUrl); the
 * chevron expands the passages that grounded the answer, kept separate so a row
 * click always navigates. The `anchorId` lets a linkified title in the answer
 * scroll to THIS message's source card (not an older one's) and dispatches
 * `REVEAL_SOURCE_EVENT` on it — the listener below opens the passages, since the
 * card is React-controlled and can't be revealed via a DOM `open` attribute.
 */
const DocSourceItem = ({ source, anchorId, onLocate }: { source: DocSource; anchorId: string; onLocate: (docId: string) => void }) => {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const reveal = (): void => setOpen(true)
    el.addEventListener(REVEAL_SOURCE_EVENT, reveal)
    return () => el.removeEventListener(REVEAL_SOURCE_EVENT, reveal)
  }, [])

  return (
    <div ref={ref} id={anchorId} className="scroll-mt-16 rounded-lg border border-border/60 bg-transparent">
      <div className="flex items-center gap-2 px-2 py-1.5 text-xs">
        <button
          type="button"
          onClick={() => onLocate(source.docId)}
          title="Find on board"
          aria-label={`Find "${source.docTitle || "Document"}" on board`}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left hover:text-secondary-foreground"
        >
          <DocumentFileIcon className="size-3.5 shrink-0 text-primary" strokeWidth={2} />
          <span className="truncate text-primary">{source.docTitle || "Document"}</span>
        </button>
        <span className="shrink-0 text-muted-foreground">
          {source.passages.length} passage{source.passages.length === 1 ? "" : "s"}
        </span>
        {source.passages.length > 0 && (
          <button
            type="button"
            aria-label={open ? "Hide passages" : "Show passages"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-secondary-foreground"
          >
            <ChevronDownIcon className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={2} />
          </button>
        )}
      </div>
      {open && source.passages.length > 0 && (
        <div className="space-y-2 px-3 pb-2 pt-1">
          {source.passages.map((p, i) => (
            <p key={i} className="whitespace-pre-wrap break-words text-xs text-muted-foreground">
              {p}
            </p>
          ))}
        </div>
      )}
    </div>
  )
}


/**
 * Document Sources for an answer (F2 B7) — the documents `doc_search` actually
 * retrieved from this turn, keyed by the unique `docId`. Clicking a row jumps to
 * the doc node on the board; the chevron expands its grounding passages.
 */
export const DocSourcesView = ({ sources, messageId }: { sources: DocSource[]; messageId: string }) => {
  const navigate = useNavigate()
  const params = useParams({ strict: false }) as { id?: string }
  const request = useRef(0)
  useEffect(() => () => { request.current += 1 }, [params.id, messageId])

  const locate = (docId: string): void => {
    const attempt = ++request.current
    const scope = useBoardAppStore.getState()
    const boardId = params.id
    // Keep the existing route behavior for local and legacy chats. The Jazz
    // canvas only contains one folder layer, so its URL also needs the live
    // document's parent. Read that parent only on an explicit Locate click.
    if (import.meta.env.VITE_DIM0_JAZZ_CANVAS !== "1" || !boardId || scope.boardId !== boardId) {
      scope.setViewMode("board")
      void navigate({ to: ".", replace: true, search: (prev: Record<string, unknown>) => ({ ...prev, center: docId }) })
      return
    }
    const identity = readOfflineIdentity()
    void getJazzCanvasEntity(boardId, docId, identity?.accountId).then(record => {
      const current = useBoardAppStore.getState()
      const currentIdentity = readOfflineIdentity()
      if (request.current !== attempt || current.boardId !== boardId || current.rootId !== scope.rootId ||
          ((identity || currentIdentity) && !sameOfflineIdentity(identity, currentIdentity))) return
      if (!record || record.id !== docId || record.boardId !== boardId || record.kind !== "node" ||
          record.payload.type !== "document") return
      const parent = record.payload.parentId
      if (parent != null && typeof parent !== "string") return
      current.setViewMode("board")
      void navigate({ to: ".", replace: true, search: centerNoteSearch(parent ?? null, docId) })
    }).catch(() => { /* An unavailable document has no verified location. */ })
  }

  if (sources.length === 0) return null

  return (
    <div className="mt-2 min-w-0 space-y-1">
      <div className="ml-1 flex items-center gap-1 text-xs font-mono text-muted-foreground">
        <DocumentFileIcon className="size-4 shrink-0 text-primary" strokeWidth={2} />
        <span className="text-primary">Documents</span>
      </div>
      {sources.map((s) => (
        <DocSourceItem key={s.docId} source={s} anchorId={docAnchorId(messageId, s.docId)} onLocate={locate} />
      ))}
    </div>
  )
}
