import { afterEach, describe, expect, it, vi } from "vitest"
import { uploadJazzCanvasAsset } from "./jazz-asset-api"

const boardId = "123e4567-e89b-42d3-a456-426614174000"
const assetId = "223e4567-e89b-42d3-a456-426614174000"
const identity={id:"subject",accountId:"323e4567-e89b-42d3-a456-426614174000"}
const sha256 = "a".repeat(64)

afterEach(() => vi.unstubAllGlobals())

describe("uploadJazzCanvasAsset", () => {
  it("returns the canonical same-origin asset URL for both persisted fields", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ board_id: boardId, asset_id: assetId, sha256, mime: "image/jpeg", byte_length: 3 }), { status: 200 }))
    vi.stubGlobal("fetch", fetch)
    const result = await uploadJazzCanvasAsset(new Blob(["jpg"], { type: "image/jpeg" }), boardId,identity)
    expect(fetch.mock.calls[0][1].headers).toMatchObject({"X-Expected-Account-Id":identity.accountId,"X-Expected-Subject-Id":identity.id})
    expect(fetch.mock.calls[0][0]).toBe(`/patchboard-private/api/assets?board_id=${boardId}`)
    expect(result.filePath).toBe(`/patchboard-private/api/assets?board_id=${boardId}&asset_id=${assetId}`)
    expect(result.dataUrl).toBe(result.filePath)
  })

  it("rejects denied and malformed responses without accepting an arbitrary URL", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("denied", { status: 403 })))
    await expect(uploadJazzCanvasAsset(new Blob(["jpg"], { type: "image/jpeg" }), boardId,identity)).rejects.toThrow()
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ board_id: boardId, asset_id: assetId, sha256, mime: "image/jpeg", byte_length: 3, url: "https://evil.invalid/x" }), { status: 200 })))
    const result = await uploadJazzCanvasAsset(new Blob(["jpg"], { type: "image/jpeg" }), boardId,identity)
    expect(result.filePath).not.toContain("evil.invalid")
  })
})

it("rejects a receipt for a different or missing board, even with valid asset metadata",async()=>{
  for(const actual of [identity.accountId,undefined]){
    const fetch=vi.fn().mockResolvedValue(Response.json({board_id:actual,asset_id:assetId,sha256,mime:"image/jpeg",byte_length:3}))
    vi.stubGlobal("fetch",fetch)
    await expect(uploadJazzCanvasAsset(new Blob(["jpg"],{type:"image/jpeg"}),boardId,identity)).rejects.toThrow("Invalid image upload response")
    expect(fetch).toHaveBeenCalledTimes(1)
  }
})
it("does not dispatch without a verified Jazz account",async()=>{
  const fetch=vi.fn()
  vi.stubGlobal("fetch",fetch)
  await expect(uploadJazzCanvasAsset(new Blob(["jpg"],{type:"image/jpeg"}),boardId,{id:"",accountId:""})).rejects.toThrow("verified account")
  expect(fetch).not.toHaveBeenCalled()
})
