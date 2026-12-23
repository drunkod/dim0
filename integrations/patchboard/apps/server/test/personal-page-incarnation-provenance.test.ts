import { observePageProvenanceCandidate, type PageProvenanceExpectation, type PageProvenanceRecord } from "../src/community-view/personal-page-incarnation-provenance.ts";

function check(ok: unknown, label: string): asserts ok {
  if (!ok) throw new Error(label);
}
const root = { kind: "known", layerId: null } as const;
const folder = { kind: "known", layerId: "12345678901234567890123456789012" } as const;
const unknown = { kind: "unknown" } as const;
const expected = {
  authorityStoreId: "synthetic-store", boardId: "synthetic-board", pageId: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  configEntityId: "synthetic-config", incarnationId: "synthetic-incarnation", lifetimeId: "synthetic-lifetime",
  locator: root, version: 7, provenanceVersion: 11, provenanceStatus: "verified",
} satisfies PageProvenanceExpectation;
const row: PageProvenanceRecord = { ...expected, status: "active" };
const observe = observePageProvenanceCandidate;

const tagged = { ...row, unrelatedHint: "not evidence", locator: { ...row.locator, extraLocatorHint: "not evidence" } };
const candidate = observe(expected, [tagged]);
check(candidate.kind === "observed_candidate", "matching supplied singleton is only a candidate");
check(candidate.record !== tagged && candidate.record.locator !== tagged.locator, "copy output and nested locator");
check(Object.isFrozen(candidate) && Object.isFrozen(candidate.record) && Object.isFrozen(candidate.record.locator), "candidate is immutable");
check(!Object.hasOwn(candidate.record, "unrelatedHint") && !Object.hasOwn(candidate.record.locator, "extraLocatorHint"), "only documented fields project");
check(candidate.record.pageId === expected.pageId && candidate.record.configEntityId === expected.configEntityId &&
  candidate.record.version === 7 && candidate.record.provenanceVersion === 11 && candidate.record.locator.layerId === null,
  "original Page ID and current/evidence versions preserved; null means known root");

const located = observe({ ...expected, locator: folder }, [{ ...row, locator: folder }]);
check(located.kind === "observed_candidate" && located.record.locator.layerId === folder.layerId, "known folder locator stays a string");
check(observe({ ...expected, locator: unknown }, [row]).kind === "unconfirmed", "unknown locator is not root");
check(observe({ ...expected, locator: unknown }, []).kind === "unconfirmed", "unknown locator cannot assert empty selection");
const missing = observe(expected, []);
const ambiguous = observe(expected, [row, { ...row, incarnationId: "other" }]);
check(missing.kind === "missing" && missing.locator.kind === "unknown", "no supplied candidate remains missing");
check(ambiguous.kind === "ambiguous" && ambiguous.locator.kind === "unknown", "competing rows remain ambiguous");

const malformedExpected = { ...expected, authorityStoreId: "" } as PageProvenanceExpectation;
check(observe(malformedExpected, []).kind === "unconfirmed", "malformed expectation with no supplied candidates is unconfirmed");
check(observe(malformedExpected, [row, { ...row, incarnationId: "other" }]).kind === "unconfirmed",
  "malformed expectation with competing supplied candidates is unconfirmed");

const wrong: readonly Partial<PageProvenanceRecord>[] = [
  { authorityStoreId: "other" }, { boardId: "other" }, { pageId: "other" }, { configEntityId: "other" },
  { incarnationId: "other" }, { lifetimeId: "other" }, { locator: folder },
  { version: 6 }, { provenanceVersion: 10 }, { status: "retired" }, { provenanceStatus: "unconfirmed" },
];
for (const delta of wrong) check(observe(expected, [{ ...row, ...delta }]).kind === "unconfirmed", "mismatch is not proof");

// Type-only regression: historical hints cannot be used as provenance records.
if (false) {
  const hints = { revisionHead: { currentVersion: 7 }, historicalReceipt: { bornLifetimeId: "synthetic-lifetime" } };
  // @ts-expect-error Revision heads and receipts are not provenance rows.
  observe(expected, [hints]);
  // @ts-expect-error An unknown locator cannot be stored as a known-locator provenance record.
  observe(expected, [{ ...row, locator: unknown }]);
}
