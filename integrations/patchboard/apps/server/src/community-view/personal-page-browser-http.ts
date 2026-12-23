import type { DatabaseSync } from "node:sqlite";
import type { Db } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { deletionFenced } from "../account-adapters/account-deletion-fence.ts";
import { membership, sameAdmission, sameScope, snapshot, type Membership, type Snapshot } from "../page-private-contract.ts";
import { personalSettingsId, type PageBinding, type StorageTx } from "../personal-page-jazz-storage.ts";
import { readBoundSession } from "../private-auth/session-timestamps.ts";
import { discoverCurrentCanonicalPageLifetime, readCurrentCanonicalPageLifetime } from "./personal-page-binding.ts";

export const PERSONAL_PAGE_BROWSER_READ_PATH = "/patchboard-private/api/personal-page/browser/v1";
export const PERSONAL_PAGE_BROWSER_BOOTSTRAP_PATH = "/patchboard-private/api/personal-page/browser/bootstrap/v1";
export const PERSONAL_PAGE_EXPECTED_ACCOUNT_HEADER = "X-Expected-Account-Id";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const canvasId = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const privateHeaders = {
  "cache-control": "no-store",
  "cross-origin-resource-policy": "same-origin",
  "referrer-policy": "no-referrer",
  vary: "Cookie, X-Expected-Account-Id",
};
const deny = () => new Response(null, { status: 404, headers: privateHeaders });
const unavailable = (): never => { throw Error("PERSONAL_BROWSER_PAGE_UNAVAILABLE"); };
const id = (v: unknown, pattern: RegExp): v is string => typeof v === "string" && pattern.test(v);
const text = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 2048 &&
  v === v.trim() && !/[\u0000-\u001f\u007f]/.test(v);
type Location = Readonly<{ boardId: string; layerId: string | null }>;
type Target = Location & Readonly<{ pageId: string }>;
const hasPageTarget = (value: Location | Target): value is Target => "pageId" in value && typeof value.pageId === "string";
type Principal = Readonly<{ subject: string; sessionId: string; createdAtMs: number }>;
type NativeSession = Readonly<{
  user: Readonly<{ id: string }>;
  session: Readonly<{ id: string; userId: string; createdAt: Date | string }>;
}>;
/** Server-derived Page admission; never reconstructed from HTTP fields. */
export type BrowserPageDeliveryAdmission = Readonly<{
  binding: Readonly<PageBinding>;
  admitted: Membership;
}>;
export type BrowserPersonalPageRead = {
  (request: Request): Promise<Response | undefined>;
  verifyBufferedReadDelivery(request: Request, response: Response): boolean;
};
type BrowserReadOptions = Readonly<{
  enabled: true;
  publicOrigin: string;
  database: DatabaseSync;
  jazz: Db;
  /** Must be based on the verified actual ingress, never a reconstructed
   * URL/Host or arbitrary forwarded headers. Indexed per request by host. */
  verifySameOriginIngress(request: Request, publicOrigin: string): boolean;
  /** A Node emitter also needs trusted synchronous current Page/membership
   * authority. No callback means no permission to forward a buffered 200. */
  verifyCanonicalDelivery?(admission: BrowserPageDeliveryAdmission): boolean;
  /** Only the application's trusted native cookie verifier (Better Auth getSession).
   * Called with Cookie alone and fresh DB/no-refresh options, never bearer headers. */
  getSession(input: Readonly<{
    headers: Headers;
    query: Readonly<{ disableCookieCache: true; disableRefresh: true }>;
  }>): Promise<NativeSession | null>;
}>;
export type BrowserPersonalPageSnapshot = Snapshot & Readonly<{ lifetimeId: string }>;
export type BrowserPersonalPageBootstrap = Readonly<{
  accountId: string; boardId: string; canonicalPageId: string; layerId: string | null;
  lifetimeId: string; membershipEpoch: string;
}>;

function target(url: URL): Target | null {
  if (url.search.length > 320 || [...url.searchParams.keys()].some(k =>
    k !== "board_id" && k !== "page_id" && k !== "layer_id")) return null;
  const [boardId] = url.searchParams.getAll("board_id");
  const [pageId] = url.searchParams.getAll("page_id");
  const layers = url.searchParams.getAll("layer_id");
  const layerId = layers.length ? layers[0] : null;
  return url.searchParams.getAll("board_id").length === 1 && url.searchParams.getAll("page_id").length === 1 &&
    layers.length <= 1 && id(boardId, uuid) && id(pageId, canvasId) && (layerId === null || id(layerId, canvasId))
    ? Object.freeze({ boardId, pageId, layerId }) : null;
}

function bootstrapLocation(url: URL): Location | null {
  if (url.search.length > 224 || [...url.searchParams.keys()].some(k => k !== "board_id" && k !== "layer_id"))
    return null;
  const boards=url.searchParams.getAll("board_id"), layers=url.searchParams.getAll("layer_id");
  const boardId=boards[0], layerId=layers.length ? layers[0] : null;
  return boards.length===1 && layers.length<=1 && id(boardId,uuid) && (layerId===null || id(layerId,canvasId))
    ? Object.freeze({boardId,layerId}) : null;
}

