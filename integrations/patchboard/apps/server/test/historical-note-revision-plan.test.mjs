import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import templates from "@patchboard/jazz-schema/canvas-note-templates.json" with { type: "json" };
import { CanvasInvalid } from "../src/canvas-entity-service.ts";
import { uuidFromHash } from "../src/canvas-commit-identity.ts";
import {
  historicalRevisionHash as hash, historicalRevisionRequestHash as requestHash,
  planHistoricalNoteRevisions as plan, reviewedHistoricalNoteRevisions as reviewed,
} from "../src/historical-note-revision-plan.ts";

const fixture = new URL("../../../../../backend/test/unit/fixtures/legacy-note-revisions.manifest.json", import.meta.url);
const owner = "33333333-3333-4333-8333-333333333333";
const a = "44444444-4444-4444-8444-444444444444";
const b = "55555555-5555-4555-8555-555555555555";

function setup() {
  const manifest = JSON.parse(readFileSync(fixture, "utf8"));
  const { graphId: boardId, noteId, revisions: [old, recent] } = manifest;
  const payload = {
    ...structuredClone(templates.text), graphUid: boardId, id: noteId, version: 5,
    createdAt: "2026-03-08T12:23:52.000Z", content: { markdown: "Current" },
  };
  const target = { id: noteId, kind: "node", boardId, payload, version: 5, updatedBy: b };
  const input = {
    manifest, actorId: owner, boardId, noteId, expectedVersion: 5, targetHash: hash(payload), sourceHash: hash(manifest),
    authors: { [old.userUid]: a, [recent.userUid]: b }, previousWriters: { [old.id]: b, [recent.id]: a },
  };
  return { input, target, old, recent };
}

function editRow(input, row, change) {
  const source = JSON.parse(row.snapshotJson);
  change(source);
  row.snapshotJson = JSON.stringify(source);
  row.snapshotHash = createHash("sha256").update(row.snapshotJson).digest("hex");
  input.sourceHash = hash(input.manifest);
}

test("actual export fixture -> two native Text snapshots in chronological order, no input writes", () => {
  const { input, target, old, recent } = setup();
  const before = structuredClone([input, target]);
  const result = plan(input, target);
  assert.deepEqual(result, reviewed(input, b));
  assert.deepEqual([input, target], before);
  const { planHash, ...body } = result;
  assert.equal(planHash, hash(body));
  const { boardId, noteId: entityId } = input;
  assert.deepEqual(result.head, { boardId, entityId, id: entityId, deleted: false, lastVersion: 5, nextSequence: 3 });
  for (const [i, source] of [old, recent].entries()) {
    const row = result.rows[i];
    assert.deepEqual(result.provenance[i], {
      id: source.id, userUid: source.userUid, createdAt: source.createdAt, snapshotHash: source.snapshotHash,
      sourceVersion: 1, previousWriter: [b, a][i], authorId: [a, b][i],
    });
    assert.equal(row.id, uuidFromHash("dim0:note-revision:v1", boardId, entityId, String(i + 1)));
    assert.equal(row.sequence, i + 1);
    assert.equal(row.previousWriter, [b, a][i]);
    assert.equal(row.savedBy, [a, b][i]);
    assert.equal(row.consumed, false);
    assert.equal(row.snapshotVersion, 5);
    assert.equal(row.snapshot.version, 5);
    assert.equal(row.snapshot.id, entityId);
    assert.equal(row.snapshot.content.markdown, ["First note", "Second note ✍"][i]);
    assert.deepEqual(row.snapshot.properties.nodePosition.position, [{ x: 10, y: -15 }, { x: 20, y: -30 }][i]);
    assert.deepEqual(row.snapshot.properties.nodeSize.size, [{ width: 250, height: 130 }, { width: 260, height: 140 }][i]);
    assert.equal(row.snapshot.properties.nodePosition.isLocalOffset, false);
    assert.equal(row.snapshot.style.backgroundColor, "#cbeaf3");
    assert.equal(JSON.stringify(row.snapshot).includes(source.userUid), false);
  }
  assert.notEqual(result.planHash, plan(input, { ...target, updatedBy: a }).planHash);
  assert.equal(requestHash({ ...input, mode: "apply", expectedPlanHash: planHash }), requestHash(input));
  const changed = { ...input, previousWriters: { ...input.previousWriters, [old.id]: a } };
  assert.notEqual(requestHash(input), requestHash(changed));
  assert.notEqual(planHash, plan(changed, target).planHash);
  assert.deepEqual(plan({ ...input, authors: { [recent.userUid]: b, [old.userUid]: a } }, target), result);
});

