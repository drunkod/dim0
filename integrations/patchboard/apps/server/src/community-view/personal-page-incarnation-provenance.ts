/**
 * Dormant storage-domain contract for Page incarnation provenance.
 * This module does not acquire evidence, establish authority, or make a lifecycle decision.
 * The current schema has no designated persisted provenance singleton.
 */
export type PageProvenanceScope = Readonly<{
  authorityStoreId: string;
  boardId: string;
  pageId: string; // original Canvas ID, not normalized storage ID
  configEntityId: string;
}>;

export type PageProvenanceLocator =
  | Readonly<{ kind: "known"; layerId: string | null }>
  | Readonly<{ kind: "unknown" }>;

export type PageProvenanceRecord = Readonly<PageProvenanceScope & {
  incarnationId: string;
  lifetimeId: string;
  locator: Extract<PageProvenanceLocator, { kind: "known" }>;
  version: number; // observed Canvas version
  provenanceVersion: number; // independent immutable evidence version
  status: "active" | "retired"; // lifecycle status
  provenanceStatus: "verified" | "unconfirmed"; // stored claim, not independent proof
}>;

export type PageProvenanceExpectation = Readonly<PageProvenanceScope & {
  incarnationId: string;
  lifetimeId: string;
  locator: PageProvenanceLocator;
  version: number;
  provenanceVersion: number;
  provenanceStatus: "verified";
}>;

// Observation only; a candidate is not an authoritative proof, even if structurally valid.
export type PageProvenanceObservation =
  | Readonly<{ kind: "observed_candidate"; record: PageProvenanceRecord }>
  | Readonly<{ kind: "missing" | "ambiguous" | "unconfirmed"; locator: Readonly<{ kind: "unknown" }> }>;

/**
 * Reserved future port of the single already-owned transaction.
 * No implementation, constructor, default or storage adapter is provided.
 * The designated authority must establish completeness, immutability and current provenance
 * in that transaction; the port must not infer them from revision heads or receipts.
 */
export interface PageProvenanceReader<CallerReadTx> {
  observeInTransaction(tx: CallerReadTx, exact: PageProvenanceExpectation): Promise<PageProvenanceObservation>;
}

const unknown = Object.freeze({ kind: "unknown" } as const);
const notObserved = (kind: "missing" | "ambiguous" | "unconfirmed"): PageProvenanceObservation =>
  Object.freeze({ kind, locator: unknown });
const id = (v: string): boolean => typeof v === "string" && v.length > 0;
const positive = (v: number): boolean => Number.isSafeInteger(v) && v >= 1;

/**
 * Pure candidate-shape check for a supplied complete SINGLETON selection.
 * This does not read a ledger, prove selection completeness or promote a record to verified evidence.
 * Any later verified adapter must independently establish the full durable provenance.
 */
export function observePageProvenanceCandidate(
  expected: PageProvenanceExpectation,
  candidates: readonly PageProvenanceRecord[],
): PageProvenanceObservation {
  if (expected.locator.kind !== "known" || expected.provenanceStatus !== "verified" ||
      ![expected.authorityStoreId, expected.boardId, expected.pageId, expected.configEntityId,
        expected.incarnationId, expected.lifetimeId].every(id) ||
      (expected.locator.layerId !== null && !id(expected.locator.layerId)) ||
      !positive(expected.version) || !positive(expected.provenanceVersion))
    return notObserved("unconfirmed");
  if (candidates.length === 0) return notObserved("missing");
  if (candidates.length !== 1) return notObserved("ambiguous");
  const row = candidates[0];
  if (!row || row.status !== "active" || row.provenanceStatus !== "verified" ||
      row.locator.kind !== "known" ||
      row.authorityStoreId !== expected.authorityStoreId || row.boardId !== expected.boardId ||
      row.pageId !== expected.pageId || row.configEntityId !== expected.configEntityId ||
      row.incarnationId !== expected.incarnationId || row.lifetimeId !== expected.lifetimeId ||
      row.locator.layerId !== expected.locator.layerId ||
      row.version !== expected.version || row.provenanceVersion !== expected.provenanceVersion) {
    return notObserved("unconfirmed");
  }
  return Object.freeze({ kind: "observed_candidate",
    record: Object.freeze({ authorityStoreId:row.authorityStoreId, boardId:row.boardId, pageId:row.pageId,
      configEntityId:row.configEntityId, incarnationId:row.incarnationId, lifetimeId:row.lifetimeId,
      locator: Object.freeze({ kind:"known" as const, layerId:row.locator.layerId }),
      version:row.version, provenanceVersion:row.provenanceVersion, status:row.status,
      provenanceStatus:row.provenanceStatus }) });
}
