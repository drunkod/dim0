import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { buildSharedAnalysisPreview } from "../src/analyzer-shared-preview.ts";
import { app } from "@patchboard/jazz-schema";
import { patchCanvasMarkdown } from "../src/canvas-versioned-patch.ts";
import { createAnalyzerPreviewSourceFixture } from "./fixtures/analyzer-preview-source.ts";

async function setup(t) {
  const f = await createAnalyzerPreviewSourceFixture();
  t.after(f.close);
  return f;
}

test("preview: Owner and Editor get only canonical Jazz labels and the current Text version", async t => {
  const f = await setup(t);
  const title = "Current board";
  await f.db.update(app.boards, f.boardId, { title }).wait({ tier: "global" });
  const changed = await patchCanvasMarkdown(f.db, {
    boardId: f.boardId, actorId: f.editor, id: f.sourceId, expectedVersion: 1,
    requestId: randomUUID(), patch: { content_markdown: "Updated private Text." },
  });
  for (const [actorId, role] of [[f.owner, "owner"], [f.editor, "editor"]]) {
    const target = f.previewTarget(actorId);
    const proof = await f.resolvePreview({
      ...target, role: "viewer", boardLabel: "Client board", sourceLabel: "Client Text",
      revision: 99, title: "Not authoritative", audienceDigest: "a".repeat(64),
    });
    assert.equal(proof.scope.role, role);
    assert.equal(proof.source.version, changed.version);
    assert.match(proof.audienceDigest, /^[a-f0-9]{64}$/);
    assert.notEqual(proof.audienceDigest, "a".repeat(64));
    assert.deepEqual(buildSharedAnalysisPreview(target, proof), {
      purpose: "fixed-shared-analysis", boardLabel: title, sourceLabel: changed.payload.label.markdown,
      revision: 2, sharing: "Shared with all eligible readers of this private board.",
    });
    assert.equal(JSON.stringify(proof).includes(changed.payload.content.markdown), false);
  }
});

test("preview: tenant, board, source, actor and session cannot be substituted independently", async t => {
  const f = await setup(t), other = await setup(t);
  const target = f.previewTarget(f.editor);
  for (const change of [
    { tenantId: other.tenantId }, { boardId: other.boardId }, { sourceId: other.sourceId },
    { actorId: f.owner }, { sessionId: f.previewTarget(f.owner).sessionId }, { sessionId: undefined },
  ]) assert.equal(await f.resolvePreview({ ...target, ...change }), null);
  assert.equal(await other.resolvePreview(target), null);
  const accessor = { ...target, get actorId() { return assert.fail("actor getter executed"); } };
  for (const notContext of [accessor, Object.create(target), new Proxy(target, {}), null]) {
    assert.equal(await f.resolvePreview(notContext), null);
  }
  assert.ok(await f.resolvePreview(target));
  assert.ok(await other.resolvePreview(other.previewTarget(other.editor)));
});

test("preview: a genuinely invited Viewer reads the same Text but cannot preview, even claiming Owner", async t => {
  const f = await setup(t);
  const row = await f.viewerDb.one(app.canvasEntities.where({ id: f.sourceId }));
  assert.equal(row.payload.content.markdown, f.payload.content.markdown);
  for (const actor of [f.viewer, f.outsider]) {
    assert.equal(await f.resolvePreview({ ...f.previewTarget(actor), role: "owner" }), null);
  }
});

test("preview: the server-only audience digest binds current reader roles independently of the caller", async t => {
  const f = await setup(t);
  const owner = f.previewTarget(f.owner);
  const before = await f.resolvePreview(owner);
  assert.equal(before.audienceDigest, (await f.resolvePreview(f.previewTarget(f.editor))).audienceDigest);
  await f.db.update(app.boardMembers, f.editorMemberId, { role: "viewer" }).wait({ tier: "global" });
  const after = await f.resolvePreview(owner);
  assert.notEqual(before.audienceDigest, after.audienceDigest);
  assert.deepEqual(before.source, after.source);
  assert.equal(await f.resolvePreview(f.previewTarget(f.editor)), null);
});

test("preview: raw body and private identifiers in a canonical board label fail closed", async t => {
  const f = await setup(t);
  const target = f.previewTarget(f.owner);
  for (const title of [
    f.payload.content.markdown, "Title " + f.payload.content.markdown.toLowerCase(),
    f.boardId, f.sourceId, f.editor, target.sessionId,
  ]) {
    await f.db.update(app.boards, f.boardId, { title }).wait({ tier: "global" });
    assert.equal(await f.resolvePreview(target), null);
  }
});