test("microsecond ordering survives, source counter may exceed target and never becomes Jazz CAS", () => {
  const { input, target, old, recent } = setup();
  recent.createdAt = old.createdAt.replace("123456Z", "123457Z");
  editRow(input, old, s => { s.version = 812; });
  const result = plan(input, target);
  assert.deepEqual(result.provenance.map(p => p.sourceVersion), [812, 1]);
  assert.deepEqual(result.rows.map(r => [r.snapshot.version, r.snapshotVersion]), [[5, 5], [5, 5]]);
  assert.deepEqual(result.provenance.map(p => p.createdAt), [old.createdAt, recent.createdAt]);
});

test("no guessed author or writer, extra grants, aliases, duplicate UID targets, or silent source changes", () => {
  const { input, target, old, recent } = setup();
  for (const patch of [
    { authors: {} }, { previousWriters: {} }, { authors: { ...input.authors, extra: owner } },
    { authors: { ...input.authors, [old.userUid]: "name@example.test" } },
    { authors: { ...input.authors, [old.userUid]: b } },
    { previousWriters: { ...input.previousWriters, [recent.id]: { user: a, role: "owner" } } },
    { targetHash: "0".repeat(64) }, { sourceHash: "1".repeat(64) }, { actorId: "owner" },
    { boardId: a }, { noteId: old.id }, { expectedVersion: 4 },
  ]) assert.throws(() => plan({ ...input, ...patch }, target), CanvasInvalid);
  for (const mutation of [
    m => m.revisions.reverse(), m => m.revisions.pop(), m => m.revisions.push(old),
    m => { m.revisions[1].id = old.id; }, m => { m.revisions[1].createdAt = old.createdAt; },
    m => { m.revisions[1].createdAt = "2026-02-31T12:34:56.123456Z"; },
    m => { m.revisions[1].snapshotJson += " "; }, m => { m.revisions[0].role = "editor"; },
    m => { m.revisions[1].snapshotHash = old.snapshotHash; },
  ]) {
    const manifest = structuredClone(input.manifest);
    mutation(manifest);
    assert.throws(() => plan({ ...input, manifest, sourceHash: hash(manifest) }, target), CanvasInvalid);
  }
});

test("reject non-ordinary targets and invalid live geometry even with a refreshed digest", () => {
  const { input, target } = setup();
  for (const mutation of [
    t => { t.kind = "link"; }, t => { t.boardId = b; }, t => { t.payload.type = "document"; },
    t => { t.payload.id = owner; }, t => { t.payload.graphUid = b; }, t => { t.payload.version = 6; },
    t => { t.payload.parentId = b; }, t => { t.payload.style.type = "folder"; },
    t => { t.payload.style.groupIds = ["team"]; }, t => { t.payload.properties.nodeSize.size.width = 0; },
    t => { t.payload.properties.nodePosition.position.x = Infinity; },
    t => { t.payload.properties.imageUrl.image = { url: "asset:private" }; },
  ]) {
    const changed = structuredClone(target);
    mutation(changed);
    assert.throws(() => plan({ ...input, targetHash: hash(changed.payload) }, changed), CanvasInvalid);
  }
});

test("reject unsupported legacy data even with matching outer and inner digests", () => {
  for (const mutation of [
    s => { s.id = b; }, s => { s.graph_uid = a; }, s => { s.parent_id = a; },
    s => { s.style.type = "widget"; }, s => { s.style.group_ids.push("team"); },
    s => { s.properties.node_size.size.height = -2; }, s => { s.properties.node_position.position.x = null; },
    s => { s.properties.node_position.is_local_offset = true; }, s => { s.properties.node_size.size.width = 1e99; },
    s => { s.properties.image_url.image = { url: "asset:id" }; }, s => { s.content.markdown = "x".repeat(16001); },
    s => { s.content.markdown = "![media](blob:untrusted)"; }, s => { s.content.markdown = "\uD800"; },
    s => { s.deleted_at = s.created_at; }, s => { s.style.groupIds = []; }, s => { s.grants = []; },
  ]) {
    const { input, old, target } = setup();
    editRow(input, old, mutation);
    assert.throws(() => plan(input, target), CanvasInvalid);
  }
  const { input, old, target } = setup();
  old.snapshotJson = old.snapshotJson.replace('"markdown":', '"mark\\u0064own":"shadow","markdown":');
  old.snapshotHash = createHash("sha256").update(old.snapshotJson).digest("hex");
  input.sourceHash = hash(input.manifest);
  assert.throws(() => plan(input, target), CanvasInvalid);
});
