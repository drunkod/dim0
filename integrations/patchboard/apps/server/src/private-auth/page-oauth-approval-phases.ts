import { AsyncLocalStorage } from "node:async_hooks";
import type { DatabaseSync } from "node:sqlite";
import { readBoundSession } from "./session-timestamps.ts";
import {
  pageFirstConsent, type PageFirstBinding, type PageFirstConsentAuthority,
  type PageFirstSelection, type VerifiedPageFirstFlow,
} from "./page-oauth-first-consent.ts";
import { createPageGrantOriginSidecar, type VerifiedFreshPageGrantOrigin } from "./page-oauth-grant-origin.ts";
import { PERSONAL_PAGE_SCOPE } from "./page-oauth-issuance.ts";

const singleton = (v: readonly string[], expected: string) => Array.isArray(v) && v.length === 1 && v[0] === expected;
const text = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 2048 &&
  v === v.trim() && !/[\u0000-\u001f\u007f]/.test(v);
const time = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const unavailable = (): never => { throw Error("PAGE_TWO_PHASE_APPROVAL_UNAVAILABLE"); };

/** Provider-normalized protected continuation. Never derive from HTTP input,
 * raw JWT, ordinary cached consent or a token exchange. Vendor owns PKCE and
 * redirect registration checks; the app only pins that trusted redirect. */
export type VerifiedExplicitConsentInput = Readonly<{
  flowId: string; expiresAtMs: number; subject: string; sessionId: string;
  sessionCreatedAtMs: number; clientId: string; redirectUri: string;
  scopes: readonly string[]; resources: readonly string[];
}>;
export type ConsumedExplicitConsent = Readonly<{
  verified: VerifiedExplicitConsentInput; referenceId: string; immutableAuthorization: string;
}>;
export type PendingExplicitConsentEvidence = Readonly<{
  kind: "pending-exact-approval"; approval: ConsumedExplicitConsent;
}>;
export type StoredExplicitConsentEvidence = Readonly<{
  kind: "stored-exact-authorization-verification"; approval: ConsumedExplicitConsent;
  verificationRecordId: string;
  /** Exact persisted identity, potentially rounded down by native storage. */
  verificationStoredAtMs: number;
  /** Provider clock read only after the exact persisted verification readback. */
  verificationObservedAtMs: number;
  verificationExpiresAtMs: number;
}>;
export type DeferredExactPageCode<T> =
  | Readonly<{ kind: "deferred-exact-page-code"; proof: StoredExplicitConsentEvidence; response: T }>
  | Readonly<{ kind: "no-code" }>;

export interface PageApprovalPhaseBridge<T> {
  currentVerifiedContext(): (
    | Readonly<{ phase: "selection"; verified: VerifiedExplicitConsentInput }>
    | Readonly<{ phase: "decision"; decision: "approve" | "decline"; verified: VerifiedExplicitConsentInput }>
  ) | null;
  /** Call only the pinned protected provider flow; return its exact response
   * deferred together with the same object acknowledged by the post-store
   * callback. No response bytes may be sent before returning here. */
  completeVerifiedApproval(): Promise<DeferredExactPageCode<T>>;
}

type Attempt = Readonly<{
  verified: VerifiedExplicitConsentInput;
  flow: VerifiedPageFirstFlow;
  binding: PageFirstBinding;
  key: string;
}> & {
  phase: "confirmed"|"consumed"|"checking-pending"|"pending"|"checking-commit"|"committed"|"closed";
  pending?: ConsumedExplicitConsent;
  pendingAtMs?: number;
  committed?: StoredExplicitConsentEvidence;
};

