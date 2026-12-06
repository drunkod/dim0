import { toast } from "sonner"
import type { Editor } from "@tiptap/core"
import { downscaleImage } from "@/features/board/components/flow/utils/downscale-image"
import { uploadImage } from "@/features/board/api/upload-image"
import { primeImageCache } from "./image-cache"
import { useBoardAppStore } from "@/features/board/harness/store/board-app-store"
import { useAppStore } from "@/store"
import { currentJazzIdentity } from "@/features/board/jazz/jazz-auth-client"


/**
 * Shared pipeline for inserting a local image file into the editor: downscale
 * to max 1920x1080, upload to backend, then insert an `<img>` node at the
 * given position (or current selection). Mirrors the canvas pipeline so a
 * single source of truth handles compression + persistence.
 */
export async function insertImageFromFile(
  editor: Editor,
  file: File,
  pos?: number,
): Promise<boolean> {
  if (!file.type.startsWith("image/")) {
    toast.error(`"${file.name}" is not an image`)
    return false
  }

  const path = window.location.pathname
  const local = path.startsWith("/local/")
  const boardId = useBoardAppStore.getState().boardId
  const rootId = useBoardAppStore.getState().rootId
  const userId = useAppStore.getState().userId
  const jazz = !local && import.meta.env.VITE_DIM0_JAZZ_CANVAS === "1"
  if ((!local && !useBoardAppStore.getState().canEdit) || !editor.isEditable || (jazz && !boardId)) return false

  try {
    const identity=jazz?await currentJazzIdentity():null
    if(jazz&&!identity)return false
    const { blob, mimeType } = await downscaleImage(file)
    const prepared=jazz?await currentJazzIdentity():null
    if(jazz&&(!prepared||prepared.id!==identity?.id||prepared.accountId!==identity.accountId))return false
    const beforeUpload=useBoardAppStore.getState()
    if(window.location.pathname!==path||editor.isDestroyed||!editor.isEditable||beforeUpload.boardId!==boardId||beforeUpload.rootId!==rootId||
        (!local&&(!beforeUpload.canEdit||(!jazz&&useAppStore.getState().userId!==userId))))return false
    const ext = mimeType === "image/png" ? "png" : "jpg"
    const base = file.name?.replace(/\.[^.]+$/, "") || "image"
    const { dataUrl, filePath } = await uploadImage(blob, `${base}.${ext}`, {
      mode: local ? "local" : jazz ? "jazz" : "legacy",
      boardId: jazz ? boardId ?? undefined : undefined,
      ...(identity?{identity:{id:identity.id,accountId:identity.accountId}}:{}),
    })

    const actual=jazz?await currentJazzIdentity():null
    if(jazz&&(!actual||actual.id!==identity?.id||actual.accountId!==identity.accountId))return false
    const current = useBoardAppStore.getState()
    if (window.location.pathname!==path || editor.isDestroyed || !editor.isEditable || current.boardId !== boardId || current.rootId !== rootId ||
        (!local && (!current.canEdit || (!jazz&&useAppStore.getState().userId !== userId)))) return false

    // Persist the short server `filePath` as `src` so the markdown stays
    // compact (a base64 dataUrl would blow past backend embedding limits).
    // The NodeView resolves filePath → dataUrl for rendering, with a cache
    // pre-warmed here so the freshly-inserted image renders immediately.
    if (!jazz) primeImageCache(filePath, dataUrl)

    const insertAt = pos ?? editor.state.selection.from
    editor
      .chain()
      .focus()
      .insertContentAt(insertAt, {
        type: "image",
        attrs: { src: filePath, alt: base },
      })
      .run()
    return true
  } catch (err) {
    console.error("[insertImageFromFile] failed", err)
    toast.error(`Failed to add "${file.name}"`)
    return false
  }
}


/**
 * Open the system file picker and forward the selected files through
 * `insertImageFromFile` one by one. Used by the slash-command entry.
 */
export function pickAndInsertImage(editor: Editor): void {
  const input = document.createElement("input")
  input.type = "file"
  input.accept = "image/*"
  input.multiple = true
  input.onchange = async () => {
    const files = Array.from(input.files ?? [])
    for (const file of files) {
      // sequential so the inserted positions don't clash on rapid uploads
      await insertImageFromFile(editor, file)
    }
  }
  input.click()
}
