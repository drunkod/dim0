import assert from "node:assert/strict";
import test from "node:test";
import { beginRestrictedAnalyzerDispatch } from "../src/portable-dispatch-window.ts";

test("restricted analyzer samples cancellation and consent only after preparation", async t => {
  let now = 100;
  t.mock.method(Date, "now", () => now);
  const started = [];
  const prepare = async (label, signal, expires, ready) => {
    await ready;
    return beginRestrictedAnalyzerDispatch(signal, expires, async () => {
      started.push(label);
      return "synthetic result";
    });
  };
  const stopped = new AbortController();
  const current = new AbortController();
  const barrier = Promise.withResolvers();
  const cancelled = prepare("cancelled", stopped.signal, 200, barrier.promise);
  const expired = prepare("expired", current.signal, 120, barrier.promise);
  const allowed = prepare("current", current.signal, 200, barrier.promise);
  assert.deepEqual(started, []);
  stopped.abort();
  now = 120;
  barrier.resolve();
  assert.deepEqual(await cancelled, { error: "REQUEST_CANCELLED", status: 409 });
  assert.deepEqual(await expired, { error: "ONE_TIME_CONSENT_REQUIRED", status: 403 });
  assert.equal(await (await allowed).result, "synthetic result");
  assert.deepEqual(started, ["current"]);
});
