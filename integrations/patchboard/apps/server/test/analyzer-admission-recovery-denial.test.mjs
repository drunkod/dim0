import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { createJazz, sqlite } from "jazz-tools/backend";

import { CanvasPermissionDenied } from "../src/canvas-entity-service.ts";
import { createPrototypeAnalyzerStore } from "../src/portable-analyzer-results.ts";

import { requestFingerprint, scopeKey } from "../src/analyzer-durable-admission.ts";
import { openAnalyzerAdmissionSqlite } from "./fixtures/analyzer-admission-sqlite.ts";
import { createDurableAnalyzerCoordinator } from "./fixtures/analyzer-durable-coordinator.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;

/** Reopen a disposable SQLite ledger. Authority, dispatch and proof are injected
 * test doubles so we can exercise stale and malformed results without touching Jazz. */
async function withReopenedLedger(state, exercise) {
  const dir = await mkdtemp(join(tmpdir(), "analyzer-denials-"));
  const path = join(dir, "claims.sqlite");
  const scope = {
    actorId: randomUUID(), tenantId: "tenant-1", boardId: randomUUID(), privateBoard: true, role: "editor",
  };
  const source = {
    tenantId: scope.tenantId, boardId: scope.boardId, sourceId: "source-1",
    revision: "a".repeat(40), visibleToAllBoardReaders: true,
  };
  const confirmation = {
    actorId: scope.actorId, tenantId: scope.tenantId, boardId: scope.boardId, sourceId: source.sourceId,
    revision: source.revision, requestId: randomUUID(), mode: "fixed",
  };
  const key = scopeKey(confirmation);
  const proof = {
    key, fingerprint: requestFingerprint(confirmation),
    receipt: { runId: randomUUID(), executionId: randomUUID(), requestId: confirmation.requestId },
  };
  const counts = { starts: 0, commits: 0, reads: 0 };
  const current = { scope, source, read: () => structuredClone(proof) };
  let ledger;
  const connect = () => createDurableAnalyzerCoordinator({
    ledger,
    snapshot: () => ({ scope: current.scope, source: current.source }),
    dispatch() { counts.starts++; return "fixed synthetic result"; },
    receipts: {
      commit() {
        counts.commits++;
        if (state === "claimed") throw new Error("lost acknowledgement");
      },
      async read() { counts.reads++; return current.read(); },
    },
  });
  const expected = { status: "completed", receipt: structuredClone(proof.receipt) };
  try {
    ledger = openAnalyzerAdmissionSqlite(path);
    const first = await connect().launch(confirmation);
    assert.deepEqual(first, state === "claimed" ? { status: "uncertain" } : expected);
    ledger.close();
    ledger = undefined;
    ledger = openAnalyzerAdmissionSqlite(path);
    const original = ledger.get(key);
    assert.equal(original.state, state);
    const coordinator = connect();
    await exercise({ current, coordinator, confirmation, counts, proof, ledger });
    assert.deepEqual(ledger.get(key), original);
    // Positive control: the same slot is recoverable once authority and exact proof return.
    Object.assign(current, { scope, source, read: () => structuredClone(proof) });
    assert.deepEqual(await coordinator.recover(confirmation), expected);
    assert.equal(ledger.get(key).state, "completed");
    assert.equal(counts.starts, 1);
    assert.equal(counts.commits, 1);
  } finally {
    ledger?.close();
    await rm(dir, { recursive: true, force: true });
  }
}

