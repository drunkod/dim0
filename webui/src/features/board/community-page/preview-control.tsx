import type { CanvasStore, NodeId } from "@canvas-harness/core"
import { useNavigate } from "@tanstack/react-router"
import { useEffect, useMemo, useRef, useState } from "react"
import { useCopy } from "@/i18n"
import { usePageViewTransition } from "../harness/canvas/page-view-transition"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { centerNoteSearch } from "../utils/center-note"
import { readConfirmedBoardProjection, type ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { ensureCommunityPreview } from "./preview-action"
import { resolveCommunityPreviewTarget } from "./preview-target"

type Waiting = { id: string; expires: number }

/** Organizer-only Page control. No document mutation on mount or on projection changes. */
export function CommunityPreviewControl({ store, snapshot }: {
  store: CanvasStore; snapshot: ConfirmedBoardProjection
}) {
  const { t } = useCopy()
  const navigate = useNavigate()
  const transition = usePageViewTransition()
  const target = useMemo(() => resolveCommunityPreviewTarget(snapshot), [snapshot])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [waiting, setWaiting] = useState<Waiting | null>(null)
  const attempt = useRef(0)
  const locked = useRef(false)
  const observedId = useRef<string | null>(null)
  useEffect(() => () => { attempt.current++; locked.current = false }, [])

  const open = async () => {
    if (locked.current || (target.status !== "absent" && target.status !== "existing")) return
    const token = ++attempt.current
    locked.current = true
    observedId.current = target.status === "existing" ? target.id : null
    setBusy(true)
    setError(false)
    try {
      const result = await ensureCommunityPreview({ store, snapshot, title: t("Community page preview") })
      if (token !== attempt.current) return
      if (!result.ok) throw new Error("preview unavailable")
      setWaiting({ id: result.id, expires: Date.now() + 15000 })
    } catch {
      if (token !== attempt.current) return
      locked.current = false
      setBusy(false)
      setError(true)
    }
  }

  useEffect(() => {
    if (!waiting) return
    let done = false
    const fail = () => {
      if (done) return
      done = true
      locked.current = false
      setBusy(false)
      setWaiting(null)
      setError(true)
    }
    const check = () => {
      if (done) return
      const app = useBoardAppStore.getState()
      const current = readConfirmedBoardProjection(store)
      if (!current || current.publicRead || app.viewMode !== "page" || !app.canEdit ||
          app.boardVisibility !== "private" || (app.boardRole !== "owner" && app.boardRole !== "member") ||
          current.accountId !== snapshot.accountId || current.boardId !== snapshot.boardId ||
          current.rootId !== snapshot.rootId || app.boardId !== snapshot.boardId ||
          (app.rootId ?? null) !== snapshot.rootId) return fail()
      const live = resolveCommunityPreviewTarget(current)
      if (live.status !== "existing") {
        // A just-created or concurrently discovered preview may not have reached this canvas.
        // A preview we already observed locally, however, must not reappear after removal.
        if (observedId.current !== waiting.id && live.status === "absent") return
        return fail()
      }
      if (live.id !== waiting.id) return fail()
      observedId.current = waiting.id
      if (!store.getNode(live.id as NodeId)) return
      // The ordinary ?center handler drops missing IDs. Switch only after BOTH the
      // confirmed read and canvas node exist; never insert a synthetic local copy.
      done = true
      transition?.selectView("board")
      app.setViewMode("board")
      void navigate({ to: ".", replace: true, search: centerNoteSearch(snapshot.rootId, live.id) })
    }
    // A short-lived LOCAL canvas listener, not a second Jazz/network subscription.
    const off = store.subscribe("change", check)
    const timeout = setTimeout(fail, Math.max(0, waiting.expires - Date.now()))
    check()
    return () => { done = true; clearTimeout(timeout); off() }
  }, [waiting, target, snapshot, store, navigate, transition])

  if (target.status === "unavailable") return null
  if (target.status === "invalid" || target.status === "ambiguous") return <p role="status" className="text-sm text-muted-foreground">
    {t(target.status === "ambiguous" ? "More than one preview is linked to this layer." : "This layer's preview is not valid.")}
  </p>
  return <div>
    <button type="button" className="rounded border px-2 py-1 text-sm" disabled={busy} aria-busy={busy}
      onClick={() => { void open() }}>
      {t(target.status === "existing" ? "Open preview on board" : busy ? "Adding preview…" : "Add preview to board")}
    </button>
    {error && <p role="alert" className="text-sm text-destructive">{t("Could not open the preview. Try again.")}</p>}
  </div>
}