function principal(value: NativeSession | null): Principal | null {
  if (!value || !text(value.user.id) || !text(value.session.id) || value.session.userId !== value.user.id) return null;
  const created = value.session.createdAt;
  const marker = created instanceof Date ? created.getTime() : typeof created === "string" ? Date.parse(created) : NaN;
  if (!Number.isSafeInteger(marker) || marker < 0 ||
      (typeof created === "string" && new Date(marker).toISOString() !== created)) return null;
  return Object.freeze({ subject: value.user.id, sessionId: value.session.id, createdAtMs: marker });
}

/** Read-only snapshot of the existing verified cross-reference, native session
 * and deletion fence. Do not provision/migrate a Jazz account during a poll. */
function liveAccount(db: DatabaseSync, p: Principal): string | null {
  if (db.isTransaction) return null;
  db.exec("BEGIN DEFERRED");
  try {
    if (deletionFenced(db, p.subject) || readBoundSession(db, p.sessionId, p.subject, Date.now())?.createdAt !== p.createdAtMs)
      return null;
    const rows = db.prepare("SELECT jazz_account_id FROM patchboard_jazz_identity WHERE auth_user_id=? LIMIT 2").all(p.subject);
    const accountId = rows[0]?.jazz_account_id;
    return rows.length === 1 && id(accountId, uuid) ? accountId : null;
  } finally { db.exec("ROLLBACK"); }
}

async function livePage(tx: StorageTx, accountId: string, selection: Location | Target) {
  const board = await tx.one(app.boards.where({ id: selection.boardId }));
  if (!board || board.id !== selection.boardId || board.visibility !== "private" || board.ownerId === accountId ||
      await tx.one(app.boardDeletionReceipts.where({ id: board.id }))) return unavailable();
  const rows = await tx.all(app.boardMembers.where({ boardId: board.id, userId: accountId }));
  const row = rows[0];
  if (rows.length !== 1 || !row || row.boardId !== board.id || row.userId !== accountId) return unavailable();
  const admitted = membership(row); // only Viewer/Editor; membership ID is the epoch
  const p = hasPageTarget(selection)
    ? await readCurrentCanonicalPageLifetime(tx, { accountId, ...selection })
    : await discoverCurrentCanonicalPageLifetime(tx, { accountId, ...selection });
  return { admitted, binding: { ...p, membershipEpoch: admitted.membershipEpoch } satisfies PageBinding };
}

async function readBrowserPage(jazz: Db, accountId: string, selection: Target): Promise<Readonly<{
  value: BrowserPersonalPageSnapshot;
  admission: BrowserPageDeliveryAdmission;
}>> {
  const first = await jazz.serializableTransaction(async tx => {
    const current = await livePage(tx, accountId, selection);
    const { binding: b } = current;
    const settings = await tx.one(app.pagePersonalSettings.where({ id: personalSettingsId(b) }));
    if (settings && (!sameScope(settings,b) || settings.lifetimeId !== b.lifetimeId ||
      settings.membershipEpoch !== b.membershipEpoch)) return unavailable();
    const view = snapshot(settings,b,b.membershipEpoch);
    if (view.version > 2147483647 || typeof view.rules.hideOptionalDescription !== "boolean" ||
        (view.rules.meetingPlace !== "normal" && view.rules.meetingPlace !== "first")) return unavailable();
    return { current, value: { ...view, lifetimeId: b.lifetimeId } };
  });
  await first.wait({ timeoutMs: 10000 });
  const second = await jazz.serializableTransaction(tx => livePage(tx, accountId, selection));
  await second.wait({ timeoutMs: 10000 });
  const a = first.value.current, b = second.value;
  if (!sameAdmission(a.admitted,b.admitted) || !sameScope(a.binding,b.binding) ||
      a.binding.layerId !== b.binding.layerId || a.binding.lifetimeId !== b.binding.lifetimeId) return unavailable();
  return {
    value: first.value.value,
    admission: Object.freeze({
      binding: Object.freeze({ ...b.binding }),
      admitted: Object.freeze({ ...b.admitted }),
    }),
  };
}

async function readBrowserBootstrap(jazz: Db, accountId: string, selection: Location) {
  const first = await jazz.serializableTransaction(tx => livePage(tx, accountId, selection));
  await first.wait({ timeoutMs: 10000 });
  const a = first.value;
  // Do not silently adopt a different saved Page or lifetime during a read.
  const second = await jazz.serializableTransaction(tx => livePage(tx, accountId, selection));
  await second.wait({ timeoutMs: 10000 });
  const b = second.value;
  if (!sameAdmission(a.admitted,b.admitted) || !sameScope(a.binding,b.binding) ||
      a.binding.layerId !== b.binding.layerId || a.binding.lifetimeId !== b.binding.lifetimeId) return unavailable();
  const binding=Object.freeze({...b.binding}), admitted=Object.freeze({...b.admitted});
  const value: BrowserPersonalPageBootstrap = Object.freeze({
    accountId:binding.accountId, boardId:binding.boardId, canonicalPageId:binding.pageId,
    layerId:binding.layerId, lifetimeId:binding.lifetimeId, membershipEpoch:binding.membershipEpoch,
  });
  return {value,admission:Object.freeze({binding,admitted})};
}

