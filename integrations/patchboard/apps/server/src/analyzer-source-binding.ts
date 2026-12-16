/** Unmounted synthetic probe. Only the canonical reader can establish tenancy,
 * direct Text shape and reader visibility. Never pass request claims here. */
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import type { AnalyzerSource } from "./analyzer-release-policy.ts";

// Reject lone surrogates: UTF-8 would otherwise silently replace them with U+FFFD.
const nonempty = z.string().regex(/^[^\uD800-\uDFFF]*$/u).refine(value => value.trim().length > 0);
const identity = z.object({
  tenantId: nonempty,
  boardId: nonempty,
  sourceId: nonempty.refine(value => value.length <= 128),
  version: z.number().int().positive().safe(),
  visibleToAllBoardReaders: z.literal(true),
});
const canonicalText = identity.extend({
  kind: z.literal("text"), text: nonempty, direct: z.literal(true), deleted: z.literal(false),
}).strict();
export type CanonicalTextInput = Readonly<z.infer<typeof canonicalText>>;
export type AnalyzerSourceBinding = AnalyzerSource & Readonly<{
  visibleToAllBoardReaders: true;
  version: number;
  contentSha256: string;
  prepared: Readonly<{ fixtureId: string; version: number; manifestSha256: string }>;
}>;

const sha = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

/** Hash a deterministic prepared-input manifest, not an admission fingerprint
 * or analyzer build commit. Changing actor or request does not change the input. */
function project(source: z.infer<typeof identity>, contentSha256: string): AnalyzerSourceBinding {
  const { tenantId, boardId, sourceId, version } = source;
  const tuple = [tenantId, boardId, sourceId, version, contentSha256];
  const manifestSha256 = sha(JSON.stringify(["dim0.analyzer.prepared-text.v1", ...tuple]));
  const revision = sha(JSON.stringify(["dim0.analyzer.source-text.v1", ...tuple]));
  return Object.freeze({
    tenantId, boardId, sourceId, version, contentSha256, revision, visibleToAllBoardReaders: true,
    prepared: Object.freeze({ fixtureId: sourceId, version, manifestSha256 }),
  });
}

/** Freeze one supported canonical projection, retaining no plaintext or row references. */
export function bindAnalyzerSource(input: CanonicalTextInput): AnalyzerSourceBinding | null {
  const parsed = canonicalText.safeParse(input);
  return parsed.success ? project(parsed.data, sha(parsed.data.text)) : null;
}

/** Compare against a freshly bound canonical read in the publication transaction.
 * Equality alone does not establish access, freshness or serialization. */
export function sameAnalyzerSource(
  frozen: AnalyzerSourceBinding | null,
  current: AnalyzerSourceBinding | null,
): boolean {
  if (!frozen || !current || typeof frozen.contentSha256 !== "string"
    || !/^[0-9a-f]{64}$/.test(frozen.contentSha256)) return false;
  const parsed = identity.safeParse(frozen);
  return parsed.success && isDeepStrictEqual(frozen, project(parsed.data, frozen.contentSha256))
    && isDeepStrictEqual(frozen, current);
}
