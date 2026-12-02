import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { createCanvasEntity, getCanvasEntity, listCanvasEntities, updateCanvasEntity, deleteCanvasEntity, CanvasInvalid, CanvasHierarchyConflict } from "../src/canvas-entity-service.ts";
import { moveCanvasEntities } from "../src/canvas-reparent.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;

test("nested Sheet creation, reads, immutable ancestry and parent guards", async () => {
  const path = await mkdtemp(join(tmpdir(), "jazz-sheet-pages-"));
  const server = await createJazz({ app, permissions, store: sqlite({ path }), authenticate: () => null }).ready();
  const db = server.db;
  const boardId = randomUUID(), otherBoard = randomUUID(), owner = randomUUID();
  const id = () => randomUUID().replaceAll("-", "");
  const sheet = (entityId, extra = {}) => ({ id: entityId, graphUid: boardId, type: "note", style: { type: "sheet" }, label: { markdown: "Sheet" }, ...extra });
  const create = payload => createCanvasEntity(db, { boardId, actorId: owner, kind: "node", payload });
  try {
    await db.insert(app.boards, { title: "Pages", ownerId: owner }, { id: boardId }).wait({ tier: "global" });
    await db.insert(app.boards, { title: "Other", ownerId: owner }, { id: otherBoard }).wait({ tier: "global" });
    const rootId = id(), childId = id(), grandchildId = id();
    const root = await create(sheet(rootId));
    const child = await create(sheet(childId, { sheetParentId: rootId }));
    assert.equal(child.payload.parentId, undefined);
    assert.equal((await getCanvasEntity(db, boardId, owner, childId)).id, childId);
    assert.equal((await listCanvasEntities(db, boardId, owner)).some(entity => entity.id === childId), true);

    await assert.rejects(() => create({ ...sheet(id(), { sheetParentId: rootId }), parentId: id() }), CanvasInvalid);
    await assert.rejects(() => create(sheet(id(), { sheetParentId: id() })), CanvasInvalid);
    await assert.rejects(() => create(sheet(rootId + "1", { sheetParentId: rootId + "1" })), CanvasInvalid);
    await assert.rejects(() => create({ ...sheet(id(), { sheetParentId: id() }), graphUid: otherBoard }), CanvasInvalid);
    await assert.rejects(() => create({ ...sheet(id(), { sheetParentId: childId }), style: { type: "rectangle" } }), CanvasInvalid);
    await assert.rejects(() => create(sheet(grandchildId, { sheetParentId: childId, parentId: null })), CanvasInvalid);

    await assert.rejects(() => deleteCanvasEntity(db, { boardId, actorId: owner, id: rootId, expectedVersion: root.version }), error => error instanceof CanvasHierarchyConflict && error.code === "FOLDER_NOT_EMPTY");
    await assert.rejects(() => updateCanvasEntity(db, { boardId, actorId: owner, id: childId, expectedVersion: child.version, payload: { ...child.payload, sheetParentId: rootId + "1" } }), CanvasInvalid);
    await assert.rejects(() => updateCanvasEntity(db, { boardId, actorId: owner, id: childId, expectedVersion: child.version, payload: { ...child.payload, style: { type: "rectangle" } } }), CanvasInvalid);
    await assert.rejects(() => moveCanvasEntities(db, boardId, owner, { entities: [{ entity_id: childId, expected_version: child.version }], parent_id: null, request_id: randomUUID() }), CanvasInvalid);

    const folderId = id();
    const folder = await create({ id: folderId, graphUid: boardId, type: "note", style: { type: "folder" } });
    const movedParent = await moveCanvasEntities(db, boardId, owner, { entities: [{ entity_id: rootId, expected_version: root.version }], parent_id: folderId, request_id: randomUUID() });
    assert.equal(movedParent.entities[0].version, 2);
    assert.equal((await getCanvasEntity(db, boardId, owner, childId)).payload.sheetParentId, rootId);
    assert.equal((await getCanvasEntity(db, boardId, owner, rootId)).payload.parentId, folderId);
  } finally { await server.close(); await rm(path, { recursive: true, force: true }); }
});
