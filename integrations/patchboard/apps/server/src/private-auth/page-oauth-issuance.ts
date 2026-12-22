import type { DatabaseSync } from "node:sqlite";

export const PERSONAL_PAGE_SCOPE = "page:personalize";
const OFFLINE = "offline_access";

/** A negative routing guard only. Neither request body nor query is consent evidence. */
export function requestsPersonalPage(input: Record<string, unknown>): boolean {
  const values = typeof input.oauth_query === "string"
    ? new URLSearchParams(input.oauth_query).getAll("scope") : [];
  if (typeof input.scope === "string") values.push(input.scope);
  return values.some(value => value.split(/\s+/).includes(PERSONAL_PAGE_SCOPE));
}

type GrantKey = Readonly<{
  ref: string; subject: string; client: string; resource: string;
  account: string; board: string; layerId: string | null; page: string; membershipEpoch: string;
}>;
const keys = ["ref","subject","client","resource","account","board","page","membershipEpoch"] as const;
function same(a: GrantKey, b: GrantKey): boolean {
  // Root is explicitly null, not an absent value; non-root is the canonical folder ID.
  return (a.layerId === null || (typeof a.layerId === "string" && a.layerId.trim().length > 0))
    && a.layerId === b.layerId && keys.every(k => typeof a[k] === "string" && a[k].trim().length > 0 && a[k] === b[k]);
}
function strict(scopes: readonly string[]): boolean {
  return scopes.includes(PERSONAL_PAGE_SCOPE) && scopes.every(s => s === PERSONAL_PAGE_SCOPE || s === OFFLINE)
    && new Set(scopes).size === scopes.length;
}
function jsonStrings(value: unknown): string[] {
  try {
    const list: unknown = typeof value === "string" ? JSON.parse(value) : null;
    return Array.isArray(list) && list.every(v => typeof v === "string") ? list : [];
  } catch { return []; }
}

/** Input ONLY from a validated provider code/rotation, never token POST fields or client claims.
 * binding is the committed, explicitly confirmed Page grant of that original exchange.
 * The initial rotation record must be read from trusted storage, not inferred from requested scope. */
export type VerifiedPageMint = Readonly<{ binding: GrantKey; effectiveScopes: readonly string[] }> & (
  | Readonly<{ kind: "code" }>
  | Readonly<{ kind: "refresh"; prior: Readonly<{ binding: GrantKey; scopes: readonly string[] }> }>
);

export interface PageIssuanceHost {
  readonly database: DatabaseSync;
  readonly resource: string;
  /** Return ONLY the currently live, explicit, committed grant for the verified reference.
   * Recheck deletion/Disconnect, expiry and current canonical membership lifetime (not role).
   * Never resolve a Board-only consent, a Page guessed from the request, or an ambiguous grant. */
  readonly liveBinding: (ref: string) => Promise<GrantKey | null>;
}

/** Application-side issue/refresh CHECK, not token generation and not a write lock.
 * Unmounted until a trusted host and a provider hook BEFORE either token format is minted exist.
 * Page-free tokens follow existing provider policy; this result grants them no new rights. */
export async function inspectPageIssuance(
  host: PageIssuanceHost | undefined, verified: VerifiedPageMint,
): Promise<"not-page" | "deny" | "page-only"> {
  const {binding, effectiveScopes} = verified;
  if (!effectiveScopes.includes(PERSONAL_PAGE_SCOPE)) return "not-page";
  if (!host || !strict(effectiveScopes) || host.resource !== binding.resource || !same(binding,binding)) return "deny";
  if (verified.kind === "refresh" && (
    !same(binding,verified.prior.binding) || !strict(verified.prior.scopes) ||
    !verified.prior.scopes.includes(OFFLINE) || !effectiveScopes.every(s => verified.prior.scopes.includes(s))
  )) return "deny";

  try {
    const live = await host.liveBinding(binding.ref);
    if (!live || !same(binding, live)) return "deny";
    // Existing provider-owned Better Auth consent, not a second authority nor a fallback by board.
    const rows = host.database.prepare(
      "SELECT scopes,resources FROM oauthConsent WHERE referenceId=? AND userId=? AND clientId=? LIMIT 2"
    ).all(binding.ref,binding.subject,binding.client);
    if (rows.length !== 1) return "deny";
    const original = jsonStrings(rows[0]!.scopes);
    const resources = jsonStrings(rows[0]!.resources);
    if (!strict(original) || resources.length !== 1 || resources[0] !== host.resource ||
      !effectiveScopes.every(s => original.includes(s)) ||
      (verified.kind === "refresh" && !original.includes(OFFLINE))) return "deny";
    return "page-only";
  } catch { return "deny"; } // storage unavailable or migrated incorrectly: never widen
}
