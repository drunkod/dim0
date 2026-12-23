import test from "node:test";
import assert from "node:assert/strict";
import { createBoardServerDisposal, rejectAfterFailedBoardServerStartup } from "../src/board-server-disposal.ts";

test("concurrent and repeated calls share one promise and close resources once in order", async () => {
  const calls: string[] = [];
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const close = createBoardServerDisposal(
    async () => { calls.push("jazz:start"); await waiting; calls.push("jazz:end"); },
    () => { calls.push("http"); },
  );
  const first = close();
  assert.strictEqual(close(), first);
  await Promise.resolve();
  assert.deepEqual(calls, ["jazz:start"]);
  release();
  await first;
  assert.strictEqual(close(), first);
  assert.deepEqual(calls, ["jazz:start", "jazz:end", "http"]);
});

test("first resource rejection still closes second resource and retains the original error", async () => {
  const failure = new Error("jazz disposal failed");
  const calls: string[] = [];
  const close = createBoardServerDisposal(
    async () => { calls.push("jazz"); throw failure; },
    async () => { calls.push("http"); },
  );
  const result = close();
  assert.strictEqual(close(), result);
  await assert.rejects(result, error => error === failure);
  assert.strictEqual(close(), result);
  await assert.rejects(close(), error => error === failure);
  assert.deepEqual(calls, ["jazz", "http"]);
});

test("if both fail, retain even a non-Error first rejection and run both once", async () => {
  const calls: string[] = [];
  const close = createBoardServerDisposal(
    () => { calls.push("jazz"); throw undefined; },
    () => { calls.push("http"); throw new Error("http disposal failed"); },
  );
  const result = close();
  await assert.rejects(result, error => error === undefined);
  assert.strictEqual(close(), result);
  assert.deepEqual(calls, ["jazz", "http"]);
});

test("second resource rejection is retained if first succeeds", async () => {
  const error = new Error("http disposal failed");
  const calls: string[] = [];
  const close = createBoardServerDisposal(
    () => { calls.push("jazz"); },
    async () => { calls.push("http"); throw error; },
  );
  const result = close();
  await assert.rejects(result, reason => reason === error);
  assert.strictEqual(close(), result);
  await assert.rejects(close(), reason => reason === error);
  assert.deepEqual(calls, ["jazz", "http"]);
});

test("failed startup preserves the original rejection when cleanup succeeds", async () => {
  const startupError = new Error("startup failed");
  let cleanups = 0;
  await assert.rejects(rejectAfterFailedBoardServerStartup(startupError, () => { cleanups++; }),
    reason => reason === startupError);
  assert.equal(cleanups, 1);
});

test("failed startup and cleanup retain both reasons in order and the original cause", async () => {
  const startupError = new Error("startup failed");
  const cleanupError = new Error("cleanup failed");
  let cleanups = 0;
  await assert.rejects(rejectAfterFailedBoardServerStartup(startupError, async () => { cleanups++; throw cleanupError; }),
    reason => {
      assert.ok(reason instanceof AggregateError);
      assert.strictEqual(reason.cause, startupError);
      assert.deepEqual(reason.errors, [startupError, cleanupError]);
      return true;
    });
  assert.equal(cleanups, 1);
});

test("non-Error startup and synchronous cleanup failures are retained without coercion", async () => {
  let cleanups = 0;
  await assert.rejects(rejectAfterFailedBoardServerStartup(undefined, () => { cleanups++; throw null; }),
    reason => {
      assert.ok(reason instanceof AggregateError);
      assert.strictEqual(reason.cause, undefined);
      assert.deepEqual(reason.errors, [undefined, null]);
      return true;
    });
  assert.equal(cleanups, 1);
});
