import assert from "node:assert/strict";
import test from "node:test";
import { classifyHistoricalPageLifetime, type HistoricalLifetimeEvidence } from "./historical-page-lifetime-classifier.ts";

const uuid = (n: number) => "abcdef00-0000-4000-8000-" + n.toString(16).padStart(12, "0");
const scope = Object.freeze({ boardId: uuid(1), configEntityId: uuid(2) });
const authorityStoreId = "synthetic-store";
const bound = { ...scope, authorityStoreId };
const active = Object.freeze({ ...scope, id: uuid(3), lifetimeId: uuid(4), active: true });
const retired = Object.freeze({ ...scope, id: uuid(5), lifetimeId: uuid(6), active: false });
const boardDelete = { ...bound, kind: "terminal_board_delete", receiptBoardId: scope.boardId, boardAbsent: true } as const;
const configDelete = { ...bound, kind: "terminal_config_delete", tombstoneEntityId: scope.configEntityId, terminalVersion: 3 } as const;
const plan = (evidence: HistoricalLifetimeEvidence, rows: readonly (typeof active | typeof retired)[] = [active, retired]) =>
  classifyHistoricalPageLifetime({ scope, authorityStoreId, evidence, rows });
const eligible = { kind: "eligible_retire", rowId: active.id, lifetimeId: active.lifetimeId };

test("a confirmed live canonical config preserves only its continuous active lifetime", () => {
  assert.deepEqual(plan({ ...bound, kind: "live_canonical", continuousLifetimeId: active.lifetimeId }), { kind: "preserve" });
  assert.deepEqual(plan({ ...bound, kind: "live_canonical", continuousLifetimeId: retired.lifetimeId }),
    { kind: "hold", reason: "continuity" });
});

test("valid live config without a proven current row needs separate birth review", () => {
  assert.deepEqual(plan({ ...bound, kind: "live_canonical", continuousLifetimeId: null }, [retired]), { kind: "needs_birth" });
  assert.deepEqual(plan({ ...bound, kind: "live_canonical", continuousLifetimeId: active.lifetimeId }, [retired]),
    { kind: "hold", reason: "continuity" });
});

test("matching immutable Board receipt or terminal retained config can mark one exact row eligible", () => {
  assert.deepEqual(plan(boardDelete), eligible);
  assert.deepEqual(plan(configDelete), eligible);
});

test("unconfirmed missing history, mismatched terminal evidence, and foreign store hold", () => {
  assert.deepEqual(plan({ kind: "unconfirmed" }), { kind: "hold", reason: "unconfirmed" });
  assert.deepEqual(plan({ ...boardDelete, receiptBoardId: uuid(9) }), { kind: "hold", reason: "unconfirmed" });
  assert.deepEqual(plan({ ...configDelete, tombstoneEntityId: uuid(9) }), { kind: "hold", reason: "unconfirmed" });
  assert.deepEqual(plan({ ...configDelete, authorityStoreId: "other-store" }), { kind: "hold", reason: "scope" });
});

test("duplicates, scoped sibling rows, and reused historical lifetime IDs hold", () => {
  assert.deepEqual(plan(boardDelete, [active, { ...active, id: uuid(9), lifetimeId: uuid(10) }]),
    { kind: "hold", reason: "lineage" });
  assert.deepEqual(plan(boardDelete, [active, { ...retired, configEntityId: uuid(9) }]),
    { kind: "hold", reason: "scope" });
  assert.deepEqual(plan(boardDelete, [active, { ...retired, lifetimeId: active.lifetimeId.toUpperCase() }]),
    { kind: "hold", reason: "lineage" });
});

test("repeat planning is deterministic and does not change frozen historical records", () => {
  const rows = Object.freeze([active, retired]);
  assert.deepEqual(plan(boardDelete, rows), plan(boardDelete, rows));
  assert.deepEqual(plan(boardDelete, [retired]), { kind: "preserve" });
  assert.equal(active.active, true);
  assert.equal(retired.active, false);
});
