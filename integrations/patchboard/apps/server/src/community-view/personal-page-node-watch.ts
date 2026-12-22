import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable, type Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { PERSONAL_PAGE_WATCH_PATH, type createPersonalPageReadHttp } from "./personal-page-http.ts";

type WatchHttp = ReturnType<typeof createPersonalPageReadHttp>;
const STREAM_TYPE = "text/event-stream; charset=utf-8";
const replyHeaders = { "cache-control": "no-store", vary: "Authorization, Cookie" };

/** Preserve supplied Page-version bytes, using Node's Writable backpressure.
 * Explicitly cancel an outstanding Web read on abort even if the source ignores
 * the Fetch request signal. No response buffering or event synthesis. */
export async function pipePageWatchBody(
  body: ReadableStream<Uint8Array>, out: Writable, signal: AbortSignal,
): Promise<void> {
  const reader = body.getReader();
  let end = false, canceled = false;
  const cancel = () => {
    if (end || canceled) return;
    canceled = true;
    void reader.cancel().catch(() => undefined);
  };
  async function* bytes() {
    while (!signal.aborted) {
      const item = await reader.read();
      if (item.done) { end = true; return; }
      if (signal.aborted) return;
      yield item.value;
    }
  }
  signal.addEventListener("abort", cancel, { once: true });
  if (signal.aborted) cancel();
  try {
    await pipeline(Readable.from(bytes(), { objectMode: false, highWaterMark: 1 }), out, { signal });
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}

function denied(out: ServerResponse) {
  out.writeHead(404, replyHeaders);
  out.end();
}
function discard(body: ReadableStream<Uint8Array> | null | undefined) {
  if (body && !body.locked) void body.cancel().catch(() => undefined);
}

/** Unmounted Node HTTP bridge. Match the exact GET only and leave every other
 * dispatch untouched. configuredOrigin is trusted server configuration, never
 * Host/forwarded/query input. Credentials are carried opaquely to the existing
 * Fetch handler; this layer does not authenticate or choose a Page recipient. */
export function createNodePersonalPageWatch(
  handle: WatchHttp, configuredOrigin: string,
): (req: IncomingMessage, out: ServerResponse) => Promise<boolean> {
  const origin = new URL(configuredOrigin);
  if (!["http:", "https:"].includes(origin.protocol) || origin.username || origin.password ||
      origin.pathname !== "/" || origin.search || origin.hash) throw Error("PAGE_WATCH_ORIGIN_INVALID");
  const url = new URL(PERSONAL_PAGE_WATCH_PATH, origin);
  return async (req, out) => {
    if (req.method !== "GET" || req.url !== PERSONAL_PAGE_WATCH_PATH) return false;
    const controller = new AbortController();
    const abort = () => controller.abort();
    const onClose = () => { if (!out.writableFinished) abort(); };
    req.once("aborted", abort);
    out.once("close", onClose);
    out.once("error", abort);
    let response: Response | undefined;
    try {
      if (req.aborted || out.destroyed) return true;
      const headers = new Headers();
      // Leave both credential values opaque; do not promote forwarding headers
      // or assume cookie/token validity here.
      for (const key of ["authorization", "cookie", "accept"] as const) {
        const value = req.headers[key];
        if (typeof value === "string") headers.set(key, value);
      }
      response = await handle(new Request(url, { method: "GET", headers, signal: controller.signal }));
      if (controller.signal.aborted || out.destroyed) return true;
      if (!response?.body || response.status !== 200 || response.headers.get("content-type") !== STREAM_TYPE) {
        denied(out);
        return true;
      }
      out.writeHead(200, { ...replyHeaders, "content-type": STREAM_TYPE, "x-accel-buffering": "no" });
      out.flushHeaders();
      await pipePageWatchBody(response.body, out, controller.signal);
      return true;
    } catch {
      if (!out.destroyed && !controller.signal.aborted) {
        if (out.headersSent) out.destroy();
        else denied(out);
      }
      return true;
    } finally {
      discard(response?.body);
      req.off("aborted", abort);
      out.off("close", onClose);
      out.off("error", abort);
    }
  };
}
