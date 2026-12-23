import type { createPersonalPageProvider, VerifiedPersonalPageGrant } from "../personal-page-provider.ts";
import type { Snapshot } from "../page-private-contract.ts";

export const PERSONAL_PAGE_READ_PATH = "/patchboard-private/api/personal-page/v1";
export const PERSONAL_PAGE_WATCH_PATH = "/patchboard-private/api/personal-page/v1/watch";
const SCOPE = "page:personalize";
const headers = { "cache-control": "no-store", vary: "Authorization, Cookie" };
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const canvasId = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;

type ReadPort = Pick<NonNullable<ReturnType<typeof createPersonalPageProvider>>, "read">;
export type VerifiedPageReadGrant = VerifiedPersonalPageGrant & Readonly<{
  expiresAtMs: number; tokenScopes: readonly string[];
}>;
export type PageWatchAddress = Readonly<Pick<VerifiedPageReadGrant,
  "grantId" | "grantVersion" | "subjectId" | "clientId" | "resource" | "accountId" | "boardId" |
  "layerId" | "pageId" | "membershipEpoch" | "lifetimeId">>;
const addressKeys = ["grantId", "grantVersion", "subjectId", "clientId", "resource", "accountId",
  "boardId", "layerId", "pageId", "membershipEpoch", "lifetimeId"] as const;
const same = (a: PageWatchAddress, b: PageWatchAddress) => addressKeys.every(k => a[k] === b[k]);
export interface PersonalPageWatchPort {
  /** Attach to this exact private address only. Notify with reliable addressed hints,
   * not Board firehose events or trusted copies of settings. Terminal is not a receipt. */
  subscribe(address: PageWatchAddress, observer: Readonly<{
    change(address: PageWatchAddress): void; terminal(address: PageWatchAddress): void;
  }>): () => void;
}
type Host = Readonly<{
  resource: string;
  // Resolve only cryptographically/authoritatively verified Page credentials AND
  // their immutable original binding. Never return an authority derived from URL/body.
  authorize(request: Request): Promise<VerifiedPageReadGrant | null>;
  /** Trusted, synchronous check of this exact admitted grant/version and
   * original recipient binding. An indeterminate check must not allow output. */
  isLiveGrant(grant: VerifiedPageReadGrant, scope: "page:personalize"): boolean;
  provider: ReadPort;
  watch?: PersonalPageWatchPort;
}>;
const closed = () => new Response(null, { status: 404, headers });
const matches = (v: unknown, pattern: RegExp) => typeof v === "string" && pattern.test(v);
function pin(g: VerifiedPageReadGrant, resource: string): VerifiedPageReadGrant | null {
  const scopes = Array.isArray(g.tokenScopes) ? [...g.tokenScopes] : null;
  if (!resource || g.resource !== resource || !Number.isSafeInteger(g.grantVersion) || g.grantVersion < 1 ||
      !Number.isSafeInteger(g.expiresAtMs) || g.expiresAtMs <= Date.now() ||
      ![g.grantId, g.subjectId, g.clientId].every(v => typeof v === "string" && v.trim().length > 0) ||
      ![g.accountId, g.boardId, g.membershipEpoch, g.lifetimeId].every(v => matches(v, uuid)) ||
      !matches(g.pageId, canvasId) || !(g.layerId === null || matches(g.layerId, canvasId)) ||
      !scopes || !scopes.includes(SCOPE) || new Set(scopes).size !== scopes.length ||
      !scopes.every(s => s === SCOPE || s === "offline_access")) return null;
  const { grantId, grantVersion, subjectId, clientId, accountId, boardId, layerId, pageId,
    membershipEpoch, lifetimeId, expiresAtMs } = g;
  return Object.freeze({ grantId, grantVersion, subjectId, clientId, resource, accountId, boardId, layerId, pageId,
    membershipEpoch, lifetimeId, expiresAtMs, tokenScopes: Object.freeze(scopes) });
}
const live = (h: Host, g: VerifiedPageReadGrant) =>
  g.expiresAtMs > Date.now() && h.isLiveGrant(g, SCOPE) === true;
async function read(h: Host, g: VerifiedPageReadGrant): Promise<Snapshot> {
  if (!live(h, g)) throw Error("PAGE_READ_UNAVAILABLE");
  let value: Snapshot | undefined;
  let calls = 0;
  await h.provider.read(g, snapshot => {
    if (++calls !== 1 || !live(h, g) || snapshot.membershipEpoch !== g.membershipEpoch ||
        !Number.isSafeInteger(snapshot.version) || snapshot.version < 0 || snapshot.version > 2147483647 ||
        typeof snapshot.rules?.hideOptionalDescription !== "boolean" ||
        (snapshot.rules.meetingPlace !== "normal" && snapshot.rules.meetingPlace !== "first"))
      throw Error("PAGE_READ_UNAVAILABLE");
    value = { membershipEpoch: g.membershipEpoch, version: snapshot.version,
      rules: { hideOptionalDescription: snapshot.rules.hideOptionalDescription, meetingPlace: snapshot.rules.meetingPlace } };
    return undefined;
  });
  if (!value || calls !== 1 || !live(h, g)) throw Error("PAGE_READ_UNAVAILABLE");
  return value;
}

