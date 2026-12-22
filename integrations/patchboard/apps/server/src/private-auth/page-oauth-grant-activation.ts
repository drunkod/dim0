import type { DatabaseSync } from "node:sqlite";
import { deletionFenced } from "../account-adapters/account-deletion-fence.ts";
import { inspectPageIssuance, PERSONAL_PAGE_SCOPE, type PageMintBinding } from "./page-oauth-issuance.ts";
import { readBoundSession } from "./session-timestamps.ts";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const singleton = (v: unknown, expected: string) => Array.isArray(v) && v.length === 1 && v[0] === expected;
const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const time = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const pageOnly = Object.freeze([PERSONAL_PAGE_SCOPE]);

/** Provider-owned verified context after a valid initial code exchange,
 * normalized resource/scope and before credential effects. Not a route input.
 * The provider's own decision must guarantee no refresh token for this slice. */
export type VerifiedPageActivationCode = Readonly<{
  phase: "verified-normalized-initial-code";
  family: "page";
  grantType: "authorization_code";
  ref: string; subject: string; client: string; sessionId: string;
  authorizedScopes: readonly string[];
  effectiveScopes: readonly string[];
  authorizedResources: readonly string[];
  effectiveResources: readonly string[];
  providerWillMintRefresh: false;
}>;

export interface PageGrantActivationAuthority {
  verifiedInitialCode(): VerifiedPageActivationCode | null;
  readLiveBinding(original: PageMintBinding): Promise<PageMintBinding | null>;
}

export type ActivatedPageGrant = Readonly<{
  binding: PageMintBinding;
  grantId: string;
  grantVersion: 1;
  expiresAtMs: number;
}>;

type CodeIdentity = Readonly<Pick<VerifiedPageActivationCode,"ref"|"subject"|"client"|"sessionId">>;

function pinProof(proof: VerifiedPageActivationCode | null, resource: string): CodeIdentity | null {
  if (!proof || proof.phase!=="verified-normalized-initial-code" || proof.family!=="page" ||
      proof.grantType!=="authorization_code" || proof.providerWillMintRefresh!==false ||
      !text(proof.ref) || !uuid.test(proof.ref) || !text(proof.subject) || !text(proof.client) || !text(proof.sessionId) ||
      !singleton(proof.authorizedScopes,PERSONAL_PAGE_SCOPE) || !singleton(proof.effectiveScopes,PERSONAL_PAGE_SCOPE) ||
      !singleton(proof.authorizedResources,resource) || !singleton(proof.effectiveResources,resource)) return null;
  const {ref,subject,client,sessionId}=proof;
  return {ref,subject,client,sessionId};
}
function atFirstAdmission(db: DatabaseSync, resource: string, c: CodeIdentity, at: number) {
  if (!time(at) || deletionFenced(db,c.subject) ||
      db.prepare("SELECT 1 FROM patchboard_grant_disconnect_pending WHERE grant_id=?").get(c.ref) ||
      db.prepare("SELECT 1 FROM patchboard_oauth_grant WHERE id=?").get(c.ref)) return null;
  const row=db.prepare(`SELECT c.binding,c.scopes,c.flow_id,o.binding_key,o.session_id,
    o.session_created_at_ms,o.grant_expires_at_ms FROM patchboard_page_original_consent c
    JOIN patchboard_page_grant_provider_origin o ON o.ref=c.ref AND o.flow_id=c.flow_id
    WHERE c.ref=?`).get(c.ref);
  if (!row || typeof row.binding!=="string" || typeof row.scopes!=="string" ||
      !text(row.flow_id) || row.session_id!==c.sessionId ||
      !time(row.session_created_at_ms) || !time(row.grant_expires_at_ms) || row.grant_expires_at_ms<=at ||
      !singleton(JSON.parse(row.scopes),PERSONAL_PAGE_SCOPE)) return null;
  const binding: PageMintBinding = JSON.parse(row.binding);
  if (!binding || row.binding_key!==JSON.stringify(binding) || binding.ref!==c.ref ||
      binding.subject!==c.subject || binding.client!==c.client || binding.resource!==resource) return null;
  const session=readBoundSession(db,c.sessionId,c.subject,at);
  if (!session || session.createdAt!==row.session_created_at_ms) return null;
  const approvals=db.prepare("SELECT scopes,resources,userId,clientId FROM oauthConsent WHERE referenceId=? LIMIT 2").all(c.ref);
  const a=approvals[0];
  if (approvals.length!==1 || !a || a.userId!==c.subject || a.clientId!==c.client ||
      typeof a.scopes!=="string" || typeof a.resources!=="string" ||
      !singleton(JSON.parse(a.scopes),PERSONAL_PAGE_SCOPE) || !singleton(JSON.parse(a.resources),resource)) return null;
  const key=JSON.stringify([row.flow_id,row.binding_key,c.sessionId,row.session_created_at_ms,row.grant_expires_at_ms]);
  return {binding:Object.freeze(binding),key,expiresAtMs:Math.min(row.grant_expires_at_ms,session.expiresAt)};
}

/** Unmounted. Creates one Page ledger row only; never mints credentials or
 * claims. Provider/rotation/response ordering and resource-use rechecks remain
 * native integration requirements; this grants no ordinary Board scope. */
export function createPageGrantActivation(
  db: DatabaseSync, resource: string, options?: Readonly<{
    enabled?: boolean; authority?: PageGrantActivationAuthority; now?: () => number;
  }>,
): (() => Promise<ActivatedPageGrant | null>) | undefined {
  if (options?.enabled!==true || !options.authority || !text(resource)) return undefined;
  const {authority}=options;
  const now=options.now??Date.now;
  return async () => {
    try {
      const code=pinProof(authority.verifiedInitialCode(),resource);
      if (!code) return null;
      const before=atFirstAdmission(db,resource,code,now());
      if (!before) return null;
      const approved=await inspectPageIssuance({
        database:db,resource,
        originalConsentBinding:async ref=>ref===code.ref?before.binding:null,
        liveBinding:ref=>ref===code.ref?authority.readLiveBinding(before.binding):Promise.resolve(null),
      }, {kind:"code",binding:before.binding,authorizedScopes:pageOnly,effectiveScopes:pageOnly});
      if (approved!=="page-only") return null;
      const again=pinProof(authority.verifiedInitialCode(),resource);
      if (!again || again.ref!==code.ref || again.subject!==code.subject ||
          again.client!==code.client || again.sessionId!==code.sessionId) return null;
      db.exec("BEGIN IMMEDIATE");
      try {
        const at=now();
        const current=atFirstAdmission(db,resource,code,at);
        if (!current || current.key!==before.key) { db.exec("ROLLBACK");return null; }
        const inserted=db.prepare(`INSERT INTO patchboard_oauth_grant
          (id,user_id,client_id,board_id,created_at_ms,revoked_at_ms,grant_version)
          VALUES(?,?,?,?,?,NULL,1)`).run(code.ref,code.subject,code.client,current.binding.board,at);
        if (inserted.changes!==1) throw Error("PAGE_GRANT_NOT_ACTIVATED");
        db.exec("COMMIT");
        return Object.freeze({binding:current.binding,grantId:code.ref,grantVersion:1,expiresAtMs:current.expiresAtMs});
      } catch {db.exec("ROLLBACK");return null;}
    } catch { return null; }
  };
}
