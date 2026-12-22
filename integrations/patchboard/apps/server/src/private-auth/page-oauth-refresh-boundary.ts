import { deletionFenced } from "../account-adapters/account-deletion-fence.ts";
import {
  inspectPageIssuance,
  PERSONAL_PAGE_SCOPE,
  type PageIssuanceHost,
  type PageMintBinding,
} from "./page-oauth-issuance.ts";
import { readBoundSession } from "./session-timestamps.ts";

const OFFLINE = "offline_access";
const bindingFields = [
  "ref", "subject", "client", "resource", "account", "board", "layerId", "page", "lifetimeId", "membershipEpoch",
] as const;
const nonEmpty = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const scopeList = (value: readonly string[]) => Array.isArray(value) && [...value].every(nonEmpty);
const onlyPageScopes = (value: readonly string[]) => value.includes(PERSONAL_PAGE_SCOPE) &&
  value.every(s => s === PERSONAL_PAGE_SCOPE || s === OFFLINE) &&
  new Set(value).size === value.length;
const sameBinding = (a: PageMintBinding, b: PageMintBinding) =>
  bindingFields.every(field => a[field] === b[field]);

/** Server-only provider input, after it validated credentials and the original
 * stored row. Family is the durable original grant kind, not requested scopes.
 * No token bytes, URL fields, process-local cache or current Page hints. */
export type VerifiedPageRefreshContext = Readonly<{
  phase: "pre-rotate" | "reuse";
  grantFamily: "ordinary" | "page";
  prior: Readonly<{
    recordId: string; ref: string | null; subject: string; client: string; sessionId: string | null;
    expiresAtMs: number; scopes: readonly string[]; resources: readonly string[];
  }>;
  effectiveScopes: readonly string[];
  effectiveResources: readonly string[];
}>;

type PageRefreshGrant = Readonly<{
  binding: PageMintBinding;
  state: "active" | "revoked" | "pending";
  sessionId: string;
  sessionCreatedAtMs: number;
  expiresAtMs: number;
}>;

export interface PageRefreshAuthority extends Pick<PageIssuanceHost, "database" | "resource" | "liveBinding"> {
  /** Unique immutable grant snapshot from explicit consent, with current status.
   * Do not backfill from live checks or from the provider's rotation row. */
  readOriginalRefreshGrant(ref: string): Promise<PageRefreshGrant | null>;
}

/** Unmounted decision only; no mint, replay, DB updates or continuation.
 * Checked inside the eventual provider-owned mint/revocation boundary, not a
 * substitute for that boundary. The reader of a Page token must also check
 * current grant state. Existing ordinary Board refresh remains on its path. */
export async function inspectVerifiedPageRefresh(
  host: PageRefreshAuthority | undefined,
  checked: VerifiedPageRefreshContext,
  now: () => number = Date.now,
): Promise<"ordinary" | "deny" | "page-only"> {
  try {
    const { phase, grantFamily, prior } = checked;
    if ((phase !== "pre-rotate" && phase !== "reuse") ||
        (grantFamily !== "ordinary" && grantFamily !== "page") ||
        !scopeList(prior.scopes) || !scopeList(checked.effectiveScopes)) return "deny";
    const originalScopes = [...prior.scopes], effectiveScopes = [...checked.effectiveScopes];
    if (grantFamily === "ordinary") {
      return (originalScopes.includes(PERSONAL_PAGE_SCOPE) || effectiveScopes.includes(PERSONAL_PAGE_SCOPE))
        ? "deny" : "ordinary";
    }
    // Page never returns a cached provider response: prove a fresh decision
    // on every rotation without changing the existing Board reuse policy.
    if (phase === "reuse" || !host || !onlyPageScopes(originalScopes) ||
        !originalScopes.includes(OFFLINE) || !onlyPageScopes(effectiveScopes) ||
        !effectiveScopes.every(scope => originalScopes.includes(scope))) return "deny";

    const { recordId, ref, subject, client, sessionId, expiresAtMs } = prior;
    if (!nonEmpty(recordId) || !nonEmpty(ref) || !nonEmpty(subject) || !nonEmpty(client) ||
        !nonEmpty(sessionId) || !Number.isSafeInteger(expiresAtMs) ||
        !Array.isArray(prior.resources) || !Array.isArray(checked.effectiveResources) ||
        prior.resources.length !== 1 || checked.effectiveResources.length !== 1 ||
        prior.resources[0] !== host.resource || checked.effectiveResources[0] !== host.resource) return "deny";

    const original = await host.readOriginalRefreshGrant(ref);
    if (!original) return "deny";
    const binding = { ...original.binding };
    const grantExpiresAtMs = original.expiresAtMs;
    const sessionCreatedAtMs = original.sessionCreatedAtMs;
    if (original.state !== "active" || original.sessionId !== sessionId ||
        binding.ref !== ref || binding.subject !== subject || binding.client !== client ||
        binding.resource !== host.resource || !Number.isSafeInteger(grantExpiresAtMs) ||
        !Number.isSafeInteger(sessionCreatedAtMs)) return "deny";

    const sessionIsCurrent = (at: number) => Number.isSafeInteger(at) &&
      at < expiresAtMs && at < grantExpiresAtMs && !deletionFenced(host.database, subject) &&
      readBoundSession(host.database, sessionId, subject, at)?.createdAt === sessionCreatedAtMs;
    if (!sessionIsCurrent(now())) return "deny";
    const result = await inspectPageIssuance({
      database: host.database,
      resource: host.resource,
      originalConsentBinding: async id => id === ref ? binding : null,
      liveBinding: id => host.liveBinding(id),
    }, {
      kind: "refresh", binding, effectiveScopes,
      prior: { binding, scopes: originalScopes },
    });
    if (result !== "page-only") return "deny";

    // Detect changes during the async read sequence. The future native gate
    // still has to order final token writes against Disconnect/lifetime revoke.
    const reloaded = await host.readOriginalRefreshGrant(ref);
    return reloaded && reloaded.state === "active" && reloaded.sessionId === sessionId &&
      reloaded.sessionCreatedAtMs === sessionCreatedAtMs && reloaded.expiresAtMs === grantExpiresAtMs &&
      sameBinding(binding, reloaded.binding) && sessionIsCurrent(now())
      ? "page-only" : "deny";
  } catch {
    return "deny";
  }
}
