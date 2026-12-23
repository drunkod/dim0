import assert from "node:assert/strict";
import test from "node:test";
import type { PageConfigIncarnationEvidence } from "@patchboard/jazz-schema";
import { observePageIncarnationEvidenceRows } from "../src/community-view/personal-page-incarnation-evidence-reader.ts";
import type { PageProvenanceExpectation } from "../src/community-view/personal-page-incarnation-provenance.ts";

const pageId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const configEntityId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const folderId = "12345678901234567890123456789012";
const otherId = "66666666-6666-4666-8666-666666666666";
const unknown = { kind: "unknown" };
const unconfirmed = { kind: "unconfirmed", locator: unknown };
const expected = {
  authorityStoreId: "synthetic-store",
  boardId: "11111111-1111-4111-8111-111111111111",
  pageId,
  configEntityId,
  incarnationId: "22222222-2222-4222-8222-222222222222",
  lifetimeId: "33333333-3333-4333-8333-333333333333",
  locator: { kind: "known", layerId: null },
  version: 7,
  provenanceVersion: 11,
  provenanceStatus: "verified",
} satisfies PageProvenanceExpectation;

const { locator: _locator, ...fields } = expected;
const row: PageConfigIncarnationEvidence = {
  ...fields,
  id: "44444444-4444-4444-8444-444444444444",
  locatorKind: "root",
  layerId: null,
  status: "active",
};
const observe = observePageIncarnationEvidenceRows;

test("explicit generated root+null distinguishes original Page ID from storage ID", () => {
  assert.deepEqual(observe(expected, [row]), {
    kind: "observed_candidate",
    record: { ...expected, status: "active" },
  });
});

test("generated layer row preserves the exact original decimal-looking Canvas ID", () => {
  const layer = { ...expected, locator: { kind: "known", layerId: folderId } } satisfies PageProvenanceExpectation;
  assert.deepEqual(observe(layer, [{ ...row, locatorKind: "layer", layerId: folderId }]), {
    kind: "observed_candidate",
    record: { ...layer, status: "active" },
  });
});

test("inconsistent generated locator columns remain unconfirmed rather than becoming root", () => {
  const variants: readonly Partial<PageConfigIncarnationEvidence>[] = [
    { locatorKind: "root", layerId: folderId },
    { locatorKind: "layer", layerId: null },
    { locatorKind: "layer", layerId: "" },
  ];
  for (const invalid of variants) assert.deepEqual(observe(expected, [{ ...row, ...invalid }]), unconfirmed);
});

test("generated keys and claimed scope must match the exact expectation", () => {
  assert.deepEqual(observe(expected, [{ ...row, id: "not-a-uuid" }]), unconfirmed);
  assert.deepEqual(observe(expected, [{ ...row, configEntityId: otherId }]), unconfirmed);
  assert.deepEqual(observe(expected, [{ ...row, boardId: otherId }]), unconfirmed);
  const malformed = { ...expected, configEntityId: otherId };
  assert.deepEqual(observe(malformed, []), unconfirmed);
  assert.deepEqual(observe(malformed, [row, { ...row, id: otherId }]), unconfirmed);
});

test("no supplied row and competing generated lifecycle rows are distinct", () => {
  assert.deepEqual(observe(expected, []), { kind: "missing", locator: unknown });
  assert.deepEqual(observe(expected, [row, { ...row, id: otherId, status: "retired" }]), {
    kind: "ambiguous", locator: unknown,
  });
});

test("an isolated retired row or an unverified stored claim is not a candidate", () => {
  assert.deepEqual(observe(expected, [{ ...row, status: "retired" }]), unconfirmed);
  assert.deepEqual(observe(expected, [{ ...row, provenanceStatus: "unconfirmed" }]), unconfirmed);
});
