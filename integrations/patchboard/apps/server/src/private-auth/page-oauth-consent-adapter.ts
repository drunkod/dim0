import { AsyncLocalStorage } from "node:async_hooks";
import type { DatabaseSync } from "node:sqlite";
import { deletionFenced } from "../account-adapters/account-deletion-fence.ts";
import { readBoundSession } from "./session-timestamps.ts";
import {
  installPageFirstConsentIntents, pageFirstConsent,
  type PageFirstBinding, type PageFirstConsentAuthority, type PageFirstSelection, type VerifiedPageFirstFlow,
} from "./page-oauth-first-consent.ts";
import { PERSONAL_PAGE_SCOPE } from "./page-oauth-issuance.ts";

const OFFLINE = "offline_access";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const unavailable = (): never => { throw Error("PAGE_INTERACTIVE_CONSENT_UNAVAILABLE"); };

/** A deliberately unimplemented-in-production port. This proof must be set by
 * the verified provider seam after client/PKCE request/resource/session checks,
 * and never from a browser query, request body, or a cached consent row.
 * selection occurs before either auto-consent branch. decision carries the
 * explicit approval/decline after validating the signed continuation.
 * record/resume denote the two exact callbacks of that one approval, not a
 * later standalone authorize or a refresh. All phases carry the same
 * server-issued immutable flow and original approved scopes. */
export type VerifiedPageConsentContext = Readonly<{
  flow: VerifiedPageFirstFlow;
  interactiveFirstConsent: true;
}> & (
  | Readonly<{ phase: "selection" | "record" | "resume" }>
  | Readonly<{ phase: "decision"; decision: "approve" | "decline" }>
);

export type DeferredPageCode<T> =
  | Readonly<{ kind: "code"; ref: string; flowId: string; response: T }>
  | Readonly<{ kind: "no-code" }>;

export interface PageConsentProviderBridge<T> {
  currentVerifiedContext(): VerifiedPageConsentContext | null;
  /** Call the exact bound consent endpoint, withholding its response until
   * returned through finish(). No client-supplied reference, raw token, or
   * fallback; return code evidence only from the provider's recorded result. */
  completeVerifiedApproval(): Promise<DeferredPageCode<T>>;
}

type Original = Readonly<{ binding: PageFirstBinding; scopes: readonly string[] }>;
type Scope = Readonly<{ key: string; original: Original; sessionCreatedAt: number }> & {
  phase: "record" | "resume" | "done" | "closed";
};

function scopeKey(scopes: unknown): string {
  if (!Array.isArray(scopes) || scopes.some(s => s !== PERSONAL_PAGE_SCOPE && s !== OFFLINE) ||
      !scopes.includes(PERSONAL_PAGE_SCOPE) || new Set(scopes).size !== scopes.length) return unavailable();
  return JSON.stringify(scopes.includes(OFFLINE) ? [PERSONAL_PAGE_SCOPE, OFFLINE] : [PERSONAL_PAGE_SCOPE]);
}

const flowKey = (f: VerifiedPageFirstFlow) =>
  JSON.stringify([f.flowId, f.subject, f.sessionId, f.client, f.resource, f.expiresAtMs, scopeKey(f.scopes)]);

function checkedFlow(context: VerifiedPageConsentContext, resource: string, now: number): VerifiedPageFirstFlow {
  const flow = context.flow;
  if (context.interactiveFirstConsent !== true || flow.resource !== resource ||
      !Number.isSafeInteger(flow.expiresAtMs) || flow.expiresAtMs <= now) return unavailable();
  return Object.freeze({ ...flow, scopes: Object.freeze(JSON.parse(scopeKey(flow.scopes)) as string[]) });
}

function providerRowMatches(db: DatabaseSync, original: Original) {
  const { ref, client, subject, resource } = original.binding;
  const rows = db.prepare(`SELECT userId,clientId,scopes,resources FROM oauthConsent
                           WHERE referenceId=? LIMIT 2`).all(ref);
  const row = rows[0];
  if (rows.length !== 1 || !row || row.userId !== subject || row.clientId !== client ||
      typeof row.scopes !== "string" || typeof row.resources !== "string") return false;
  try {
    const resources: unknown = JSON.parse(row.resources);
    return Array.isArray(resources) && resources.length === 1 && resources[0] === resource &&
      scopeKey(JSON.parse(row.scopes)) === scopeKey(original.scopes);
  } catch { return false; }
}

/** Separate, unmounted schema installer; stores immutable original binding and
 * authorized Page scopes, not credentials or a replacement for oauthConsent. */
export function installPageConsentAdapter(db: DatabaseSync) {
  installPageFirstConsentIntents(db);
  db.exec(`CREATE TABLE IF NOT EXISTS patchboard_page_original_consent (
    ref TEXT PRIMARY KEY, flow_id TEXT NOT NULL UNIQUE,
    binding TEXT NOT NULL, scopes TEXT NOT NULL, approved_at_ms INTEGER NOT NULL
  );`);
}

/** Server-only original consent. Not a live grant or a policy check. Call only
 * with the exact ref from a verified provider code/rotation, never browser data. */
