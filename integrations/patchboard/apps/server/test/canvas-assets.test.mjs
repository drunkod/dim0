import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { importCanvasAsset, readCanvasAsset, readBoundedAssetBytes } from "../src/canvas-assets.ts";
import { CanvasInvalid, CanvasPermissionDenied } from "../src/canvas-entity-service.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;

function jpeg(size = 16) {
  const bytes = new Uint8Array(size);
  bytes.set([0xff, 0xd8, 0xff, 0xe0]);
  for (let i = 4; i < bytes.length - 2; i++) bytes[i] = i % 251;
  bytes.set([0xff, 0xd9], bytes.length - 2);
  return bytes;
}

test("board-scoped image assets replay, authorize, isolate, chunk and survive restart", async () => {
  const path = await mkdtemp(join(tmpdir(), "jazz-assets-"));
  const server = await createJazz({ app, permissions, store: sqlite({ path }), authenticate: () => null }).ready();
  const db = server.db;
  const boardId = randomUUID(), otherBoardId = randomUUID(), owner = randomUUID(), viewer = randomUUID(), outsider = randomUUID();
  const bytes = jpeg(160_001);
  try {
    await db.insert(app.boards, { title: "Assets", ownerId: owner }, { id: boardId }).wait({ tier: "global" });
    await db.insert(app.boards, { title: "Other", ownerId: owner }, { id: otherBoardId }).wait({ tier: "global" });
    await db.insert(app.boardMembers, { boardId, userId: viewer, role: "viewer" }).wait({ tier: "global" });
    const first = await importCanvasAsset(db, boardId, owner, bytes, "image/jpeg");
    const replay = await importCanvasAsset(db, boardId, owner, bytes, "image/jpeg");
    assert.equal(first.assetId, replay.assetId);
    assert.equal((await readCanvasAsset(db, boardId, viewer, first.assetId)).bytes.length, bytes.length);
    await assert.rejects(() => importCanvasAsset(db, boardId, viewer, bytes, "image/jpeg"), CanvasPermissionDenied);
    await assert.rejects(() => readCanvasAsset(db, boardId, outsider, first.assetId), CanvasPermissionDenied);
    await assert.rejects(() => readCanvasAsset(db, otherBoardId, owner, first.assetId), CanvasPermissionDenied);
    assert.notEqual((await importCanvasAsset(db, otherBoardId, owner, bytes, "image/jpeg")).assetId, first.assetId);
    assert.notEqual((await importCanvasAsset(db, boardId, owner, jpeg(32), "image/jpeg")).assetId, first.assetId);
    await assert.rejects(() => importCanvasAsset(db, boardId, owner, new Uint8Array([0x3c, 0x73, 0x76]), "image/svg+xml"), CanvasInvalid);
    await assert.rejects(() => importCanvasAsset(db, boardId, owner, new Uint8Array(0), "image/jpeg"), CanvasInvalid);
    await assert.rejects(() => importCanvasAsset(db, boardId, owner, jpeg(5 * 1024 * 1024 + 1), "image/jpeg"), CanvasInvalid);
    const bounded = await readBoundedAssetBytes(new Request("http://localhost", { method: "POST", body: bytes }));
    assert.equal(bounded.length, bytes.length);
  } finally { await server.close(); await rm(path, { recursive: true, force: true }); }

  const restarted = await createJazz({ app, permissions, store: sqlite({ path }), authenticate: () => null }).ready();
  try {
    const reopened = await readCanvasAsset(restarted.db, boardId, viewer, (await importCanvasAsset(restarted.db, boardId, owner, bytes, "image/jpeg")).assetId);
    assert.deepEqual(reopened.bytes, bytes);
  } finally { await restarted.close(); await rm(path, { recursive: true, force: true }); }
});

test("streamed request limit is enforced without an unbounded text read", async () => {
  const oversized = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(5 * 1024 * 1024)); controller.enqueue(new Uint8Array(1)); controller.close(); },
  });
  await assert.rejects(() => readBoundedAssetBytes(new Request("http://localhost", { method: "POST", body: oversized, duplex: "half" })), CanvasInvalid);
  await assert.rejects(() => readBoundedAssetBytes(new Request("http://localhost", { method: "POST", headers: { "content-length": "5242881" }, body: "x" })), CanvasInvalid);
});
