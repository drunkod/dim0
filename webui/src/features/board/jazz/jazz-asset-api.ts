import type { JazzIdentity } from "./jazz-auth-client"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const HASH = /^[0-9a-f]{64}$/i

/** Upload a bounded image and return its same-origin, board-scoped asset URL. */
export async function uploadJazzCanvasAsset(blob: Blob, boardId: string, identity: Pick<JazzIdentity,"id"|"accountId">): Promise<{ dataUrl: string; filePath: string }> {
  if (!identity?.id || !UUID.test(identity.accountId)) throw new Error("Jazz image upload requires a verified account")
  if (!UUID.test(boardId)) throw new Error("Invalid Jazz board ID")
  if (blob.type !== "image/png" && blob.type !== "image/jpeg") throw new Error("Only PNG and JPEG images are supported")
  if(blob.size===0||blob.size>5*1024*1024)throw new Error("Image must be nonempty and at most 5 MiB")
  const path = `/patchboard-private/api/assets?board_id=${encodeURIComponent(boardId)}`
  const response = await fetch(path, { method: "POST", credentials:"same-origin",cache:"no-store",redirect:"error", headers: { "Content-Type": blob.type, Accept: "application/json", "X-Expected-Account-Id": identity.accountId, "X-Expected-Subject-Id": identity.id }, body: blob })
  if (!response.ok) throw new Error(`Image upload denied (${response.status})`)
  const result: unknown = await response.json()
  if (!result || typeof result !== "object") throw new Error("Invalid image upload response")
  const body = result as Record<string, unknown>
  const assetId = body.asset_id
  if (body.board_id !== boardId || typeof assetId !== "string" || !UUID.test(assetId) || typeof body.sha256 !== "string" || !HASH.test(body.sha256) ||
      body.mime !== blob.type || !Number.isSafeInteger(body.byte_length) || body.byte_length !== blob.size) {
    throw new Error("Invalid image upload response")
  }
  const assetUrl = `${path}&asset_id=${encodeURIComponent(assetId)}`
  return { dataUrl: assetUrl, filePath: assetUrl }
}