/** Standalone OFF-by-default first-party Read. No MCP claims, tokens, scope,
 * Save, Watch, Board mutation, account provisioning or cache revalidation. */
export function createPersonalPageBrowserRead(options?: BrowserReadOptions): BrowserPersonalPageRead | undefined {
  return createBrowserEndpoint(false,options);
}

/** Scope disclosure is deliberately not a stock product route. A host must
 * additionally provide actual loopback ingress and a synchronous trusted
 * canonical delivery fence; feature flags alone confer no authority. */
export function createPersonalPageBrowserBootstrap(options?: BrowserReadOptions): BrowserPersonalPageRead | undefined {
  if (process.env.NODE_ENV !== "test" || process.env.DIM0_TEST_PAGE_COOKIE_BOOTSTRAP !== "1" ||
      typeof options?.verifyCanonicalDelivery !== "function") return undefined;
  return createBrowserEndpoint(true,options);
}

function createBrowserEndpoint(bootstrap: boolean, options?: BrowserReadOptions): BrowserPersonalPageRead | undefined {
  if (options?.enabled !== true || typeof options.verifySameOriginIngress !== "function" ||
      typeof options.getSession !== "function") return undefined;
  let publicOrigin: string;
  try {
    const url = new URL(options.publicOrigin);
    if (url.origin !== options.publicOrigin || (url.protocol !== "https:" && url.protocol !== "http:") ||
        (bootstrap && (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port))) return undefined;
    publicOrigin = url.origin;
  } catch { return undefined; }
  const { database, jazz, getSession, verifySameOriginIngress, verifyCanonicalDelivery } = options;
  const buffered = new WeakMap<Response, Readonly<{
    request: Request;
    principal: Principal;
    account: string;
    admission: BrowserPageDeliveryAdmission;
  }>>();
  const read = async (request: Request): Promise<Response | undefined> => {
    const url = new URL(request.url);
    if (url.pathname !== (bootstrap ? PERSONAL_PAGE_BROWSER_BOOTSTRAP_PATH : PERSONAL_PAGE_BROWSER_READ_PATH)) return undefined;
    try {
      const origin = request.headers.get("origin"), site = request.headers.get("sec-fetch-site");
      const cookie = request.headers.get("cookie");
      if (request.method !== "GET" || request.signal.aborted || request.headers.has("authorization") ||
          url.origin !== publicOrigin || url.username || url.password || url.hash ||
          (origin !== null && origin !== publicOrigin) || (site !== null && site !== "same-origin") ||
          (origin !== publicOrigin && site !== "same-origin") || !cookie || cookie.length > 16384 ||
          verifySameOriginIngress(request,publicOrigin) !== true) return deny();
      const selection = bootstrap ? bootstrapLocation(url) : target(url);
      const expectedAccount = request.headers.get(PERSONAL_PAGE_EXPECTED_ACCOUNT_HEADER);
      // A stale-context precondition, not an identity claim or a selector.
      if (!selection || !id(expectedAccount, uuid) || expectedAccount !== expectedAccount.toLowerCase()) return deny();
      const p = principal(await getSession({ headers: new Headers({ cookie }),
        query: { disableCookieCache: true, disableRefresh: true } }));
      if (!p || request.signal.aborted) return deny();
      const account = liveAccount(database,p);
      if (account !== expectedAccount) return deny();
      const { value, admission } = hasPageTarget(selection) ? await readBrowserPage(jazz,account,selection) :
        await readBrowserBootstrap(jazz,account,selection);
      // Recheck the exact verified principal and its live mapping immediately
      // before returning JSON. An HTTP adapter that buffers must check again.
      if (request.signal.aborted || request.headers.get(PERSONAL_PAGE_EXPECTED_ACCOUNT_HEADER) !== expectedAccount ||
          liveAccount(database,p) !== expectedAccount) return deny();
      const response = Response.json(value,{ headers: privateHeaders });
      buffered.set(response,Object.freeze({request,principal:p,account:expectedAccount,admission}));
      return response;
    } catch { return deny(); }
  };
  return Object.freeze(Object.assign(read,{
    verifyBufferedReadDelivery(request: Request, response: Response): boolean {
      const proof = buffered.get(response);
      buffered.delete(response);
      if (!proof || proof.request !== request || !verifyCanonicalDelivery) return false;
      try {
        return !request.signal.aborted &&
          request.headers.get(PERSONAL_PAGE_EXPECTED_ACCOUNT_HEADER) === proof.account &&
          liveAccount(database,proof.principal) === proof.account &&
          verifyCanonicalDelivery(proof.admission) === true &&
          !request.signal.aborted && liveAccount(database,proof.principal) === proof.account;
      } catch { return false; }
    },
  }));
}
