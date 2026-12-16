import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash, randomUUID} from "node:crypto";
import {writeSync} from "node:fs";
import {mkdtemp, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createJazz, sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {createPrototypeAnalyzerStore} from "../src/portable-analyzer-results.ts";
import {scopeKey, requestFingerprint} from "../src/analyzer-durable-admission.ts";
import {openAnalyzerAdmissionSqlite} from "./fixtures/analyzer-admission-sqlite.ts";
import {createDurableAnalyzerCoordinator} from "./fixtures/analyzer-durable-coordinator.ts";

process.env.JAZZ_APP_DIR = fileURLToPath(new URL("../../../packages/jazz-schema", import.meta.url));
const names = ["impact.json", "impact-report.html", "impact-details.json"];
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const result = "fixed synthetic analyzer output";
function reports(output) {
  return names.map(name => {
    const bytes = Buffer.from(JSON.stringify({name, output}));
    return {name, bytes, sha256:hash(bytes)};
  });
}

// The restart process receives only the request and a disposable directory.
// Its receipt reader cannot see the previous run ID or the child's test evidence.
async function open({dir, confirmation}, crashAt) {
  const {actorId, tenantId, boardId, sourceId, revision} = confirmation;
  const server = await createJazz({
    app, permissions, store:sqlite({path:join(dir, "jazz")}), authenticate:()=>null,
  }).ready();
  const db = server.db;
  if (crashAt) {
    await db.insert(app.boards, {title:"Private restart fixture", ownerId:actorId}, {id:boardId})
      .wait({tier:"global"});
  }
  const store = createPrototypeAnalyzerStore(db, boardId, "editor");
  const ledger = openAnalyzerAdmissionSqlite(join(dir, "claims.sqlite"));
  const events = {dispatches:0, publishes:0, published:null};
  // Fixture-only mapping, not a production resolver: the prepared manifest
  // represents the exact scoped synthetic request, not just its source commit.
  const expected = {
    mode:"run", analyzerVersion:"0.1", analyzerSha256:hash("synthetic-v1"), sourceCommit:revision,
  };
  const coordinator = createDurableAnalyzerCoordinator({
    ledger,
    async snapshot() {
      const board = await db.one(app.boards.where({id:boardId}));
      return {
        scope:{actorId, tenantId, boardId, privateBoard:board?.visibility === "private",
          role:board?.ownerId === actorId ? "owner" : null},
        source:{tenantId, boardId, sourceId, revision, visibleToAllBoardReaders:true},
      };
    },
    dispatch() { events.dispatches++; return result; },
    receipts:{
      async commit(admitted, fingerprint, output) {
        events.publishes++;
        assert.deepEqual(admitted, confirmation);
        assert.equal(fingerprint, requestFingerprint(confirmation));
        events.published = await store.publish({
          actorId, requestId:admitted.requestId, executionId:randomUUID(), ...expected,
          prepared:{fixtureId:sourceId, version:1, manifestSha256:fingerprint},
          files:reports(output),
        });
      },
      async read(admitted, fingerprint) {
        if (admitted.boardId !== boardId || requestFingerprint(admitted) !== fingerprint) return null;
        const receipt = await store.findCompleted(admitted.actorId, admitted.requestId, {
          ...expected, preparedManifestSha256:fingerprint,
        });
        return receipt && {key:scopeKey(admitted), fingerprint, receipt};
      },
    },
    checkpoint(phase) {
      if (crashAt && phase === crashAt) {
        // Exit without closing either handle. The parent uses this only as an oracle.
        writeSync(1, "STOP " + JSON.stringify({phase, ...events}) + "\n");
        process.exit(73);
      }
    },
  });
  async function inventory() {
    const tables = [app.portableAnalyzerRuns, app.portableAnalyzerArtifacts, app.portableAnalyzerChunks];
    return Promise.all(tables.map(async table => (await db.all(table.where({boardId}))).length));
  }
  return {coordinator, ledger, events, store, inventory, async close() {
    ledger.close();
    await server.close();
  }};
}

if (process.argv[2] === "crash-at") {
  let input = "";
  for await (const chunk of process.stdin) input += chunk;
  const context = JSON.parse(input);
  const instance = await open(context, process.argv[3]);
  try {
    await instance.coordinator.launch(context.confirmation);
    assert.fail("launch returned before the crash checkpoint");
  } finally { await instance.close(); }
} else {
  for (const [phase, attempts, status] of [
    ["before-claim", 0, "missing"],
    ["after-claim", 0, "uncertain"],
    ["after-dispatch", 1, "uncertain"],
    ["after-commit", 1, "completed"],
  ]) {
    test("process exit " + phase + ": reopen " + status + ", total dispatches " + attempts,
      {timeout:60000}, async t => {
        const dir = await mkdtemp(join(tmpdir(), "analyzer-crash-"));
        let instance;
        t.after(async () => {
          try { await instance?.close(); }
          finally { await rm(dir, {recursive:true, force:true}); }
        });
        const confirmation = {
          actorId:randomUUID(), tenantId:"fixture-tenant", boardId:randomUUID(),
          sourceId:"fixture-source", revision:"b".repeat(40), requestId:randomUUID(), mode:"fixed",
        };
        const child = spawnSync(process.execPath, [
          "--import", "tsx", fileURLToPath(import.meta.url), "crash-at", phase,
        ], {input:JSON.stringify({dir, confirmation}), encoding:"utf8", timeout:30000});
        assert.equal(child.status, 73, child.error?.message ?? child.stderr + child.stdout);
        const line = child.stdout.split("\n").find(s => s.startsWith("STOP "));
        assert.ok(line, child.stdout);
        const stopped = JSON.parse(line.slice(5));
        assert.equal(stopped.phase, phase);
        assert.equal(stopped.dispatches, attempts);
        const committed = status === "completed";
        assert.equal(stopped.publishes, committed ? 1 : 0);

        instance = await open({dir, confirmation});
        const {coordinator, ledger, events, store, inventory} = instance;
        const key = scopeKey(confirmation);
        const claimed = {
          key, fingerprint:requestFingerprint(confirmation), state:"claimed", receipt:null,
        };
        const original = status === "missing" ? undefined : claimed;
        assert.deepEqual(ledger.get(key), original);
        const counts = committed ? [1,3,3] : [0,0,0];
        assert.deepEqual(await inventory(), counts);
        const recovered = await coordinator.recover(confirmation);
        if (!committed) {
          assert.deepEqual(recovered, {status});
          assert.deepEqual(ledger.get(key), original);
        } else {
          assert.equal(recovered.status, "completed");
          const {runId, executionId, artifactIds} = stopped.published;
          const {receipt} = recovered;
          assert.equal(receipt.runId, runId);
          assert.equal(receipt.executionId, executionId);
          assert.equal(receipt.requestId, confirmation.requestId);
          assert.deepEqual(receipt.artifacts.map(a => a.id), artifactIds);
          for (const file of reports(result)) {
            const stored = await store.read(confirmation.actorId, runId, file.name);
            assert.deepEqual(Buffer.from(stored.bytes), file.bytes);
          }
          assert.deepEqual(ledger.get(key), {...claimed, state:"completed", receipt});
        }
        assert.deepEqual(await coordinator.recover(confirmation), recovered);
        if (original) assert.deepEqual(await coordinator.launch(confirmation), recovered);
        assert.equal(stopped.dispatches + events.dispatches, attempts);
        assert.equal(events.publishes, 0);
        assert.deepEqual(await inventory(), counts);
      });
  }
}
