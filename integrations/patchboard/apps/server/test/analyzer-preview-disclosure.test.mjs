import assert from "node:assert/strict";
import test from "node:test";

import { confirmSharedAnalysisPreview, prepareSharedAnalysisPreview } from "../src/analyzer-confirmed-preview.ts";
import { buildSharedAnalysisPreview } from "../src/analyzer-shared-preview.ts";
import { bindAnalyzerSource } from "../src/analyzer-source-binding.ts";
import { createAnalyzerPreviewSourceFixture } from "./fixtures/analyzer-preview-source.ts";

const sharing = "Shared with all eligible readers of this private board.";
const purpose = "fixed-shared-analysis";
const target = Object.freeze({
  tenantId: "tenant-501", boardId: "board-502", actorId: "actor-503",
  sourceId: "source-504", sessionId: "session-505",
});

/** Build a private server proof; the public view may use only the labels and numeric version. */
function proofFor(role, text = "Private body marker", version = 17) {
  const { tenantId, boardId, actorId, sourceId } = target;
  const source = bindAnalyzerSource({
    tenantId, boardId, sourceId, version, kind: "text", text, direct: true, deleted: false,
    visibleToAllBoardReaders: true,
  });
  assert.ok(source);
  return {
    scope: { tenantId, boardId, actorId, privateBoard: true, role }, source,
    boardLabel: "Доска проекта", sourceLabel: "Planning note", audienceDigest: "a".repeat(64),
  };
}

/** Check the public model itself, not just JSON, which could omit hidden private state. */
function assertDisclosure(view, boardLabel, sourceLabel, revision) {
  const allowed = { purpose, boardLabel, sourceLabel, revision, sharing };
  assert.deepEqual(view, allowed);
  assert.deepEqual(Reflect.ownKeys(view).sort(), Object.keys(allowed).sort());
  assert.deepEqual(JSON.parse(JSON.stringify(view)), allowed);
  assert.ok(Object.isFrozen(view));
}

test("private board: Owner and invited Editor see the shared audience and may confirm; Viewer cannot", async t => {
  const f = await createAnalyzerPreviewSourceFixture();
  t.after(f.close);
  for (const actor of [f.owner, f.editor]) {
    const current = f.previewTarget(actor);
    const pending = await prepareSharedAnalysisPreview(current, f.resolvePreview, 10_000, 30_000);
    assert.ok(pending);
    assertDisclosure(pending.preview, "Synthetic board", "Probe", 1);
    const review = await confirmSharedAnalysisPreview(pending, current, "confirm", 11_000, f.resolvePreview);
    assert.equal(review.kind, "reviewed");
  }
  const viewer = f.previewTarget(f.viewer);
  assert.equal(await prepareSharedAnalysisPreview(viewer, f.resolvePreview, 10_000, 30_000), null);
  const editor = await prepareSharedAnalysisPreview(f.previewTarget(f.editor), f.resolvePreview, 10_000, 30_000);
  assert.ok(editor);
  assert.deepEqual(await confirmSharedAnalysisPreview(editor, viewer, "confirm", 11_000, f.resolvePreview),
    { kind: "denied" });
});

test("disclosure shows the exact version, not body, IDs, fingerprints, member names or price claims", () => {
  const first = proofFor("owner");
  const second = proofFor("editor", "Unrelated secret body");
  assert.notEqual(first.source.revision, second.source.revision);
  for (const proof of [first, second, proofFor("editor", "Updated private body", 18)]) {
    const view = buildSharedAnalysisPreview(target, proof);
    assertDisclosure(view, "Доска проекта", "Planning note", proof.source.version);
  }
});

test("preparation rejects label aliases and extra body, member, price or audience claims", async () => {
  const proof = proofFor("editor");
  const prepare = changes => prepareSharedAnalysisPreview(target, async () => ({ ...proof, ...changes }), 10_000, 30_000);
  assert.ok(await prepare({}));
  for (const key of ["boardLabel", "sourceLabel"]) {
    for (const label of [
      "Private body marker", "Title\nforged audience", "Bearer credential",
      ...Object.values(target).map(id => `Note ${id}`), proof.source.contentSha256,
      proof.source.revision, proof.source.prepared.manifestSha256, proof.audienceDigest,
    ]) {
      assert.equal(await prepare({ [key]: label }), null, key);
    }
  }
  for (const extra of [
    { text: "Private body marker" }, { members: ["Private reader"] },
    { price: 0 }, { sharing: "Guaranteed private and free" },
  ]) assert.equal(await prepare(extra), null);
});

test("Viewer and non-exact role values neither preview nor confirm for the same actor", async () => {
  const editor = proofFor("editor");
  for (const role of ["viewer", "admin", "Owner", "editor ", ["editor"], null, undefined]) {
    const invalid = { ...editor, scope: { ...editor.scope, role } };
    assert.equal(await prepareSharedAnalysisPreview(target, async () => invalid, 10_000, 30_000), null);
    const pending = await prepareSharedAnalysisPreview(target, async () => editor, 10_000, 30_000);
    assert.ok(pending);
    assert.deepEqual(await confirmSharedAnalysisPreview(pending, target, "confirm", 11_000, async () => invalid),
      { kind: "denied" });
  }
});
