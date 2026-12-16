import assert from "node:assert/strict";
import test from "node:test";

import { requestFingerprint, scopeKey } from "../src/analyzer-durable-admission.ts";
import { openAnalyzerAdmissionSqlite } from "./fixtures/analyzer-admission-sqlite.ts";
import { createDurableAnalyzerCoordinator } from "./fixtures/analyzer-durable-coordinator.ts";

const request = Object.freeze({
  actorId: "editor", boardId: "board", tenantId: "tenant", requestId: "shared",
  sourceId: "fixture", revision: "v1", mode: "fixed",
});
const key = scopeKey(request);
const fingerprint = requestFingerprint(request);
const receipt = {
  requestId: request.requestId, runId: "run", executionId: "execution", artifacts: [{ id: "original" }],
};

// In-memory SQLite and a controlled proof adapter isolate coordinator races.
// The separate restart suite exercises a persisted Jazz publication.
function harness(t) {
  const ledger = openAnalyzerAdmissionSqlite(":memory:");
  t.after(() => ledger.close());
  const scope = { ...request, role: "editor", privateBoard: true };
  const source = { ...request, visibleToAllBoardReaders: true };
  const calls = [];
  let committed = false;
  const deps = {
    ledger,
    snapshot: () => ({ scope, source }),
    dispatch(admitted) { calls.push(["dispatch", admitted]); return "fixed"; },
    receipts: {
      commit() { calls.push(["commit"]); committed = true; },
      read() { return committed ? { key, fingerprint, receipt } : null; },
    },
  };
  return { deps, calls, scope };
}

test("re-entry observes the reservation; mutable inputs and returned receipts stay isolated", async t => {
  const { deps, calls } = harness(t);
  let nested;
  const coordinator = createDurableAnalyzerCoordinator({
    ...deps,
    async dispatch(admitted) {
      nested = await coordinator.launch(request);
      return deps.dispatch(admitted);
    },
  });
  const input = { ...request };
  const pending = coordinator.launch(input);
  input.requestId = "different";
  const first = await pending;
  assert.deepEqual(nested, { status: "uncertain" });
  assert.deepEqual(first, { status: "completed", receipt });
  first.receipt.artifacts[0].id = "caller-edited";
  assert.equal(receipt.artifacts[0].id, "original");
  assert.deepEqual(await coordinator.launch(request), { status: "completed", receipt });
  assert.deepEqual(calls, [["dispatch", request], ["commit"]]);
  assert.ok(Object.isFrozen(calls[0][1]));
  assert.equal(deps.ledger.get(scopeKey(input)), undefined);
});

test("unknown methods and unavailable authority cannot reserve, execute or recover", async t => {
  const { deps, calls } = harness(t);
  const coordinator = createDurableAnalyzerCoordinator(deps);
  const foreign = { ...request, method: "analyzer.publish" };
  assert.deepEqual(await coordinator.launch(foreign), { status: "denied" });
  const offline = createDurableAnalyzerCoordinator({
    ...deps, async snapshot() { throw Error("missing authority"); },
  });
  assert.deepEqual(await offline.launch(request), { status: "denied" });
  assert.equal(deps.ledger.get(key), undefined);
  assert.deepEqual(calls, []);
  assert.equal((await coordinator.launch(request)).status, "completed");
  assert.deepEqual(await coordinator.recover(foreign), { status: "denied" });
  assert.deepEqual(await offline.recover(request), { status: "denied" });
});

test("loss of authority after reservation, execution or completion prevents the next effect", async t => {
  for (const [phase, expected] of [["after-claim", []], ["after-dispatch", ["dispatch"]],
    ["after-complete", ["dispatch", "commit"]]]) {
    const { deps, calls, scope } = harness(t);
    const coordinator = createDurableAnalyzerCoordinator({
      ...deps, checkpoint(at) { if (at === phase) scope.role = "viewer"; },
    });
    assert.deepEqual(await coordinator.launch(request), { status: "denied" }, phase);
    scope.role = "owner";
    const retry = await coordinator.launch(request);
    assert.equal(retry.status, phase === "after-complete" ? "completed" : "uncertain", phase);
    assert.deepEqual(calls.map(([name]) => name), expected, phase);
  }
});

test("a competing completion during lookup must match the independent publication proof", async t => {
  for (const same of [true, false]) {
    const { deps, calls } = harness(t);
    deps.ledger.claim(key, fingerprint);
    let won;
    const coordinator = createDurableAnalyzerCoordinator({
      ...deps,
      receipts: {
        ...deps.receipts,
        async read() {
          const winner = same ? receipt : { ...receipt, executionId: "another" };
          won = deps.ledger.complete(key, fingerprint, winner);
          return { key, fingerprint, receipt };
        },
      },
    });
    const recovered = await coordinator.recover(request);
    assert.ok(won);
    assert.deepEqual(recovered, same ? { status: "completed", receipt } : { status: "denied" });
    assert.deepEqual(calls, []);
  }
});
