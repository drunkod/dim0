import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { app } from "@patchboard/jazz-schema";
import { confirmSharedAnalysisPreview, prepareSharedAnalysisPreview } from "../src/analyzer-confirmed-preview.ts";
import { CanvasPermissionDenied, getCanvasEntity } from "../src/canvas-entity-service.ts";
import { patchCanvasMarkdown } from "../src/canvas-versioned-patch.ts";
import { createAnalyzerPreviewSourceFixture } from "./fixtures/analyzer-preview-source.ts";
import { createAnalyzerReleaseStub } from "./fixtures/analyzer-release-stub.ts";

/** Observe every result table, not just runs visible to the requesting member. */
async function assertNoResults(db) {
  for (const table of [app.portableAnalyzerRuns, app.portableAnalyzerArtifacts, app.portableAnalyzerChunks]) {
    assert.deepEqual(await db.all(table), []);
  }
}

/** Real disposable Jazz membership and Text, synthetic identity and clock.
 * The mutation must be acknowledged before confirmation starts, not race it. */
async function preview(t, role = "editor") {
  const f = await createAnalyzerPreviewSourceFixture();
  t.after(f.close);
  const target = f.previewTarget(f[role]);
  const reads = [];
  const resolve = async requested => {
    const proof = await f.resolvePreview(requested);
    reads.push({ requested, proof });
    return proof;
  };
  await assertNoResults(f.db);
  const pending = await prepareSharedAnalysisPreview(target, resolve, 1000, 2000);
  assert.ok(pending);
  assert.equal(reads.length, 1);
  assert.deepEqual(reads[0].requested, target);
  const before = reads[0].proof;
  assert.equal(before.scope.role, role);
  assert.equal(pending.preview.revision, before.source.version);
  await assertNoResults(f.db);

  async function confirm() {
    const outcome = await confirmSharedAnalysisPreview(pending, target, "confirm", 1001, resolve);
    assert.equal(reads.length, 2, "confirmation must obtain a fresh canonical proof");
    assert.deepEqual(reads[1].requested, target);
    await assertNoResults(f.db);
    return { outcome, after: reads[1].proof };
  }
  return { f, target, before, confirm };
}

test("Jazz: an acknowledged Text edit invalidates the Editor's pending preview", async t => {
  const { f, before, confirm } = await preview(t);
  const edited = await patchCanvasMarkdown(f.db, {
    boardId: f.boardId, actorId: f.owner, id: f.payload.id, expectedVersion: before.source.version,
    requestId: randomUUID(), patch: { content_markdown: "Updated by the Owner." },
  });
  const visible = await getCanvasEntity(f.viewerDb, f.boardId, f.viewer, f.sourceId);
  assert.equal(visible.version, before.source.version + 1);
  assert.equal(visible.payload.content.markdown, edited.payload.content.markdown);
  const { outcome, after } = await confirm();
  assert.equal(after.source.version, visible.version);
  assert.notEqual(after.source.revision, before.source.revision);
  assert.equal(after.audienceDigest, before.audienceDigest);
  assert.deepEqual(outcome, { kind: "denied" });
});

test("Jazz: even an unchanged display version cannot hide replaced Text bytes", async t => {
  const { f, before, confirm } = await preview(t);
  // Inject a same-version replacement into this test store only, not a supported edit.
  await f.db.update(app.canvasEntities, f.sourceId, {
    payload: { ...f.payload, content: { markdown: "Changed without a version bump." } },
  }).wait({ tier: "global" });
  const { outcome, after } = await confirm();
  assert.equal(after.source.version, before.source.version);
  assert.notEqual(after.source.contentSha256, before.source.contentSha256);
  assert.deepEqual(outcome, { kind: "denied" });
});

test("Jazz: revoking the previewing Editor removes read access and denies confirmation", async t => {
  const { f, confirm } = await preview(t);
  await f.db.delete(app.boardMembers, f.editorMemberId).wait({ tier: "global" });
  await assert.rejects(() => getCanvasEntity(f.db, f.boardId, f.editor, f.sourceId), CanvasPermissionDenied);
  const { outcome, after } = await confirm();
  assert.equal(after, null);
  assert.deepEqual(outcome, { kind: "denied" });
});

test("Jazz: the Owner retains access but a changed audience invalidates prior consent", async t => {
  const { f, before, confirm } = await preview(t, "owner");
  await f.db.delete(app.boardMembers, f.editorMemberId).wait({ tier: "global" });
  const { outcome, after } = await confirm();
  assert.deepEqual(after.scope, before.scope);
  assert.deepEqual(after.source, before.source);
  assert.notEqual(after.audienceDigest, before.audienceDigest);
  assert.deepEqual(outcome, { kind: "denied" });
});

test("Jazz: an unchanged Editor confirmation yields a reviewed intent, not a dispatch", async t => {
  const { f, target, before, confirm } = await preview(t);
  const { outcome, after } = await confirm();
  assert.deepEqual(after, before);
  assert.deepEqual(outcome, {
    kind: "reviewed",
    intent: {
      ...target, purpose: "fixed-shared-analysis", revision: before.source.revision,
      audienceDigest: before.audienceDigest,
    },
  });
  // Negative control: even the synthetic release gate must reject this as a launch request.
  const dispatch = t.mock.fn(() => assert.fail("intent is not admission"));
  const stub = createAnalyzerReleaseStub(dispatch);
  assert.deepEqual(await stub.launch(after.scope, after.source, outcome.intent), { status: "denied" });
  assert.equal(dispatch.mock.callCount(), 0);
  await assertNoResults(f.db);
});
