import { z } from "zod";
import { CanvasPermissionDenied, canvasEntityIdPattern } from "../canvas-entity-service.ts";
import { CanvasPatchRequestConflict } from "../canvas-versioned-patch.ts";
import { presentPageFirstCreateReadback } from "./personal-page-first-create-readback.ts";
import type { createPersonalPageFirstCreateReceiptReader } from "./personal-page-lifetime-birth.ts";

/** Contract path for a future Board ingress; this module does not register it. */
export const BOARD_PAGE_FIRST_CREATE_READBACK_PATH =
  "/patchboard-private/api/canvas/community-page/first-create/readback";
const MAX_BODY_BYTES = 128_000;
const receiptCommand = z.object({
  board_id: z.string().uuid(),
  layer_id: z.string().regex(canvasEntityIdPattern).nullable(),
  markdown: z.string().max(16_000),
  request_id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
}).strict();

type ReceiptReader = NonNullable<ReturnType<typeof createPersonalPageFirstCreateReceiptReader>>;
export type BoardPageReadbackActor = Readonly<{
  accountId: string;
  /** From the established Board ingress, not a request selector. */
  beforeRead: () => void;
}>;
type BoardPageReadbackEntry = (request: Request, actor: BoardPageReadbackActor) => Promise<Response>;

const unavailable = () => json({error:"PAGE_UNAVAILABLE"},404);
const invalid = () => json({error:"INVALID_PAGE_CONFIGURATION"},400);
const json = (body: object,status: number,extra: Record<string,string> = {}) => Response.json(body,{status,headers:{
  "cache-control":"no-store", "referrer-policy":"no-referrer", ...extra,
}});

class BodyTooLarge extends Error {}
async function readJson(request: Request): Promise<unknown> {
  const size = request.headers.get("content-length");
  if (size !== null) {
    if (!/^[0-9]+$/.test(size)) throw new SyntaxError("Invalid content length");
    if (Number(size) > MAX_BODY_BYTES) throw new BodyTooLarge();
  }
  if (!request.body) throw new SyntaxError("Missing request body");
  const reader = request.body.getReader(), decoder = new TextDecoder("utf-8",{fatal:true});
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

/** Unmounted read-only receipt adapter. POST keeps the original command out of
 * URLs; it does not submit that command. The eventual caller supplies already
 * verified Board authority and is responsible for final buffered delivery. */
export function createBoardPageFirstCreateReadbackEntry(
  options?: Readonly<{enabled: boolean; publicOrigin: string; readReceipt: ReceiptReader}>,
): BoardPageReadbackEntry | undefined {
  if (options?.enabled !== true) return undefined;
  const {publicOrigin,readReceipt} = options;
  return async (request,actor) => {
    const url = new URL(request.url);
    if (url.origin !== publicOrigin || url.pathname !== BOARD_PAGE_FIRST_CREATE_READBACK_PATH || url.search ||
        request.headers.get("origin") !== publicOrigin || request.headers.has("authorization") ||
        !z.string().uuid().safeParse(actor.accountId).success ||
        request.headers.get("x-expected-account-id") !== actor.accountId) return unavailable();
    if (request.method !== "POST") return json({error:"METHOD_NOT_ALLOWED"},405,{allow:"POST"});
    if (request.headers.get("content-type")?.split(";",1)[0]?.trim().toLowerCase() !== "application/json")
      return json({error:"UNSUPPORTED_MEDIA_TYPE"},415);
    const guard = () => {
      if (request.signal.aborted) throw new Error("Readback no longer admitted");
      actor.beforeRead();
    };
    try { guard(); } catch { return unavailable(); }
    let parsed;
    try { parsed = receiptCommand.safeParse(await readJson(request)); }
    catch (error) {
      return error instanceof BodyTooLarge ? json({error:"PAYLOAD_TOO_LARGE"},413) : invalid();
    }
    if (!parsed.success) return invalid();
    const {board_id,layer_id,markdown,request_id} = parsed.data;
    let evidence;
    try {
      guard();
      evidence = await readReceipt({accountId:actor.accountId,boardId:board_id,layerId:layer_id},
        {markdown,requestId:request_id},{beforeRead:guard});
    } catch (error) {
      try { guard(); } catch { return unavailable(); }
      if (error instanceof CanvasPermissionDenied) return unavailable();
      if (error instanceof CanvasPatchRequestConflict) return json({error:"REQUEST_ID_CONFLICT"},409);
      return json(presentPageFirstCreateReadback({kind:"outcome_unknown"}),503);
    }
    try { guard(); } catch { return unavailable(); }
    // A successful observation may still lack proof. Neither result closes
    // prior work, introduces a live grant, or instructs an automatic retry.
    return json(presentPageFirstCreateReadback(evidence),200);
  };
}
