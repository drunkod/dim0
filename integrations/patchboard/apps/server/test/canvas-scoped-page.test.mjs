import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import {
  CanvasInvalid, CanvasPermissionDenied, canvasPageQuery, deleteCanvasEntity,
  jazzCanvasStorageId, queryCanvasEntityPage,
} from "../src/canvas-entity-service.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;

async function fixture(t) {
  const path = await mkdtemp(join(tmpdir(), "dim0-scoped-canvas-"));
  const server = await createJazz({ app, permissions: privatePermissions, store: sqlite({ path }), authenticate: () => null }).ready();
  t.after(async () => { await server.close(); await rm(path, { recursive: true, force: true }); });
  const db = server.db, owner = randomUUID(), viewer = randomUUID(), board = randomUUID(), other = randomUUID();
  await db.insert(app.boards, { title: "Scoped", ownerId: owner }, { id: board }).wait({ tier: "global" });
  await db.insert(app.boards, { title: "Other", ownerId: owner }, { id: other }).wait({ tier: "global" });
  const memberInsert = db.insert(app.boardMembers, { boardId: board, userId: viewer, role: "viewer" });
  await memberInsert.wait({ tier: "global" });
  const ids = Object.fromEntries(["folderA", "folderB", "empty", "root", "sheet", "child", "noteA", "noteB", "document", "link"].map(k => [k, randomUUID()]));
  ids.noteB=ids.noteB.replaceAll("-","");
  const payloads = [
    ["folderA", "node", { type: "note", style: { type: "folder" }, parentId: undefined, label: { markdown: "A" } }],
    ["folderB", "node", { type: "note", style: { type: "folder" }, label: { markdown: "B" } }],
    ["empty", "node", { type: "note", style: { type: "folder" }, label: { markdown: "Empty" } }],
    ["root", "node", { type: "note", style: { type: "rectangle" }, label: { markdown: "Root" }, content: { markdown: "root body" } }],
    ["sheet", "node", { type: "note", style: { type: "sheet" }, label: { markdown: "Sheet" } }],
    ["child", "node", { type: "note", style: { type: "sheet" }, sheetParentId: ids.sheet, label: { markdown: "Off scene child" } }],
    ["noteA", "node", { type: "note", style: { type: "applet" }, parentId: ids.folderA, label: { markdown: "A note" }, content: { markdown: "secret body" }, source: "secret source" }],
    ["noteB", "node", { type: "note", style: { type: "rectangle" }, parentId: ids.folderB, label: { markdown: "B note" } }],
    ["document", "node", { type: "document", style: { type: "document" }, parentId: ids.folderA, label: { markdown: "Doc" } }],
    ["link", "link", { type: "link", source: ids.noteA, target: ids.document, parentId: ids.folderA, properties: {} }],
  ];
  const tx = await db.serializableTransaction(txx => {
    for (const [name, kind, fields] of payloads) {
      const id = ids[name];
      const payload = { id, graphUid: board, version: 1, ...fields };
      delete payload.parentId;
      const parent = fields.parentId;
      if (parent) payload.parentId = parent;
      txx.insert(app.canvasEntities, { boardId: board, kind, payload, version: 1, updatedBy: owner, deleted: false }, { id: jazzCanvasStorageId(id) });
    }
  });
  await tx.wait({ timeoutMs: 10000 });
  return { db, owner, viewer, board, other, ids };
}

