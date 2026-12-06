import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useCanvasStore, useNode } from "@canvas-harness/react"
import type { NodeId } from "@canvas-harness/core"
import { CancelPlainIcon, DownloadIcon } from "@/components/icons"
import { NoteIconControl } from "@/components/icons/note-icon-control"
import { Button } from "@/components/ui/button"
import { applyIconUpdateToBoardContents } from "@/features/board/api/apply-icon-update-to-board-contents"
import { applyTitleUpdateToBoardContents } from "@/features/board/api/apply-title-update-to-board-contents"
import { useGetNote } from "@/features/board/api/get-note"
import type { BoardContentItem } from "@/features/board/api/list-board-contents"
import { useUpdateNote } from "@/features/board/api/update-note"
import { SheetEditor } from "@/features/board/components/sheet/sheet-editor"
import { SheetStackBackground } from "@/features/board/components/sheet/sheet-stack-background"
import { createBoardPageProvider } from "@/features/board/providers/board-page-provider"
import type { Note, NoteProperties } from "@/features/board/types/note"
import type { IconProperty } from "@/features/newsfeed/types/properties"
import type { NoteNodeData } from "../../convert/note-to-node"
import { useBoardAppStore } from "../../store/board-app-store"
import { useOffSceneNote } from "./use-off-scene-note"
import { useIsLocalBoard } from "@/features/board/lib/use-is-local-board"
import { useJazzOffSceneSheet } from "./use-jazz-off-scene-sheet"
import { LocalSheetSyncAction } from "./local-sheet-sync-action"


export type SheetPanelProps = {
  nodeId: string
  onClose: () => void
}


const PANEL_CLASS =
  "absolute left-1/2 -translate-x-1/2 top-4 bottom-4 md:top-20 md:bottom-[96px] w-[min(900px,calc(100vw-2rem))] z-[55] flex flex-col rounded-lg border bg-card shadow-xl overflow-visible"


/**
 * Floating sheet editor — TipTap markdown editor backed by either the
 * canvas-harness store (sheets that live on the current canvas) or a
 * direct REST fetch (sub-pages reached from the editor's `/subpage`
 * slash command, which never enter the local scene). Mirrors prod's
 * local-or-remote pattern in sheet-node-panel.tsx.
 */
