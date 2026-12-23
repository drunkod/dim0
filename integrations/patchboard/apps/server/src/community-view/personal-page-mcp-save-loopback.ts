import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { createPersonalPageSaveMcp } from "./personal-page-mcp-save.ts";
import { PERSONAL_PAGE_BROWSER_BOOTSTRAP_PATH, PERSONAL_PAGE_BROWSER_READ_PATH } from "./personal-page-browser-http.ts";

export const PERSONAL_PAGE_SAVE_PILOT_PATH = "/patchboard-private/api/personal-page/mcp/v1";
export const PERSONAL_PAGE_SAVE_PILOT_FLAG = "DIM0_NATIVE_PAGE_MCP_SAVE_PILOT";
export const PRIVATE_PAGE_DEMO_LOOPBACK_FLAG = "DIM0_PRIVATE_PAGE_DEMO_LOOPBACK";
type Host = NonNullable<Parameters<typeof createPersonalPageSaveMcp>[1]>;
type CookieReadEntry = (request:IncomingMessage,response:ServerResponse)=>boolean;

function opaque(res: ServerResponse, status = 404) {
  if (res.destroyed || res.writableEnded) return;
  if (res.headersSent) { res.destroy(); return; }
  res.writeHead(status, { "cache-control": "no-store", "x-content-type-options": "nosniff" }).end();
}
function headerCount(req: IncomingMessage, expected: string) {
  let n = 0;
  for (let i = 0; i < req.rawHeaders.length; i += 2)
    if (req.rawHeaders[i]?.toLowerCase() === expected) ++n;
  return n;
}

/** Detached cloud/QA listener only. No application import or default route.
 * resolveHost is a server-owned, existing verified Page bearer authority plus
 * same-host native Save. This module cannot establish consent or mint tokens.
 * If the isolated authority is missing, every HTTP call remains closed. */
export async function openPersonalPageSaveLoopbackPilot(
  resolveHost?: (exactResource: string) => Host | undefined,
  options?: Readonly<{ enabled: true;
    /** Test-only first-party Node entry with its own Cookie/session, direct
     * ingress, contextual account and buffered delivery authority. Never
     * widened to an arbitrary path or shared with the MCP bearer entry. */
    resolveVerifiedCookieRead?: (exactOrigin: string) => CookieReadEntry | undefined;
    resolveFixtureMe?: (request: Request) => Promise<{accountId: string} | undefined>;
  }>,
): Promise<Readonly<{ resource:string; close():Promise<void> }> | undefined> {
  if (options?.enabled !== true || process.env.NODE_ENV !== "test" ||
      process.env[PERSONAL_PAGE_SAVE_PILOT_FLAG] !== "1" || !resolveHost) return;
  let resource: URL | undefined;
  const server = createServer({ headersTimeout:5_000, requestTimeout:15_000, keepAliveTimeout:1_000 },
    (req,res) => { void dispatch(req,res); });

  async function dispatch(req: IncomingMessage, res: ServerResponse) {
    const target = resource;
    if (!target || headerCount(req,"host") !== 1 || req.headers.host !== target.host ||
        headerCount(req,"origin") > 1 ||
        (req.headers.origin !== undefined && req.headers.origin !== target.origin)) return opaque(res);
    const path = req.url?.split("?",1)[0];
    if (path === "/patchboard-private/api/me" && options?.resolveFixtureMe) {
      // The detached runner injects a fixture-owned account adapter, never a
      // generic auth dispatcher. Its only authority is the verified Cookie.
      if (process.env[PRIVATE_PAGE_DEMO_LOOPBACK_FLAG] !== "1" || req.url !== path ||
          req.method !== "GET" || headerCount(req,"authorization") !== 0 ||
          headerCount(req,"cookie") !== 1 || typeof req.headers.cookie !== "string") return opaque(res);
      try {
        const me = await options.resolveFixtureMe(new Request(new URL(path,target), {
          headers:{cookie:req.headers.cookie},
        }));
        if (!me || res.destroyed || res.writableEnded) return opaque(res);
        res.writeHead(200, {"cache-control":"no-store", "content-type":"application/json"}).end(JSON.stringify(me));
      } catch { opaque(res); }
      return;
    }
    if (path === PERSONAL_PAGE_BROWSER_READ_PATH || path === PERSONAL_PAGE_BROWSER_BOOTSTRAP_PATH) {
      // Detached private-demo composition only. Cookie authority never
      // reaches the stock MCP transport, and bearer never reaches Cookie GET.
      if (process.env[PRIVATE_PAGE_DEMO_LOOPBACK_FLAG] !== "1" || req.method !== "GET" ||
          headerCount(req,"authorization") !== 0 || !options?.resolveVerifiedCookieRead) return opaque(res);
      try {
        if (options.resolveVerifiedCookieRead(target.origin)?.(req,res) !== true) opaque(res);
      } catch { opaque(res); }
      return;
    }
    if (req.url !== PERSONAL_PAGE_SAVE_PILOT_PATH || req.method !== "POST" ||
        headerCount(req,"authorization") !== 1) return opaque(res);
    const auth = req.headers.authorization;
    if (typeof auth !== "string" || !auth.startsWith("Bearer ") || auth.length > 12_288) return opaque(res);
    const interrupted = new AbortController();
    let mcp: Awaited<ReturnType<typeof createPersonalPageSaveMcp>>;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      interrupted.abort();
      req.off("aborted",finish);
      res.off("close",finish);
      res.off("finish",finish);
      // A transport close is not evidence that a native operation was undone.
      if (mcp) void mcp.close().catch(()=>undefined);
    };
    req.once("aborted",finish);
    res.once("close",finish);
    res.once("finish",finish);
    try {
      const host = resolveHost?.(target.href);
      if (!host || host.authority.resource !== target.href || req.aborted) return opaque(res);
      // The untrusted RPC body goes only to the SDK/strict tool schema. The
      // request used by the verifier carries the official resource and bearer;
      // cookies, forwarded headers, and body cannot establish authority.
      const credential = new Request(target.href,{method:"POST",
        headers:{authorization:auth},signal:interrupted.signal});
      mcp = await createPersonalPageSaveMcp(credential,host,{enabled:true});
      if (!mcp) return opaque(res);
      if (finished || req.aborted) { await mcp.close(); return; }
      // Stateless: no long-lived session or reused per-request authority.
      const transport = new StreamableHTTPServerTransport({ enableJsonResponse:true });
      // Same SDK 1.29 optional-callback compatibility as the stock app MCP path.
      await mcp.connect(transport as Transport);
      if (finished) { await mcp.close(); return; }
      res.setHeader("cache-control","no-store");
      await transport.handleRequest(req,res);
    } catch { opaque(res,500); }
  }

  await new Promise<void>((ready,failed)=>{
    server.once("error",failed);
    server.listen(0,"127.0.0.1",()=>{server.off("error",failed);ready();});
  });
  const {port} = server.address() as AddressInfo;
  resource = new URL("http://127.0.0.1:"+port+PERSONAL_PAGE_SAVE_PILOT_PATH);
  let closing:Promise<void>|undefined;
  return Object.freeze({ resource:resource.href,
    close() {
      if (closing) return closing;
      resource=undefined;
      closing = new Promise((resolve,reject) => {
        server.close(error => error ? reject(error) : resolve());
        server.closeAllConnections();
      });
      return closing;
    },
  });
}
