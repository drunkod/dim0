import { useCallback } from "react"
import { toast } from "sonner"
import type { CanvasStore } from "@canvas-harness/core"
import { uploadImage } from "@/features/board/api/upload-image"
import { downscaleImage } from "@/features/board/components/flow/utils/downscale-image"
import { createDefaultNote } from "@/features/board/types/note"
import { noteToNode } from "../convert/note-to-node"
import { useBoardAppStore } from "../store/board-app-store"
import { useAppStore } from "@/store"
import { currentJazzIdentity } from "@/features/board/jazz/jazz-auth-client"


const IMAGE_NODE_MAX_DIMENSION = 420
const IMAGE_NODE_MIN_DIMENSION = 160


/**
 * Clamp the long edge to 420 and short edge to 160 while preserving the
 * source aspect ratio. Matches prod's [use-add-image-from-file] math so
 * dropped images render at the same size on both code paths.
 */
const nodeSizeFromImage = (
  width: number,
  height: number,
): { width: number; height: number } => {
  const ratio = width / height
  if (ratio >= 1) {
    let w = IMAGE_NODE_MAX_DIMENSION
    let h = w / ratio
    if (h < IMAGE_NODE_MIN_DIMENSION) {
      h = IMAGE_NODE_MIN_DIMENSION
      w = h * ratio
    }
    return { width: Math.round(w), height: Math.round(h) }
  }
  let h = IMAGE_NODE_MAX_DIMENSION
  let w = h * ratio
  if (w < IMAGE_NODE_MIN_DIMENSION) {
    w = IMAGE_NODE_MIN_DIMENSION
    h = w / ratio
  }
  return { width: Math.round(w), height: Math.round(h) }
}


export type AddImageOptions = {
  /** World-space coordinate the image should be centered on. */
  position?: { x: number; y: number }
  /** Optional offset added on top of `position` (used to stagger multi-drops). */
  positionOffset?: { x: number; y: number }
}


/**
 * Harness-native image insertion: downscale the file client-side,
 * upload via the existing image API, build a Note carrying the
 * resulting data URL, convert + add to the canvas store. Mirrors
 * prod's `useAddImageFromFile` but bypasses the legacy graph-store so
 * the dropped image actually lands on the harness canvas.
 */
export const useHarnessAddImage = (
  store: CanvasStore,
  boardId: string | null,
  rootId: string | null,
) => {
  const canEdit = useBoardAppStore((s) => s.canEdit)
  const userId = useAppStore((s) => s.userId)
  return useCallback(
    async (file: File, options: AddImageOptions = {}): Promise<boolean> => {
      if (!boardId) return false
      const path=window.location.pathname
      const local = path.startsWith("/local/")
      const jazz = !local && import.meta.env.VITE_DIM0_JAZZ_CANVAS === "1"
      if (!local && !canEdit) return false
      const captured = { boardId, rootId, userId }
      try {
        const identity=jazz?await currentJazzIdentity():null
        if(jazz&&!identity)return false
        const { blob, width, height, mimeType } = await downscaleImage(file)
        const prepared=jazz?await currentJazzIdentity():null
        if(jazz&&(!prepared||prepared.id!==identity?.id||prepared.accountId!==identity.accountId))return false
        const beforeUpload=useBoardAppStore.getState()
        if(window.location.pathname!==path||beforeUpload.boardId!==captured.boardId||beforeUpload.rootId!==captured.rootId||
            (!local&&(!beforeUpload.canEdit||(!jazz&&useAppStore.getState().userId!==captured.userId))))return false
        const ext = mimeType === "image/png" ? "png" : "jpg"
        const base = file.name?.replace(/\.[^.]+$/, "") || "image"
        const { dataUrl } = await uploadImage(blob, `${base}.${ext}`, {
          mode: local ? "local" : jazz ? "jazz" : "legacy",
          boardId: jazz ? boardId : undefined,
          ...(identity?{identity:{id:identity.id,accountId:identity.accountId}}:{}),
        })
        const actual=jazz?await currentJazzIdentity():null
        if(jazz&&(!actual||actual.id!==identity?.id||actual.accountId!==identity.accountId))return false
        const current = useBoardAppStore.getState()
        if (window.location.pathname!==path || current.boardId !== captured.boardId || current.rootId !== captured.rootId ||
            (!local && (!current.canEdit || (!jazz&&useAppStore.getState().userId !== captured.userId)))) return false
        const size = nodeSizeFromImage(width, height)

        const center = options.position
          ? {
              x: options.position.x + (options.positionOffset?.x ?? 0),
              y: options.position.y + (options.positionOffset?.y ?? 0),
            }
          : { x: 0, y: 0 }
        const position = {
          x: center.x - size.width / 2,
          y: center.y - size.height / 2,
        }

        const note = createDefaultNote({ boardId, nodeType: "image" })
        if (rootId) note.parentId = rootId
        note.properties.imageUrl = { type: "image", image: { url: dataUrl } }
        note.properties.nodeSize = { type: "size", size }
        note.properties.nodePosition = { type: "position", position }

        const id = store.addNode(noteToNode(note))
        store.setSelection([id])
        return true
      } catch (err) {
        console.error("[useHarnessAddImage] failed", err)
        toast.error(`Failed to add "${file.name}"`)
        return false
      }
    },
    [store, boardId, rootId, canEdit, userId],
  )
}
