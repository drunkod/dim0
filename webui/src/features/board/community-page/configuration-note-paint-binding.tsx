import { useLayoutEffect } from "react"
import { bindNodeContentPresentation } from "@canvas-harness/core"
import { useCanvasStore } from "@canvas-harness/react"
import { useCopy } from "@/i18n"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { readConfirmedBoardProjection, subscribeConfirmedBoardProjection } from "../view-data/confirmed-board"
import { prepareConfigurationNotePaint } from "./configuration-note-paint"

/** Local display owner only. Mounted next to the ordinary Board renderer, not
 * in Page, the editable Sheet, or a separately constructed Applet store. */
export function ConfigurationNotePaintBinding({ boardId, rootId }: {
  boardId: string | null; rootId: string | null
}) {
  const store = useCanvasStore()
  const { language } = useCopy()
  useLayoutEffect(() => {
    if (!boardId) return
    const readScope = useBoardAppStore.getState
    const readSnapshot = () => {
      const current = readConfirmedBoardProjection(store)
      return current?.boardId === boardId && current.rootId === rootId ? current : null
    }
    let previous: ReturnType<typeof readSnapshot> | undefined
    let previousGuard: string | undefined
    let release: (() => void) | undefined
    const refresh = () => {
      const snapshot = readSnapshot()
      const s = readScope()
      const guard = JSON.stringify([s.boardId, s.rootId, s.viewMode, s.boardRole,
        s.boardVisibility, s.canEdit, s.presentationMode])
      // Unrelated store changes (selection, chrome, presence, etc.) must not
      // scan the Note declarations or invalidate the renderer caches.
      if (snapshot === previous && guard === previousGuard) return
      previous = snapshot
      previousGuard = guard
      const resolve = prepareConfigurationNotePaint(readSnapshot, readScope, language)
      const old = release
      release = resolve ? bindNodeContentPresentation(store, resolve) : undefined
      // Vendor releases are generation-specific. Replacing first avoids an
      // intermediate canonical repaint; clearing without replacement restores it.
      old?.()
    }
    // Both subscriptions are synchronous: role/lease/Board changes can revoke a
    // display binding before React commits the next chrome or canvas.
    const stopBoard = useBoardAppStore.subscribe(refresh)
    const stopProjection = subscribeConfirmedBoardProjection(store, refresh)
    refresh()
    return () => {
      stopProjection()
      stopBoard()
      release?.()
    }
  }, [store, boardId, rootId, language])
  return null
}