export function readOriginalPageConsent(db: DatabaseSync, ref: string): Original | null {
  if (!uuid.test(ref)) return null;
  const row = db.prepare("SELECT binding,scopes FROM patchboard_page_original_consent WHERE ref=?").get(ref);
  if (!row || typeof row.binding !== "string" || typeof row.scopes !== "string") return null;
  try {
    const binding = JSON.parse(row.binding) as PageFirstBinding;
    if (!binding || binding.ref !== ref) return null;
    return Object.freeze({ binding: Object.freeze(binding), scopes: Object.freeze(JSON.parse(scopeKey(JSON.parse(row.scopes))) as string[]) });
  } catch { return null; }
}

/** Explicit Page-only adapter. Default off, and no Better Auth configuration,
 * HTTP route, raw request parsing, scope advertisement, or refresh is mounted.
 */
export function createPageConsentAdapter<T>(
  db: DatabaseSync, resource: string, authority: PageFirstConsentAuthority,
  options?: Readonly<{ enabled: true; bridge: PageConsentProviderBridge<T>; now?: () => number }>,
) {
  if (options?.enabled !== true || !options.bridge) return undefined;
  const { bridge } = options;
  const now = options.now ?? Date.now;
  const first = pageFirstConsent(db, resource, authority, now);
  const active = new AsyncLocalStorage<Scope>();
  const context = () => bridge.currentVerifiedContext() ?? unavailable();

  return {
    prepare(selection: PageFirstSelection) {
      const current = context();
      if (current.phase !== "selection" || active.getStore()) return unavailable();
      return first.begin(checkedFlow(current, resource, now()), selection);
    },
    /**
     * Called only by the two actual validated provider callbacks. DOM/user values
     * cannot supply a ref. No ref is available outside this exact async approval.
     */
    consentReferenceId() {
      const approval = active.getStore();
      if (!approval) return unavailable();
      try {
        if (approval.phase === "done" || approval.phase === "closed") return unavailable();
        const current = context();
        const at = now();
        const flow = checkedFlow(current, resource, at);
        const live = readBoundSession(db, flow.sessionId, flow.subject, at);
        if (current.phase !== approval.phase || flowKey(flow) !== approval.key || !live ||
            live.createdAt !== approval.sessionCreatedAt || deletionFenced(db, flow.subject)) return unavailable();
        if (current.phase === "record") {
          // A fresh explicit Page authorization cannot reuse an old consent row.
          if (db.prepare("SELECT 1 FROM oauthConsent WHERE referenceId=? LIMIT 1").get(approval.original.binding.ref)) return unavailable();
          approval.phase = "resume";
        } else {
          if (!providerRowMatches(db, approval.original)) return unavailable();
          approval.phase = "done";
        }
        return approval.original.binding.ref;
      } catch (error) {
        approval.phase = "closed"; // even a bridge that catches an invalid callback cannot later continue
        throw error;
      }
    },
    async finish(ticket: string): Promise<Readonly<{ kind: "declined" }> | Readonly<{ kind: "accepted"; response: T }>> {
      const current = context();
      if (current.phase !== "decision" || active.getStore() ||
          (current.decision !== "approve" && current.decision !== "decline")) return unavailable();
      const flow = checkedFlow(current, resource, now());
      const session = readBoundSession(db, flow.sessionId, flow.subject, now());
      if (!session) return unavailable();
      const result = await first.finish(flow, ticket, current.decision === "approve");
      if (result.kind === "declined") return result;
      const original: Original = Object.freeze({ binding: result.binding, scopes: result.scopes });
      const approval: Scope = { key: flowKey(flow), original, sessionCreatedAt: session.createdAt, phase: "record" };
      try {
        const deferred = await active.run(approval, () => bridge.completeVerifiedApproval());
        if (approval.phase !== "done" || deferred.kind !== "code" ||
            deferred.ref !== original.binding.ref || deferred.flowId !== flow.flowId) return unavailable();

        // The provider-owned row is the second required record. Never supply
        // or rewrite it here. Withhold the provider response until this exact
        // immutable original is committed. A failed sidecar write cannot
        // assert the provider never internally recorded the code.
        db.exec("BEGIN IMMEDIATE");
        try {
          const at = now();
          const live = readBoundSession(db, flow.sessionId, flow.subject, at);
          if (!live || live.createdAt !== session.createdAt || deletionFenced(db, flow.subject) ||
              flow.expiresAtMs <= at || !providerRowMatches(db, original)) return unavailable();
          const saved = db.prepare(`INSERT INTO patchboard_page_original_consent
            (ref,flow_id,binding,scopes,approved_at_ms) VALUES (?,?,?,?,?)`)
            .run(original.binding.ref, flow.flowId, JSON.stringify(original.binding), scopeKey(original.scopes), at);
          if (saved.changes !== 1) return unavailable();
          db.exec("COMMIT");
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
        return { kind: "accepted", response: deferred.response };
      } finally {
        approval.phase = "closed"; // a detached or delayed provider callback cannot later obtain a ref
      }
    },
  };
}
