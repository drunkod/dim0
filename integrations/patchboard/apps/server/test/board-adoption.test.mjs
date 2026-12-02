import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { adoptCapturedBoard, BoardAdoptionConflict } from "../src/board-adoption.ts";
import { reconcileBoardAdoptionTail } from "../src/board-adoption-reconcile.ts";
import { CanvasConflict, CanvasInvalid, CanvasPermissionDenied, listCanvasEntities } from "../src/canvas-entity-service.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;
const uid = () => randomUUID();
const note = (boardId, id, patch = {}) => ({
  id, type: "note", version: 44, graphUid: boardId,
  label: { markdown: id }, content: { markdown: "body" },
  properties: { nodePosition: { type: "position", position: { x: 2, y: 3 } } },
  style: { type: "rectangle" }, ...patch,
});

test("atomically adopts a complete folder, nested sheets and same-folder link; replay survives restart", async () => {
  const path = await mkdtemp(join(tmpdir(), "jazz-board-adoption-"));
  const open = () => createJazz({ app, permissions, store: sqlite({ path }), authenticate: () => null }).ready();
  let server = await open();
  const boardId = uid(), actorId = uid(), viewerId = uid();
  const folderId = uid(), sheetId = uid(), childId = uid(), linkId = uid();
  const input = {
    boardId, actorId, title: "  Adopted  ", requestId: "adopt_1", capturedSeq: 13,
    entities: [
      { kind: "node", payload: note(boardId, folderId, { style: { type: "folder" } }) },
      { kind: "node", payload: note(boardId, childId, { parentId: folderId, style:{type:"sheet"} }) },
      { kind: "node", payload: note(boardId, sheetId, { style: { type: "sheet" }, sheetParentId: childId }) },
      { kind: "link", payload: { id: linkId, type: "link", version: 8, graphUid: boardId, source: childId, target: childId,
        parentId: folderId, properties: {}, style: {} } },
    ],
  };
  try {
    const result = await adoptCapturedBoard(server.db, input);
    assert.deepEqual(result, { boardId, adopted: true, replayed: false, capturedSeq: 13, entityCount: 4 });
    const rows = await listCanvasEntities(server.db, boardId, actorId);
    assert.equal(rows.length, 4);
    assert.ok(rows.every(row => row.version === 1 && row.payload.version === 1));
    assert.deepEqual(rows.find(row => row.id === childId).payload.parentId, folderId);
    assert.deepEqual(rows.find(row => row.id === sheetId).payload.sheetParentId, childId);
    assert.deepEqual(rows.find(row => row.id === linkId).payload.parentId, folderId);
    assert.equal((await server.db.one(app.boards.where({ id: boardId }))).titleOrigin, "user");
    await server.db.insert(app.boardMembers, { boardId, userId: viewerId, role: "viewer" }, { id: uid() }).wait({ tier: "global" });
    assert.deepEqual(await adoptCapturedBoard(server.db, input), { ...result, replayed: true });
    await assert.rejects(() => adoptCapturedBoard(server.db, { ...input, requestId: "other" }), BoardAdoptionConflict);
    assert.deepEqual(await listCanvasEntities(server.db, boardId, actorId), rows);
    assert.deepEqual(await listCanvasEntities(server.db, boardId, viewerId), rows);
    await server.close(); server = await open();
    assert.deepEqual(await adoptCapturedBoard(server.db, input), { ...result, replayed: true });
  } finally { await server.close(); await rm(path, { recursive: true, force: true }); }
});

test("rejects missing parents, cycles, canonical aliases, foreign ID collisions and leaves no partial adoption", async () => {
  const path = await mkdtemp(join(tmpdir(), "jazz-board-adoption-invalid-"));
  const server = await createJazz({ app, permissions, store: sqlite({ path }), authenticate: () => null }).ready();
  const actorId = uid(), boardId = uid(), foreignBoard = uid(), collisionId = uid();
  const base = { boardId, actorId, title: "Board", requestId: "invalid", capturedSeq: 0, entities: [] };
  try {
    await server.db.insert(app.boards, { title: "Foreign", ownerId: actorId }, { id: foreignBoard }).wait({ tier: "global" });
    await server.db.insert(app.canvasEntities, { boardId: foreignBoard, kind: "node", version: 1,
      updatedBy: actorId, payload: note(foreignBoard, collisionId) }, { id: collisionId }).wait({ tier: "global" });
    const child = uid(), parent = uid();
    await assert.rejects(() => adoptCapturedBoard(server.db, { ...base, entities: [{ kind: "node", payload: note(boardId, child, { parentId: parent }) }] }), CanvasInvalid);
    await assert.rejects(() => adoptCapturedBoard(server.db, { ...base, entities: [
      { kind: "node", payload: note(boardId, child, { parentId: parent }) },
      { kind: "node", payload: note(boardId, parent, { parentId: child }) },
    ] }), CanvasInvalid);
    await assert.rejects(() => adoptCapturedBoard(server.db, { ...base, entities: [
      { kind: "node", payload: note(boardId, collisionId) },
      { kind: "node", payload: note(boardId, collisionId.replaceAll("-", "")) },
    ] }), CanvasInvalid);
    await assert.rejects(() => adoptCapturedBoard(server.db, { ...base, entities: [{ kind: "node", payload: note(boardId, collisionId) }] }), CanvasConflict);
    assert.equal(await server.db.one(app.boards.where({ id: boardId })), null);
    assert.equal((await server.db.all(app.canvasEntities.where({ boardId }))).length, 0);
    assert.equal(await server.db.one(app.boardAdoptionReceipts.where({ id: boardId })), null);
  } finally { await server.close(); await rm(path, { recursive: true, force: true }); }
});

