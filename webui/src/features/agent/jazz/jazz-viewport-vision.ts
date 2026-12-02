import type { CanvasStore } from "@canvas-harness/core"
import type { LlmImage } from "../engine/types"
import { modelSupportsVision } from "../types/model-catalog"
import { jazzPublicModelCatalog } from "./jazz-model-catalog"
import type { ByokProvider } from "../engine/byok-client"
import { getBoardCaptureRef } from "@/features/board/harness/board-capture-ref"
import { getCanvasStoreRef } from "@/features/board/harness/canvas-store-ref"
import { captureBoardImage } from "../local/capture-board-image"

const MAX_IMAGE_DATA_URL_LENGTH = 4 * 1024 * 1024
const CAPTURE_TIMEOUT_MS = 3000

/** Capture an opt-in Jazz screenshot only while the verified account and board scope remain active. */
export const captureJazzViewportImage = async (
  store: CanvasStore,
  provider: ByokProvider,
  model: string,
  enabled: boolean,
  verifyAccount: () => Promise<void>,
): Promise<LlmImage[] | undefined> => {
  const catalogId = jazzPublicModelCatalog.find(entry => entry.vision && entry.routes.some(route => route.via === provider && route.model === model))?.id
  if (!enabled || !catalogId || !modelSupportsVision(jazzPublicModelCatalog, catalogId) || !store.getAllNodes().length) return undefined
  // Scope failures are not capture failures: stop the turn instead of sending
  // a screenshot (or continuing the turn) under a changed account.
  await verifyAccount()
  const captureFn=getBoardCaptureRef()
  if(!captureFn || getCanvasStoreRef()!==store)return undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let capture: LlmImage[] | undefined
  try {
    capture=await Promise.race([
      captureBoardImage(store,jazzPublicModelCatalog,catalogId),
      new Promise<undefined>(resolve=>{timer=setTimeout(()=>resolve(undefined),CAPTURE_TIMEOUT_MS)}),
    ])
  } catch { capture=undefined }
  finally { if(timer!==undefined)clearTimeout(timer) }
  await verifyAccount()
  if(getBoardCaptureRef()!==captureFn||getCanvasStoreRef()!==store)return undefined
  const image=capture?.[0]
  if(!image||image.url.length>MAX_IMAGE_DATA_URL_LENGTH||!/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/i.test(image.url))return undefined
  return [image]
}