const LiveSheetPanel = memo(function LiveSheetPanel({
  nodeId,
  onClose,
}: SheetPanelProps) {
  const liveStore = useCanvasStore()
  const queryClient = useQueryClient()
  const liveNode = useNode(nodeId as NodeId)
  const activeBoardId = useBoardAppStore((s) => s.boardId)
  const localBoard = useIsLocalBoard()
  const jazz=!localBoard&&import.meta.env.VITE_DIM0_JAZZ_CANVAS==="1"
  const canEdit=useBoardAppStore(s=>s.canEdit)
  const openNodeSurface = useBoardAppStore((s) => s.openNodeSurface)
  const setActiveSurfaceRename = useBoardAppStore((s) => s.setActiveSurfaceRename)
  const setActiveSurfaceLabel = useBoardAppStore((s) => s.setActiveSurfaceLabel)

  // A sub-page lives in a layer that isn't on the canvas, so it's absent from the
  // live store. Load it OFF-SCENE from the local replica — read + sync-correct
  // edit — instead of the REST path, which 404s for a local (unsynced) board.
  const off = useOffSceneNote(liveStore, activeBoardId ?? null, nodeId, !jazz && !liveNode)
  const localNode = liveNode ?? off.node
  // The store that actually holds the note: the live canvas store for an on-canvas
  // sheet, else the off-scene store (whose edits sync via its own change wiring).
  const store = liveNode ? liveStore : off.store ?? liveStore
  const localData = (localNode?.data ?? {}) as Partial<NoteNodeData>
  const isLocalNote = !!localNode
  // While the off-scene load is in flight we don't yet know if the note exists —
  // don't flash "no longer exists".
  const offSceneLoading = !liveNode && !!activeBoardId && !off.ready

  // REST fallback ONLY for a synced note not yet materialized locally: the
  // off-scene load has settled (`off.ready`) without finding it in the replica.
  const { data: fetchedNote, isLoading: isFetchingNote } = useGetNote({
    boardId: activeBoardId ?? undefined,
    noteId: nodeId,
    enabled: !jazz && !isLocalNote && off.ready && !!activeBoardId,
  })

  // Resolved view of the note — prefer local store, fall back to fetch.
  // `boardId` ends with the note's own graphUid when known, so per-note
  // API calls (path, update, subpages) hit the right graph even for
  // sheets that belong to a different sub-graph.
  const noteLabel = localData.label?.markdown ?? fetchedNote?.label?.markdown
  const noteContent =
    localNode?.content ?? fetchedNote?.content?.markdown ?? ""
  const boardId =
    localData.graphUid ?? fetchedNote?.graphUid ?? activeBoardId ?? null
  const exists = isLocalNote || !!fetchedNote

  // Depth for the decorative "peek" ghost cards. The full breadcrumb/path lives in
  // the unified BoardBreadcrumb now, so this only needs the ancestor COUNT: for a
  // local sub-page it's the off-scene chain length; a synced sub-page not in the
  // replica just shows no stack (purely cosmetic) rather than paying a REST `/path`
  // round-trip for a single integer.
  const stackDepth = off.node ? Math.max(0, off.path.length - 1) : 0

  // Page provider — backs TipTap's /subpage slash command. List/get
  // hit the board API; create inserts a new sheet under this one;
  // onNavigate opens the target subpage as the active surface so
  // clicking a subpage ref inside the editor switches to it.
  const pageProvider = useMemo(() => {
    if (!boardId) return null
    return createBoardPageProvider({
      boardId,
      runtime:jazz?"jazz":"local",
      parentNoteId: nodeId,
      onNavigate: (id) => openNodeSurface(id, "sheet"),
    })
  }, [boardId, nodeId, openNodeSurface,jazz])

  const { mutate: updateNoteMutate } = useUpdateNote()
  const persistRemote = useCallback(
    (patch: Partial<Note>) => {
      if (!boardId||jazz) return
      updateNoteMutate({ boardId, noteId: nodeId, noteData: patch })
    },
    [boardId, nodeId, updateNoteMutate,jazz],
  )

  const persistTitle = useCallback(
    (next: string) => {
      if(jazz&&!useBoardAppStore.getState().canEdit)return
      const trimmed = next.trim()
      const prev = noteLabel?.trim() ?? ""
      if (trimmed === prev) return
      // Optimistically patch the sidebar tree so the rename shows before the
      // WS persist (local path) / HTTP round-trip (REST path) lands — mirror
      // of handleIconChange. The list view reads the live store, so its
      // store.updateNode below already keeps it in sync.
      if (boardId) {
        queryClient.setQueriesData<BoardContentItem[]>(
          { queryKey: ["localBoardContents", boardId] },
          (old) => applyTitleUpdateToBoardContents(old, nodeId, trimmed || null),
        )
      }
      if (isLocalNote) {
        // Read the freshest data from the target store (not the render-time
        // snapshot) so a prior off-scene edit isn't clobbered by a stale merge.
        const prevData = (store.getNode(nodeId as NodeId)?.data ?? {}) as Record<string, unknown>
        store.updateNode(nodeId as NodeId, {
          data: {
            ...prevData,
            label: trimmed ? { markdown: trimmed } : undefined,
          },
        })
      } else {
        persistRemote({ label: trimmed ? { markdown: trimmed } : undefined })
      }
    },
    [isLocalNote, nodeId, noteLabel, persistRemote, store, boardId, queryClient,jazz],
  )

  // Register the leaf rename with the store so the unified breadcrumb edits this
  // open sheet through the panel's own store (live / off-scene / REST) instead of
  // spinning up a competing store. Cleared on unmount (and on scope/surface change
  // by the store) so the breadcrumb falls back to an off-scene rename otherwise.
  useEffect(() => {
    setActiveSurfaceRename(persistTitle)
    return () => setActiveSurfaceRename(null)
  }, [setActiveSurfaceRename, persistTitle])

  // The document's own title lives here (Notion-style: icon + title + body); the
  // breadcrumb leaf shows the same name as navigation context and edits the same
  // store, so the two stay in sync.
  const [titleEditing, setTitleEditing] = useState(false)
  const [titleDraft, setTitleDraft] = useState(noteLabel ?? "")
  const titleInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (titleEditing) return
    setTitleDraft(noteLabel ?? "")
  }, [noteLabel, titleEditing])

  useEffect(() => {
    if (!titleEditing) return
    const frame = requestAnimationFrame(() => {
      titleInputRef.current?.focus()
      titleInputRef.current?.select()
    })
    return () => cancelAnimationFrame(frame)
  }, [titleEditing])

  const stopTitleEdit = useCallback(
    (save: boolean) => {
      if (save) persistTitle(titleDraft)
      else setTitleDraft(noteLabel ?? "")
      setTitleEditing(false)
    },
    [persistTitle, titleDraft, noteLabel],
  )

  // Publish the live title so the breadcrumb can show it even for a synced
  // sub-page that isn't in the on-device list yet (loaded here via REST).
  useEffect(() => {
    setActiveSurfaceLabel(noteLabel ?? "")
    return () => setActiveSurfaceLabel(null)
  }, [setActiveSurfaceLabel, noteLabel])

  const handleNoteChange = useCallback(
    (markdown: string) => {
      if (markdown === noteContent || (jazz&&!useBoardAppStore.getState().canEdit)) return
      if (isLocalNote) {
        store.updateNode(nodeId as NodeId, { content: markdown })
      } else {
        persistRemote({ content: { markdown } })
      }
    },
    [isLocalNote, noteContent, nodeId, persistRemote, store,jazz],
  )

  const currentProperties =
    (localData.properties as Partial<NoteProperties> | undefined) ??
    fetchedNote?.properties

  const currentIconValue = currentProperties?.iconData?.icon ?? null

  const handleIconChange = useCallback(
    (next: IconProperty["icon"] | null) => {
      if(jazz&&!useBoardAppStore.getState().canEdit)return
      const nextIconData: IconProperty = next ? { type: "icon", icon: next } : { type: "icon" }

      // Optimistically patch the sidebar's cache so it reflects the new
      // icon before persistence lands. Closes the WS-coalesce race on
      // the local path (where a synchronous refetch would beat the
      // 75 ms collab window) and the HTTP-round-trip flicker on the
      // REST path. Every cached level under this board (root + any
      // expanded folder) gets the matching item updated in place.
      if (boardId) {
        queryClient.setQueriesData<BoardContentItem[]>(
          { queryKey: ["localBoardContents", boardId] },
          (old) => applyIconUpdateToBoardContents(old, nodeId, next),
        )
      }

      if (isLocalNote) {
        const prevData = (store.getNode(nodeId as NodeId)?.data ?? {}) as Record<string, unknown>
        const prevProps =
          (prevData.properties as Partial<NoteProperties> | undefined) ?? {}
        store.updateNode(nodeId as NodeId, {
          data: {
            ...prevData,
            properties: { ...prevProps, iconData: nextIconData },
          },
        })
        return
      }
      // REST path: send a fully-merged properties object so the backend
      // (and the optimistic cache spread in useUpdateNote) doesn't drop
      // sibling property fields when replacing `properties`. The
      // refetch in useUpdateNote.onSettled acts as the trust-but-verify
      // step after the backend has confirmed the write.
      const merged: NoteProperties = {
        ...(fetchedNote?.properties as NoteProperties),
        iconData: nextIconData,
      }
      persistRemote({ properties: merged })
    },
    [
      isLocalNote,
      nodeId,
      store,
      fetchedNote,
      persistRemote,
      boardId,
      queryClient,jazz,
    ],
  )

  const handleDownloadMarkdown = useCallback(() => {
    if (!noteContent.trim()) return

    const safeBaseName =
      (noteLabel || "sheet")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "sheet"

    const blob = new Blob([noteContent], { type: "text/markdown;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `${safeBaseName}.md`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }, [noteContent, noteLabel])

  // Loading / missing states — only show "no longer exists" once the
  // REST fetch has settled (otherwise sub-pages flash that message
  // before their data arrives).
  if (!exists) {
    if (offSceneLoading || isFetchingNote) {
      return (
        <div
          className={`${PANEL_CLASS} items-center justify-center text-sm text-muted-foreground`}
        >
          Loading note…
        </div>
      )
    }
    return (
      <div
        className={`${PANEL_CLASS} items-center justify-center gap-3 text-sm text-muted-foreground`}
      >
        <p>This sheet no longer exists.</p>
        <Button variant="outline" size="sm" onClick={onClose}>
          Close
        </Button>
      </div>
    )
  }

  const displayTitle = noteLabel?.trim() || "Untitled note"

  return (
    <div className={PANEL_CLASS} onClick={(e) => e.stopPropagation()}>
      <SheetStackBackground depth={stackDepth} />
      {/* Breadcrumb / path lives in the unified BoardBreadcrumb (above the
          backdrop); the panel header keeps only the surface actions — the
          document title itself sits in the body below. */}
      <div className="flex w-full items-center justify-end gap-2 px-3 py-1.5">
        <div className="flex shrink-0 items-center gap-1">
          {localBoard&&import.meta.env.VITE_DIM0_JAZZ_CANVAS==="1"&&activeBoardId&&canEdit&&isLocalNote&&
            <LocalSheetSyncAction key={activeBoardId+":"+nodeId} boardId={activeBoardId} noteId={nodeId}/>}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={handleDownloadMarkdown}
            title="Download markdown"
            aria-label="Download markdown"
            disabled={!noteContent.trim()}
          >
            <DownloadIcon className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            title="Close"
            aria-label="Close"
          >
            <CancelPlainIcon className="size-4" />
          </Button>
        </div>
      </div>

      <SheetEditor
        key={nodeId}
        value={noteContent}
        editable={!jazz||canEdit}
        imageStorageMode={localBoard?"local":jazz?"jazz":"legacy"}
        onSave={handleNoteChange}
        pageProvider={pageProvider}
        parentNoteId={nodeId}
        className="min-h-0 flex-1"
        bodyHeader={
          <div className="group mx-auto max-w-[720px] pb-8">
            <div className="mb-3 min-h-[40px]">
              {(!jazz||canEdit)?<NoteIconControl icon={currentIconValue} onChange={handleIconChange} />:null}
            </div>

            {titleEditing ? (
              <input
                ref={titleInputRef}
                value={titleDraft}
                onChange={(event) => setTitleDraft(event.target.value)}
                onBlur={() => stopTitleEdit(true)}
                onKeyDown={(event) => {
                  // Keep typing (and Esc) inside the input: the surface host and
                  // canvas listen on window — Esc would close the sheet and letter
                  // keys would fire tool shortcuts.
                  event.stopPropagation()
                  if (event.key === "Enter") {
                    event.preventDefault()
                    stopTitleEdit(true)
                  }
                  if (event.key === "Escape") {
                    event.preventDefault()
                    stopTitleEdit(false)
                  }
                }}
                className="w-full border-0 bg-transparent px-0 py-0.5 text-3xl font-bold tracking-tight text-foreground focus:outline-none md:text-4xl"
                placeholder="Untitled note"
              />
            ) : (
              <button
                type="button"
                disabled={jazz&&!canEdit} onClick={() => setTitleEditing(true)}
                className="block w-full text-left text-3xl font-bold tracking-tight text-foreground transition-opacity hover:opacity-90 md:text-4xl"
                title={displayTitle}
              >
                {displayTitle}
              </button>
            )}
          </div>
        }
      />
    </div>
  )
})

/** A separate component preserves hook order as the live scene changes. */
export const SheetPanel=memo(function SheetPanel(props:SheetPanelProps){
  const node=useNode(props.nodeId as NodeId)
  const boardId=useBoardAppStore(s=>s.boardId)
  const local=useIsLocalBoard()
  return !local&&import.meta.env.VITE_DIM0_JAZZ_CANVAS==="1"&&!node
    ? <JazzOffScenePanel key={boardId+":"+props.nodeId} {...props} boardId={boardId}/>
    : <LiveSheetPanel {...props}/>
})

function JazzOffScenePanel({boardId,nodeId,onClose}:SheetPanelProps&{boardId:string|null}){
  const off=useJazzOffSceneSheet(boardId,nodeId,true)
  const open=useBoardAppStore(s=>s.openNodeSurface)
  const setLabel=useBoardAppStore(s=>s.setActiveSurfaceLabel)
  const setRename=useBoardAppStore(s=>s.setActiveSurfaceRename)
  const provider=useMemo(()=>boardId?createBoardPageProvider({runtime:"jazz",boardId,parentNoteId:nodeId,onNavigate:id=>open(id,"sheet")}):null,[boardId,nodeId,open])
  const title=off.title
  useEffect(()=>{setLabel(title);return()=>setLabel(null)},[title,setLabel])
  useEffect(()=>{setRename(off.canEdit?value=>off.save("title",value):null);return()=>setRename(null)},[off.canEdit,off.save,setRename])
  const [titleDraft,setTitleDraft]=useState(title)
  const [editing,setEditing]=useState(false)
  const canceled=useRef(false)
  useEffect(()=>{if(!editing)setTitleDraft(title)},[title,editing])
  if(!off.ready)return <div className={PANEL_CLASS}>Loading sheet…</div>
  if(!off.loaded)return <div className={PANEL_CLASS}><p>This sheet is unavailable.</p><Button onClick={onClose}>Close</Button></div>
  const finish=()=>{if(!canceled.current)off.save("title",titleDraft.trim());setEditing(false)}
  const body=off.body
  return <div className={PANEL_CLASS} onClick={e=>e.stopPropagation()}>
    <div className="flex items-center justify-end gap-2 px-3 py-1.5">
      <Button variant="ghost" size="icon-sm" title="Download markdown" aria-label="Download markdown" disabled={!body.trim()} onClick={()=>{
        const url=URL.createObjectURL(new Blob([body],{type:"text/markdown;charset=utf-8"}))
        const link=document.createElement("a");link.href=url;link.download="sheet.md";link.click();URL.revokeObjectURL(url)
      }}><DownloadIcon className="size-4"/></Button>
      <Button variant="ghost" size="icon-sm" title="Close" aria-label="Close" onClick={onClose}><CancelPlainIcon className="size-4"/></Button>
    </div>
    {off.failure&&<div role="alert" className="flex gap-2 px-4 text-sm">
      <span>{off.failure==="conflict"?"Another editor changed this sheet. Draft kept.":"Sheet save not confirmed. Draft kept."}</span>
      <Button size="sm" onClick={()=>void navigator.clipboard.writeText(off.draftText)}>Copy draft</Button>
      {off.failure!=="conflict"&&<Button size="sm" onClick={()=>void off.retry()}>Retry</Button>}
    </div>}
    {off.saving&&<span className="px-4 text-xs">Saving…</span>}
    <SheetEditor key={nodeId} imageStorageMode="jazz" value={body} onSave={value=>off.save("body",value)} editable={off.canEdit&&!off.failure} parentNoteId={nodeId} pageProvider={provider}
      className="min-h-0 flex-1" bodyHeader={<div className="group mx-auto max-w-[720px] pb-8">
        {off.canEdit&&!off.failure&&!off.saving&&<NoteIconControl icon={off.loaded.note.properties?.iconData?.icon??null} onChange={next=>void off.saveIcon(next?{type:"icon",icon:next}:{type:"icon"})}/>}
        {editing?<input aria-label="Sheet title" autoFocus value={titleDraft} onChange={e=>setTitleDraft(e.target.value)} onBlur={finish} onKeyDown={e=>{
          e.stopPropagation()
          if(e.key==="Enter"){e.preventDefault();e.currentTarget.blur()}
          if(e.key==="Escape"){e.preventDefault();canceled.current=true;setEditing(false)}
        }} className="w-full bg-transparent text-3xl font-bold"/>:
        <button type="button" disabled={!off.canEdit||!!off.failure} className="text-left text-3xl font-bold" onClick={()=>{canceled.current=false;setEditing(true)}}>{title||"Untitled note"}</button>}
      </div>}/>
  </div>
}