function watch(h: Host, port: PersonalPageWatchPort, g: VerifiedPageReadGrant, abort: AbortSignal) {
  const { grantId, grantVersion, subjectId, clientId, resource, accountId, boardId, layerId, pageId,
    membershipEpoch, lifetimeId } = g;
  const address = Object.freeze({ grantId, grantVersion, subjectId, clientId, resource, accountId, boardId,
    layerId, pageId, membershipEpoch, lifetimeId });
  let active = true, dirty = true, demand = false, reading = false;
  let previous: number | undefined;
  let control: ReadableStreamDefaultController<Uint8Array> | undefined;
  let unsubscribe: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const encoder = new TextEncoder();
  const finish = (close: boolean) => {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    abort.removeEventListener("abort", onAbort);
    try { unsubscribe?.(); } catch { /* private transport cleanup must not affect another stream */ }
    if (close) control?.close();
  };
  const onAbort = () => finish(true);
  async function pump(): Promise<void> {
    if (!active || !demand || !dirty || reading) return;
    reading = true;
    try {
      do {
        dirty = false;
        const { version } = await read(h, g);
        if (!active) return;
        if (!live(h, g) || (previous !== undefined && version < previous)) { finish(true); return; }
        if (version === previous) continue;
        previous = version;
        demand = false;
        // Versions are hints only. Clients must reread through authorized GET.
        control?.enqueue(encoder.encode(`event: page-version\ndata: ${JSON.stringify({ version })}\n\n`));
      } while (active && demand && dirty);
    } catch { finish(true); }
    finally { reading = false; }
  }
  const expiry = () => {
    const ms = g.expiresAtMs - Date.now();
    if (ms <= 0) finish(true);
    else timer = setTimeout(expiry, Math.min(ms, 2_147_483_647));
  };
  const stream = new ReadableStream<Uint8Array>({
    start(controller) { control = controller; },
    pull() { demand = true; return pump(); },
    cancel() { finish(false); },
  }, { highWaterMark: 0 });
  if (abort.aborted) { finish(true); return null; }
  abort.addEventListener("abort", onAbort, { once: true });
  try {
    const detach = port.subscribe(address, {
      change(a) { if (active && same(address, a)) { dirty = true; void pump(); } },
      terminal(a) { if (active && same(address, a)) finish(true); },
    });
    if (active) unsubscribe = detach;
    else detach(); // Terminal may be observed synchronously in subscribe.
    if (!active || !live(h, g)) { finish(true); return null; }
    expiry();
    return active ? stream : null;
  } catch { finish(true); return null; }
}

type PageFetch = ((request: Request) => Promise<Response | undefined>) & Readonly<{
  /** A Node emitter must call this after the final await. Only the exact Read
   * Response and originating Request may consume the local one-shot proof. */
  verifyBufferedReadDelivery?(response: Response, request: Request): boolean;
}>;

/** Unmounted server seam. Returns undefined for every unrelated path, leaving
 * Board/Applet/ordinary auth routes untouched. No Save, scope mint or delivery ACK. */
export function createPersonalPageReadHttp(host?: Host, options?: Readonly<{ enabled?: boolean }>): PageFetch {
  const pendingDelivery = new WeakMap<Response, Readonly<{ request: Request; grant: VerifiedPageReadGrant }>>();
  const handle = async (request: Request): Promise<Response | undefined> => {
    const url = new URL(request.url);
    const isWatch = url.pathname === PERSONAL_PAGE_WATCH_PATH;
    if (!isWatch && url.pathname !== PERSONAL_PAGE_READ_PATH) return undefined;
    if (options?.enabled !== true || !host || request.method !== "GET" ||
        url.search || request.signal.aborted || (isWatch && !host.watch)) return closed();
    try {
      const resolved = await host.authorize(request);
      const grant = resolved && pin(resolved, host.resource);
      if (!grant || request.signal.aborted) return closed();
      const snapshot = await read(host, grant);
      if (request.signal.aborted || !live(host, grant)) return closed();
      if (!isWatch) {
        const response = Response.json(snapshot, { headers });
        pendingDelivery.set(response, { request, grant });
        return response;
      }
      // Bind first, then reread on first pull to cover changes since preflight.
      const stream = host.watch && watch(host, host.watch, grant, request.signal);
      return stream ? new Response(stream, { headers: { ...headers, "content-type": "text/event-stream; charset=utf-8",
        "x-accel-buffering": "no" } }) : closed();
    } catch { return closed(); }
  };
  return Object.freeze(Object.assign(handle, {
    verifyBufferedReadDelivery(response: Response, request: Request): boolean {
      const proof = pendingDelivery.get(response);
      if (!proof || proof.request !== request || !host) return false;
      pendingDelivery.delete(response);
      // Re-read the pinned authority, not the current URL, headers or a freshly
      // authorized replacement. No await here and no proof in the wire response.
      try { return !request.signal.aborted && live(host, proof.grant); }
      catch { return false; }
    },
  }));
}