test("scoped canvas pages preserve legacy shape, filter hierarchy and project metadata", async t => {
  const { db, owner, viewer, board, other, ids } = await fixture(t);
  const legacy = await queryCanvasEntityPage(db, board, viewer, {});
  assert.deepEqual(Object.keys(legacy), ["board_id", "entities", "next_offset"]);
  assert.equal(legacy.next_offset, null);
  const root=await queryCanvasEntityPage(db, board, viewer, { parent_id: null });
  assert.deepEqual(new Set(root.entities.map(e=>e.id)),new Set([ids.folderA,ids.folderB,ids.empty,ids.root,ids.sheet]));
  assert.equal((await queryCanvasEntityPage(db, board, viewer, {})).entities.some(e => e.id === ids.child), true);
  assert.deepEqual((await queryCanvasEntityPage(db, board, viewer, { parent_id: ids.empty })).entities, []);
  assert.equal((await queryCanvasEntityPage(db, board, viewer, { parent_id: ids.folderA, kind: "node", node_type: "applet" })).entities.length, 1);
  assert.equal((await queryCanvasEntityPage(db, board, viewer, { kind: "link", node_type: "link" })).entities.length, 0);
  const aFirst=await queryCanvasEntityPage(db,board,viewer,{parent_id:ids.folderA,kind:"node",node_type:"applet",projection:"metadata",limit:1});
  assert.deepEqual(aFirst.entities.map(e=>e.id),[ids.noteA]);assert.equal(aFirst.has_more,false);
  const b=await queryCanvasEntityPage(db,board,viewer,{parent_id:ids.folderB.replaceAll("-",""),projection:"metadata"});
  assert.deepEqual(b.entities.map(e=>e.id),[ids.noteB]);
  const metadata = await queryCanvasEntityPage(db, board, viewer, { parent_id: ids.folderA, projection: "metadata" });
  assert.deepEqual(Object.keys(metadata.entities[0]).sort(), ["id", "boardId", "kind", "version", "updatedBy", "parent_id", "sheet_parent_id", "node_type", "title"].sort());
  assert.equal(JSON.stringify(metadata).includes("secret body"), false);
  assert.equal(JSON.stringify(metadata).includes("secret source"), false);
  assert.equal((await queryCanvasEntityPage(db, board, viewer, { parent_id: ids.folderA })).entities.find(e => e.id === ids.noteA).payload.content.markdown, "secret body");
  await assert.rejects(() => queryCanvasEntityPage(db, board, viewer, { projection: "metadata", offset: 0 }), CanvasInvalid);
  await assert.rejects(() => queryCanvasEntityPage(db, board, viewer, { cursor: "bad" }), CanvasInvalid);

  const first = await queryCanvasEntityPage(db, board, viewer, { limit: 1, projection: "metadata" });
  assert.ok(first.next_cursor);
  await assert.rejects(() => queryCanvasEntityPage(db, owner, owner, { cursor: first.next_cursor }), CanvasPermissionDenied);
  await assert.rejects(() => queryCanvasEntityPage(db, other, owner, { cursor: first.next_cursor }), CanvasInvalid);
  await assert.rejects(() => queryCanvasEntityPage(db, board, viewer, { cursor: first.next_cursor, kind: "link", projection: "metadata" }), CanvasInvalid);
  await assert.rejects(() => queryCanvasEntityPage(db, board, viewer, { cursor: first.next_cursor, projection: "full" }), CanvasInvalid);
  const next = await queryCanvasEntityPage(db, board, viewer, { limit: 1, projection: "metadata", cursor: first.next_cursor });
  assert.ok(jazzCanvasStorageId(next.entities[0].id) > jazzCanvasStorageId(first.entities[0].id));
  const parsed = canvasPageQuery.safeParse({ projection: "metadata", unexpected: true });
  assert.equal(parsed.success, false);
});

