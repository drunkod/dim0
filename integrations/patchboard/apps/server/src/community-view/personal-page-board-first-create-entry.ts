import { z } from "zod";
import { CanvasPatchCommitUnknown } from "../canvas-commit-identity.ts";
import { CanvasPatchRequestConflict } from "../canvas-versioned-patch.ts";
import { CanvasConflict, CanvasHierarchyConflict, CanvasInvalid, CanvasPermissionDenied, canvasEntityIdPattern } from "../canvas-entity-service.ts";
import { PageCanonicalUnavailable } from "./canonical-page.ts";
import { PageLifetimeUnavailable } from "./personal-page-binding.ts";
import { boardPageFirstCreateResponse } from "./personal-page-board-first-create-response.ts";

export const BOARD_PAGE_FIRST_CREATE_PATH = "/patchboard-private/api/canvas/community-page/first-create";
const MAX_BODY_BYTES = 128_000;
const command = z.object({
  board_id: z.string().uuid(),
  layer_id: z.string().regex(canvasEntityIdPattern).nullable(),
  markdown: z.string().max(16_000),
  request_id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
}).strict();

type HistoricalBirth = Readonly<{
  kind: "historical_commit"; receiptId: string; pageId: string; bornLifetimeId: string; replayed: boolean;
}>;
type BirthWithReceipt = (
  scope: Readonly<{ accountId: string; boardId: string; layerId: string | null }>,
  input: Readonly<{ markdown: string; requestId: string }>,
  controls: Readonly<{ beforeWriteSubmit: () => void }>,
) => Promise<HistoricalBirth>;
export type BoardPageFirstCreateEntry = (
  request: Request, actor: Readonly<{ accountId: string; beforeWriteSubmit: () => void }>,
) => Promise<Response>;
export class BoardPageFirstCreateAdmissionEnded extends Error {}

class BodyTooLarge extends Error {}
async function readJson(request: Request): Promise<unknown> {
  const size = request.headers.get("content-length");
  if (size !== null) {
    if (!/^[0-9]+$/.test(size)) throw new SyntaxError("Invalid content length");
    if (Number(size) > MAX_BODY_BYTES) throw new BodyTooLarge();
  }
  if (!request.body) throw new SyntaxError("Missing request body");
  const reader = request.body.getReader(), decoder = new TextDecoder("utf-8", {fatal:true});
  let bytes = 0, text = "";
  try {
    for (;;) {
      const current = await reader.read();
      if (current.done) break;
      bytes += current.value.byteLength;
      if (bytes > MAX_BODY_BYTES) throw new BodyTooLarge();
      text += decoder.decode(current.value,{stream:true});
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch (error) {
    void reader.cancel().catch(() => undefined);
    throw error;
  } finally { reader.releaseLock(); }
}

function json(body: object, status: number, extra: Record<string,string> = {}): Response {
  return Response.json(body,{status,headers:{
    "cache-control":"no-store", "referrer-policy":"no-referrer", ...extra,
  }});
}

/** One optional server-owned capability, absent in stock launch. Calling this
 * factory does not activate any route: a future operator composition must
 * supply the same-store receipt-aware birth and existing Board dispatcher lease.
 * No ordinary note route is a fallback. */
export function createBoardPageFirstCreateEntry(
  options?: Readonly<{ enabled: boolean; publicOrigin: string; birth: BirthWithReceipt }>,
): BoardPageFirstCreateEntry | undefined {
  if (options?.enabled !== true) return undefined;
  const { publicOrigin, birth } = options;
  return async (request, actor) => {
    const url = new URL(request.url);
    if (url.origin !== publicOrigin || url.pathname !== BOARD_PAGE_FIRST_CREATE_PATH || url.search ||
        request.headers.get("origin") !== publicOrigin || request.headers.has("authorization") ||
        !z.string().uuid().safeParse(actor.accountId).success ||
        request.headers.get("x-expected-account-id") !== actor.accountId)
      return boardPageFirstCreateResponse({kind:"unavailable"});
    if (request.method !== "POST") return json({error:"METHOD_NOT_ALLOWED"},405,{allow:"POST"});
    if (request.headers.get("content-type")?.split(";",1)[0]?.trim().toLowerCase() !== "application/json")
      return json({error:"UNSUPPORTED_MEDIA_TYPE"},415);
    let parsed;
    try { parsed = command.safeParse(await readJson(request)); }
    catch (error) {
      return error instanceof BodyTooLarge ? json({error:"PAYLOAD_TOO_LARGE"},413) :
        boardPageFirstCreateResponse({kind:"invalid"});
    }
    if (!parsed.success) return boardPageFirstCreateResponse({kind:"invalid"});
    const {board_id,layer_id,markdown,request_id} = parsed.data;
    try {
      actor.beforeWriteSubmit();
      const result = await birth({accountId:actor.accountId,boardId:board_id,layerId:layer_id},
        {markdown,requestId:request_id},{beforeWriteSubmit:actor.beforeWriteSubmit});
      return json({kind:result.kind,receiptId:result.receiptId,pageId:result.pageId,
        bornLifetimeId:result.bornLifetimeId,replayed:result.replayed},result.replayed ? 200 : 201);
    } catch (error) {
      if (error instanceof CanvasPatchCommitUnknown)
        return boardPageFirstCreateResponse({kind:"outcome_unknown",readBeforeRetry:true});
      if (error instanceof CanvasPatchRequestConflict || error instanceof PageLifetimeUnavailable ||
          error instanceof CanvasConflict || error instanceof CanvasHierarchyConflict)
        return boardPageFirstCreateResponse({kind:"conflict"});
      if (error instanceof CanvasPermissionDenied || error instanceof PageCanonicalUnavailable ||
          error instanceof BoardPageFirstCreateAdmissionEnded)
        return boardPageFirstCreateResponse({kind:"unavailable"});
      if (error instanceof CanvasInvalid || error instanceof z.ZodError)
        return boardPageFirstCreateResponse({kind:"invalid"});
      // Outer Board dispatcher handles unknown infrastructure failures as 503;
      // retaining the native account lease is not an implicit rollback.
      throw error;
    }
  };
}
