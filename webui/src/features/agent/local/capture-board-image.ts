import type { CanvasStore } from "@canvas-harness/core"
import { blobToDataUri } from "@canvas-harness/core"
import type { LlmImage } from "@/features/agent/engine/types"
import type { PublicModel } from "@/features/agent/types/model-catalog"
import { getBoardCaptureRef } from "@/features/board/harness/board-capture-ref"
import { agentLog } from "@/features/agent/engine/debug"
import { shouldAttachBoardImage } from "./board-image-gate"


/** Capture the current board viewport when the local vision gate allows it. */
export const captureBoardImage = async (
  store: CanvasStore,
  llmCatalog: PublicModel[],
  llmModel: string,
): Promise<LlmImage[] | undefined> => {
  if (!shouldAttachBoardImage(store, llmCatalog, llmModel)) return undefined
  try {
    const t0 = performance.now()
    const blob = await getBoardCaptureRef()?.()
    if (!blob) return undefined
    const url = await blobToDataUri(blob)
    agentLog.capture(Math.round(performance.now() - t0), blob.size)
    return [{ url }]
  } catch (e) {
    agentLog.error("board viewport capture", e)
    return undefined
  }
}
