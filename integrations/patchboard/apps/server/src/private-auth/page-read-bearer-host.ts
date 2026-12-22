import type { DatabaseSync } from "node:sqlite";
import type { Db } from "jazz-tools";
import { createVerifiedPageReadPilotHost } from "../community-view/verified-page-read-pilot-host.ts";
import type { PageWatchAddress, PersonalPageWatchPort } from "../community-view/personal-page-http.ts";
import { createPageBearerAuthority, type PageBearerAuthorityHost } from "./page-oauth-bearer-authority.ts";
import { PERSONAL_PAGE_SCOPE } from "./page-oauth-issuance.ts";

type Original = NonNullable<ReturnType<PageBearerAuthorityHost["readOriginalPageConsent"]>>;
type OriginReader = Pick<PageBearerAuthorityHost, "readOriginalPageConsent">;

type ReadAuthorityOptions = Readonly<{
  enabled?: boolean;
  jazz: Db;
  ledger: DatabaseSync;
  resource: string;
  /** Read-only port from the Page grant-origin sidecar; no install/persist/mint API. */
  verifiedOrigin?: OriginReader;
  verifyResource?: PageBearerAuthorityHost["verifyResource"];
  addressedWatch?: PersonalPageWatchPort;
}>;

function sameOriginal(address: PageWatchAddress, original: Original): boolean {
  const b = original.binding;
  return b.ref === address.grantId && b.subject === address.subjectId && b.client === address.clientId &&
    b.resource === address.resource && b.account === address.accountId && b.board === address.boardId &&
    b.page === address.pageId && b.layerId === address.layerId &&
    b.membershipEpoch === address.membershipEpoch && b.lifetimeId === address.lifetimeId &&
    original.scopes.length === 1 && original.scopes[0] === PERSONAL_PAGE_SCOPE &&
    Number.isSafeInteger(original.expiresAtMs) && original.expiresAtMs > Date.now();
}

/** Unmounted application composition for the Page-only Read/Watch pilot.
 * Requires verified provider input and an original Page sidecar already linked
 * to a committed, active grant. Never creates a grant or authorizes Save. */
export function createPageReadBearerHost(options: ReadAuthorityOptions) {
  const { jazz, ledger, resource, verifiedOrigin, verifyResource, addressedWatch } = options;
  if (options.enabled !== true || !verifiedOrigin || !verifyResource) return undefined;
  const readCommittedOriginal = (ref: string): Original | null => {
    try {
      return ledger.isTransaction ? null : verifiedOrigin.readOriginalPageConsent(ref);
    } catch { return null; }
  };
  const verifyPageCredential = createPageBearerAuthority({
    database: ledger, resource, verifyResource, readOriginalPageConsent: readCommittedOriginal,
  }, { enabled: true });
  if (!verifyPageCredential) return undefined;

  function isCurrentPageGrant(address: PageWatchAddress): boolean {
    try {
      if (ledger.isTransaction || address.resource !== resource) return false;
      // Original session/consent + exact *current version* in one short, read-only
      // SQLite snapshot. Never observe a caller-owned uncommitted transaction.
      ledger.exec("BEGIN DEFERRED");
      try {
        const original = verifiedOrigin?.readOriginalPageConsent(address.grantId);
        if (!original || !sameOriginal(address, original)) return false;
        return !!ledger.prepare(`
          SELECT 1 FROM patchboard_oauth_grant
          WHERE id=? AND user_id=? AND client_id=? AND board_id=?
            AND grant_version=? AND revoked_at_ms IS NULL
            AND NOT EXISTS (SELECT 1 FROM patchboard_grant_disconnect_pending WHERE grant_id=?)
        `).get(address.grantId, address.subjectId, address.clientId, address.boardId,
          address.grantVersion, address.grantId);
      } finally { ledger.exec("ROLLBACK"); }
    } catch { return false; }
  }

  return createVerifiedPageReadPilotHost(jazz, {
    resource, verifyPageCredential, isCurrentPageGrant,
    readOriginalPageConsent: readCommittedOriginal,
    ...(addressedWatch ? { addressedWatch } : {}),
  }, { enabled: true });
}
