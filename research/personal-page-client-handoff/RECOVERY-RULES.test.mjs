import test from "node:test";
import assert from "node:assert/strict";
import { startRulesEdit, retryRulesEdit } from "./RECOVERY-RULES.mjs";

const A = "03ea479d-e639-4722-9559-642dfee378a3";
const B = "e0fa679d-11e7-401b-b8c7-100389a91c6c";

test("changes only synthetic personal mode, preserving all other rules and the source", () => {
  const snapshot = { version: 3, rules: JSON.parse('{"mode":"queue","density":"compact","future":{"mode":"queue","arr":[null,{"coords":[1,2],"x":false}]},"__proto__":{"opaque":"keep"}}') };
  const expected = JSON.parse(JSON.stringify(snapshot.rules));
  expected.mode = "reverse";
  const command = startRulesEdit(snapshot, "reverse", A);
  assert.deepEqual(command, { requestId: A, expectedVersion: 3, rules: expected });
  assert.equal(snapshot.rules.mode, "queue");
  assert.notStrictEqual(command.rules.future, snapshot.rules.future);
  assert.deepEqual(command.rules["__proto__"], { opaque: "keep" });
  assert.equal(Object.getPrototypeOf(command.rules), Object.prototype);
  snapshot.rules.future.arr[1].coords[0] = 9;
  assert.equal(command.rules.future.arr[1].coords[0], 1);
  assert.throws(() => { command.rules.future.arr[1].coords[0] = 7; }, TypeError);
});

test("unknown outcome preserves the exact held attempt even if a newer full snapshot has arrived", () => {
  const first = { version: 3, rules: { mode: "queue", future: { label: "old" } } };
  const command = startRulesEdit(first, "reverse", A);
  const bodyBefore = JSON.stringify(command);
  const latest = { version: 4, rules: { mode: "queue", future: { label: "new" }, add: 11 } };
  assert.strictEqual(retryRulesEdit(command, latest), command);
  assert.equal(JSON.stringify(retryRulesEdit(command)), bodyBefore);
  assert.equal(command.expectedVersion, 3);
  assert.equal(command.rules.future.label, "old");
});

test("a new explicit edit uses the whole latest authorized rules and held latest version", () => {
  const prev = startRulesEdit({ version: 3, rules: { mode: "queue", future: "old" } }, "reverse", A);
  const latest = { version: 9, rules: { mode: "queue", future: { v: 4 }, flag: true } };
  const next = startRulesEdit(latest, "reverse", B);
  assert.deepEqual(next, { requestId: B, expectedVersion: 9, rules: { mode: "reverse", future: { v: 4 }, flag: true } });
  assert.equal(prev.rules.future, "old");
  assert.notEqual(next.requestId, prev.requestId);
});

test("rejects unknown projections or invalid snapshots/action IDs rather than guessing", () => {
  const valid = { version: 0, rules: { mode: "queue" } };
  for (const snapshot of [null, [], { version: -1, rules: valid.rules },
    { version: Number.MAX_SAFE_INTEGER, rules: valid.rules }, { version: 1.5, rules: valid.rules },
    { version: 0, rules: [] }, { version: 0, rules: {} },
    { version: 0, rules: { mode: "future" } }]) {
    assert.throws(() => startRulesEdit(snapshot, "reverse", A), TypeError);
  }
  assert.throws(() => startRulesEdit(valid, "future", A), TypeError);
  assert.throws(() => startRulesEdit(valid, "reverse", A + "\n"), TypeError);
  assert.throws(() => retryRulesEdit({ ...startRulesEdit(valid, "reverse", A) }), TypeError);
});

test("rejects non-JSON members without invoking getters or normalizing their values", () => {
  let invoked = false;
  const getter = { get secret() { invoked = true; return 4; } };
  const cycle = {}; cycle.self = cycle;
  for (const future of [getter, undefined, NaN, Infinity, new Date(0), [, 1], new Set([1]), cycle]) {
    assert.throws(() => startRulesEdit({ version: 0, rules: { mode: "queue", future } }, "reverse", A), TypeError);
  }
  assert.equal(invoked, false);
});