for (const state of ["claimed", "completed"]) {
  test(`reopened ${state} slot: neither retry nor recovery bypasses current authority`, async () => {
    await withReopenedLedger(state, async ({ current, coordinator, confirmation, counts, ledger }) => {
      const { scope, source } = current;
      const before = counts.reads;
      for (const change of [
        { role: "viewer" }, { role: null }, { actorId: "outsider", role: null },
        { actorId: "another-editor" }, { tenantId: "tenant-2" }, { boardId: "another-board" },
        { privateBoard: false },
      ]) {
        current.scope = { ...scope, ...change };
        assert.deepEqual(await coordinator.recover(confirmation), { status: "denied" });
        assert.deepEqual(await coordinator.launch(confirmation), { status: "denied" });
      }
      current.scope = scope;
      current.source = { ...source, visibleToAllBoardReaders: false };
      assert.deepEqual(await coordinator.recover(confirmation), { status: "denied" });
      current.source = { ...source, revision: "b".repeat(40) };
      const changed = { ...confirmation, revision: current.source.revision };
      assert.deepEqual(await coordinator.recover(changed), { status: "denied" });
      assert.deepEqual(await coordinator.launch(changed), { status: "denied" });

      // Even a fully valid request in another tenant must not find or create this slot.
      current.scope = { ...scope, tenantId: "tenant-2" };
      current.source = { ...source, tenantId: "tenant-2" };
      const other = { ...confirmation, tenantId: "tenant-2" };
      assert.deepEqual(await coordinator.recover(other), { status: "missing" });
      assert.equal(ledger.get(scopeKey(other)), undefined);
      assert.equal(counts.reads, before);
    });
  });

  test(`reopened ${state} slot: absent, unrelated or stale proof never exposes a receipt`, async () => {
    await withReopenedLedger(state, async ({ current, coordinator, confirmation, proof, counts }) => {
      const wrongBoard = { ...confirmation, boardId: "another-board" };
      for (const [read, status] of [
        [() => null, "uncertain"],
        [() => { throw new Error("receipt unavailable"); }, "uncertain"],
        [() => ({ ...proof, key: scopeKey(wrongBoard) }), "denied"],
        [() => ({ ...proof, fingerprint: requestFingerprint({ ...confirmation, revision: "b".repeat(40) }) }), "denied"],
        [() => ({ ...proof, receipt: { ...proof.receipt, requestId: "different" } }), "denied"],
        [() => ({ ...proof, receipt: { requestId: confirmation.requestId } }), "denied"],
      ]) {
        current.read = read;
        assert.deepEqual(await coordinator.recover(confirmation), { status });
        assert.deepEqual(await coordinator.launch(confirmation), { status });
      }
      if (state === "completed") {
        current.read = () => ({ ...proof, receipt: { ...proof.receipt, executionId: randomUUID() } });
        assert.deepEqual(await coordinator.recover(confirmation), { status: "denied" });
      }
      // Change authority *during* a successful lookup; an earlier snapshot is no longer sufficient.
      const before = counts.reads;
      current.read = () => {
        current.scope = { ...current.scope, role: "viewer" };
        return structuredClone(proof);
      };
      assert.deepEqual(await coordinator.recover(confirmation), { status: "denied" });
      assert.equal(counts.reads, before + 1);
    });
  });
}

// This independent control uses the existing real store, not an injected receipt.
// Downgrade the original author, then reopen Jazz before testing their read-only rights.
test("reopened Jazz allows a downgraded Viewer to read and download, not publish or read after revocation",
  { timeout: 30000 }, async () => {
    const path = await mkdtemp(join(tmpdir(), "analyzer-reader-"));
    const open = () => createJazz({ app, permissions, store: sqlite({ path }), authenticate: () => null }).ready();
    const boardId = randomUUID();
    const actorId = randomUUID();
    const files = ["impact.json", "impact-report.html", "impact-details.json"].map(name => {
      const bytes = Buffer.from("synthetic: " + name);
      return { name, bytes, sha256: createHash("sha256").update(bytes).digest("hex") };
    });
    const request = {
      actorId, requestId: randomUUID(), executionId: randomUUID(), mode: "demo",
      analyzerVersion: "0.1", analyzerSha256: "a".repeat(64), sourceCommit: "b".repeat(40), files,
    };
    let server;
    try {
      server = await open();
      await server.db.insert(app.boards, { title: "Reader control", ownerId: randomUUID() }, { id: boardId })
        .wait({ tier: "global" });
      const member = await server.db.insert(app.boardMembers, { boardId, userId: actorId, role: "editor" })
        .wait({ tier: "global" });
      const { runId } = await createPrototypeAnalyzerStore(server.db, boardId, "editor").publish(request);
      await server.db.update(app.boardMembers, member.id, { role: "viewer" }).wait({ tier: "global" });
      await server.close();
      server = undefined;

      server = await open();
      const { db } = server;
      const store = createPrototypeAnalyzerStore(db, boardId, "editor");
      const inventory = () => Promise.all(
        [app.portableAnalyzerRuns, app.portableAnalyzerArtifacts, app.portableAnalyzerChunks]
          .map(table => db.all(table.where({ boardId }))),
      );
      const before = await inventory();
      assert.deepEqual(before.map(rows => rows.length), [1, 3, 3]);
      await assert.rejects(() => store.publish(request), CanvasPermissionDenied);
      assert.equal((await store.getRun(actorId, runId)).run_id, runId);
      for (const { name, bytes } of files) {
        assert.deepEqual(Buffer.from((await store.read(actorId, runId, name)).bytes), bytes);
        const download = await store.download(actorId, runId, name);
        assert.deepEqual(Buffer.from(await download.arrayBuffer()), bytes);
      }
      await db.delete(app.boardMembers, member.id).wait({ tier: "global" });
      await assert.rejects(() => store.read(actorId, runId, files[0].name), CanvasPermissionDenied);
      await assert.rejects(() => store.download(actorId, runId, files[0].name), CanvasPermissionDenied);
      assert.deepEqual(await inventory(), before);
    } finally {
      await server?.close();
      await rm(path, { recursive: true, force: true });
    }
  });
