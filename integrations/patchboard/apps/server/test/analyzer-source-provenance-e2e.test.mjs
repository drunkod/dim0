import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { isDeepStrictEqual } from "node:util";

import { app } from "@patchboard/jazz-schema";
import { requestFingerprint, scopeKey } from "../src/analyzer-durable-admission.ts";
import { sameAnalyzerSource } from "../src/analyzer-source-binding.ts";
import {
  CanvasPermissionDenied, getCanvasEntity, jazzCanvasStorageId, updateCanvasEntity,
} from "../src/canvas-entity-service.ts";
import { createPrototypeAnalyzerStore } from "../src/portable-analyzer-results.ts";
import { openAnalyzerAdmissionSqlite } from "./fixtures/analyzer-admission-sqlite.ts";
import {
  createCanonicalAnalyzerSourceFixture, readCanonicalAnalyzerSource,
} from "./fixtures/analyzer-canonical-source.ts";
import { createDurableAnalyzerCoordinator } from "./fixtures/analyzer-durable-coordinator.ts";
import { publishAnalyzerSource } from "./fixtures/analyzer-source-publish-boundary.ts";

const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const output = "fixed synthetic result";
const analyzer = {
  mode: "run", analyzerVersion: "0.1", analyzerSha256: sha("synthetic-v1"), sourceCommit: "b".repeat(40),
};

/** Test-only dispatch correlation. UUIDv8 from a domain-separated digest of the
 * admission, not the prepared bytes. This is not a signature or a production ID. */
function executionFor(fingerprint) {
  const digest = sha(JSON.stringify(["dim0.analyzer.synthetic-execution.v1", fingerprint]));
  const bytes = Buffer.from(digest.slice(0, 32), "hex");
  bytes[6] = 0x80 | (bytes[6] & 0x0f);
  bytes[8] = 0x80 | (bytes[8] & 0x3f);
  const id = bytes.toString("hex");
  return [id.slice(0, 8), id.slice(8, 12), id.slice(12, 16), id.slice(16, 20), id.slice(20)].join("-");
}

function reports(result) {
  return ["impact.json", "impact-report.html", "impact-details.json"].map(name => {
    const bytes = Buffer.from(JSON.stringify({ name, result }));
    return { name, bytes, sha256: sha(bytes) };
  });
}

// Independent oracle: rebuild the two digests from the actual permission-checked Canvas
// read, not the publisher's binding, ledger fingerprint, request or stored checksum.
async function expectedProof(db, { actorId, tenantId, boardId, sourceId }) {
  const note = await getCanvasEntity(db, boardId, actorId, sourceId);
  const fixtureId = jazzCanvasStorageId(note.id);
  const fields = [tenantId, note.boardId, fixtureId, note.version, sha(note.payload.content.markdown)];
  return {
    revision: sha(JSON.stringify(["dim0.analyzer.source-text.v1", ...fields])),
    prepared: {
      fixture_id: fixtureId, version: note.version,
      manifest_sha256: sha(JSON.stringify(["dim0.analyzer.prepared-text.v1", ...fields])),
    },
  };
}

/** Fixture identities, tenant registration and fixed output are synthetic. Membership,
 * Text, publication and reports are real disposable Jazz rows. No mounted route,
 * provider, user input execution or claim of production tenant resolution. */
