import type { DatabaseSync } from "node:sqlite";
import type { VerifiedPageReadGrant } from "../community-view/personal-page-http.ts";
import { deletionFenced } from "../account-adapters/account-deletion-fence.ts";
import { PERSONAL_PAGE_SCOPE, type PageMintBinding } from "./page-oauth-issuance.ts";
import { readBoundSession } from "./session-timestamps.ts";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const canvasId = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const id = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const matches = (v: unknown, pattern: RegExp) => typeof v === "string" && pattern.test(v);
const singleton = (v: unknown, value: string) => Array.isArray(v) && v.length === 1 && v[0] === value;

type VerifiedCallback = (request: Request, verified: Readonly<Record<string, unknown>>) => Response;
type PageVerification = (
  request: Request,
  callback: VerifiedCallback,
  options: Readonly<{resource: string; requiredScopes: readonly string[]}>,
) => Promise<Response>;

export type OriginalPageBearerConsent = Readonly<{
  binding: PageMintBinding;
  scopes: readonly string[];
  sessionId: string;
  sessionCreatedAtMs: number;
  expiresAtMs: number;
}>;

export interface PageBearerAuthorityHost {
  database: DatabaseSync;
  // Trusted canonical resource identifier, not the incoming path or an audience selector.
  resource: string;
  /** Bind to requireMcpAuth(auth, callback, options)(request). Do not decode JWTs. */
  verifyResource: PageVerification;
  /** Read the unique immutable Page approval, with the original session marker.
   * Do not substitute current session/Page data or a legacy Board fallback. */
  readOriginalPageConsent(ref: string): OriginalPageBearerConsent | null;
}

type Evidence = Readonly<{ref: string; subject: string; client: string; session: string; expiresAtMs: number}>;

function verifiedEvidence(claims: Readonly<Record<string, unknown>>, resource: string): Evidence | null {
  const {aud, sub, client_id, azp, sid, exp, scope, patchboard_grant_id: ref} = claims;
  if (!(aud === resource || singleton(aud, resource)) || scope !== PERSONAL_PAGE_SCOPE ||
      !id(sub) || !id(client_id) || (azp !== undefined && azp !== client_id) || !id(sid) || !id(ref) ||
      typeof exp !== "number" || !Number.isSafeInteger(exp) || !Number.isSafeInteger(exp * 1000)) return null;
  return {ref, subject:sub, client:client_id, session:sid, expiresAtMs:exp * 1000};
}

function confirmedApproval(
  host: PageBearerAuthorityHost, e: Evidence, at: number,
): VerifiedPageReadGrant | null {
  if (!Number.isSafeInteger(at) || e.expiresAtMs <= at || deletionFenced(host.database, e.subject)) return null;
  const original = host.readOriginalPageConsent(e.ref);
  if (!original || original.sessionId !== e.session || !Number.isSafeInteger(original.sessionCreatedAtMs) ||
      !Number.isSafeInteger(original.expiresAtMs) || original.expiresAtMs <= at ||
      !singleton(original.scopes, PERSONAL_PAGE_SCOPE)) return null;
  const {ref, subject, client, resource, account, board, layerId, page, membershipEpoch, lifetimeId} = original.binding;
  if (ref !== e.ref || subject !== e.subject || client !== e.client || resource !== host.resource ||
      ![account, board, membershipEpoch, lifetimeId].every(v => matches(v, uuid)) ||
      !matches(page, canvasId) || !(layerId === null || matches(layerId, canvasId))) return null;

  const session = readBoundSession(host.database, e.session, e.subject, at);
  if (!session || session.createdAt !== original.sessionCreatedAtMs) return null;
  const row = host.database.prepare(`
    SELECT grant_version FROM patchboard_oauth_grant
    WHERE id=? AND user_id=? AND client_id=? AND board_id=? AND revoked_at_ms IS NULL
      AND NOT EXISTS (SELECT 1 FROM patchboard_grant_disconnect_pending WHERE grant_id=?)`
  ).get(ref, subject, client, board, ref);
  const grantVersion = row?.grant_version;
  if (typeof grantVersion !== "number" || !Number.isSafeInteger(grantVersion) || grantVersion < 1) return null;

  const rows = host.database.prepare(`
    SELECT scopes,resources FROM oauthConsent
    WHERE referenceId=? AND userId=? AND clientId=? LIMIT 2`
  ).all(ref, subject, client);
  const approved = rows[0];
  if (rows.length !== 1 || !approved || typeof approved.scopes !== "string" ||
      typeof approved.resources !== "string" ||
      !singleton(JSON.parse(approved.scopes), PERSONAL_PAGE_SCOPE) ||
      !singleton(JSON.parse(approved.resources), resource)) return null;
  return Object.freeze({
    grantId:ref, grantVersion, subjectId:subject, clientId:client, resource,
    accountId:account, boardId:board, layerId, pageId:page, membershipEpoch, lifetimeId,
    expiresAtMs:Math.min(e.expiresAtMs, original.expiresAtMs, session.expiresAt),
    tokenScopes:Object.freeze([PERSONAL_PAGE_SCOPE]),
  });
}

/** Unmounted request adapter. Membership/lifetime and ongoing grant checks
 * remain mandatory in the separate Page provider/watch authority. */
export function createPageBearerAuthority(
  host: PageBearerAuthorityHost | undefined,
  options?: Readonly<{enabled?: boolean; now?: () => number}>,
): ((request: Request) => Promise<VerifiedPageReadGrant | null>) | undefined {
  if (!host || options?.enabled !== true || !id(host.resource)) return undefined;
  const resource = host.resource;
  const verify = {resource, requiredScopes:Object.freeze([PERSONAL_PAGE_SCOPE])};
  const now = options.now ?? Date.now;
  return async request => {
    let calls = 0;
    let evidence: Evidence | null = null;
    const acknowledged = new Response(null, {status:204});
    try {
      const result = await host.verifyResource(request, (verifiedRequest, claims) => {
        if (++calls !== 1 || verifiedRequest !== request) return new Response(null, {status:401});
        evidence = verifiedEvidence(claims, resource);
        return evidence ? acknowledged : new Response(null, {status:401});
      }, verify);
      // A nominal success from a verifier wrapper alone is not credential proof.
      if (result !== acknowledged || calls !== 1 || !evidence || host.resource !== resource) return null;
      return confirmedApproval(host, evidence, now());
    } catch { return null; }
  };
}
