import type { IncomingMessage, ServerResponse } from "node:http";
import {
  createPersonalPageReadHttp, PERSONAL_PAGE_READ_PATH, PERSONAL_PAGE_WATCH_PATH,
} from "./personal-page-http.ts";
import { createNodePersonalPageWatch } from "./personal-page-node-watch.ts";

type Host = NonNullable<Parameters<typeof createPersonalPageReadHttp>[0]>;
type FetchPage = ReturnType<typeof createPersonalPageReadHttp>;
type Entry = (request: IncomingMessage, response: ServerResponse) => boolean;
const readHeaders = { "cache-control": "no-store", vary: "Authorization, Cookie" };
const LIMIT = 2048;

function closed(out: ServerResponse) {
  out.writeHead(404, readHeaders);
  out.end();
}

/** Private snapshot responses are small by contract; never buffer an open stream
 * or forward a large/partial response through the ordinary Read fallback. */
export async function readBoundedPageSnapshot(body: ReadableStream<Uint8Array>, signal: AbortSignal) {
  const reader = body.getReader();
  const chunks: Buffer[] = [];
  let size = 0, end = false, canceled = false;
  const cancel = () => {
    if (end || canceled) return;
    canceled = true;
    void reader.cancel().catch(() => undefined);
  };
  signal.addEventListener("abort", cancel, { once: true });
  if (signal.aborted) cancel();
  try {
    while (!signal.aborted) {
      const item = await reader.read();
      if (signal.aborted) break;
      if (item.done) { end = true; return Buffer.concat(chunks, size); }
      if (item.value.byteLength === 0) continue;
      size += item.value.byteLength;
      if (size > LIMIT) throw Error("PAGE_SNAPSHOT_UNAVAILABLE");
      chunks.push(Buffer.from(item.value));
    }
    throw Error("PAGE_SNAPSHOT_UNAVAILABLE");
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}

async function readOnce(fetchPage: FetchPage, url: URL, req: IncomingMessage, out: ServerResponse) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const onClose = () => { if (!out.writableFinished) abort(); };
  req.once("aborted", abort);
  out.once("close", onClose);
  out.once("error", abort);
  let page: Response | undefined;
  try {
    if (req.aborted || out.destroyed) return;
    const headers = new Headers();
    for (const key of ["authorization", "cookie", "accept"] as const) {
      const value = req.headers[key];
      if (typeof value === "string") headers.set(key, value);
    }
    const received = new Request(url, { method: "GET", headers, signal: controller.signal });
    page = await fetchPage(received);
    if (controller.signal.aborted || out.destroyed) return;
    if (!page?.body || page.status !== 200 || page.headers.get("content-type") !== "application/json") {
      closed(out); return;
    }
    const payload = await readBoundedPageSnapshot(page.body, controller.signal);
    if (controller.signal.aborted || out.destroyed) return;
    if (payload.length === 0 || fetchPage.verifyBufferedReadDelivery?.(page, received) !== true) { closed(out); return; }
    // No await, recipient substitution or private bytes before this synchronous
    // authority recheck. This is not a cross-store/process atomic send barrier.
    out.writeHead(200, { ...readHeaders, "content-type": "application/json", "content-length": String(payload.length) });
    out.end(payload);
  } finally {
    if (page?.body && !page.body.locked) void page.body.cancel().catch(() => undefined);
    req.off("aborted", abort);
    out.off("close", onClose);
    out.off("error", abort);
  }
}

/** Private-demo's dispatcher claims a route synchronously; async handlers own
 * only the two exact GETs. No configuration flag can supply credential authority. */
export function createPrivateDemoPersonalPageEntry(options: Readonly<{
  publicOrigin: string;
  shutdown?: AbortSignal;
  enabled?: boolean;
  verifiedHost?: Host;
  /** Check direct configured Host, or positively verified same-origin proxy
   * ingress. Never reconstruct proof from client-controlled forwarded headers. */
  verifyOuterOrigin?: (request: IncomingMessage, expectedOrigin: string) => boolean;
}>): Entry | undefined {
  const verifyOrigin = options.verifyOuterOrigin;
  if (options.enabled !== true || !options.verifiedHost || !verifyOrigin) return undefined;
  const page = createPersonalPageReadHttp(options.verifiedHost, { enabled: true });
  const watch = createNodePersonalPageWatch(page, options.publicOrigin);
  const readUrl = new URL(PERSONAL_PAGE_READ_PATH, options.publicOrigin);
  const shutdown = options.shutdown;

  return (req, out) => {
    const watching = req.url === PERSONAL_PAGE_WATCH_PATH;
    if (req.method !== "GET" || (!watching && req.url !== PERSONAL_PAGE_READ_PATH)) return false;
    const presentedOrigin = req.headers.origin;
    const site = req.headers["sec-fetch-site"];
    // Browser origin is an extra negative gate, not evidence of authentication.
    let verified = false;
    try { verified = verifyOrigin(req, readUrl.origin) === true; } catch { /* fail closed */ }
    if (!verified || (presentedOrigin !== undefined && presentedOrigin !== readUrl.origin) ||
        (site !== undefined && site !== "same-origin") || shutdown?.aborted) {
      closed(out); return true;
    }
    const stop = () => { if (!out.writableFinished && !out.destroyed) out.destroy(); };
    shutdown?.addEventListener("abort", stop, { once: true });
    const running = watching ? watch(req, out) : readOnce(page, readUrl, req, out);
    void running.catch(() => {
      if (out.destroyed) return;
      if (out.headersSent) out.destroy();
      else closed(out);
    }).finally(() => shutdown?.removeEventListener("abort", stop));
    return true;
  };
}
