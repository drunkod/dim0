import { useCallback, useLayoutEffect, useRef } from "react"
import { toast } from "sonner"
import type { CanvasStore, Node } from "@canvas-harness/core"
import type { CanvasCreateDragEvent } from "@canvas-harness/react"
import {
  MAX_BOARD_DEPTH,
  canCreateSubBoard,
  nodeLimitFor,
} from "@/features/board/lib/board-limit"
import { createDefaultNote } from "@/features/board/types/note"
import { useAppStore } from "@/store"
import {useJazzBilling} from "@/features/user-settings/api/jazz-billing-context"
import {isJazzQuotaType,jazzNodeLimitForScope} from "@/features/board/lib/jazz-node-limit"
import { canvasTypeToDim0 } from "../convert/node-type"
import { useBoardAppStore } from "../store/board-app-store"
import { noteToNode, type NoteNodeData } from "../convert/note-to-node"
import {
  adaptNodeColors,
  applyColorsToStyle,
  pickStoredColors,
} from "../theme/color-adapter"
import { getBoardThemeMode } from "../theme/theme-mode-ref"
import { isStylableNodeType, type StyleMemoryApi } from "./use-style-memory"


/** Tools that materialize a new node on drag-to-create / click-to-create. */
const SHAPE_TOOLS = new Set([
  "rect",
  "ellipse",
  "diamond",
  "tag",
  "capsule",
  "thought-cloud",
  "layered-rect",
  "layered-ellipse",
  "layered-diamond",
  "soft-diamond",
  "text",
  "frame",
  // Custom node types — go through the same convert + addNode path
  // (createDefaultNote handles their default sizes / styles per type).
  "folder",
  "sheet",
  "code-sandbox",
  "widget",   // legacy — agent + paste can still produce these
  "applet",   // the creatable interactive-widget type; toolbar creates this
])


const isShapeTool = (tool: string): boolean => SHAPE_TOOLS.has(tool)


/** Friendly labels for limit toasts, keyed by dim0 node type. */
const CREATE_LABELS: Record<string, string> = {
  "mini-app": "mini-app",
  applet: "applet",
  "code-sandbox": "code sandbox",
  folder: "sub-board",
  document: "document",
}


// Creation is drag-only. A bare click never places a node — no onClick
// create handler is wired, and the lib's DRAG_CREATE_MIN_SIZE_PX (5px on
// screen) drops any too-small gesture before it ever reaches
// onCreateDrag, so accidental taps create nothing. A committed drag
// materializes the node at exactly the size the user drew. Text keeps
// its separate double-click-empty-canvas path (`handleDoubleClick` in
// harness-canvas.tsx); the lib also excludes the text tool from
// drag-create entirely.


/**
 * Fold the user's sticky style memory into a freshly-converted Node
 * for stylable tool types. Custom node types and frames are excluded
 * so they keep their built-in visual identity.
 *
 * Memory holds stored colors (the user's pick); we merge them, then
 * project for the current theme mode before assigning to `node.style`.
 * `data._storedColors` is refreshed so save round-trips the picked
 * colors, not their dark-mode shadows.
 */
export const applyStyleMemory = (node: Node, styleMemory: StyleMemoryApi): Node => {
  if (!isStylableNodeType(node.type)) return node
  if (node.type === "frame") return node
  const remembered = styleMemory.getNodeStyle()
  if (!remembered) return node

  // Merge memory onto the default style in stored-color space first.
  const mergedStored = { ...node.style, ...remembered }
  const storedColors = pickStoredColors(mergedStored)
  const mode = getBoardThemeMode()
  const displayColors = mode === "dark" ? adaptNodeColors(storedColors, "dark") : storedColors

  const nextData: NoteNodeData = {
    ...((node.data ?? {}) as NoteNodeData),
    _storedColors: storedColors,
  }
  return {
    ...node,
    style: applyColorsToStyle(mergedStored, displayColors),
    data: nextData,
  }
}


/**
 * onCreateDrag handler for `<Canvas>`. Routes a shape-tool drag-to-create
 * gesture into the conversion layer:
 *
 *   1. Build a fresh Dim0 Note via `createDefaultNote` so it carries
 *      the right default style + properties for round-trip persistence.
 *   2. Set its `nodePosition` / `nodeSize` from the drag rect.
 *   3. Convert to a canvas-harness Node and merge the user's sticky
 *      style memory before adding to the store.
 *
 * Creation is drag-only: a bare click never places a node (no onClick
 * create handler is wired), and the lib drops sub-5px gestures before
 * they reach us — so accidental taps create nothing. Select, pan, and
 * arrow tools are handled by the lib internally — we skip them here.
 */
