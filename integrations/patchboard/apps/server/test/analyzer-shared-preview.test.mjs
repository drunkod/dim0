import assert from "node:assert/strict";
import test from "node:test";

import { buildSharedAnalysisPreview, validAnalyzerPreviewTarget } from "../src/analyzer-shared-preview.ts";
import { bindAnalyzerSource } from "../src/analyzer-source-binding.ts";

const target = Object.freeze({
  tenantId: "private-tenant", boardId: "private-board", sourceId: "private-note",
  sessionId: "server-session", actorId: "signed-actor",
});
const { boardId, tenantId, actorId, sourceId } = target;
const text = "Private note body";
const source = bindAnalyzerSource({
  boardId, tenantId, sourceId, text, version: 3, kind: "text", direct: true,
  deleted: false, visibleToAllBoardReaders: true,
});
const scope = Object.freeze({ boardId, tenantId, actorId, role: "editor", privateBoard: true });
const proof = Object.freeze({
  scope, source, boardLabel: "Проект 1", sourceLabel: "План", audienceDigest: "b".repeat(64),
});

test("preview projects canonical display labels, numeric Text version and sharing consequence only", () => {
  for (const role of ["owner", "editor"]) {
    const preview = buildSharedAnalysisPreview(target, { ...proof, scope: { ...scope, role } });
    assert.deepEqual(preview, {
      purpose: "fixed-shared-analysis", boardLabel: "Проект 1", sourceLabel: "План",
      revision: 3, sharing: "Shared with all eligible readers of this private board.",
    });
    assert.ok(Object.isFrozen(preview));
  }
});

test("identity and authority must exactly match a current private scope", () => {
  for (const key of Object.keys(target)) {
    for (const value of ["", " ", null, 42, undefined, " trailing ", "missing\n", "\uD800"]) {
      assert.equal(buildSharedAnalysisPreview({ ...target, [key]: value }, proof), null);
    }
    if (key !== "sessionId") {
      assert.equal(buildSharedAnalysisPreview({ ...target, [key]: "other" }, proof), null);
    }
  }
  for (const shift of [
    { role: "viewer" }, { role: "admin" }, { role: null }, { role: undefined },
    { privateBoard: false }, { privateBoard: "true" }, { actorId: "other" },
    { tenantId: "other" }, { boardId: "other" },
  ]) assert.equal(buildSharedAnalysisPreview(target, { ...proof, scope: { ...scope, ...shift } }), null);
});

test("denies incomplete, multiple, malformed and stale canonical evidence", () => {
  for (const value of [null, [], [proof], {}, Object.create(proof)]) {
    assert.equal(buildSharedAnalysisPreview(target, value), null);
    assert.equal(buildSharedAnalysisPreview(value, proof), null);
  }
  for (const shift of [
    { scope: null }, { source: [source, source] }, { source: null }, { audienceDigest: undefined },
    { audienceDigest: "wrong" }, { audienceDigest: 1 }, { audienceDigest: "A".repeat(64) },
    { readerIds: ["private-invitee"] }, { cost: 0 }, { purpose: "private" },
  ]) assert.equal(buildSharedAnalysisPreview(target, { ...proof, ...shift }), null);
  for (const shift of [
    { sourceId: "different" }, { boardId: "other" }, { tenantId: "other" },
    { visibleToAllBoardReaders: false }, { revision: "a".repeat(64) }, { version: 4 },
    { contentSha256: "0".repeat(64) }, { prepared: { ...source.prepared, version: 1 } },
    { text }, { direct: false }, { deleted: true }, { kind: "image" },
  ]) assert.equal(buildSharedAnalysisPreview(target, { ...proof, source: { ...source, ...shift } }), null);
});

test("rejects ambiguous labels, aliases of private identifiers, credentials and Text bytes", () => {
  for (const name of ["boardLabel", "sourceLabel"]) {
    for (const value of [
      null, undefined, 7, " ", "…", "😀", "Bad\u202ename", "Line\nbreak", "Title ", "a".repeat(81),
      "e\u0301", "x@example.org", "<script>", "https://example.invalid", "Bearer something",
      "a723d9ac-e034-4126-b427-65490617a2a3", ...Object.values(target), source.revision,
      source.contentSha256, proof.audienceDigest, source.prepared.manifestSha256, text,
    ]) assert.equal(buildSharedAnalysisPreview(target, { ...proof, [name]: value }), null);
  }
});

test("unexpected data and accessor properties do not become preview inputs", () => {
  let reads = 0;
  assert.ok(validAnalyzerPreviewTarget(target));
  assert.equal(validAnalyzerPreviewTarget({ ...target, sourceId: "a".repeat(129) }), false);
  assert.equal(validAnalyzerPreviewTarget({ ...target, get sessionId() { reads++; return "private"; } }), false);
  assert.equal(validAnalyzerPreviewTarget(new Proxy(target, { get() { reads++; } })), false);
  const nested = new Proxy({}, { get() { reads++; throw new Error("Unexpected property read"); } });
  for (const key of Object.keys(source)) {
    assert.equal(buildSharedAnalysisPreview(target, { ...proof, source: { ...source, [key]: nested } }), null);
  }
  for (const key of Object.keys(source.prepared)) {
    const prepared = { ...source.prepared, [key]: nested };
    assert.equal(buildSharedAnalysisPreview(target, { ...proof, source: { ...source, prepared } }), null);
  }
  const accessor = { ...proof, get boardLabel() { reads++; return "Public"; } };
  assert.equal(buildSharedAnalysisPreview(target, accessor), null);
  assert.equal(reads, 0);
  assert.equal(buildSharedAnalysisPreview({ ...target, role: "owner" }, proof), null);
  assert.equal(buildSharedAnalysisPreview(target, { ...proof, [Symbol("reader")]: actorId }), null);
  assert.equal(buildSharedAnalysisPreview(target, { ...proof, scope: { ...scope, members: [] } }), null);
});
