import type { Db } from "jazz-tools";
import { createPersonalPageProvider, type VerifiedPersonalPageGrant } from "../personal-page-provider.ts";
import type { readOriginalPageConsent } from "../private-auth/page-oauth-consent-adapter.ts";
import type {
  createPersonalPageReadHttp, PageWatchAddress, PersonalPageWatchPort, VerifiedPageReadGrant,
} from "./personal-page-http.ts";

type Host = NonNullable<Parameters<typeof createPersonalPageReadHttp>[0]>;
type Original = NonNullable<ReturnType<typeof readOriginalPageConsent>>;
const SCOPE = "page:personalize";
const OFFLINE = "offline_access";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const canvasId = /^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;

/** Already verified server credential. grantId is the durable original Page
 * consent reference in this pilot, not an ordinary Board grant or route parameter. */
export type VerifiedPagePilotCredential = Readonly<Pick<VerifiedPageReadGrant,
  "grantId" | "grantVersion" | "subjectId" | "clientId" | "resource" | "expiresAtMs" | "tokenScopes">>;
export interface PageReadPilotAuthority {
  readonly resource: string;
  verifyPageCredential(request: Request): Promise<VerifiedPagePilotCredential | null>;
  readOriginalPageConsent(ref: string): Original | null;
  /** Check live exact Page grant + original association under authoritative durable
   * read. Deny pending/revoked/deletion-fenced/mismatched version; don't use board scopes. */
  isCurrentPageGrant(address: PageWatchAddress): boolean;
  readonly addressedWatch?: PersonalPageWatchPort;
}

function scopes(value: unknown): readonly string[] | null {
  if (!Array.isArray(value)) return null;
  const list = [...value];
  return list.includes(SCOPE) && new Set(list).size === list.length &&
    list.every(s => s === SCOPE || s === OFFLINE) ? Object.freeze(list) : null;
}
const matches = (v: unknown, pattern: RegExp) => typeof v === "string" && pattern.test(v);
const text = (v: unknown) => typeof v === "string" && v.trim().length > 0;
const time = (ms: unknown) => typeof ms === "number" && Number.isSafeInteger(ms) && ms > Date.now();
const version = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

function addressOf(g: PageWatchAddress): PageWatchAddress {
  const { grantId, grantVersion, subjectId, clientId, resource, accountId, boardId, pageId,
    layerId, membershipEpoch, lifetimeId } = g;
  return Object.freeze({ grantId, grantVersion, subjectId, clientId, resource, accountId, boardId, pageId,
    layerId, membershipEpoch, lifetimeId });
}
const keys = ["grantId","grantVersion","subjectId","clientId","resource","accountId","boardId","pageId",
  "layerId","membershipEpoch","lifetimeId"] as const;
const same = (a: PageWatchAddress, b: PageWatchAddress) => keys.every(k => a[k] === b[k]);
const hasCredential = (g: VerifiedPersonalPageGrant): g is VerifiedPageReadGrant =>
  "expiresAtMs" in g && time(g.expiresAtMs) && "tokenScopes" in g && scopes(g.tokenScopes) !== null;

/** Unmounted, read-only host. No provider mint/resume, refresh, Save or Board
 * fallback. An environment flag or caller-supplied grant cannot supply authority. */
