import { useCallback } from "react"
import { toast } from "sonner"
import type { CanvasStore, NodeId } from "@canvas-harness/core"
import { createDefaultNote } from "@/features/board/types/note"
import { noteToNode } from "../convert/note-to-node"
import { useBoardAppStore } from "../store/board-app-store"
import { currentJazzIdentity } from "@/features/board/jazz/jazz-auth-client"


const ICON_NODE_SIZE = 220


export type AddIconOptions = {
  /** World-space coordinate the icon should be centered on. */
  position?: { x: number; y: number }
  /**
   * Optional glyph color the user picked in the dialog. Stored on
   * `note.style.textColor` since SVG icons follow text-color semantics
   * (Tailwind's `text-foreground` → CSS `color` → SVG `currentColor`).
   * The convert path then mirrors textColor → iconColor for the
   * canvas-harness paint step. Theme-adaptation is automatic via the
   * existing color projection pipeline.
   */
  color?: string | null
}


/**
 * Fetch raw SVG markup for an Iconify icon name (e.g. "lucide:home").
 * Uses Iconify's public CDN — same icon library as our search results.
 * Returns the full `<svg>…</svg>` markup; `null` on network failure or
 * 404 (the caller surfaces a toast).
 */
export const fetchIconSvg = async (iconName: string): Promise<string | null> => {
  const slug = iconName.includes(":") ? iconName.replace(":", "/") : iconName
  try {
    const res = await fetch(`https://api.iconify.design/${slug}.svg`)
    if (!res.ok) return null
    const text = await res.text()
    if (!text.trim().startsWith("<svg")) return null
    return text
  } catch {
    return null
  }
}


/**
 * Harness-native icon insertion. Creates an icon-type Note carrying
 * the Iconify name (for round-trip persistence) and pre-fills the
 * canvas-harness Node's `data.src` with the resolved SVG markup so
 * `paintIconNode` renders immediately. On reload, [use-hydrate-icon-nodes.ts]
 * re-fetches the SVG since we don't persist the markup itself.
 */
export const useHarnessAddIcon = (
  store: CanvasStore,
  boardId: string | null,
  rootId: string | null,
) => {
  const canEdit = useBoardAppStore((s) => s.canEdit)
  return useCallback(
    async (iconName: string, options: AddIconOptions = {}): Promise<boolean> => {
      if (!boardId) return false
      const local = window.location.pathname.startsWith("/local/")
      const jazz = !local && import.meta.env.VITE_DIM0_JAZZ_CANVAS === "1"
      let identity: Awaited<ReturnType<typeof currentJazzIdentity>> = null
      try {
        if (jazz) {
          const current = useBoardAppStore.getState()
          if (!canEdit || !current.canEdit || current.boardId !== boardId || current.rootId !== rootId) return false
          identity = await currentJazzIdentity()
          if (!identity) return false
        }
        const svg = await fetchIconSvg(iconName)
        if (!svg) {
          toast.error(`Couldn't load "${iconName}"`)
          return false
        }
        if (jazz) {
          const latestIdentity = await currentJazzIdentity()
          const current = useBoardAppStore.getState()
          if (!latestIdentity || latestIdentity.id !== identity?.id ||
              latestIdentity.accountId !== identity.accountId || !current.canEdit ||
              current.boardId !== boardId || current.rootId !== rootId) return false
        }
        const note = createDefaultNote({ boardId, nodeType: "icon" })
        if (rootId) note.parentId = rootId
        note.properties.iconData = {
          type: "icon",
          icon: { type: "icon", icon: iconName },
        }
        if (options.color) note.style.textColor = options.color
        note.properties.nodeSize = {
          type: "size",
          size: { width: ICON_NODE_SIZE, height: ICON_NODE_SIZE },
        }
        const center = options.position ?? { x: 0, y: 0 }
        note.properties.nodePosition = {
          type: "position",
          position: {
            x: center.x - ICON_NODE_SIZE / 2,
            y: center.y - ICON_NODE_SIZE / 2,
          },
        }
        const node = noteToNode(note)
        const withSrc = {
          ...node,
          data: {
            ...(node.data as object),
            src: svg,
            alt: iconName,
          },
        }
        store.addNode(withSrc as typeof node)
        store.setSelection([withSrc.id as NodeId])
        return true
      } catch {
        toast.error(`Couldn't add "${iconName}"`)
        return false
      }
    },
    [store, boardId, rootId, canEdit],
  )
}