function keyOf(v: VerifiedExplicitConsentInput) {
  return JSON.stringify([v.flowId,v.expiresAtMs,v.subject,v.sessionId,v.sessionCreatedAtMs,v.clientId,v.redirectUri,v.scopes,v.resources]);
}
function pin(v: VerifiedExplicitConsentInput, resource: string, at: number): VerifiedExplicitConsentInput {
  if (!v || ![v.flowId,v.subject,v.sessionId,v.clientId,v.redirectUri].every(text) ||
      !time(at) || !time(v.sessionCreatedAtMs) || v.sessionCreatedAtMs>at ||
      !time(v.expiresAtMs) || v.expiresAtMs<=at || !singleton(v.scopes,PERSONAL_PAGE_SCOPE) ||
      !singleton(v.resources,resource)) return unavailable();
  return Object.freeze({flowId:v.flowId,expiresAtMs:v.expiresAtMs,subject:v.subject,sessionId:v.sessionId,
    sessionCreatedAtMs:v.sessionCreatedAtMs,clientId:v.clientId,redirectUri:v.redirectUri,
    scopes:Object.freeze([PERSONAL_PAGE_SCOPE]),resources:Object.freeze([resource])});
}
function flowOf(v: VerifiedExplicitConsentInput, resource: string): VerifiedPageFirstFlow {
  return Object.freeze({flowId:v.flowId,subject:v.subject,sessionId:v.sessionId,client:v.clientId,
    resource,scopes:v.scopes,expiresAtMs:v.expiresAtMs,verifiedContinuationBinding:v.redirectUri});
}
function exactProviderRow(db: DatabaseSync, binding: PageFirstBinding) {
  if (db.isTransaction ||
      db.prepare("SELECT 1 FROM patchboard_grant_disconnect_pending WHERE grant_id=?").get(binding.ref) ||
      db.prepare("SELECT 1 FROM patchboard_oauth_grant WHERE id=?").get(binding.ref) ||
      db.prepare("SELECT 1 FROM patchboard_page_original_consent WHERE ref=?").get(binding.ref) ||
      db.prepare("SELECT 1 FROM patchboard_page_grant_provider_origin WHERE ref=?").get(binding.ref)) return false;
  const rows=db.prepare("SELECT userId,clientId,scopes,resources FROM oauthConsent WHERE referenceId=? LIMIT 2").all(binding.ref);
  const a=rows[0];
  if(rows.length!==1 || !a || a.userId!==binding.subject || a.clientId!==binding.client ||
      typeof a.scopes!=="string" || typeof a.resources!=="string") return false;
  try { return singleton(JSON.parse(a.scopes),PERSONAL_PAGE_SCOPE) && singleton(JSON.parse(a.resources),binding.resource); }
  catch { return false; }
}
function storedProofCurrent(evidence: StoredExplicitConsentEvidence, pendingAt: number | undefined, at: number) {
  // Native timestamps can have lower precision. Only the provider's separate
  // post-readback observation witnesses ordering relative to pending approval.
  const {verificationStoredAtMs:stored,verificationObservedAtMs:observed,verificationExpiresAtMs:expires}=evidence;
  return time(at) && time(pendingAt) && time(stored) && time(observed) && time(expires) &&
    stored<=observed && pendingAt<=observed && observed<=at && at<expires;
}

function exactApproval(a: ConsumedExplicitConsent, state: Attempt, resource: string, at: number) {
  return Object.isFrozen(a) && Object.isFrozen(a.verified) && Object.isFrozen(a.verified.scopes) &&
    Object.isFrozen(a.verified.resources) && a.referenceId===state.binding.ref && a.immutableAuthorization===state.key &&
    keyOf(pin(a.verified,resource,at))===keyOf(state.verified);
}

/** Optional, unmounted initial online Page consent. Pre-code performs reads only;
 * post-store atomically commits original+origin through the existing sidecar.
 * Neither phase activates a grant or authorizes a token/Save/Board operation. */
