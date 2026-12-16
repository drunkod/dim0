/** Unmounted review projection. Only a trusted reader can establish one live,
 * direct Text row, label provenance, audience membership and session identity.
 * These private inputs must never be accepted from request JSON. */
import { createHash } from "node:crypto";
import { types } from "node:util";
import type { AnalyzerScope } from "./analyzer-release-policy.ts";
import { sameAnalyzerSource, type AnalyzerSourceBinding } from "./analyzer-source-binding.ts";

export type AnalyzerPreviewTarget = Readonly<{
  tenantId: string; boardId: string; actorId: string; sourceId: string; sessionId: string;
}>;
export type AnalyzerPreviewProof = Readonly<{
  scope: AnalyzerScope;
  source: AnalyzerSourceBinding;
  boardLabel: string;
  sourceLabel: string;
  audienceDigest: string;
}>;
export type AnalyzerPreviewResolver = (target: AnalyzerPreviewTarget) => Promise<AnalyzerPreviewProof | null>;

const sharing = "Shared with all eligible readers of this private board.";
export type SharedAnalysisPreview = Readonly<{
  purpose: "fixed-shared-analysis";
  boardLabel: string;
  sourceLabel: string;
  revision: number;
  sharing: typeof sharing;
}>;

/** Reject getters, inherited fields and accidental expansion of the private contract. */
function record(value: unknown, fields: readonly string[]): boolean {
  if (!value || typeof value !== "object" || types.isProxy(value)
    || Object.getPrototypeOf(value) !== Object.prototype || Reflect.ownKeys(value).length !== fields.length) return false;
  return fields.every(key => {
    const field = Object.getOwnPropertyDescriptor(value, key);
    return field?.enumerable === true && "value" in field;
  });
}

/** Synthetic plain-text titles only. Never fall back to an identifier or the note body. */
function safeLabel(label: string, ids: string[], source: AnalyzerSourceBinding): boolean {
  if (typeof label !== "string" || label.length > 80 || label.trim() !== label || label.normalize() !== label
    || !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,'()-]*$/u.test(label)
    || /\p{Default_Ignorable_Code_Point}| {2}/u.test(label)
    || /[0-9a-f]{24}|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}|\b(?:bearer|password|token|secret|authorization|api[ -]?key)\b/i.test(label)
    || createHash("sha256").update(label, "utf8").digest("hex") === source.contentSha256) return false;
  const lower = label.toLowerCase();
  return !ids.some(id => lower.includes(id.toLowerCase()));
}

/** Validate before making a canonical read or copying a session snapshot. */
export function validAnalyzerPreviewTarget(target: AnalyzerPreviewTarget): boolean {
  return record(target, ["tenantId", "boardId", "actorId", "sourceId", "sessionId"])
    && Object.values(target).every(id => typeof id === "string" && id.length > 0 && id.trim() === id
      && !/[\p{Cc}\p{Cs}]/u.test(id))
    && target.sourceId.length <= 128;
}

/** The visible revision is the canonical Text version, never a private digest.
 * A caller confirming later must freshly resolve and compare the entire private proof. */
export function buildSharedAnalysisPreview(
  target: AnalyzerPreviewTarget, proof: AnalyzerPreviewProof | null,
): SharedAnalysisPreview | null {
  if (!validAnalyzerPreviewTarget(target) || !proof
    || !record(proof, ["scope", "source", "boardLabel", "sourceLabel", "audienceDigest"])) return null;
  const ids = Object.values(target);
  const { scope, source, boardLabel, sourceLabel, audienceDigest } = proof;
  if (!record(scope, ["tenantId", "boardId", "actorId", "role", "privateBoard"])
    || scope.privateBoard !== true || (scope.role !== "owner" && scope.role !== "editor")
    || scope.tenantId !== target.tenantId || scope.boardId !== target.boardId || scope.actorId !== target.actorId
    || !record(source, ["tenantId", "boardId", "sourceId", "version", "contentSha256", "revision",
      "visibleToAllBoardReaders", "prepared"])
    || !record(source.prepared, ["fixtureId", "version", "manifestSha256"])
    || source.tenantId !== target.tenantId || source.boardId !== target.boardId || source.sourceId !== target.sourceId
    || source.visibleToAllBoardReaders !== true || !Number.isSafeInteger(source.version)
    || typeof source.revision !== "string" || typeof source.contentSha256 !== "string"
    || source.prepared.fixtureId !== target.sourceId || source.prepared.version !== source.version
    || typeof source.prepared.manifestSha256 !== "string" || !sameAnalyzerSource(source, source)
    || typeof audienceDigest !== "string" || !/^[0-9a-f]{64}$/.test(audienceDigest)
    || !safeLabel(boardLabel, ids, source) || !safeLabel(sourceLabel, ids, source)) return null;

  return Object.freeze({
    purpose: "fixed-shared-analysis", boardLabel, sourceLabel, revision: source.version, sharing,
  });
}