test("rejects adoption into an existing foreign board", async () => {
  const path = await mkdtemp(join(tmpdir(), "jazz-board-adoption-owner-"));
  const server = await createJazz({ app, permissions, store: sqlite({ path }), authenticate: () => null }).ready();
  const boardId = uid(), actorId = uid();
  try {
    await server.db.insert(app.boards, { title: "Existing", ownerId: uid() }, { id: boardId }).wait({ tier: "global" });
    await assert.rejects(() => adoptCapturedBoard(server.db, {
      boardId, actorId, title: "Changed", requestId: "request", capturedSeq: 0, entities: [],
    }), CanvasPermissionDenied);
    assert.equal((await server.db.one(app.boards.where({ id: boardId }))).title, "Existing");
  } finally { await server.close(); await rm(path, { recursive: true, force: true }); }
});

test("reconciles an exact note tail by canonical baseline and replays its domain receipt", async () => {
  const path = await mkdtemp(join(tmpdir(), "jazz-board-adoption-tail-"));
  const server = await createJazz({ app, permissions, store: sqlite({ path }), authenticate: () => null }).ready();
  const boardId = uid(), actorId = uid(), id = uid();
  const original = note(boardId, id, {style:{type:"sheet"}});
  const adoption = { boardId, actorId, title: "Board", requestId: "initial", capturedSeq: 4,
    entities: [{ kind: "node", payload: original }] };
  try {
    await adoptCapturedBoard(server.db, adoption);
    const baseline = [{ kind: "node", version: 1, payload: { ...original, version: 1 } }];
    const desired = { ...original, label: { markdown: "changed" }, content:{markdown:"Changed root Sheet body"} };
    const command = { initial:adoption, previousCapturedSeq:4, previous: baseline,
      capturedSeq: 6, requestId: "tail-1", entities: [{ kind: "node", payload: desired }] };
    const first = await reconcileBoardAdoptionTail(server.db, command);
    assert.equal(first.replayed, false);
    assert.equal((await reconcileBoardAdoptionTail(server.db, command)).replayed, true);
    const rows = await listCanvasEntities(server.db, boardId, actorId);
    assert.equal(rows[0].version, 2);
    assert.equal(rows[0].payload.label.markdown, "changed");
    assert.equal(rows[0].payload.content.markdown, "Changed root Sheet body");
    await assert.rejects(() => reconcileBoardAdoptionTail(server.db,{...command,requestId:"nested",entities:[{kind:"node",payload:desired},{kind:"node",payload:note(boardId,uid(),{style:{type:"sheet"},sheetParentId:id})}]}), CanvasInvalid);
    await assert.rejects(() => reconcileBoardAdoptionTail(server.db, { ...command, requestId: "tail-2" }), CanvasConflict);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,initial:{...adoption,requestId:"forged"},requestId:"forged-tail"}),CanvasConflict);
    const secondBaseline=rows.map(({kind,version,payload})=>({kind,version,payload}));
    const second=await reconcileBoardAdoptionTail(server.db,{...command,previousCapturedSeq:6,previous:secondBaseline,capturedSeq:7,requestId:"tail-2",
      entities:[{kind:"node",payload:desired},{kind:"node",payload:note(boardId,uid())}]});
    assert.equal(second.capturedSeq,7);
    const after=await listCanvasEntities(server.db,boardId,actorId);
    assert.equal(after.length,2);
    assert.equal(after.find(row=>row.id===id).version,2);
    assert.equal((await server.db.one(app.boardAdoptionReceipts.where({id:boardId}))).capturedSeq, 4);
  } finally { await server.close(); await rm(path, { recursive: true, force: true }); }
});
