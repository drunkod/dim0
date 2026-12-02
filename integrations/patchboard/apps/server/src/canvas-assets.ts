import { createHash } from "node:crypto";
import type { Db } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { CanvasConflict, CanvasInvalid, CanvasPermissionDenied, checkAccess } from "./canvas-entity-service.ts";

const MAX_ASSET_BYTES = 5 * 1024 * 1024;
const CHUNK_BYTES = 32 * 1024;
const UUID_NAMESPACE = "dim0.canvas-asset.v1:";

/** Read an image request with a hard cap before accumulating its body. */
export async function readBoundedAssetBytes(request: Request): Promise<Uint8Array> {
  const declared = request.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > MAX_ASSET_BYTES)) {
    throw new CanvasInvalid("Image exceeds the 5 MiB limit");
  }
  if (!request.body) throw new CanvasInvalid("Image body is empty");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_ASSET_BYTES) {
        await reader.cancel();
        throw new CanvasInvalid("Image exceeds the 5 MiB limit");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (length === 0) throw new CanvasInvalid("Image body is empty");
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

function imageHash(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function deterministicUuid(seed: string): string {
  const hex = createHash("sha256").update(seed).digest("hex").slice(0, 32).split("");
  hex[12] = "5";
  hex[16] = ((parseInt(hex[16]!, 16) & 3) | 8).toString(16);
  const raw = hex.join("");
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}-${raw.slice(20)}`;
}

/** Derive the board-scoped asset ID shared by imports and local adoption. */
export function canvasAssetId(boardId: string, sha256: string): string {
  return deterministicUuid(`${UUID_NAMESPACE}${boardId}:${sha256}`);
}

function validateImage(bytes: Uint8Array, mime: string): asserts mime is "image/png" | "image/jpeg" {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0 || bytes.byteLength > MAX_ASSET_BYTES) {
    throw new CanvasInvalid("Image must be nonempty and at most 5 MiB");
  }
  const png = mime === "image/png" && bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  const jpeg = mime === "image/jpeg" && bytes.length >= 3 &&
    bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!png && !jpeg) throw new CanvasInvalid("Only valid PNG and JPEG image signatures are accepted");
}

function validateUuid(value: string): void {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new CanvasInvalid("Board and actor IDs must be UUIDs");
  }
}

function chunkId(assetId: string, part: number): string {
  return deterministicUuid(`dim0.canvas-asset-chunk.v1:${assetId}:${part}`);
}

async function readVerified(reader: Pick<Db, "one">, boardId: string, assetId: string) {
  const asset = await reader.one(app.canvasAssets.where({ id: assetId }));
  if (!asset || asset.boardId !== boardId) throw new CanvasPermissionDenied();
  if (!Number.isInteger(asset.byteLength) || asset.byteLength < 1 || asset.byteLength > MAX_ASSET_BYTES ||
      asset.chunkCount !== Math.ceil(asset.byteLength / CHUNK_BYTES) || !/^[a-f0-9]{64}$/.test(asset.sha256)) {
    throw new CanvasInvalid("Stored image metadata is invalid");
  }
  const rows = await Promise.all(Array.from({ length: asset.chunkCount }, (_, part) =>
    reader.one(app.canvasAssetChunks.where({ id: chunkId(assetId, part) }))));
  if (rows.some((row, part) => !row || row.boardId !== boardId || row.assetId !== assetId || row.part !== part)) {
    throw new CanvasInvalid("Stored image chunks are incomplete or corrupt");
  }
  let bytes: Uint8Array;
  try {
    const decoded = rows.map(row => Uint8Array.from(atob(row!.data), c => c.charCodeAt(0)));
    const length = decoded.reduce((n, part) => n + part.length, 0);
    bytes = new Uint8Array(length);
    let offset = 0;
    for (const part of decoded) { bytes.set(part, offset); offset += part.length; }
  } catch { throw new CanvasInvalid("Stored image chunks are corrupt"); }
  validateImage(bytes, asset.mime);
  if (rows.some((row, part) => row!.data.length !== 4 * Math.ceil(Math.min(CHUNK_BYTES, asset.byteLength - part * CHUNK_BYTES) / 3)) ||
      bytes.byteLength !== asset.byteLength || imageHash(bytes) !== asset.sha256 ||
      rows.length !== Math.ceil(asset.byteLength / CHUNK_BYTES)) {
    throw new CanvasInvalid("Stored image metadata does not match its bytes");
  }
  return { asset, bytes };
}

/** Store one board-scoped image once and return only after Jazz confirms commit. */
export async function importCanvasAsset(db: Db, boardId: string, actorId: string, bytes: Uint8Array, mime: string) {
  validateUuid(boardId);
  validateUuid(actorId);
  validateImage(bytes, mime);
  const sha256 = imageHash(bytes);
  const assetId = canvasAssetId(boardId, sha256);
  const transaction = await db.serializableTransaction(async tx => {
    await checkAccess(tx, boardId, actorId, true);
    const existing = await tx.one(app.canvasAssets.where({ id: assetId }));
    if (existing) return { inserted: false as const };
    stageCanvasAsset(tx,boardId,actorId,bytes,mime);
    return { inserted: true as const };
  });
  try {
    if(transaction.value.inserted) await transaction.wait({ timeoutMs:10000 });
  } catch (error) {
    // A competing import may have committed the deterministic row first.
    try {
      await checkAccess(db, boardId, actorId, true);
      const prior = await readVerified(db, boardId, assetId);
      if (prior.asset.sha256 === sha256 && prior.asset.mime === mime && prior.bytes.byteLength === bytes.byteLength && prior.bytes.every((byte,index)=>byte===bytes[index])) return publicMetadata(prior.asset, assetId);
    } catch { /* preserve the original commit failure */ }
    throw error;
  }
  await checkAccess(db, boardId, actorId, true);
  const prior = await readVerified(db, boardId, assetId);
  if (prior.asset.sha256 !== sha256 || prior.asset.mime !== mime || prior.bytes.byteLength !== bytes.byteLength ||
      !prior.bytes.every((byte, index) => byte === bytes[index])) throw new CanvasConflict();
  return publicMetadata(prior.asset, assetId);
}

/** Stage validated image metadata and chunks in a caller-owned transaction. */
export function stageCanvasAsset(tx: Parameters<Parameters<Db["serializableTransaction"]>[0]>[0], boardId: string, actorId: string, bytes: Uint8Array, mime: string) {
  validateUuid(boardId);
  validateUuid(actorId);
  validateImage(bytes, mime);
  const sha256 = imageHash(bytes);
  const assetId = canvasAssetId(boardId, sha256);
  const chunkCount = Math.ceil(bytes.byteLength / CHUNK_BYTES);
  tx.insert(app.canvasAssets, { boardId, sha256, mime, byteLength: bytes.byteLength, chunkCount, createdBy: actorId }, { id: assetId });
  for (let part = 0; part < chunkCount; part++) {
    const slice = bytes.subarray(part * CHUNK_BYTES, Math.min(bytes.length, (part + 1) * CHUNK_BYTES));
    tx.insert(app.canvasAssetChunks, { boardId, assetId, part, data: Buffer.from(slice).toString("base64") }, { id: chunkId(assetId, part) });
  }
  return { assetId, sha256, mime, byteLength: bytes.byteLength };
}

/** Verify strict base64 and return bytes with their actual SHA-256 digest. */
export function decodeCanvasAssetBase64(base64: string, mime: string) {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64))
    throw new CanvasInvalid("Image sidecar must contain canonical base64");
  const bytes = Uint8Array.from(Buffer.from(base64, "base64"));
  if (Buffer.from(bytes).toString("base64") !== base64) throw new CanvasInvalid("Image sidecar must contain canonical base64");
  validateImage(bytes, mime);
  return { bytes, sha256: imageHash(bytes) };
}

function publicMetadata(asset: { sha256: string; mime: string; byteLength: number }, assetId: string) {
  return { assetId, sha256: asset.sha256, mime: asset.mime, byteLength: asset.byteLength };
}

/** Read and verify an asset wholly inside its board's current membership scope. */
export async function readCanvasAsset(db: Db, boardId: string, actorId: string, assetId: string) {
  validateUuid(boardId);
  validateUuid(actorId);
  validateUuid(assetId);
  await checkAccess(db, boardId, actorId, false);
  const { asset, bytes } = await readVerified(db, boardId, assetId);
  await checkAccess(db, boardId, actorId, false);
  return { ...publicMetadata(asset, assetId), bytes };
}

// Follow-up scope: migrate historical file:// references, garbage-collect
// unreferenced assets, and define an explicit offline byte-cache policy.
