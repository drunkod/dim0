import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { createPersonalPageReadHttp, VerifiedPageReadGrant } from "./personal-page-http.ts";
import type { createNativePersonalPageSave } from "../personal-page-native-save.ts";
import { type Receipt } from "../page-private-contract.ts";

const SCOPE = "page:personalize";
// Spell both hex cases out: SDK JSON Schema export does not preserve RegExp flags.
const uuid = /^[A-Fa-f0-9]{8}(?:-[A-Fa-f0-9]{4}){3}-[A-Fa-f0-9]{12}$/;
const canvasId = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const nonEmpty = (v: unknown) => typeof v === "string" && v.trim().length > 0;
const matches = (v: unknown, pattern: RegExp) => typeof v === "string" && pattern.test(v);
const keys = ["grantId", "grantVersion", "subjectId", "clientId", "resource", "accountId", "boardId",
  "pageId", "layerId", "lifetimeId", "membershipEpoch", "expiresAtMs"] as const;

export const PERSONAL_PAGE_SAVE_TOOL = "save_personal_page";
export const personalPageSaveMcpInput = z.object({
  requestId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  expectedVersion: z.number().int().min(0).max(2147483647),
  membershipEpoch: z.string().regex(uuid),
  rules: z.object({ hideOptionalDescription: z.boolean(), meetingPlace: z.enum(["normal", "first"]) }).strict(),
}).strict();

type ReadHost = NonNullable<Parameters<typeof createPersonalPageReadHttp>[0]>;
type Authority = Pick<ReadHost, "resource" | "authorize" | "isLiveGrant" | "provider">;
type Save = NonNullable<ReturnType<typeof createNativePersonalPageSave>>;
const output = (value: object) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });
const failure = (kind: "denied" | "rejected" | "unknown") => ({
  ...output({ kind, code: { denied: "PAGE_SAVE_UNAVAILABLE", rejected: "PAGE_SAVE_REJECTED", unknown: "PAGE_SAVE_OUTCOME_UNKNOWN" }[kind] }),
  isError: true as const,
});

function pin(g: VerifiedPageReadGrant | null, resource: string): VerifiedPageReadGrant | null {
  if (!g || g.resource !== resource || !Array.isArray(g.tokenScopes) || g.tokenScopes.length !== 1 || g.tokenScopes[0] !== SCOPE ||
      ![g.grantId, g.subjectId, g.clientId].every(nonEmpty) ||
      !Number.isSafeInteger(g.grantVersion) || g.grantVersion < 1 ||
      !Number.isSafeInteger(g.expiresAtMs) || g.expiresAtMs <= Date.now() ||
      ![g.accountId, g.boardId, g.membershipEpoch, g.lifetimeId].every(v => matches(v, uuid)) ||
      !matches(g.pageId, canvasId) || !(g.layerId === null || matches(g.layerId, canvasId))) return null;
  const { grantId, grantVersion, subjectId, clientId, accountId, boardId, layerId, pageId,
    membershipEpoch, lifetimeId, expiresAtMs } = g;
  return Object.freeze({ grantId, grantVersion, subjectId, clientId, resource, accountId, boardId,
    layerId, pageId, membershipEpoch, lifetimeId, expiresAtMs, tokenScopes: Object.freeze([SCOPE]) });
}
const same = (a: VerifiedPageReadGrant, b: VerifiedPageReadGrant) => keys.every(k => a[k] === b[k]);

/** Unmounted, single-ingress-request MCP server, only for the Page Save pilot.
 * The caller must pass the original Fetch request and its existing verified
 * Page bearer host (canonical reply read included), never a user-supplied grant.
 * Build a fresh instance per transport request; never borrow the Board server,
 * generic Board grant fallback or a long-lived transport session. */
export async function createPersonalPageSaveMcp(
  request: Request,
  host?: Readonly<{ authority: Authority; save: Save }>,
  options?: Readonly<{ enabled?: boolean }>,
): Promise<McpServer | undefined> {
  if (options?.enabled !== true || !host || !nonEmpty(host.authority.resource) || request.signal.aborted) return;
  const { authority, save } = host;
  const resource = authority.resource;
  let bound: VerifiedPageReadGrant;
  try {
    const original = pin(await authority.authorize(request), resource);
    if (!original || request.signal.aborted || authority.isLiveGrant(original, SCOPE) !== true) return;
    bound = original;
  } catch { return; }

  const mcp = new McpServer({ name: "patchboard-personal-page", version: "0.1.0" });
  mcp.registerTool(PERSONAL_PAGE_SAVE_TOOL, {
    description: "Save the current participant's private Page presentation only. This never changes the Board or shared Applet. Use the same requestId only for an exact retry.",
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: personalPageSaveMcpInput,
  }, async (command, extra) => {
    const live = () => !request.signal.aborted && !extra.signal.aborted &&
      bound.expiresAtMs > Date.now() && authority.resource === resource && authority.isLiveGrant(bound, SCOPE) === true;
    try {
      if (!live() || command.membershipEpoch !== bound.membershipEpoch) return failure("denied");
      const verified = pin(await authority.authorize(request), resource);
      if (!verified || !same(verified, bound) || !live()) return failure("denied");
    } catch { return failure("denied"); }

    const { grantId, grantVersion, subjectId, clientId, expiresAtMs, tokenScopes,
      accountId, boardId, layerId, pageId, membershipEpoch, lifetimeId } = bound;
    try {
      const result = await save({ grantId, grantVersion, subjectId, clientId, resource,
        expiresAtMs, tokenScopes, binding: { accountId, boardId, layerId, pageId, membershipEpoch, lifetimeId } }, command);
      if (result.kind === "denied") return failure("denied"); // no admitted write
      if (result.kind === "unknown" || !live()) return failure("unknown");
      if (result.kind === "rejected") return failure("rejected"); // known not committed; no details
      if (!result.leaseReleased) return failure("unknown"); // do not suggest either rollback or successful delivery

      // Existing canonical READ does not reuse the Save permit or lease. It
      // revalidates the original Page and epoch before releasing private data.
      // A newer settings version is legitimate after an idempotent retry.
      const { requestId, membershipEpoch: receiptEpoch, version, changed } = result.receipt;
      if (receiptEpoch !== membershipEpoch || requestId !== command.requestId || typeof changed !== "boolean" ||
          version !== command.expectedVersion + Number(changed)) return failure("unknown");
      let reads = 0;
      let eligible = false;
      await authority.provider.read(bound, snapshot => {
        if (++reads !== 1 || !live() || snapshot.membershipEpoch !== membershipEpoch ||
            !Number.isSafeInteger(snapshot.version) || snapshot.version < version) return undefined;
        eligible = true;
        return undefined;
      });
      if (reads !== 1 || !eligible || !live()) return failure("unknown");
      const receipt: Receipt = { requestId, membershipEpoch: receiptEpoch, version, changed };
      return output({ kind: "committed", receipt }); // persistence receipt, not delivery acknowledgement
    } catch {
      return failure("unknown"); // a response/transport/authority failure does not prove rollback
    }
  });
  return mcp;
}
