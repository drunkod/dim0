import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { isOfflineReparentEligible, isOfflineReparentRequest } from "@patchboard/jazz-schema/canvas-offline-reparent";
import { buildTypedCanvasPayload, createCanvasFolder, createTypedCanvasNote } from "../src/canvas-note-create.ts";
import { moveCanvasEntities } from "../src/canvas-reparent.ts";
import { CanvasPermissionDenied, CanvasConflict, getCanvasEntity } from "../src/canvas-entity-service.ts";
import { patchCanvasMarkdown } from "../src/canvas-versioned-patch.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;
const placement = () => ({ id:randomUUID(), title:"Same label", x:13, y:17 });

test("offline guard pins raw identities, parent and versions and refuses rich or connected nodes", () => {
  const boardId = randomUUID();
  function node(note_type, extra = {}) {
    const payload = buildTypedCanvasPayload(boardId, { ...placement(), note_type, ...extra });
    return { id:payload.id, kind:"node", version:1, payload };
  }
  const a = node("folder"), b = node("folder"), n = node("text", { parent_id:a.id, markdown:"Keep me" });
  const body = { board_id:boardId, entities:[{ entity_id:n.id, expected_version:1 }],
    parent_id:b.id, request_id:"offline_1", offline_guard:{ source_id:a.id, source_version:1, target_version:1 } };
  const eligible = rows => isOfflineReparentEligible(body, rows);
  assert.ok(eligible([a,n,b]));
  for (const bad of [null, {}, { ...body, request_id:" space" }, { ...body, unknown:1 },
    { ...body, entities:[{ entity_id:n.id, expected_version:Number.MAX_SAFE_INTEGER }] },
    { ...body, parent_id:n.id.replaceAll("-", "") }]) assert.equal(isOfflineReparentRequest(bad), false);
  for (const change of [{ id:randomUUID() }, { parentId:b.id }, { parentId:a.id.replaceAll("-", "") },
    { graphUid:randomUUID() }, { version:2 }, { deletedAt:"now" }, { sheetParentId:randomUUID() },
    { style:{ type:"sheet" } }, { style:{ type:"text", groupIds:["g"] } }, { content:{ markdown:":::page hidden" } },
    { properties:{ imageUrl:{ type:"image", url:"relative.png" } } }, { content:{ markdown:"[x](relative.png)" } },
    { content:{ markdown:"file:///image" } }, { content:{ markdown:"abc", attachment:"id" } }])
    assert.equal(eligible([a,b,{ ...n, payload:{ ...n.payload, ...change } }]), false, JSON.stringify(change));
  assert.equal(eligible([a,n]), false);
  assert.equal(eligible([a,n,b,{ ...a, id:a.id.replaceAll("-", "") }]), false);
  assert.equal(eligible([a,n,{ ...b, payload:{ ...b.payload, parentId:a.id } }]), false);
  for (const endpoint of ["source", "target"])
    assert.equal(eligible([a,b,n,{ kind:"link", id:randomUUID(), payload:{ [endpoint]:n.id.replaceAll("-", "") } }]), false);
});

test("cold guarded replay checks current editor scope before receipt, then receipt before stale topology", async () => {
  const path = await mkdtemp(join(tmpdir(),"dim0-offline-move-"));
  const open = () => createJazz({ app, permissions, store:sqlite({path}), authenticate:()=>null }).ready();
  const boardId = randomUUID(), owner = randomUUID(), actor = randomUUID(), membership = randomUUID();
  let server = await open();
  try {
    const db = server.db;
    await db.insert(app.boards, { title:"Move", ownerId:owner }, { id:boardId }).wait({tier:"global"});
    await db.insert(app.boardMembers, { boardId, userId:actor, role:"editor" }, { id:membership }).wait({tier:"global"});
    const source = await createCanvasFolder(db, boardId, owner, placement());
    const target = await createCanvasFolder(db, boardId, owner, placement());
    const note = await createTypedCanvasNote(db, boardId, owner, {
      ...placement(), note_type:"text", markdown:"Before", parent_id:source.id,
    });
    const input = { entities:[{ entity_id:note.id, expected_version:1 }], parent_id:target.id, request_id:randomUUID() };
    const offlineGuard = { source_id:source.id, source_version:1, target_version:1 };
    const move = (body = input) => moveCanvasEntities(server.db, boardId, actor, body, { offlineGuard });
    const first = await move();
    assert.equal(first.replayed, false);
    assert.deepEqual(first.entities, [{ id:note.id, version:2, updatedBy:actor, parent_id:target.id }]);
    // Lose the response, let another editor change the note, then reopen the same SQLite store.
    await patchCanvasMarkdown(db, { boardId, actorId:owner, id:note.id, expectedVersion:2,
      requestId:randomUUID(), patch:{ label_markdown:"Newer title" } });
    await server.close();
    server = await open();
    const before = await getCanvasEntity(server.db, boardId, owner, note.id);
    assert.equal(before.version,3);
    assert.deepEqual(await move(), { ...first, replayed:true });
    await assert.rejects(() => move({ ...input, request_id:randomUUID() }), CanvasConflict);
    await server.db.update(app.boardMembers, membership, { role:"viewer" }).wait({tier:"global"});
    await assert.rejects(() => move(), CanvasPermissionDenied);
    await server.db.delete(app.boardMembers, membership).wait({tier:"global"});
    await assert.rejects(() => move(), CanvasPermissionDenied);
    assert.deepEqual(await getCanvasEntity(server.db, boardId, owner, note.id), before);
    assert.equal((await server.db.all(app.canvasBatchReceipts.where({boardId}))).length,1);
  } finally { await server.close(); await rm(path, {recursive:true,force:true}); }
});
