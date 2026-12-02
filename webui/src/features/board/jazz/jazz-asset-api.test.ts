import { afterEach, describe, expect, it, vi } from "vitest"
import { uploadJazzCanvasAsset } from "./jazz-asset-api"

const boardId = "123e4567-e89b-42d3-a456-426614174000"
const assetId = "223e4567-e89b-42d3-a456-426614174000"
const sha256 = "a".repeat(64)

afterEach(() => vi.unstubAllGlobals())

describe("uploadJazzCanvasAsset", () => {
  it("returns the canonical same-origin asset URL for both persisted fields", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ asset_id: assetId, sha256, mime: "image/jpeg", byte_length: 3 }), { status: 200 }))
    vi.stubGlobal("fetch", fetch)
    const result = await uploadJazzCanvasAsset(new Blob(["jpg"], { type: "image/jpeg" }), boardId)
    expect(fetch.mock.calls[0][0]).toBe(`/patchboard-private/api/assets?board_id=${boardId}`)
    expect(result.filePath).toBe(`/patchboard-private/api/assets?board_id=${boardId}&asset_id=${assetId}`)
    expect(result.dataUrl).toBe(result.filePath)
  })

  it("rejects denied and malformed responses without accepting an arbitrary URL", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("denied", { status: 403 })))
    await expect(uploadJazzCanvasAsset(new Blob(["jpg"], { type: "image/jpeg" }), boardId)).rejects.toThrow()
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ asset_id: assetId, sha256, mime: "image/jpeg", byte_length: 3, url: "https://evil.invalid/x" }), { status: 200 })))
    const result = await uploadJazzCanvasAsset(new Blob(["jpg"], { type: "image/jpeg" }), boardId)
    expect(result.filePath).not.toContain("evil.invalid")
  })
})
