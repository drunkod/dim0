import {
  createPersonalPageBrowserBootstrap, createPersonalPageBrowserRead,
  PERSONAL_PAGE_BROWSER_BOOTSTRAP_PATH as BOOTSTRAP, PERSONAL_PAGE_BROWSER_READ_PATH as PATH,
  PERSONAL_PAGE_EXPECTED_ACCOUNT_HEADER,
} from "../../src/community-view/personal-page-browser-http.ts";
import { readBoundedPageSnapshot } from "../../src/community-view/private-demo-page-entry.ts";

const blocked = response => response.writeHead(404, { "cache-control": "no-store" }).end();
const allowedHeaders = ["cookie","origin","sec-fetch-site","authorization","if-none-match",PERSONAL_PAGE_EXPECTED_ACCOUNT_HEADER.toLowerCase()];

/** Standalone DEV TEST ONLY: verified direct TCP loopback, not a production
 * ingress assertion or a way to trust a proxy. Never import in private-demo. */
export function createTestOnlyBrowserPageLoopbackEntry(options) {
  if (process.env.NODE_ENV !== "test" || options?.enabled !== true) return undefined;
  let origin;
  try { origin = new URL(options.publicOrigin); } catch { return undefined; }
  if (origin.origin !== options.publicOrigin || origin.protocol !== "http:" ||
      origin.hostname !== "127.0.0.1" || !origin.port) return undefined;

  const accepted = new WeakSet();
  const browserOptions = {
    enabled: true, publicOrigin: origin.origin, database: options.database, jazz: options.jazz,
    getSession: options.getSession,
    verifyCanonicalDelivery: options.verifyCanonicalDelivery,
    verifySameOriginIngress: (request, expected) => expected === origin.origin && accepted.has(request),
  };
  const pageRead = createPersonalPageBrowserRead(browserOptions);
  const bootstrap = createPersonalPageBrowserBootstrap(browserOptions);
  if (!pageRead) return undefined;
  const direct = request => {
    const socket = request.socket;
    let hostHeaders = 0;
    for (let i=0; i<request.rawHeaders.length; i+=2) {
      const header = request.rawHeaders[i].toLowerCase();
      if (header==="host") hostHeaders++;
      if (header==="forwarded" || header==="x-real-ip" || header.startsWith("x-forwarded-")) return false;
    }
    return socket.remoteAddress==="127.0.0.1" && socket.localAddress==="127.0.0.1" &&
      socket.localPort===Number(origin.port) && hostHeaders===1 && request.headers.host===origin.host;
  };

  return (req,res) => {
    const wire = req.url ?? "";
    const route = wire.split("?",1)[0];
    const read = route===PATH ? pageRead : route===BOOTSTRAP ? bootstrap : undefined;
    if (!read) return false; // exact origin-form path only; no aliases
    if (!direct(req) || req.method !== "GET" || options.shutdown?.aborted) { blocked(res);return true; }

    const abort = new AbortController();
    const stop = () => abort.abort();
    const finish = () => { if (!res.writableFinished) stop(); };
    req.once("aborted",stop);
    res.once("close",finish);
    options.shutdown?.addEventListener("abort",stop,{once:true});
    void (async () => {
      try {
        const headers = new Headers();
        for (const key of allowedHeaders) {
          const value = req.headers[key];
          if (typeof value === "string") headers.set(key,value);
        }
        // The socket check above, not URL reconstruction, conferred trust.
        const request = new Request(new URL(wire,origin),{headers,signal:abort.signal});
        accepted.add(request);
        const result = await read(request);
        if (abort.signal.aborted || res.destroyed) return;
        if (!result?.body || result.status!==200) { blocked(res);return; }
        const body = await readBoundedPageSnapshot(result.body,abort.signal);
        if (abort.signal.aborted || res.destroyed) return;
        if (!body.length) { blocked(res);return; }
        const outgoing = {...Object.fromEntries(result.headers),"content-length":String(body.length)};
        // Only this standalone test helper has a pre-delivery pause; it cannot
        // supply identity or authorize emission, and is complete before verify.
        if (typeof options.beforeVerifyBufferedDelivery === "function")
          await options.beforeVerifyBufferedDelivery(res.headersSent);
        if (abort.signal.aborted || res.destroyed) return;
        // Exact same Fetch objects, single-use trusted proof and no await or
        // additional application callback between permission and Node handoff.
        if (read.verifyBufferedReadDelivery(request,result) !== true) { blocked(res);return; }
        res.writeHead(200,outgoing).end(body);
      } catch {
        if (!res.destroyed&&!res.headersSent) blocked(res);
      } finally {
        req.off("aborted",stop);
        res.off("close",finish);
        options.shutdown?.removeEventListener("abort",stop);
        if (abort.signal.aborted && !res.destroyed && !res.writableFinished) res.destroy();
      }
    })();
    return true;
  };
}
