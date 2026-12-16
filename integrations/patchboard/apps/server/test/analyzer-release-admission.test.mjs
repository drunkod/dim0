import assert from "node:assert/strict";
import test from "node:test";

import { createAnalyzerReleaseStub } from "./fixtures/analyzer-release-stub.ts";

function input(role = "owner", requestId = "request-1") {
  const scope = {
    actorId: "actor-1", tenantId: "tenant-1", boardId: "board-1", privateBoard: true, role,
  };
  const source = {
    tenantId: "tenant-1", boardId: "board-1", sourceId: "source-1", revision: "rev-1",
    visibleToAllBoardReaders: true,
  };
  const confirmation = {
    actorId: scope.actorId, tenantId: scope.tenantId, boardId: scope.boardId,
    sourceId: source.sourceId, revision: source.revision, requestId, mode: "fixed",
  };
  return [scope, source, confirmation];
}

test("owner and editor can confirm a fixed dispatch; viewer cannot dispatch", async () => {
  const calls = [];
  const stub = createAnalyzerReleaseStub((admission) => {
    calls.push(admission);
    assert.ok(Object.isFrozen(admission));
    return "synthetic result";
  });

  for (const role of ["owner", "editor"]) {
    assert.deepEqual(await stub.launch(...input(role, role)), { status: "completed", result: "synthetic result" });
  }
  assert.deepEqual(await stub.launch(...input("viewer", "viewer")), { status: "denied" });
  assert.equal(calls.length, 2);
});

test("missing and different confirmations dispatch nothing", async () => {
  let calls = 0;
  const stub = createAnalyzerReleaseStub(() => { calls += 1; return "unexpected"; });
  const [scope, source, confirmation] = input();

  assert.deepEqual(await stub.launch(scope, source, null), { status: "denied" });
  assert.deepEqual(await stub.launch(scope, source, { ...confirmation, actorId: "another" }), { status: "denied" });
  assert.deepEqual(await stub.launch(scope, source, { ...confirmation, mode: "arbitrary" }), { status: "denied" });
  assert.equal(calls, 0);
});

test("synchronous re-entry sees the reserved request; completed replay dispatches once", async () => {
  let calls = 0;
  let reentered;
  const args = input();
  const stub = createAnalyzerReleaseStub(() => {
    calls += 1;
    reentered = stub.launch(...args);
    return "same result";
  });

  const completed = await stub.launch(...args);
  assert.deepEqual(await reentered, { status: "in-flight" });
  assert.deepEqual(completed, { status: "completed", result: "same result" });
  completed.result = "caller mutation";
  assert.deepEqual(await stub.launch(...args), { status: "completed", result: "same result" });
  assert.equal(calls, 1);
});

test("an existing reservation is denied if the confirmed current revision changes", async () => {
  let calls = 0;
  const stub = createAnalyzerReleaseStub(() => { calls += 1; return "first"; });
  const [scope, source, confirmation] = input();
  assert.equal((await stub.launch(scope, source, confirmation)).status, "completed");
  const changedSource = { ...source, revision: "rev-2" };
  const newlyConfirmed = { ...confirmation, revision: "rev-2" };

  assert.deepEqual(await stub.launch(scope, changedSource, newlyConfirmed), { status: "denied" });
  assert.equal(calls, 1);
});

test("revoked and downgraded callers cannot retrieve a prior fixed result through launch", async () => {
  let calls = 0;
  const stub = createAnalyzerReleaseStub(() => { calls += 1; return "prior"; });
  const [scope, source, confirmation] = input("editor");
  assert.equal((await stub.launch(scope, source, confirmation)).status, "completed");
  for (const role of [null, "viewer"]) {
    assert.deepEqual(await stub.launch({ ...scope, role }, source, confirmation), { status: "denied" });
  }
  assert.equal(calls, 1);
});

test("a synchronous failure and rejected promise produce unknown without automatic re-dispatch", async () => {
  for (const fail of [() => { throw Error("lost outcome"); }, () => Promise.reject(Error("lost outcome"))]) {
    let calls = 0;
    const stub = createAnalyzerReleaseStub(() => { calls += 1; return fail(); });
    const args = input();

    assert.deepEqual(await stub.launch(...args), { status: "unknown" });
    assert.deepEqual(await stub.launch(...args), { status: "unknown" });
    assert.equal(calls, 1);
  }
});
