import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import { app } from "@patchboard/jazz-schema";
import { validateAnalyzerLaunch } from "../src/analyzer-release-policy.ts";
import {
  CanvasPermissionDenied, deleteCanvasEntity, getCanvasEntity, updateCanvasEntity,
} from "../src/canvas-entity-service.ts";
import { createTypedCanvasNote } from "../src/canvas-note-create.ts";
import {
  createCanonicalAnalyzerSourceFixture, readCanonicalAnalyzerSource,
} from "./fixtures/analyzer-canonical-source.ts";

async function setup(t) {
  const f = await createCanonicalAnalyzerSourceFixture();
  t.after(f.close);
  return f;
}

async function current(f, target = f.target(f.editor), authority = f.authority) {
  const result = await f.db.serializableTransaction(tx => readCanonicalAnalyzerSource(tx, authority, target));
  await result.wait({ timeoutMs: 10000 });
  return result.value;
}

test("single-use invited Viewer sees the same exact Text through private Jazz permissions, not launch", async t => {
  const f = await setup(t);
  const { db, viewerDb, boardId, owner, editor, viewer, sourceId, outsider } = f;
  assert.notEqual(viewer, editor);
  assert.notEqual(viewer, owner);
  assert.equal((await db.all(app.boardInvites.where({ boardId }))).length, 0);
  const canonical = await getCanvasEntity(db, boardId, owner, sourceId);
  assert.equal(canonical.payload.style.type, "text");
  assert.equal(canonical.payload.content.markdown, "Synthetic source A.");
  // The fixture also asserts this user-scoped Jazz query returned null before the invitation.
  assert.deepEqual(await getCanvasEntity(viewerDb, boardId, viewer, sourceId), canonical);
  await assert.rejects(() => getCanvasEntity(db, boardId, outsider, sourceId), CanvasPermissionDenied);

  const snapshot = await current(f);
  assert.equal(snapshot.source.version, canonical.version);
  assert.equal(snapshot.source.contentSha256,
    createHash("sha256").update(canonical.payload.content.markdown, "utf8").digest("hex"));
  assert.equal(snapshot.source.visibleToAllBoardReaders, true);
  assert.equal(JSON.stringify(snapshot).includes(canonical.payload.content.markdown), false);
  for (const [actorId, role] of [[owner, "owner"], [editor, "editor"], [viewer, "viewer"]]) {
    const target = f.target(actorId);
    const { scope, source } = await current(f, { ...target, role: "owner" });
    assert.deepEqual(source, snapshot.source);
    assert.deepEqual(scope, { actorId, boardId, tenantId: f.tenantId, role, privateBoard: true });
    const admission = validateAnalyzerLaunch(scope, source, {
      ...target, mode: "fixed", revision: source.revision, requestId: randomUUID(),
    });
    assert.equal(Boolean(admission), role !== "viewer");
  }
});

test("wrong board, tenant, source, actor or unproven transaction cannot borrow the real authority", async t => {
  const f = await setup(t), other = await setup(t);
  const target = f.target(f.editor);
  for (const change of [
    { actorId: f.outsider }, { tenantId: other.tenantId }, { boardId: other.boardId },
    { sourceId: other.sourceId }, { tenantId: "" }, { tenantId: undefined },
  ]) assert.equal(await current(f, { ...target, ...change }), null);
  assert.equal(await current(f, target, { ...f.authority }), null);
  assert.equal(await current(f, target, null), null);
  assert.equal(await current(f, other.target(other.editor), other.authority), null);
  assert.equal(await readCanonicalAnalyzerSource(f.db, f.authority, target), null);
  assert.ok(await current(f));
});

test("ambiguous membership, revoked reader, public visibility or missing independent reader fails closed", async t => {
  const f = await setup(t);
  const { db, boardId, editor, editorMemberId, viewerMemberId, viewerDb, sourceId } = f;
  const duplicate = await db.insert(app.boardMembers, { boardId, userId: editor, role: "viewer" }).wait({ tier: "global" });
  assert.equal(await current(f), null);
  await db.delete(app.boardMembers, duplicate.id).wait({ tier: "global" });
  await db.update(app.boards, boardId, { visibility: "public" }).wait({ tier: "global" });
  assert.equal(await current(f), null);
  await db.update(app.boards, boardId, { visibility: "private" }).wait({ tier: "global" });
  await db.update(app.boardMembers, editorMemberId, { role: "admin" }).wait({ tier: "global" });
  assert.equal(await current(f), null);
  await db.delete(app.boardMembers, editorMemberId).wait({ tier: "global" });
  assert.equal(await current(f), null);
  assert.ok(await current(f, f.target(f.owner)));
  await db.delete(app.boardMembers, viewerMemberId).wait({ tier: "global" });
  assert.equal(await viewerDb.one(app.canvasEntities.where({ id: sourceId })), null);
  assert.equal(await current(f, f.target(f.viewer)), null);
  assert.equal(await current(f, f.target(f.owner)), null);
});

test("canonical Text edit changes provenance and a canonical tombstone stops further reads", async t => {
  const f = await setup(t);
  const input = { boardId: f.boardId, actorId: f.editor, id: f.sourceId };
  const initial = await current(f);
  const updated = await updateCanvasEntity(f.db, {
    ...input, expectedVersion: 1, payload: { ...f.payload, content: { markdown: "Second plain text." } },
  });
  const changed = await current(f);
  assert.equal(changed.source.version, updated.version);
  assert.notEqual(changed.source.revision, initial.source.revision);
  assert.notEqual(changed.source.contentSha256, initial.source.contentSha256);
  assert.deepEqual(await getCanvasEntity(f.viewerDb, f.boardId, f.viewer, f.sourceId), updated);
  await deleteCanvasEntity(f.db, { ...input, expectedVersion: updated.version });
  assert.equal(await current(f), null);
});

test("unproven shapes and mixed, nested, private, reference or attachment sources never yield proof", async t => {
  const f = await setup(t);
  const { db, sourceId, payload, boardId } = f;
  // Deliberately malformed fixture rows, not native commands or new product semantics.
  for (const change of [
    { parentId: randomUUID() }, { sheetParentId: randomUUID() }, { visibility: "private" },
    { style: { ...payload.style, type: "sheet" } }, { type: "document" },
    { graphUid: randomUUID() }, { id: randomUUID() }, { content: { markdown: "![image](asset)" } },
    { content: { markdown: "[[reference]]" } }, { content: { ...payload.content, attachments: [randomUUID()] } },
    { properties: { ...payload.properties, assetId: randomUUID() } }, { content: null },
  ]) {
    await db.update(app.canvasEntities, sourceId, { payload: { ...payload, ...change } }).wait({ tier: "global" });
    assert.equal(await current(f), null, JSON.stringify(change));
  }
  await db.update(app.canvasEntities, sourceId, { payload }).wait({ tier: "global" });
  assert.ok(await current(f));
  await createTypedCanvasNote(db, boardId, f.owner, {
    id: randomUUID(), note_type: "text", title: "Not part of this probe", x: 1, y: 1, markdown: "Extra.",
  });
  assert.equal(await current(f), null);
});
