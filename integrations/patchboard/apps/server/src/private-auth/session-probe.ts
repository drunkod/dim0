import { randomUUID } from "node:crypto";
import type { ServerResponse } from "node:http";

type Phase = "request" | "session" | "deletion-fence" | "admission" |
  "jazz-account" | "identity" | "settlement" | "response";
export type MarkSessionPhase = (phase: Phase) => void;

const route = "/patchboard-private/api/me";

/** One opaque receipt per GET /me. Log only completed server errors, never
 * request input, session data, raw URLs, exception names, stacks or messages. */
export function beginSessionProbe(method: string | undefined, pathname: string, res: ServerResponse) {
  if (method !== "GET" || pathname !== route) return;
  const requestId = randomUUID();
  const started = performance.now();
  let phase: Phase = "request";
  let cause = "http-response";
  res.setHeader("X-Request-Id", requestId);
  res.once("finish", () => {
    if (res.statusCode < 500) return;
    console.error("PRIVATE_SESSION_HTTP_FAILURE", JSON.stringify({
      requestId, at: new Date().toISOString(), elapsedMs: Math.round(performance.now() - started),
      route, method, status: res.statusCode, phase, cause,
    }));
  });
  return {
    requestId,
    mark(next: Phase) { phase = next; },
    failed(error: unknown) {
      // A custom Error.name can contain untrusted content.
      cause = error instanceof TypeError ? "TypeError" : error instanceof SyntaxError ? "SyntaxError" :
        error instanceof RangeError ? "RangeError" : error instanceof Error ? "Error" : "unknown";
    },
  };
}
