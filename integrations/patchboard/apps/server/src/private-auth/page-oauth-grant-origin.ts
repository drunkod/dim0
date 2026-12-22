import type { DatabaseSync } from "node:sqlite";
import { deletionFenced } from "../account-adapters/account-deletion-fence.ts";
import { PERSONAL_PAGE_SCOPE, type PageMintBinding } from "./page-oauth-issuance.ts";
import { readBoundSession } from "./session-timestamps.ts";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const canvasId = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const matches = (v: unknown, pattern: RegExp): v is string => typeof v === "string" && pattern.test(v);
const singleton = (v: unknown, expected: string) => Array.isArray(v) && v.length === 1 && v[0] === expected;
const time = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const approvedScopes = Object.freeze([PERSONAL_PAGE_SCOPE]);

/** Only the provider-owned fresh explicit approval callback can expose this
 * snapshot. No token material, route/body values, reconstructed session or cached
 * consent. Code denotes the deferred provider outcome, not token issuance. */
export type VerifiedFreshPageGrantOrigin = Readonly<{
  phase: "fresh-confirmed-authorization-code";
  flowId: string;
  binding: PageMintBinding;
  scopes: readonly string[];
  sessionId: string;
  sessionCreatedAtMs: number;
  flowExpiresAtMs: number;
  grantExpiresAtMs: number;
}>;

export interface PageGrantOriginProvider {
  verifiedFreshApproval(): VerifiedFreshPageGrantOrigin | null;
}

export type BoundOriginalPageGrant = Readonly<{
  binding: PageMintBinding;
  scopes: readonly string[];
  sessionId: string;
  sessionCreatedAtMs: number;
  expiresAtMs: number;
}>;

