/** Unmounted confirmation model. The adapter supplies the authenticated target,
 * canonical reads and server time. No session token, request ID, ledger or dispatch. */
import { isDeepStrictEqual } from "node:util";
import {
  buildSharedAnalysisPreview, validAnalyzerPreviewTarget,
  type AnalyzerPreviewProof, type AnalyzerPreviewResolver, type AnalyzerPreviewTarget, type SharedAnalysisPreview,
} from "./analyzer-shared-preview.ts";

type Review = Readonly<{
  target: AnalyzerPreviewTarget;
  proof: AnalyzerPreviewProof;
  issuedAtMs: number;
  expiresAtMs: number;
}>;

/** Internal only. This describes what was reviewed, not permission to launch. */
export type ReviewedAnalysisIntent = AnalyzerPreviewTarget & Readonly<{
  purpose: "fixed-shared-analysis";
  revision: string;
  audienceDigest: string;
}>;
export type AnalysisReviewDecision =
  | Readonly<{ kind: "reviewed"; intent: ReviewedAnalysisIntent }>
  | Readonly<{ kind: "denied" }>;

const denied = Object.freeze({ kind: "denied" } as const);
const validTime = (time: number) => Number.isSafeInteger(time) && time >= 0;

/** Only the display projection is enumerable. A serialized copy lacks the
 * private binding; callers discard this in-memory handle when closing review. */
class PendingReview {
  static readonly #seal = Symbol();
  readonly #review: Review;
  readonly preview: SharedAnalysisPreview;

  private constructor(seal: symbol, preview: SharedAnalysisPreview, review: Review) {
    if (seal !== PendingReview.#seal) throw new TypeError("Invalid review");
    this.preview = preview;
    this.#review = review;
    Object.freeze(this);
  }

  /** Pin a detached proof before returning any label to the caller. */
  static async prepare(
    current: AnalyzerPreviewTarget, resolve: AnalyzerPreviewResolver, nowMs: number, expiresAtMs: number,
  ): Promise<PendingReview | null> {
    if (!validTime(nowMs) || !validTime(expiresAtMs) || nowMs >= expiresAtMs
      || !validAnalyzerPreviewTarget(current)) return null;
    const target = Object.freeze({ ...current });
    try {
      const proof = await resolve(target);
      const preview = buildSharedAnalysisPreview(target, proof);
      if (!proof || !preview || !validAnalyzerPreviewTarget(current) || !isDeepStrictEqual(current, target)) return null;
      return new PendingReview(PendingReview.#seal, preview, {
        target, proof: structuredClone(proof), issuedAtMs: nowMs, expiresAtMs,
      });
    } catch { return null; }
  }

  /** Check explicit consent, identity, lifetime and a fresh canonical proof.
   * A callback clock can also detect expiry while the resolver is in flight. */
  static async confirm(
    pending: PendingReview | null, current: AnalyzerPreviewTarget, decision: "confirm" | "cancel",
    nowMs: number | (() => number), resolve: AnalyzerPreviewResolver,
  ): Promise<AnalysisReviewDecision> {
    if (decision !== "confirm" || !pending || typeof pending !== "object"
      || !(#review in pending)) return denied;
    const { target, proof, issuedAtMs, expiresAtMs } = pending.#review;
    const matches = () => validAnalyzerPreviewTarget(current) && isDeepStrictEqual(current, target);
    try {
      const start = typeof nowMs === "function" ? nowMs() : nowMs;
      if (!validTime(start) || start < issuedAtMs || start >= expiresAtMs || !matches()) return denied;
      const fresh = await resolve(target);
      const end = typeof nowMs === "function" ? nowMs() : nowMs;
      if (!validTime(end) || end < start || end >= expiresAtMs || !matches()
        || !buildSharedAnalysisPreview(target, fresh) || !isDeepStrictEqual(proof, fresh)) return denied;

      const intent = Object.freeze({
        ...target, purpose: pending.preview.purpose,
        revision: proof.source.revision, audienceDigest: proof.audienceDigest,
      });
      return Object.freeze({ kind: "reviewed", intent });
    } catch { return denied; }
  }
}

export type PendingSharedAnalysisPreview = PendingReview;
export const prepareSharedAnalysisPreview = PendingReview.prepare;
export const confirmSharedAnalysisPreview = PendingReview.confirm;
