import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { Worker } from "node:worker_threads";

import { openAnalyzerAdmissionSqlite } from "./fixtures/analyzer-admission-sqlite.ts";

/** Each test owns a new file, never an application or Jazz database. */
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "analyzer-admission-"));
  const file = join(dir, "test.sqlite");
  const handles = new Set();
  t.after(() => {
    for (const handle of handles) handle.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return {
    file,
    open() {
      const ledger = openAnalyzerAdmissionSqlite(file);
      handles.add(ledger);
      return ledger;
    },
    close(ledger) {
      ledger.close();
      handles.delete(ledger);
    },
  };
}

test("a reopened unresolved claim never wins again, even for an altered fingerprint", (t) => {
  const f = fixture(t);
  const a = f.open();
  const b = f.open();
  const row = { key: "slot", fingerprint: "original", state: "claimed", receipt: null };
  assert.equal(a.get("slot"), undefined);
  assert.deepEqual(a.claim("slot", "original"), { won: true, row });
  assert.deepEqual(b.get("slot"), row);
  assert.deepEqual(b.claim("slot", "changed"), { won: false, row });
  f.close(a);
  f.close(b);

  const reopened = f.open();
  assert.deepEqual(reopened.claim("slot", "original"), { won: false, row });
  assert.deepEqual(reopened.claim("slot", "changed"), { won: false, row });
  assert.equal(reopened.claim("other-slot", "original").won, true);
});

test("completion CAS only accepts the first matching receipt and survives reopen", (t) => {
  const f = fixture(t);
  const a = f.open();
  const b = f.open();
  const receipt = { runId: "committed", artifact: { id: "shared" } };
  assert.equal(a.complete("slot", "first", receipt), false);
  assert.equal(a.claim("slot", "first").won, true);
  assert.equal(b.complete("slot", "different", receipt), false);
  assert.equal(a.get("slot").state, "claimed");
  assert.equal(b.complete("slot", "first", receipt), true);
  assert.equal(a.complete("slot", "first", { runId: "stale" }), false);
  assert.equal(a.complete("slot", "different", { runId: "incorrect" }), false);
  const row = { key: "slot", fingerprint: "first", state: "completed", receipt: structuredClone(receipt) };
  receipt.artifact.id = "mutated-input";
  a.get("slot").receipt.artifact.id = "mutated-output";
  assert.deepEqual(b.get("slot"), row);
  f.close(a);
  f.close(b);
  const reopened = f.open();
  assert.deepEqual(reopened.claim("slot", "first"), { won: false, row });
  assert.deepEqual(reopened.claim("slot", "different"), { won: false, row });
});

test("an empty or lossy receipt cannot consume the completion CAS", (t) => {
  const ledger = fixture(t).open();
  const claimed = ledger.claim("slot", "first");
  for (const bad of [null, [], {}, { runId: undefined }, { count: NaN }]) {
    assert.equal(ledger.complete("slot", "first", bad), false);
    assert.deepEqual(ledger.get("slot"), claimed.row);
  }
  assert.equal(ledger.complete("slot", "first", { runId: "committed" }), true);
});

test("failure after insert or update rolls back mutations and releases the writer lock", (t) => {
  const f = fixture(t);
  const a = f.open();
  const b = f.open();
  const control = new DatabaseSync(f.file);
  try {
    // FAIL preserves earlier statement effects unless the fixture rolls back explicitly.
    control.exec("CREATE TRIGGER fail_insert AFTER INSERT ON analyzer_admission BEGIN SELECT RAISE(FAIL, 'fail insert'); END");
    assert.throws(() => a.claim("slot", "first"), /fail insert/);
    assert.equal(a.get("slot"), undefined);
    assert.equal(b.get("slot"), undefined);
    control.exec("DROP TRIGGER fail_insert");
    const claimed = b.claim("slot", "first");
    assert.equal(claimed.won, true);
    control.exec("CREATE TRIGGER fail_update AFTER UPDATE ON analyzer_admission BEGIN SELECT RAISE(FAIL, 'fail update'); END");
    assert.throws(() => a.complete("slot", "first", { runId: "discard" }), /fail update/);
    assert.deepEqual(a.get("slot"), claimed.row);
    assert.deepEqual(b.claim("slot", "first"), { won: false, row: claimed.row });
    control.exec("DROP TRIGGER fail_update");
    assert.equal(b.complete("slot", "first", { runId: "committed" }), true);
  } finally {
    control.close();
  }
});

test("independent concurrent connections agree on exactly one winner for every slot", { timeout: 15000 }, async (t) => {
  const f = fixture(t);
  const main = f.open();
  const keys = Array.from({ length: 12 }, (_, i) => "slot-" + i);
  const url = new URL("./fixtures/analyzer-admission-sqlite.ts", import.meta.url).href;
  const worker = new Worker(`
    const { parentPort, workerData: { url, file, keys } } = require("node:worker_threads");
    import(url).then(({ openAnalyzerAdmissionSqlite }) => {
      const ledger = openAnalyzerAdmissionSqlite(file);
      parentPort.once("message", () => {
        try {
          parentPort.postMessage(keys.map((key) => ledger.claim(key, "worker")));
        } finally {
          ledger.close();
        }
      });
      parentPort.postMessage("ready");
    });
  `, { eval: true, workerData: { url, file: f.file, keys } });
  try {
    assert.deepEqual(await once(worker, "message"), ["ready"]);
    const replies = once(worker, "message");
    worker.postMessage("start");
    const local = keys.map((key) => main.claim(key, "main"));
    const [remote] = await replies;
    for (const [i, key] of keys.entries()) {
      assert.notEqual(local[i].won, remote[i].won);
      assert.deepEqual(local[i].row, remote[i].row);
      assert.equal(main.get(key).fingerprint, local[i].won ? "main" : "worker");
    }
  } finally {
    await worker.terminate();
  }
});
