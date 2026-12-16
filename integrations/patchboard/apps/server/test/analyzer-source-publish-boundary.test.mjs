import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { PersistedWriteRejectedError } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { validateAnalyzerLaunch } from "../src/analyzer-release-policy.ts";
import { CanvasPermissionDenied, updateCanvasEntity } from "../src/canvas-entity-service.ts";
import { createPrototypeAnalyzerStore } from "../src/portable-analyzer-results.ts";
import { createCanonicalAnalyzerSourceFixture, readCanonicalAnalyzerSource } from "./fixtures/analyzer-canonical-source.ts";
import { publishAnalyzerSource } from "./fixtures/analyzer-source-publish-boundary.ts";

/** Each test freezes a real source; only the identity and inert reports are fixtures. */
async function setup(t, actor = "owner") {
  const f = await createCanonicalAnalyzerSourceFixture();
  t.after(() => f.close());
  const { db, authority: context, boardId, sourceId } = f;
  const target = f.target(f[actor]);
  const current = (await db.serializableTransaction(tx => readCanonicalAnalyzerSource(tx, context, target))).value;
  assert.ok(current);
  const { scope, source: binding } = current;
  const admitted = validateAnalyzerLaunch(scope, binding, {
    ...target, revision: binding.revision, requestId: randomUUID(), mode: "fixed",
  });
  assert.ok(admitted);
  const publication = {
    actorId: admitted.actorId, requestId: admitted.requestId, executionId: randomUUID(),
    mode: "run", analyzerVersion: "0.1", analyzerSha256: "a".repeat(64), sourceCommit: "b".repeat(40),
    prepared: { ...binding.prepared },
    files: ["impact.json", "impact-details.json", "impact-report.html"].map(name => {
      const bytes = Buffer.from(name);
      return { name, bytes, sha256: createHash("sha256").update(bytes).digest("hex") };
    }),
  };
  const counts = () => Promise.all(
    [app.portableAnalyzerRuns, app.portableAnalyzerArtifacts, app.portableAnalyzerChunks]
      .map(async table => (await db.all(table.where({ boardId }))).length),
  );
  const edit = () => updateCanvasEntity(db, {
    actorId: f.editor, boardId, id: sourceId, expectedVersion: binding.version,
    payload: { ...f.payload, content: { markdown: "Acknowledged concurrent edit" } },
  });
  return { f, counts, edit, input: { db, context, target, binding, admitted, publication } };
}

const rejectedByJazz = error => error instanceof PersistedWriteRejectedError
  && ["transaction_conflict", "serialization_conflict"].includes(error.code);

test("Jazz rejects publication when an edit wins after its source read, with no partial output",
  { timeout: 30000 }, async t => {
    const { f, counts, edit, input } = await setup(t);
    let advanced = false;
    await assert.rejects(() => publishAnalyzerSource({
      ...input,
      async afterValidation() {
        // The publication transaction has already read v1, not merely a preflight.
        const edited = await edit();
        assert.equal(edited.version, input.binding.version + 1);
        advanced = true;
      },
    }), rejectedByJazz);
    assert.equal(advanced, true);
    assert.equal((await f.db.one(app.canvasEntities.where({ id: f.sourceId }))).version, input.binding.version + 1);
    assert.deepEqual(await counts(), [0, 0, 0]);
  });

// Test both an existing membership and phantoms in the reader/source predicates.
// These changes win *inside* the suspended callback, not before entering Jazz.
for (const change of ["editor downgrade", "new reader", "extra live row"]) {
  test("Jazz revalidates the protected read set at commit: " + change, { timeout: 30000 }, async t => {
    const { f, counts, input } = await setup(t, "editor");
    const { db, boardId } = f;
    let acknowledged = false;
    await assert.rejects(() => publishAnalyzerSource({
      ...input,
      async afterValidation() {
        if (change === "editor downgrade") {
          await db.update(app.boardMembers, f.editorMemberId, { role: "viewer" }).wait({ tier: "global" });
        } else if (change === "new reader") {
          await db.insert(app.boardMembers, { boardId, userId: f.outsider, role: "viewer" }).wait({ tier: "global" });
        } else {
          const id = randomUUID();
          await db.insert(app.canvasEntities, {
            boardId, kind: "node", payload: { ...f.payload, id }, version: 1, updatedBy: f.owner,
          }, { id }).wait({ tier: "global" });
        }
        acknowledged = true;
      },
    }), rejectedByJazz);
    assert.equal(acknowledged, true);
    assert.deepEqual(await counts(), [0, 0, 0]);
  });
}

test("caller retargeting cannot hijack a pending commit; a stale duplicate cannot reuse the receipt",
  { timeout: 30000 }, async t => {
    const { f, counts, edit, input } = await setup(t);
    const mutable = structuredClone({
      publication: input.publication, admitted: input.admitted, binding: input.binding,
    });
    const first = await publishAnalyzerSource({
      ...input, ...mutable,
      beforeTransaction() {
        mutable.admitted.actorId = mutable.publication.actorId = f.editor;
        mutable.admitted.requestId = mutable.publication.requestId = randomUUID();
        mutable.binding.version++;
        mutable.publication.prepared.version++;
        mutable.publication.files[0].bytes.fill(0);
      },
    });
    assert.deepEqual(await publishAnalyzerSource(input), first);
    assert.deepEqual(await counts(), [1, 3, 3]);
    const store = createPrototypeAnalyzerStore(f.db, f.boardId, "editor");
    const result = await store.getRun(f.owner, first.runId);
    assert.equal(result.request_id, input.admitted.requestId);
    assert.equal(result.prepared.version, input.binding.version);
    assert.equal((await f.db.one(app.portableAnalyzerRuns.where({ id: first.runId }))).actorId, f.owner);
    await edit();
    await assert.rejects(() => publishAnalyzerSource(input), CanvasPermissionDenied);
    assert.deepEqual(await counts(), [1, 3, 3]);
  });

test("another eligible actor, another request or a demo cannot consume the frozen admission",
  { timeout: 30000 }, async t => {
    const { f, counts, input } = await setup(t);
    // Even a matching pair of substituted identifiers cannot replace the trusted session.
    await assert.rejects(() => publishAnalyzerSource({
      ...input, admitted: { ...input.admitted, actorId: f.editor },
      publication: { ...input.publication, actorId: f.editor },
    }), CanvasPermissionDenied);
    for (const mismatch of [{ actorId: f.editor }, { requestId: randomUUID() }, { mode: "demo", prepared: undefined }]) {
      await assert.rejects(() => publishAnalyzerSource({
        ...input, publication: { ...input.publication, ...mismatch },
      }), CanvasPermissionDenied);
    }
    assert.deepEqual(await counts(), [0, 0, 0]);
  });
