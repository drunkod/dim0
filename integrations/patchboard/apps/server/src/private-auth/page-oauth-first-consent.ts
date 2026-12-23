import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { membership } from "../page-private-contract.ts";
import { deletionFenced } from "../account-adapters/account-deletion-fence.ts";
import { readBoundSession } from "./session-timestamps.ts";

const PAGE = "page:personalize";
const OFFLINE = "offline_access";
const PENDING_MS = 5 * 60_000;
const MAX_PROVIDER_MS = 10 * 60_000;
const PENDING_CAP = 128;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const canvasId = /^(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i;
const ticketPattern = /^[A-Za-z0-9_-]{43}$/;
const text = (value: string) => typeof value === "string" && value.length > 0 &&
  value.length <= 2048 && !/[\u0000-\u001f\u007f]/.test(value) && value === value.trim();
const stableId = (value: string) => typeof value === "string" && uuid.test(value);
const hexId = (value: string) => value.replace(/-/g, "").toLowerCase();
const hashTicket = (ticket: string) => createHash("sha256").update(ticket).digest("hex");
const refuse = (): never => { throw Error("PAGE_FIRST_CONSENT_UNAVAILABLE"); };

/** Must be derived from the verified provider continuation and the trusted
 * signed-in session. flowId is a server-owned, stable ID for that single
 * authorization transaction, not OAuth state, a URL param or request JSON.
 */
export type VerifiedPageFirstFlow = Readonly<{
  flowId: string; subject: string; sessionId: string; client: string; resource: string;
  scopes: readonly string[]; expiresAtMs: number;
  /** Optional provider-verified continuation binding, absent on the older seam. */
  verifiedContinuationBinding?: string;
}>;
export type PageFirstSelection = Readonly<{ board: string; layerId: string | null; page: string }>;
export type PageFirstBinding = PageFirstSelection & Readonly<{
  ref: string; subject: string; client: string; resource: string; account: string;
  membershipEpoch: string; lifetimeId: string;
}>;
type TargetEvidence = Readonly<{
  /** Exact result from the production canonical Page resolver. All evidence is
   * collected in the same consistent Jazz observation; not a client payload. */
  canonical: PageFirstSelection & Readonly<{ account: string }>;
  board: Readonly<{ id: string; ownerId: string; visibility: string; deleted: boolean }>;
  members: readonly Readonly<{ id: string; boardId: string; userId: string; role: string; roleVersion: number }>[];
  activeLifetimes: readonly Readonly<{ boardId: string; configEntityId: string; lifetimeId: string; active: boolean }>[];
}>;
export type PageFirstConsentAuthority = Readonly<{
  verifiedAccountForSubject(subject: string): Promise<string | null>;
  readCanonicalEvidence(account: string, selection: PageFirstSelection): Promise<TargetEvidence | null>;
}>;
type PendingSnapshot = Readonly<{ binding: PageFirstBinding; sessionCreatedAt: number }>;
type PendingRow = Readonly<{ snapshot: string; expires_at_ms: number }>;
type Outcome = Readonly<{ kind: "declined" }> |
  Readonly<{ kind: "confirmed"; binding: PageFirstBinding; scopes: readonly string[] }>;

/** Not installed by the application. Contains short-lived approval state only,
 * never OAuth credentials, signed continuations, grant authority or Page data. */
export function installPageFirstConsentIntents(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS patchboard_page_first_consent_intent (
    flow_id TEXT PRIMARY KEY, ticket_hash TEXT NOT NULL UNIQUE, provider_proof TEXT NOT NULL,
    snapshot TEXT NOT NULL, expires_at_ms INTEGER NOT NULL, provider_expires_at_ms INTEGER NOT NULL,
    decision TEXT NOT NULL CHECK(decision IN ('pending','confirmed','declined'))
  );`);
}

function immediate<T>(db: DatabaseSync, run: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try { const result = run(); db.exec("COMMIT"); return result; }
  catch (error) { db.exec("ROLLBACK"); throw error; }
}

function pinFlow(input: VerifiedPageFirstFlow, resource: string, now: number) {
  const { flowId, subject, sessionId, client, expiresAtMs, scopes, verifiedContinuationBinding } = input;
  if (![flowId, subject, sessionId, client].every(text) || !/^[A-Za-z0-9._-]{1,128}$/.test(flowId) ||
      (verifiedContinuationBinding !== undefined && !text(verifiedContinuationBinding)) ||
      input.resource !== resource || !Number.isSafeInteger(expiresAtMs) || expiresAtMs <= now ||
      expiresAtMs > now + MAX_PROVIDER_MS || !Array.isArray(scopes) || !scopes.includes(PAGE) ||
      !scopes.every(s => s === PAGE || s === OFFLINE) || new Set(scopes).size !== scopes.length) return refuse();
  const stable = Object.freeze(scopes.includes(OFFLINE) ? [PAGE, OFFLINE] : [PAGE]);
  return Object.freeze({ flowId, subject, sessionId, client, resource, expiresAtMs, scopes: stable,
    ...(verifiedContinuationBinding === undefined ? {} : { verifiedContinuationBinding }) });
}
function pinSelection(input: PageFirstSelection): PageFirstSelection {
  const { board, layerId, page } = input;
  if (!stableId(board) || typeof page !== "string" || !canvasId.test(page) ||
      !(layerId === null || (typeof layerId === "string" && canvasId.test(layerId)))) return refuse();
  return Object.freeze({ board, layerId, page });
}
function sameSelection(a: PageFirstSelection, b: PageFirstSelection) {
  return a.board === b.board && a.layerId === b.layerId && a.page === b.page;
}
function session(db: DatabaseSync, flow: VerifiedPageFirstFlow, now: number, createdAt?: number) {
  const row = readBoundSession(db, flow.sessionId, flow.subject, now);
  if (!row || (createdAt !== undefined && createdAt !== row.createdAt) ||
      flow.expiresAtMs <= now || deletionFenced(db, flow.subject)) return refuse();
  return row;
}
async function inspectTarget(authority: PageFirstConsentAuthority, account: string, selection: PageFirstSelection) {
  const proof = await authority.readCanonicalEvidence(account, selection);
  if (!proof || proof.canonical.account !== account || !sameSelection(proof.canonical, selection) ||
      proof.board.id !== selection.board || proof.board.visibility !== "private" || proof.board.deleted ||
      !stableId(proof.board.ownerId) || proof.board.ownerId === account) return refuse();
  const member = proof.members[0];
  const lifetime = proof.activeLifetimes[0];
  if (proof.members.length !== 1 || !member || member.userId !== account || member.boardId !== selection.board ||
      proof.activeLifetimes.length !== 1 || !lifetime || lifetime.boardId !== selection.board ||
      lifetime.active !== true || !stableId(lifetime.configEntityId) || !stableId(lifetime.lifetimeId) ||
      hexId(lifetime.configEntityId) !== hexId(selection.page)) return refuse();
  try { return { membershipEpoch: membership(member).membershipEpoch, lifetimeId: lifetime.lifetimeId }; }
  catch { return refuse(); }
}

/** Server-only helper. Confirmation reserves a fresh ref once; it is not an
 * active grant, a token, OAuth dispatch or a cross-store write barrier. The
 * provider's existing mint gate must independently re-read current authority.
 */
export function pageFirstConsent(
  db: DatabaseSync, resource: string, authority: PageFirstConsentAuthority, now: () => number = Date.now,
) {
  if (!text(resource)) return refuse();
  return {
    async begin(verified: VerifiedPageFirstFlow, candidate: PageFirstSelection) {
      const flow = pinFlow(verified, resource, now());
      const selection = pinSelection(candidate);
      const oldSession = session(db, flow, now());
      const account = await authority.verifiedAccountForSubject(flow.subject);
      if (!account || !stableId(account)) return refuse();
      const resolved = await inspectTarget(authority, account, selection);
      const ticket = randomBytes(32).toString("base64url");
      const binding: PageFirstBinding = {
        ref: randomUUID(), subject: flow.subject, client: flow.client, resource, account, ...selection, ...resolved,
      };
      return immediate(db, () => {
        const at = now();
        const refreshed = session(db, flow, at, oldSession.createdAt);
        const expiresAtMs = Math.min(flow.expiresAtMs, refreshed.expiresAt, at + PENDING_MS);
        // Keep consumed/locally-expired flow IDs until the verified provider
        // request expires. The same still-valid continuation cannot reopen.
        db.prepare("DELETE FROM patchboard_page_first_consent_intent WHERE provider_expires_at_ms<=?").run(at);
        const count = db.prepare("SELECT COUNT(*) AS n FROM patchboard_page_first_consent_intent").get();
        if (!count || typeof count.n !== "number" || count.n >= PENDING_CAP) return refuse();
        const snapshot: PendingSnapshot = { binding, sessionCreatedAt: oldSession.createdAt };
        const written = db.prepare(`INSERT INTO patchboard_page_first_consent_intent
          (flow_id,ticket_hash,provider_proof,snapshot,expires_at_ms,provider_expires_at_ms,decision)
          VALUES (?,?,?,?,?,?,'pending') ON CONFLICT(flow_id) DO NOTHING`).run(
          flow.flowId, hashTicket(ticket), JSON.stringify(flow), JSON.stringify(snapshot), expiresAtMs, flow.expiresAtMs,
        );
        if (written.changes !== 1) return refuse();
        // Keep bind fields/receipt internal until a trusted confirmation wins.
        return Object.freeze({ ticket, expiresAtMs, selection });
      });
    },
    /** Re-observe the same consumed approval without admitting a grant.
     * Always re-resolve the canonical Page, membership and lifetime. */
    async revalidateConfirmed(verified: VerifiedPageFirstFlow, binding: PageFirstBinding, sessionCreatedAt: number) {
      if (db.isTransaction) return refuse();
      const flow = pinFlow(verified, resource, now());
      session(db, flow, now(), sessionCreatedAt);
      if (binding.subject !== flow.subject || binding.client !== flow.client ||
          binding.resource !== resource || await authority.verifiedAccountForSubject(flow.subject) !== binding.account) return refuse();
      const target = await inspectTarget(authority, binding.account, pinSelection(binding));
      if (target.membershipEpoch !== binding.membershipEpoch || target.lifetimeId !== binding.lifetimeId || db.isTransaction) return refuse();
      const at = now();
      const current = session(db, flow, at, sessionCreatedAt);
      const row = db.prepare(`SELECT expires_at_ms FROM patchboard_page_first_consent_intent
        WHERE flow_id=? AND provider_proof=? AND snapshot=? AND decision='confirmed' AND expires_at_ms>?`)
        .get(flow.flowId, JSON.stringify(flow), JSON.stringify({binding,sessionCreatedAt}), at);
      if (!row || typeof row.expires_at_ms !== "number" || !Number.isSafeInteger(row.expires_at_ms)) return refuse();
      return Object.freeze({ approvalExpiresAtMs: row.expires_at_ms, sessionExpiresAtMs: current.expiresAt });
    },
    async finish(verified: VerifiedPageFirstFlow, ticket: string, accept: boolean): Promise<Outcome> {
      if (typeof ticket !== "string" || !ticketPattern.test(ticket) || typeof accept !== "boolean") return refuse();
      const flow = pinFlow(verified, resource, now());
      session(db, flow, now());
      const key = hashTicket(ticket);
      const provider = JSON.stringify(flow);
      const record = db.prepare(`SELECT snapshot,expires_at_ms FROM patchboard_page_first_consent_intent
        WHERE flow_id=? AND ticket_hash=? AND provider_proof=? AND decision='pending' AND expires_at_ms>?`)
        .get(flow.flowId, key, provider, now()) as PendingRow | undefined;
      if (!record) return refuse();
      const { binding, sessionCreatedAt } = JSON.parse(record.snapshot) as PendingSnapshot;
      if (!binding || !stableId(binding.ref) || !Number.isSafeInteger(sessionCreatedAt) ||
          binding.subject !== flow.subject || binding.client !== flow.client || binding.resource !== resource ||
          !stableId(binding.account)) return refuse();
      if (accept) {
        const account = await authority.verifiedAccountForSubject(flow.subject);
        if (!account || account !== binding.account) return refuse();
        const current = await inspectTarget(authority, binding.account, pinSelection(binding));
        if (current.membershipEpoch !== binding.membershipEpoch || current.lifetimeId !== binding.lifetimeId) return refuse();
      }
      return immediate<Outcome>(db, () => {
        const at = now();
        session(db, flow, at, sessionCreatedAt);
        // One SQLite serialization point even across processes. Same valid
        // confirmation after a dropped response never produces a second ref.
        const won = db.prepare(`UPDATE patchboard_page_first_consent_intent
          SET decision=? WHERE flow_id=? AND ticket_hash=? AND provider_proof=? AND snapshot=?
            AND decision='pending' AND expires_at_ms>?`)
          .run(accept ? "confirmed" : "declined", flow.flowId, key, provider, record.snapshot, at);
        if (won.changes !== 1) return refuse();
        return accept ? { kind: "confirmed", binding: Object.freeze(binding), scopes: flow.scopes } : { kind: "declined" };
      });
    },
  };
}