export function createVerifiedPageReadPilotHost(
  db: Db, authority?: PageReadPilotAuthority, options?: Readonly<{ enabled?: boolean }>,
): Host | undefined {
  if (options?.enabled !== true || !authority || !text(authority.resource)) return undefined;
  const verifiedAuthority = authority;
  const { resource, addressedWatch } = verifiedAuthority;
  const valid = (g: PageWatchAddress) => g.resource === resource && matches(g.grantId, uuid) &&
    version(g.grantVersion) && text(g.subjectId) && text(g.clientId) &&
    [g.accountId,g.boardId,g.membershipEpoch,g.lifetimeId].every(v => matches(v, uuid)) &&
    matches(g.pageId, canvasId) && (g.layerId === null || matches(g.layerId, canvasId));

  function readLiveOrigin(g: PageWatchAddress): readonly string[] | null {
    if (!valid(g)) return null;
    try {
      const row = verifiedAuthority.readOriginalPageConsent(g.grantId);
      const old = row?.binding;
      if (!old || old.ref !== g.grantId || old.subject !== g.subjectId || old.client !== g.clientId ||
          old.resource !== g.resource || old.account !== g.accountId || old.board !== g.boardId ||
          old.page !== g.pageId || old.layerId !== g.layerId || old.membershipEpoch !== g.membershipEpoch ||
          old.lifetimeId !== g.lifetimeId) return null;
      const approved = scopes(row?.scopes);
      return approved && verifiedAuthority.isCurrentPageGrant(addressOf(g)) === true ? approved : null;
    } catch { return null; }
  }
  function isLiveGrant(g: VerifiedPageReadGrant, scope: "page:personalize"): boolean {
    const requested = scopes(g.tokenScopes);
    if (scope !== SCOPE || !time(g.expiresAtMs) || !requested) return false;
    const live = readLiveOrigin(g);
    return live !== null && requested.every(s => live.includes(s));
  }

  return {
    resource, isLiveGrant,
    async authorize(request) {
      try {
        const c = await verifiedAuthority.verifyPageCredential(request);
        if (!c || !matches(c.grantId, uuid) || !time(c.expiresAtMs) || c.resource !== resource ||
            !version(c.grantVersion) || !text(c.subjectId) || !text(c.clientId)) return null;
        const tokenScopes = scopes(c.tokenScopes);
        if (!tokenScopes) return null;
        const old = verifiedAuthority.readOriginalPageConsent(c.grantId)?.binding;
        if (!old) return null;
        const { grantId, grantVersion, subjectId, clientId, expiresAtMs } = c;
        const grant: VerifiedPageReadGrant = Object.freeze({ grantId, grantVersion, subjectId, clientId, resource,
          accountId:old.account, boardId:old.board, layerId:old.layerId, pageId:old.page,
          membershipEpoch:old.membershipEpoch, lifetimeId:old.lifetimeId, expiresAtMs, tokenScopes });
        return isLiveGrant(grant, SCOPE) ? grant : null;
      } catch { return null; }
    },
    provider: {
      async read(g, reply) {
        if (!hasCredential(g) || !isLiveGrant(g, SCOPE)) throw Error("PAGE_READ_UNAVAILABLE");
        const grant = Object.freeze({ ...addressOf(g), expiresAtMs:g.expiresAtMs, tokenScopes:Object.freeze([...g.tokenScopes]) });
        const provider = createPersonalPageProvider(db, {
          assertLiveGrant(it, scope) {
            if (!same(it, grant) || !isLiveGrant(grant, scope)) throw Error("PAGE_READ_UNAVAILABLE");
          },
        }, { enabled:true }); // no write fence supplied
        if (!provider) throw Error("PAGE_READ_UNAVAILABLE");
        await provider.read(grant, snapshot => {
          if (!isLiveGrant(grant, SCOPE)) throw Error("PAGE_READ_UNAVAILABLE");
          return reply(snapshot);
        });
      },
    },
    ...(addressedWatch ? { watch: {
      subscribe(address, observer) {
        const pinned = addressOf(address);
        if (!readLiveOrigin(pinned)) throw Error("PAGE_WATCH_UNAVAILABLE");
        let active = true;
        let dispose: (() => void) | undefined;
        const finish = (terminal: boolean) => {
          if (!active) return;
          active = false;
          try { dispose?.(); } catch { /* don't affect another watcher */ }
          if (terminal) observer.terminal(pinned); // EOF, not delivery or attested revoke
        };
        const release = addressedWatch.subscribe(pinned, {
          change(notice) {
            if (!active || !same(pinned, notice)) return;
            if (readLiveOrigin(pinned)) observer.change(pinned);
            else finish(true);
          },
          terminal(notice) { if (active && same(pinned, notice)) finish(true); },
        });
        if (active) {
          dispose = release;
          if (!readLiveOrigin(pinned)) finish(true);
        } else {
          try { release(); } catch { /* synchronous terminal during registration */ }
        }
        return () => finish(false);
      },
    } satisfies PersonalPageWatchPort } : {}),
  };
}
