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

export type PageMintBinding = Readonly<{
  ref: string; subject: string; client: string; resource: string;
  account: string; board: string; layerId: string | null; page: string;
  lifetimeId: string; membershipEpoch: string;
}>;
const keys = ["ref","subject","client","resource","account","board","page","lifetimeId","membershipEpoch"] as const;
const jazzId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const canvasId = /^(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i;
function same(a: PageMintBinding, b: PageMintBinding): boolean {
  // Storage needs Jazz UUIDs, but never normalize original Page/Folder identity.
  const storedIds = [a.account, a.board, a.lifetimeId, a.membershipEpoch];
  const valid = storedIds.every(id => typeof id === "string" && jazzId.test(id)) &&
    typeof a.page === "string" && canvasId.test(a.page) &&
    (a.layerId === null || (typeof a.layerId === "string" && canvasId.test(a.layerId)));
  // Root is explicitly null; non-root is the exact canonical folder ID.
  return valid && a.layerId === b.layerId &&
    keys.every(k => typeof a[k] === "string" && a[k].trim().length > 0 && a[k] === b[k]);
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
 * binding comes from the committed, explicitly confirmed Page grant of that original exchange.
 * The initial rotation record, including lifetimeId, must be read from trusted storage,
 * not inferred from a current Note, a recreated config, or requested scope. */
export type VerifiedPageMint = Readonly<{ binding: PageMintBinding; effectiveScopes: readonly string[] }> & (
  | Readonly<{ kind: "code"; authorizedScopes: readonly string[] }>
  | Readonly<{ kind: "refresh"; prior: Readonly<{ binding: PageMintBinding; scopes: readonly string[] }> }>
);

export interface PageIssuanceHost {
  readonly database: DatabaseSync;
  readonly resource: string;
  /** Lookup the unique, durable Page snapshot from explicit consent for this exact reference.
   * This captures the original config lifetimeId and membership epoch at consent time.
   * Never backfill an old reference using the currently live Page/config or an unrelated consent.
   * Missing, legacy or ambiguous snapshots are not usable. */
  readonly originalConsentBinding: (ref: string) => Promise<PageMintBinding | null>;
  /** Lookup the current canonical Page/config lifetime and active membership for this grant.
   * Recheck deletion/Disconnect and expiry. A role change alone is not a new membership epoch.
   * This is a separate observation, not a way to reconstruct originalConsentBinding. */
  readonly liveBinding: (ref: string) => Promise<PageMintBinding | null>;
}

/** Application-side issue/refresh CHECK, not token generation and not a write lock.
 * Unmounted until a trusted host and a provider hook BEFORE either token format is minted exist.
 * Page-free tokens follow existing provider policy; this result grants them no new rights. */
export async function inspectPageIssuance(
  host: PageIssuanceHost | undefined, verified: VerifiedPageMint,
): Promise<"not-page" | "deny" | "page-only"> {
  // Gate by both the stored provider authorization and its effective output.
  // Never send a Page-origin grant down the ordinary mint path after down-scoping.
  const authorizedScopes = [...(verified.kind === "code" ? verified.authorizedScopes : verified.prior.scopes)];
  const effectiveScopes = [...verified.effectiveScopes];
  if (!authorizedScopes.includes(PERSONAL_PAGE_SCOPE) && !effectiveScopes.includes(PERSONAL_PAGE_SCOPE)) return "not-page";
  const binding = {...verified.binding};
  if (!host || !strict(authorizedScopes) || !strict(effectiveScopes) ||
      !effectiveScopes.every(s => authorizedScopes.includes(s)) ||
      host.resource !== binding.resource || !same(binding,binding)) return "deny";
  if (verified.kind === "refresh" && (
    !same(binding,verified.prior.binding) || !authorizedScopes.includes(OFFLINE)
  )) return "deny";

  try {
    const consented = await host.originalConsentBinding(binding.ref);
    if (!consented || !same(binding, consented)) return "deny";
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
      // Better Auth can rotate from the original scopes even when its effective
      // output omitted offline_access. Compare the entire original provider grant.
      !authorizedScopes.every(s => original.includes(s))) return "deny";
    return "page-only";
  } catch { return "deny"; } // storage unavailable or migrated incorrectly: never widen
}
