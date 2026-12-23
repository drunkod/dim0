import type { Db } from "jazz-tools";
import { app, type PageConfigIncarnationEvidence } from "@patchboard/jazz-schema";
import { canvasEntityIdPattern, jazzCanvasStorageId } from "../canvas-entity-service.ts";
import {
  observePageProvenanceCandidate,
  type PageProvenanceExpectation, type PageProvenanceObservation, type PageProvenanceRecord,
} from "./personal-page-incarnation-provenance.ts";

type CallerTx = Parameters<Parameters<Db["serializableTransaction"]>[0]>[0];
const unknown = Object.freeze({ kind: "unknown" } as const);
const missing = Object.freeze({ kind: "missing", locator: unknown } as const);
const unconfirmed = Object.freeze({ kind: "unconfirmed", locator: unknown } as const);
const ambiguous = Object.freeze({ kind: "ambiguous", locator: unknown } as const);
const uuid = (id: unknown): id is string => typeof id === "string" &&
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
const canvasId = (id: unknown): id is string => typeof id === "string" && canvasEntityIdPattern.test(id);

function validExpectation(exact: PageProvenanceExpectation): boolean {
  // Runtime callers can violate the static contract; reject malformed shapes before dereferencing.
  if (!exact || typeof exact !== "object" || !exact.locator || typeof exact.locator !== "object" ||
      exact.locator.kind !== "known") return false;
  // A temporary empty array checks expectation precedence; it is not a storage result.
  return observePageProvenanceCandidate(exact, []).kind === "missing" &&
    exact.locator.kind === "known" &&
    uuid(exact.boardId) && canvasId(exact.pageId) &&
    exact.configEntityId === jazzCanvasStorageId(exact.pageId) &&
    uuid(exact.incarnationId) && uuid(exact.lifetimeId) &&
    (exact.locator.layerId === null || canvasId(exact.locator.layerId));
}

function project(row: PageConfigIncarnationEvidence): PageProvenanceRecord | undefined {
  if (!uuid(row.id) || !uuid(row.boardId) || !canvasId(row.pageId) ||
      row.configEntityId !== jazzCanvasStorageId(row.pageId) || !uuid(row.incarnationId) || !uuid(row.lifetimeId))
    return undefined;
  let locator: PageProvenanceRecord["locator"];
  if (row.locatorKind === "root" && row.layerId === null) locator = { kind: "known", layerId: null };
  else if (row.locatorKind === "layer" && canvasId(row.layerId)) locator = { kind: "known", layerId: row.layerId };
  else return undefined;
  return {
    authorityStoreId: row.authorityStoreId, boardId: row.boardId, pageId: row.pageId,
    configEntityId: row.configEntityId, incarnationId: row.incarnationId, lifetimeId: row.lifetimeId,
    locator, version: row.version, provenanceVersion: row.provenanceVersion,
    status: row.status, provenanceStatus: row.provenanceStatus,
  };
}

/** Inspect supplied rows without establishing that the selection is complete or current. */
export function observePageIncarnationEvidenceRows(
  exact: PageProvenanceExpectation, rows: readonly PageConfigIncarnationEvidence[],
): PageProvenanceObservation {
  if (!validExpectation(exact) || !Array.isArray(rows)) return unconfirmed;
  if (rows.length === 0) return missing;
  if (rows.length > 1) return ambiguous;
  const row = rows[0];
  const candidate = row && project(row);
  return candidate ? observePageProvenanceCandidate(exact, [candidate]) : unconfirmed;
}

/** Borrow the caller's already-owned Jazz transaction. These are stored candidates,
 * not authority, currentness, continuity, or a lifecycle decision. */
export async function readPageIncarnationEvidenceInTransaction(
  tx: CallerTx, exact: PageProvenanceExpectation,
): Promise<PageProvenanceObservation> {
  if (!validExpectation(exact)) return unconfirmed;
  // No designated current slot exists. Multiple rows in the whole Board/config
  // scope, including retired rows, are ambiguous. Never select latest or active.
  const rows = await tx.all(app.pageConfigIncarnationEvidence.where({
    boardId: exact.boardId, configEntityId: exact.configEntityId,
  }));
  return observePageIncarnationEvidenceRows(exact, rows);
}