test("scoped cursor resumes over current rows and permission is checked again", async t => {
  const { db, owner, viewer, board } = await fixture(t);
  const keys = ["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002", "00000000-0000-4000-8000-000000000003"];
  const add = ids => db.serializableTransaction(tx => {
    for (const id of ids) tx.insert(app.canvasEntities, {
      boardId: board, kind: "node", version: 1, updatedBy: owner, deleted: false,
      payload: { id, graphUid: board, type: "note", version: 1, style: { type: "resume_marker" }, label: { markdown: id } },
    }, { id: jazzCanvasStorageId(id) });
  });
  await (await add(keys)).wait({ timeoutMs: 10000 });
  const first = await queryCanvasEntityPage(db, board, viewer, { limit: 1, projection: "metadata", node_type: "resume_marker" });
  const deletedId = first.entities[0].id;
  const record = await db.one(app.canvasEntities.where({ id: jazzCanvasStorageId(deletedId) }));
  await deleteCanvasEntity(db, { boardId: board, actorId: owner, id: deletedId, expectedVersion: record.version });
  const before = "00000000-0000-4000-8000-000000000000", after = "00000000-0000-4000-8000-000000000004";
  await (await add([before, after])).wait({ timeoutMs: 10000 });
  const resumed = await queryCanvasEntityPage(db, board, viewer, { limit: 500, projection: "metadata", node_type: "resume_marker", cursor: first.next_cursor });
  assert.equal(resumed.entities.some(e => e.id === deletedId), false);
  assert.equal(new Set([...first.entities, ...resumed.entities].map(e => e.id)).size, first.entities.length + resumed.entities.length);
  assert.equal(resumed.entities.some(e => e.id === after), true);
  assert.equal(resumed.entities.some(e => e.id === before), false);
  assert.deepEqual(resumed.entities.map(e=>e.id),[keys[1],keys[2],after]);
  const member = await db.one(app.boardMembers.where({ boardId: board, userId: viewer }));
  await db.delete(app.boardMembers, member.id).wait({ tier: "global" });
  await assert.rejects(() => queryCanvasEntityPage(db, board, viewer, { cursor: first.next_cursor, projection: "metadata", node_type: "resume_marker" }), CanvasPermissionDenied);
});

test("metadata pages stay bounded and continue until all 501 matching rows are returned", async t => {
  const { db, owner, board, ids:seedIds } = await fixture(t);
  const ids = Array.from({ length: 501 }, () => randomUUID());
  const insert = await db.serializableTransaction(tx => {
    for (const [i,id] of ids.entries()) tx.insert(app.canvasEntities, {
      boardId: board, kind: "node", version: 1, updatedBy: owner, deleted: false,
      payload: { id, graphUid: board, type: "note", version: 1, parentId:i%2?seedIds.folderA:seedIds.folderB,label: { markdown: "x".repeat(160) }, content: { markdown: "private" }, style: { type: "large_fixture" } },
    }, { id: jazzCanvasStorageId(id) });
  });
  await insert.wait({ timeoutMs: 10000 });
  const seen = new Set();
  let cursor = null, pageCount = 0;
  do {
    const page = await queryCanvasEntityPage(db, board, owner, { limit: 500, projection: "metadata", cursor,node_type:"large_fixture" });
    assert.ok(JSON.stringify(page).length < 8000);
    for (const entity of page.entities) { assert.equal(seen.has(entity.id), false); seen.add(entity.id); }
    cursor = page.next_cursor;
    pageCount++;
    assert.equal(page.truncated, page.has_more);
  } while (cursor);
  assert.deepEqual(seen,new Set(ids));
  assert.ok(pageCount > 2);
});

test("full scoped page budget never drops the next matching record or its continuation", async t => {
  const { db, owner, board } = await fixture(t);
  const ids = ["00000000-0000-4000-8000-000000000011","00000000-0000-4000-8000-000000000012","00000000-0000-4000-8000-000000000013"];
  const payloads = ids.map(id=>({id,graphUid:board,type:"note",version:1,style:{type:"large_body_fixture"},label:{markdown:"Full page"},content:{markdown:id+"x".repeat(100000)}}));
  const insert=await db.serializableTransaction(tx=>{
    for(const payload of payloads)tx.insert(app.canvasEntities,{boardId:board,kind:"node",payload,version:1,updatedBy:owner,deleted:false},{id:payload.id});
  });
  await insert.wait({timeoutMs:10000});
  let cursor=null;
  for(let i=0;i<ids.length;i++){
    const page=await queryCanvasEntityPage(db,board,owner,{node_type:"large_body_fixture",projection:"full",limit:500,cursor});
    assert.equal(page.entities.length,1);
    assert.deepEqual(page.entities[0].payload,payloads[i]);
    assert.ok(JSON.stringify(page).length<192512);
    assert.equal(page.has_more,i<ids.length-1);
    assert.equal(page.truncated,i<ids.length-1);
    assert.equal(page.next_cursor!==null,page.has_more);
    cursor=page.next_cursor;
  }
  assert.equal(cursor,null);
});