async function setup(t) {
  const f = await createCanonicalAnalyzerSourceFixture();
  t.after(() => f.close());
  const { db, authority, boardId, sourceId } = f;
  const dir = await mkdtemp(join(tmpdir(), "analyzer-proof-"));
  let ledger;
  t.after(async () => {
    try { ledger?.close(); }
    finally { await rm(dir, { recursive: true, force: true }); }
  });
  ledger = openAnalyzerAdmissionSqlite(join(dir, "claims.sqlite"));
  const store = createPrototypeAnalyzerStore(db, boardId, "editor");
  const counts = async () => Promise.all(
    [app.portableAnalyzerRuns, app.portableAnalyzerArtifacts, app.portableAnalyzerChunks]
      .map(async table => (await db.all(table.where({ boardId }))).length),
  );
  const events = { dispatches: 0, publications: 0, reads: 0 };

  // The trusted actor is chosen by the test fixture, never from launch JSON.
  async function session(actorId, { loseAck = false, checkpoint } = {}) {
    const target = f.target(actorId);
    const current = async () => (await db.serializableTransaction(
      tx => readCanonicalAnalyzerSource(tx, authority, target),
    )).value;
    const { source: binding, scope } = await current();
    const expected = await expectedProof(db, target);
    assert.equal(binding.revision, expected.revision);
    assert.deepEqual(binding.prepared, {
      fixtureId: expected.prepared.fixture_id,
      version: expected.prepared.version,
      manifestSha256: expected.prepared.manifest_sha256,
    });
    const confirmation = { ...target, revision: expected.revision, requestId: randomUUID(), mode: "fixed" };
    const publication = {
      ...analyzer, actorId, requestId: confirmation.requestId,
      executionId: executionFor(requestFingerprint(confirmation)),
      prepared: binding.prepared, files: reports(output),
    };
    const coordinator = createDurableAnalyzerCoordinator({
      ledger, checkpoint,
      async snapshot() {
        const fresh = await current();
        return fresh && sameAnalyzerSource(binding, fresh.source) ? fresh : null;
      },
      dispatch() { events.dispatches++; return output; },
      receipts: {
        async commit(admitted, fingerprint, result) {
          events.publications++;
          assert.equal(fingerprint, requestFingerprint(admitted));
          await publishAnalyzerSource({
            db, context: authority, target, binding, admitted,
            publication: {
              ...publication, requestId: admitted.requestId, executionId: executionFor(fingerprint),
              files: reports(result),
            },
          });
          if (loseAck) throw new Error("synthetic lost acknowledgement");
        },
        async read(admitted) {
          events.reads++;
          const { prepared, revision } = await expectedProof(db, target);
          if (revision !== admitted.revision) return null;
          const receipt = await store.findCompleted(actorId, admitted.requestId, {
            ...analyzer, preparedManifestSha256: prepared.manifest_sha256,
          });
          if (!receipt) return null;
          // findCompleted checks the digest and artifact bytes, NOT fixture ID/version.
          const run = await store.getRun(actorId, receipt.runId);
          if (!isDeepStrictEqual(run.prepared, prepared) || run.board_id !== boardId ||
              run.execution_id !== receipt.executionId || !isDeepStrictEqual(run.reports, receipt.artifacts)) {
            return null;
          }
          const proven = { ...target, revision, requestId: run.request_id, mode: "fixed" };
          const fingerprint = requestFingerprint(proven);
          if (receipt.executionId !== executionFor(fingerprint)) return null;
          const actual = receipt.artifacts.map(({ name, bytes, sha256 }) => [name, bytes, sha256]);
          const fixed = reports(output).map(({ name, bytes, sha256 }) => [name, bytes.length, sha256]);
          if (!isDeepStrictEqual(actual, fixed)) return null;
          return { key: scopeKey(proven), fingerprint, receipt };
        },
      },
    });
    return { coordinator, scope, confirmation, publication, binding, expected };
  }

  async function edit() {
    const note = await getCanvasEntity(db, boardId, f.owner, sourceId);
    await updateCanvasEntity(db, {
      actorId: f.owner, boardId, id: note.id, expectedVersion: note.version,
      payload: { ...note.payload, content: { ...note.payload.content, markdown: "Changed synthetic text" } },
    });
  }
  return { ...f, ledger, store, session, counts, edit, events };
}

test("Editor publishes a separately bound Text proof; invited Viewer can read and download, never launch",
  { timeout: 30000 }, async t => {
    const f = await setup(t);
    const { coordinator, scope, confirmation, publication, expected } = await f.session(f.editor, { loseAck: true });
    const viewer = await f.session(f.viewer);
    assert.equal(scope.role, "editor");
    assert.equal(viewer.scope.role, "viewer");
    assert.deepEqual(viewer.expected, expected);
    const visible = await f.viewerDb.one(app.canvasEntities.where({ id: f.sourceId }));
    assert.equal(visible.version, expected.prepared.version);
    assert.equal(visible.payload.content.markdown, f.payload.content.markdown);
    for (const request of [viewer.confirmation, confirmation]) {
      assert.deepEqual(await viewer.coordinator.launch(request), { status: "denied" });
    }
    assert.equal(f.ledger.get(scopeKey(viewer.confirmation)), undefined);
    const key = scopeKey(confirmation);
    const fingerprint = requestFingerprint(confirmation);
    assert.notEqual(expected.prepared.manifest_sha256, fingerprint);
    assert.notEqual(expected.prepared.manifest_sha256, confirmation.revision);
    assert.deepEqual(await coordinator.recover(confirmation), { status: "missing" });
    assert.equal(f.ledger.get(key), undefined);
    assert.deepEqual(await coordinator.launch(confirmation), { status: "uncertain" });
    assert.deepEqual(f.ledger.get(key), { key, fingerprint, state: "claimed", receipt: null });
    assert.deepEqual(await f.counts(), [1, 3, 3]);
    const recovered = await coordinator.recover(confirmation);
    assert.equal(recovered.status, "completed");
    const { receipt } = recovered;
    assert.equal(receipt.executionId, publication.executionId);
    assert.deepEqual(f.ledger.get(key), { key, fingerprint, state: "completed", receipt });
    assert.deepEqual(await coordinator.launch(confirmation), recovered);
    assert.deepEqual(await viewer.coordinator.recover(confirmation), { status: "denied" });

    await f.edit();
    const fresh = await f.session(f.editor);
    assert.notEqual(fresh.confirmation.revision, confirmation.revision);
    for (const request of [confirmation, { ...confirmation, revision: fresh.confirmation.revision }]) {
      assert.deepEqual(await fresh.coordinator.recover(request), { status: "denied" });
      assert.deepEqual(await fresh.coordinator.launch(request), { status: "denied" });
    }
    assert.deepEqual(f.events, { dispatches: 1, publications: 1, reads: 2 });
    const run = await f.store.getRun(f.viewer, receipt.runId);
    assert.deepEqual(run.prepared, expected.prepared);
    assert.deepEqual(run.reports, receipt.artifacts);
    assert.equal(run.source_commit, analyzer.sourceCommit);
    for (const { name, bytes } of reports(output)) {
      assert.deepEqual(Buffer.from((await f.store.read(f.viewer, receipt.runId, name)).bytes), bytes);
      const download = await f.store.download(f.viewer, receipt.runId, name);
      assert.deepEqual(Buffer.from(await download.arrayBuffer()), bytes);
    }
    assert.deepEqual(await f.counts(), [1, 3, 3]);
  });