export function createPageTwoPhaseApproval<T>(
  db: DatabaseSync, resource: string, authority: PageFirstConsentAuthority,
  options?: Readonly<{enabled: true;bridge:PageApprovalPhaseBridge<T>;now?:()=>number}>,
) {
  if (options?.enabled!==true || !options.bridge || !text(resource)) return undefined;
  const {bridge}=options;
  const now=options.now??Date.now;
  const first=pageFirstConsent(db,resource,authority,now);
  const attempts=new AsyncLocalStorage<Attempt>();
  const context=()=>bridge.currentVerifiedContext()??unavailable();
  function verified(v: VerifiedExplicitConsentInput) {
    const at=now();
    const pinned=pin(v,resource,at);
    if(db.isTransaction || readBoundSession(db,pinned.sessionId,pinned.subject,at)?.createdAt!==pinned.sessionCreatedAtMs) {
      return unavailable();
    }
    return pinned;
  }

  return {
    prepare(selection: PageFirstSelection) {
      const current=context();
      if(current.phase!=="selection" || attempts.getStore()) return unavailable();
      return first.begin(flowOf(verified(current.verified),resource),selection);
    },
    consumeExactApproval(v: VerifiedExplicitConsentInput): ConsumedExplicitConsent | null {
      const state=attempts.getStore();
      if(!state) return null;
      try {
        if(state.phase!=="confirmed" || keyOf(verified(v))!==keyOf(state.verified)) return unavailable();
        state.phase="consumed";
        return Object.freeze({verified:state.verified,referenceId:state.binding.ref,immutableAuthorization:state.key});
      } catch { state.phase="closed";return null; }
    },
    async readPendingApproval(approval: ConsumedExplicitConsent): Promise<PendingExplicitConsentEvidence | null> {
      const state=attempts.getStore();
      if(!state) return null;
      try {
        if(state.phase!=="consumed" || !exactApproval(approval,state,resource,now()) || !exactProviderRow(db,state.binding)) {
          return unavailable();
        }
        state.phase="checking-pending";
        await first.revalidateConfirmed(state.flow,state.binding,state.verified.sessionCreatedAtMs);
        if(state.phase!=="checking-pending" || !exactProviderRow(db,state.binding)) return unavailable();
        const pendingAt=now();
        if(!time(pendingAt)) return unavailable();
        state.pending=approval;
        state.pendingAtMs=pendingAt;
        state.phase="pending";
        return Object.freeze({kind:"pending-exact-approval",approval});
      } catch { state.phase="closed";return null; }
    },
    async commitStoredApproval(evidence: StoredExplicitConsentEvidence): Promise<StoredExplicitConsentEvidence | null> {
      const state=attempts.getStore();
      if(!state) return null;
      try {
        const at=now();
        if(state.phase!=="pending" || !Object.isFrozen(evidence) || evidence.kind!=="stored-exact-authorization-verification" ||
            state.pending!==evidence.approval || !exactApproval(evidence.approval,state,resource,at) ||
            !text(evidence.verificationRecordId) || !storedProofCurrent(evidence,state.pendingAtMs,at)) return unavailable();
        state.phase="checking-commit";
        const rechecked=await first.revalidateConfirmed(state.flow,state.binding,state.verified.sessionCreatedAtMs);
        if(state.phase!=="checking-commit" || !storedProofCurrent(evidence,state.pendingAtMs,now()) || !exactProviderRow(db,state.binding)) {
          return unavailable();
        }
        const origin: VerifiedFreshPageGrantOrigin=Object.freeze({
          phase:"fresh-confirmed-authorization-code",flowId:state.flow.flowId,binding:state.binding,scopes:state.flow.scopes,
          sessionId:state.flow.sessionId,sessionCreatedAtMs:state.verified.sessionCreatedAtMs,
          flowExpiresAtMs:Math.min(rechecked.approvalExpiresAtMs,evidence.verificationExpiresAtMs),
          grantExpiresAtMs:rechecked.sessionExpiresAtMs,
        });
        const sidecar=createPageGrantOriginSidecar(db,resource,{enabled:true,provider:{verifiedFreshApproval:()=>origin},now});
        if(!sidecar?.persistFreshApproval()) return unavailable();
        state.committed=evidence;
        state.phase="committed";
        return evidence;
      } catch { state.phase="closed";return null; }
    },
    async finish(ticket: string): Promise<Readonly<{kind:"declined"}>|Readonly<{kind:"accepted";response:T}>> {
      const current=context();
      if(current.phase!=="decision" || attempts.getStore() ||
          (current.decision!=="approve" && current.decision!=="decline")) return unavailable();
      const v=verified(current.verified);
      const flow=flowOf(v,resource);
      const decision=await first.finish(flow,ticket,current.decision==="approve");
      if(decision.kind==="declined") return decision;
      const key=JSON.stringify(decision.binding);
      if(!text(key)) return unavailable();
      const attempt:Attempt={verified:v,flow,binding:decision.binding,key,phase:"confirmed"};
      try {
        const out=await attempts.run(attempt,()=>bridge.completeVerifiedApproval());
        if(attempt.phase!=="committed" || !attempt.committed || out.kind!=="deferred-exact-page-code" ||
            out.proof!==attempt.committed || !storedProofCurrent(out.proof,attempt.pendingAtMs,now())) return unavailable();
        return Object.freeze({kind:"accepted",response:out.response});
      } finally { attempt.phase="closed"; }
    },
  };
}
