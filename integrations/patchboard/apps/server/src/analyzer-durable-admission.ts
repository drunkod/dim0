/** Pure decisions for an unmounted prototype. The ledger records attempts;
 * it is not an authority for membership or for Jazz result visibility. */
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { AnalyzerAdmission } from "./analyzer-release-policy.ts";

type Scope = Pick<AnalyzerAdmission, "tenantId" | "actorId" | "boardId" | "requestId">;
type Request = AnalyzerAdmission & { readonly method?: string };
export type LedgerRow = Readonly<{
  key: string;
  fingerprint: string;
  state: "claimed" | "completed";
  receipt: object | null;
}>;
export type AdmissionClaim = Readonly<{ won: boolean; row: LedgerRow }>;
export type AdmissionLedger = {
  claim(key: string, fingerprint: string): AdmissionClaim;
  get(key: string): LedgerRow | undefined;
  complete(key: string, fingerprint: string, receipt: object): boolean;
};

/** Digest a fixed-order tuple, keeping opaque identifiers byte-distinct. */
function digest(domain: string, ...parts: string[]): string {
  if (parts.some(part => typeof part !== "string" || !part.trim())) {
    throw new TypeError("Invalid analyzer admission identity");
  }
  return createHash("sha256").update(JSON.stringify([domain, ...parts])).digest("hex");
}

/** Method and payload changes must conflict in the same slot, not buy another dispatch. */
export function scopeKey(scope: Scope): string {
  return digest("dim0.analyzer.scope.v1", scope.tenantId, scope.actorId, scope.boardId, scope.requestId);
}

/** Use the canonical admitted projection, never the serialized browser request. */
export function requestFingerprint(request: Request): string {
  const { method = "analyzer.launch", sourceId, revision, mode } = request;
  return digest("dim0.analyzer.request.v1", scopeKey(request), method, sourceId, revision, mode);
}

/** A trusted adapter must freshly read and bind the actual committed Jazz receipt.
 * Neither a client assertion nor a cached ledger row is that proof. */
export type AdmissionProof = Readonly<{ key: string; fingerprint: string; receipt: object }>;
type Decision = "dispatch" | "uncertain" | "completed" | "denied";

function hasReceipt(value: unknown): value is object {
  return value !== null && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length > 0;
}

/** Only an atomic first claim can start work. Every recovery (even of a completed
 * slot) needs current launch authority and fresh proof. No timeout grants a retry. */
export function decideAdmission(
  claim: AdmissionClaim,
  key: string,
  fingerprint: string,
  authorized: boolean,
  proof?: AdmissionProof | null,
): Decision {
  const { won, row } = claim;
  if (authorized !== true || row.key !== key || row.fingerprint !== fingerprint) return "denied";
  if (row.state === "claimed") {
    if (row.receipt !== null) return "denied";
    if (won === true && proof == null) return "dispatch";
  } else if (row.state !== "completed" || !hasReceipt(row.receipt)) {
    return "denied";
  }
  if (won !== false) return "denied";
  if (proof == null) return "uncertain";
  if (proof.key !== key || proof.fingerprint !== fingerprint || !hasReceipt(proof.receipt)) return "denied";
  if (row.state === "completed" && !isDeepStrictEqual(row.receipt, proof.receipt)) return "denied";
  return "completed";
}