test("an edit immediately after reservation invalidates the proof before any dispatch", async t => {
  const f = await setup(t);
  const { confirmation, coordinator } = await f.session(f.editor, {
    checkpoint: async phase => { if (phase === "after-claim") await f.edit(); },
  });
  assert.deepEqual(await coordinator.launch(confirmation), { status: "denied" });
  assert.equal(f.ledger.get(scopeKey(confirmation)).state, "claimed");
  const fresh = await f.session(f.editor);
  const stale = { ...confirmation, requestId: randomUUID() };
  assert.deepEqual(await fresh.coordinator.launch(stale), { status: "denied" });
  assert.equal(f.ledger.get(scopeKey(stale)), undefined);
  assert.deepEqual(f.events, { dispatches: 0, publications: 0, reads: 0 });
  assert.deepEqual(await f.counts(), [0, 0, 0]);

  const result = await fresh.coordinator.launch(fresh.confirmation);
  assert.equal(result.status, "completed");
  const run = await f.store.getRun(f.viewer, result.receipt.runId);
  assert.deepEqual(run.prepared, fresh.expected.prepared);
  assert.deepEqual(f.events, { dispatches: 1, publications: 1, reads: 1 });
  assert.deepEqual(await f.counts(), [1, 3, 3]);
});

test("same actor/request and fixed reports cannot substitute legacy or mismatched Jazz proof", async t => {
  const f = await setup(t);
  for (const field of ["manifestSha256", "fixtureId", "version", "executionId", "files"]) {
    const { confirmation, coordinator, binding, publication } = await f.session(f.editor);
    const key = scopeKey(confirmation);
    const fingerprint = requestFingerprint(confirmation);
    const wrong = { manifestSha256: fingerprint, fixtureId: randomUUID(), version: binding.version + 1 };
    const altered = { ...publication };
    const before = await f.counts();
    if (field === "executionId") {
      altered.executionId = executionFor(requestFingerprint({ ...confirmation, requestId: randomUUID() }));
    } else if (field === "files") {
      altered.files = reports("different synthetic output");
    } else {
      altered.prepared = { ...binding.prepared, [field]: wrong[field] };
      await assert.rejects(() => publishAnalyzerSource({
        db: f.db, context: f.authority, target: f.target(f.editor), admitted: confirmation,
        binding, publication: altered,
      }), CanvasPermissionDenied);
      assert.deepEqual(await f.counts(), before);
    }
    // Negative control: seed through the old unguarded prototype store only.
    // Even its real checksummed reports do not prove this admission.
    const { runId } = await f.store.publish(altered);
    const existing = await f.counts();
    assert.deepEqual(existing, before.map((n, i) => n + (i === 0 ? 1 : 3)));
    const stored = await f.store.getRun(f.editor, runId);
    assert.equal(stored.request_id, confirmation.requestId);
    if (field === "executionId" || field === "files") {
      assert.deepEqual(stored.prepared, (await expectedProof(f.db, f.target(f.editor))).prepared);
    }
    assert.deepEqual(await coordinator.recover(confirmation), { status: "missing" });
    assert.equal(f.ledger.get(key), undefined);
    assert.equal(f.ledger.claim(key, fingerprint).won, true);
    assert.deepEqual(await coordinator.recover(confirmation), { status: "uncertain" });
    assert.deepEqual(await coordinator.launch(confirmation), { status: "uncertain" });
    assert.deepEqual(f.ledger.get(key), { key, fingerprint, state: "claimed", receipt: null });
    assert.deepEqual(await f.counts(), existing);
  }
  assert.deepEqual(f.events, { dispatches: 0, publications: 0, reads: 10 });
});
