import { describe, expect, it, vi } from "vitest"
import { uploadImage } from "./upload-image"
import { apiFetch } from "@/api"
import { uploadJazzCanvasAsset } from "../jazz/jazz-asset-api"

vi.mock("@/api", () => ({ apiFetch: vi.fn() }))
vi.mock("../jazz/jazz-asset-api", () => ({ uploadJazzCanvasAsset: vi.fn() }))

describe("local-only asset storage", () => {
  it("retains the exact bytes as a data URL without network calls", async () => {
    const bytes = new Uint8Array([137,80,78,71,13,10,26,10])
    const blob = new Blob([bytes], { type: "image/png" })
    const result = await uploadImage(blob, "fixture.png", { mode: "local" })
    expect(result).toEqual({ dataUrl: "data:image/png;base64,iVBORw0KGgo=", filePath: "data:image/png;base64,iVBORw0KGgo=" })
    expect(apiFetch).not.toHaveBeenCalled()
    expect(uploadJazzCanvasAsset).not.toHaveBeenCalled()
  })
})
