import assert from "node:assert/strict";
import test from "node:test";

import { decideAdmission, requestFingerprint, scopeKey } from "../src/analyzer-durable-admission.ts";

const request = {
  tenantId: "team", actorId: "editor", boardId: "private", requestId: "once",
  sourceId: "asset", revision: "v1", mode: "fixed",
};
const key = scopeKey(request);
const fingerprint = requestFingerprint(request);
const row = { key, fingerprint, state: "claimed", receipt: null };
const proof = { key, fingerprint, receipt: { runId: "run", artifactIds: ["a", "b"] } };
const completed = { ...row, state: "completed", receipt: structuredClone(proof.receipt) };

test("scope and fingerprint are stable, opaque and bind all four identities", () => {
  const shuffled = Object.fromEntries(Object.entries(request).reverse());
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.match(fingerprint, /^[0-9a-f]{64}$/);
  assert.notEqual(key, fingerprint);
  assert.equal(scopeKey(shuffled), key);
  assert.equal(requestFingerprint({ ...shuffled, method: "analyzer.launch" }), fingerprint);
  for (const field of ["tenantId", "actorId", "boardId", "requestId"]) {
    const changed = { ...request, [field]: "other" };
    assert.notEqual(scopeKey(changed), key);
    assert.notEqual(requestFingerprint(changed), fingerprint);
  }
  assert.notEqual(
    scopeKey({ ...request, tenantId: "a:b", actorId: "c" }),
    scopeKey({ ...request, tenantId: "a", actorId: "b:c" }),
  );
});

test("method, source, revision and mode conflict in the same slot instead of starting new jobs", () => {
  for (const field of ["method", "sourceId", "revision", "mode"]) {
    const changed = { ...request, [field]: "other" };
    const digest = requestFingerprint(changed);
    assert.equal(scopeKey(changed), key);
    assert.notEqual(digest, fingerprint);
    assert.equal(decideAdmission({ won: false, row }, key, digest, true), "denied");
  }
  for (const value of ["", " ", null, 42]) {
    assert.throws(() => scopeKey({ ...request, actorId: value }), TypeError);
    assert.throws(() => requestFingerprint({ ...request, method: value }), TypeError);
  }
});

test("only the newly committed winner can dispatch; merely reopening a claim is uncertain", () => {
  assert.equal(decideAdmission({ won: true, row }, key, fingerprint, true), "dispatch");
  assert.equal(decideAdmission({ won: false, row }, key, fingerprint, true), "uncertain");
  assert.equal(decideAdmission({ won: true, row: completed }, key, fingerprint, true), "denied");
  assert.equal(decideAdmission({ won: true, row }, key, fingerprint, false), "denied");
  assert.equal(decideAdmission({ won: true, row }, "other", fingerprint, true), "denied");
  assert.equal(decideAdmission({ won: true, row }, key, fingerprint, true, proof), "denied");
});

test("a completed cache is no authority; claim recovery needs the same fresh, scoped receipt", () => {
  for (const record of [row, completed]) {
    const read = { won: false, row: record };
    assert.equal(decideAdmission(read, key, fingerprint, true), "uncertain");
    assert.equal(decideAdmission(read, key, fingerprint, false, proof), "denied");
    assert.equal(decideAdmission(read, key, fingerprint, true, proof), "completed");
    for (const invalid of [{ key: "foreign" }, { fingerprint: "stale" }, { receipt: {} }, { receipt: null }]) {
      assert.equal(decideAdmission(read, key, fingerprint, true, { ...proof, ...invalid }), "denied");
    }
  }
  const changed = { ...proof, receipt: { ...proof.receipt, artifactIds: ["a", "wrong"] } };
  assert.equal(decideAdmission({ won: false, row: completed }, key, fingerprint, true, changed), "denied");
});

test("invalid row combinations never authorize dispatch or disclose a receipt", () => {
  for (const invalid of [{ ...row, state: "unknown" }, { ...row, receipt: proof.receipt }, { ...completed, receipt: null }]) {
    assert.equal(decideAdmission({ won: false, row: invalid }, key, fingerprint, true, proof), "denied");
    assert.equal(decideAdmission({ won: true, row: invalid }, key, fingerprint, true), "denied");
  }
});