export const useCreateHandlers = (
  store: CanvasStore,
  boardId: string | null,
  rootId: string | null,
  styleMemory: StyleMemoryApi,
  canCreateNow?: () => boolean,
  local = false,
): {
  handleCreateDrag: (e: CanvasCreateDragEvent) => void
  beginCreateDrag: (e: PointerEvent) => void
  cancelCreateDrag: () => void
} => {
  const userPlan = useAppStore((s) => s.userPlan)
  const billing=useJazzBilling()
  const currentFolderDepth = useBoardAppStore((s) => s.currentFolderDepth)
  const ticket = useRef<{ pointerId: number; tool: string } | null>(null)

  // A ticket belongs to this scope and the original pointer/tool. Clear it
  // synchronously on loss of the current role or scope, even if permission
  // is restored before pointerup. Local/legacy callers omit the gate.
  const cancelCreateDrag = useCallback(() => {
    if (!ticket.current) return
    ticket.current = null
    if (store.getInteractionState().mode === "creating-shape") store.resetInteractionState()
  }, [store])

  useLayoutEffect(() => {
    if (!canCreateNow) return
    const unsubscribe = useBoardAppStore.subscribe((next, prev) => {
      if (next.boardId !== prev.boardId || next.rootId !== prev.rootId ||
          next.tool !== prev.tool || !next.canEdit ||
          (next.boardRole !== "owner" && next.boardRole !== "member")) cancelCreateDrag()
    })
    return () => { unsubscribe(); cancelCreateDrag() }
  }, [canCreateNow, boardId, rootId, cancelCreateDrag])

  const beginCreateDrag = useCallback((e: PointerEvent) => {
    if (!canCreateNow) return
    cancelCreateDrag()
    const current = useBoardAppStore.getState()
    if (e.button !== 0 || !isShapeTool(current.tool) || !canCreateNow() ||
        current.boardId !== boardId || (current.rootId ?? null) !== (rootId ?? null) ||
        !current.canEdit || (current.boardRole !== "owner" && current.boardRole !== "member")) return
    ticket.current = { pointerId: e.pointerId, tool: current.tool }
  }, [canCreateNow, boardId, rootId, cancelCreateDrag])

  // Enforce per-board node limits + folder nesting depth at materialization
  // time (defense-in-depth alongside the toolbar's disabled affordances).
  const guardCreate = useCallback(
    (type: string): boolean => {
      if (type === "folder" && !canCreateSubBoard(currentFolderDepth)) {
        toast.error(`Maximum nesting depth reached (${MAX_BOARD_DEPTH + 1} levels).`)
        return false
      }
      const sceneCount = store.getAllNodes().filter((n) => n.type === type).length
      const jazzPaid=import.meta.env.VITE_DIM0_JAZZ_CANVAS==="1"&&isJazzQuotaType(type)
      const outside=useBoardAppStore.getState().jazzQuotaOutside
      const count=sceneCount+(jazzPaid&&!local&&outside?outside[type]:0)
      const limit=jazzPaid ? jazzNodeLimitForScope(type,billing,local) : nodeLimitFor(type,userPlan)
      if (limit!==null&&count>=limit) {
        const label = CREATE_LABELS[type] ?? type
        toast.error(
          `You've reached this board's ${label} limit (${limit}). ` +
          `Upgrade for more.`,
        )
        return false
      }
      return true
    },
    [store, userPlan, billing, currentFolderDepth, local],
  )

  const handleCreateDrag = useCallback(
    (e: CanvasCreateDragEvent): void => {
      if (!isShapeTool(e.tool)) return
      if (canCreateNow) {
        const admitted = ticket.current
        ticket.current = null
        const current = useBoardAppStore.getState()
        if (!admitted || admitted.pointerId !== e.native.pointerId ||
            admitted.tool !== e.tool || current.tool !== e.tool || e.native.type !== "pointerup" ||
            current.boardId !== boardId || (current.rootId ?? null) !== (rootId ?? null) ||
            !current.canEdit || (current.boardRole !== "owner" && current.boardRole !== "member") ||
            !canCreateNow()) return
      }
      const dim0Type = canvasTypeToDim0(e.tool)
      if (!guardCreate(dim0Type)) return
      const note = createDefaultNote({ boardId: boardId ?? "", nodeType: dim0Type })
      if (rootId) note.parentId = rootId
      note.properties.nodePosition = {
        type: "position",
        position: { x: e.rect.x, y: e.rect.y },
      }
      note.properties.nodeSize = {
        type: "size",
        size: { width: e.rect.w, height: e.rect.h },
      }
      // Auto-select the freshly-created node so the user can
      // immediately resize / style / move it without round-tripping
      // through the select tool. Matches tldraw / excalidraw /
      // figma. Same pattern at every single-node create path.
      const id = store.addNode(applyStyleMemory(noteToNode(note), styleMemory))
      store.setSelection([id])
    },
    [store, boardId, rootId, styleMemory, guardCreate, canCreateNow],
  )

  return { handleCreateDrag, beginCreateDrag, cancelCreateDrag }
}
