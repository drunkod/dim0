import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createJazz, sqlite } from "jazz-tools/backend";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { app } from "@patchboard/jazz-schema";
import {adoptCapturedBoard,BoardAdoptionConflict} from "../src/board-adoption.ts";
import {CanvasPermissionDenied,listCanvasEntities} from "../src/canvas-entity-service.ts";
import { deletePrivateBoard } from "../src/board-deletion.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
let root;
let db;
let server;
const ownerId = "00000000-0000-4000-8000-000000000001";
const otherId = "00000000-0000-4000-8000-000000000002";
const boardId = "00000000-0000-4000-8000-000000000003";

before(async () => {
  root = await mkdtemp(join(tmpdir(), "patchboard-board-delete-"));
  server = await createJazz({ app, permissions, store: sqlite({ path: root }), authenticate: () => null }).ready();
  db = server.db;
});

after(async () => {
  await server?.close();
  if (root) await rm(root, { recursive: true, force: true });
});

test("owner deletion removes live board, denies non-owner, and replays its immutable tombstone", async () => {
  await db.insert(app.boards, { title: "Disposable fixture", ownerId }, { id: boardId }).wait({tier:"global"});
  await db.insert(app.boardMembers, { boardId, userId: otherId, role: "editor" }, { id: "00000000-0000-4000-8000-000000000004" }).wait({tier:"global"});

  await assert.rejects(deletePrivateBoard(db, { boardId, actorId: otherId, requestId: "denied" }));
  assert.deepEqual(await deletePrivateBoard(db, { boardId, actorId: ownerId, requestId: "request-1" }),
    { boardId, deleted: true, replayed: false });
  assert.equal(await db.one(app.boards.where({ id: boardId })), null);
  assert.deepEqual(await deletePrivateBoard(db, { boardId, actorId: ownerId, requestId: "request-1" }),
    { boardId, deleted: true, replayed: true });
  await assert.rejects(deletePrivateBoard(db, { boardId, actorId: ownerId, requestId: "different-request" }));
  assert.equal((await db.one(app.boardDeletionReceipts.where({ id: boardId })))?.boardId, boardId);
});


test("delayed adoption cannot recreate deleted board, including a board without prior adoption receipt",async()=>{
  const id="00000000-0000-4000-8000-000000000010";
  const initial={boardId:id,actorId:ownerId,title:"Adopted QA",requestId:"initial",capturedSeq:0,entities:[]};
  await adoptCapturedBoard(db,initial);
  await deletePrivateBoard(db,{boardId:id,actorId:ownerId,requestId:"delete-adopted"});
  await assert.rejects(()=>adoptCapturedBoard(db,initial),BoardAdoptionConflict);
  await assert.rejects(()=>adoptCapturedBoard(db,{...initial,requestId:"new"}),BoardAdoptionConflict);
  await assert.rejects(()=>adoptCapturedBoard(db,{...initial,boardId,requestId:"new-regular"}),BoardAdoptionConflict);
  await assert.rejects(()=>listCanvasEntities(db,id,ownerId),CanvasPermissionDenied);
  await assert.rejects(()=>listCanvasEntities(db,boardId,otherId),CanvasPermissionDenied);
  assert.equal(await db.one(app.boards.where({id})),null);
});