/** Optional add-only Page sidecar, not an installer invoked by production. */
export function installPageGrantOriginSidecar(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS patchboard_page_grant_provider_origin (
      ref TEXT PRIMARY KEY NOT NULL,
      flow_id TEXT NOT NULL UNIQUE,
      binding_key TEXT NOT NULL,
      session_id TEXT NOT NULL,
      session_created_at_ms INTEGER NOT NULL,
      grant_expires_at_ms INTEGER NOT NULL,
      FOREIGN KEY (ref) REFERENCES patchboard_page_original_consent(ref) ON DELETE CASCADE
    )`);
}

function pinBinding(value: PageMintBinding, resource: string): PageMintBinding | null {
  const {ref,subject,client,resource:boundResource,account,board,layerId,page,lifetimeId,membershipEpoch}=value;
  if (!matches(ref,uuid) || !text(subject) || !text(client) || boundResource!==resource ||
      ![account,board,lifetimeId,membershipEpoch].every(v=>matches(v,uuid)) ||
      !matches(page,canvasId) || !(layerId===null || matches(layerId,canvasId))) return null;
  return Object.freeze({ref,subject,client,resource,account,board,layerId,page,lifetimeId,membershipEpoch});
}

function providerConsentMatches(db: DatabaseSync, binding: PageMintBinding) {
  const rows=db.prepare("SELECT userId,clientId,scopes,resources FROM oauthConsent WHERE referenceId=? LIMIT 2")
    .all(binding.ref);
  const row=rows[0];
  return rows.length===1 && row!==undefined && row.userId===binding.subject && row.clientId===binding.client &&
    typeof row.scopes==="string" && singleton(JSON.parse(row.scopes),PERSONAL_PAGE_SCOPE) &&
    typeof row.resources==="string" && singleton(JSON.parse(row.resources),binding.resource);
}
function storedSessionMatches(db: DatabaseSync, binding: PageMintBinding, sessionId: string, marker: number, at: number) {
  return !deletionFenced(db,binding.subject) && readBoundSession(db,sessionId,binding.subject,at)?.createdAt===marker;
}
function hasPendingDisconnect(db: DatabaseSync, ref: string) {
  return Boolean(db.prepare("SELECT 1 FROM patchboard_grant_disconnect_pending WHERE grant_id=?").get(ref));
}

/** Unmounted. persistFreshApproval replaces the existing original-consent INSERT
 * at a future verified seam, not a second write after it. An old original row
 * without origin stays unreadable; no grant/token is issued or made live here.
 */
export function createPageGrantOriginSidecar(
  db: DatabaseSync, resource: string, options?: Readonly<{
    enabled?: boolean; provider?: PageGrantOriginProvider; now?: () => number;
  }>,
) {
  if (options?.enabled!==true || !options.provider || !text(resource)) return undefined;
  const {provider}=options;
  const now=options.now??Date.now;
  return {
    persistFreshApproval(): boolean {
      try {
        const proof=provider.verifiedFreshApproval();
        if (!proof || proof.phase!=="fresh-confirmed-authorization-code" ||
            !text(proof.flowId) || !text(proof.sessionId) || !time(proof.sessionCreatedAtMs) ||
            !time(proof.flowExpiresAtMs) || !time(proof.grantExpiresAtMs) ||
            !singleton(proof.scopes,PERSONAL_PAGE_SCOPE)) return false;
        const binding=pinBinding(proof.binding,resource);
        if (!binding) return false;
        const {ref}=binding;
        const {flowId,sessionId,sessionCreatedAtMs,flowExpiresAtMs,grantExpiresAtMs}=proof;
        const key=JSON.stringify(binding);
        db.exec("BEGIN IMMEDIATE");
        try {
          const at=now();
          if (!time(at) || flowExpiresAtMs<=at || grantExpiresAtMs<=at ||
              !storedSessionMatches(db,binding,sessionId,sessionCreatedAtMs,at) ||
              !providerConsentMatches(db,binding) || hasPendingDisconnect(db,ref) ||
              db.prepare("SELECT 1 FROM patchboard_page_original_consent WHERE ref=? OR flow_id=?").get(ref,flowId) ||
              db.prepare("SELECT 1 FROM patchboard_page_grant_provider_origin WHERE ref=? OR flow_id=?").get(ref,flowId)) {
            db.exec("ROLLBACK");return false;
          }
          // A fresh Page reference cannot belong to any earlier ledger
          // row (ordinary or Page). Separate native admission creates the live
          // grant only after this immutable approval has been committed.
          if (db.prepare("SELECT 1 FROM patchboard_oauth_grant WHERE id=?").get(ref)) {
            db.exec("ROLLBACK");return false;
          }
          const original=db.prepare(`INSERT INTO patchboard_page_original_consent
            (ref,flow_id,binding,scopes,approved_at_ms) VALUES(?,?,?,?,?)`)
            .run(ref,flowId,key,JSON.stringify(approvedScopes),at);
          const origin=db.prepare(`INSERT INTO patchboard_page_grant_provider_origin
            (ref,flow_id,binding_key,session_id,session_created_at_ms,grant_expires_at_ms) VALUES(?,?,?,?,?,?)`)
            .run(ref,flowId,key,sessionId,sessionCreatedAtMs,grantExpiresAtMs);
          if (original.changes!==1 || origin.changes!==1) throw Error("PAGE_ORIGIN_NOT_PERSISTED");
          db.exec("COMMIT");return true;
        } catch { db.exec("ROLLBACK");return false; }
      } catch { return false; }
    },

    readOriginalPageConsent(ref: string): BoundOriginalPageGrant | null {
      try {
        if (!matches(ref,uuid)) return null;
        const at=now();
        if (!time(at)) return null;
        const row=db.prepare(`SELECT c.binding,c.scopes,o.binding_key,o.session_id,
          o.session_created_at_ms,o.grant_expires_at_ms FROM patchboard_page_original_consent c
          JOIN patchboard_page_grant_provider_origin o ON o.ref=c.ref AND o.flow_id=c.flow_id
          WHERE c.ref=?`).get(ref);
        if (!row || typeof row.binding!=="string" || typeof row.scopes!=="string" ||
            !text(row.session_id) || !time(row.session_created_at_ms) || !time(row.grant_expires_at_ms) ||
            row.grant_expires_at_ms<=at || !singleton(JSON.parse(row.scopes),PERSONAL_PAGE_SCOPE)) return null;
        const binding=pinBinding(JSON.parse(row.binding),resource);
        if (!binding || binding.ref!==ref || JSON.stringify(binding)!==row.binding_key ||
            !storedSessionMatches(db,binding,row.session_id,row.session_created_at_ms,at) ||
            !providerConsentMatches(db,binding) || hasPendingDisconnect(db,ref)) return null;
        const grant=db.prepare(`SELECT grant_version FROM patchboard_oauth_grant
          WHERE id=? AND user_id=? AND client_id=? AND board_id=? AND revoked_at_ms IS NULL`)
          .get(ref,binding.subject,binding.client,binding.board);
        if (!grant || !time(grant.grant_version) || grant.grant_version<1) return null;
        return Object.freeze({binding,scopes:approvedScopes,sessionId:row.session_id,
          sessionCreatedAtMs:row.session_created_at_ms,expiresAtMs:row.grant_expires_at_ms});
      } catch { return null; }
    },
  };
}
