import assert from "node:assert/strict";
import { performance as nodeClock } from "node:perf_hooks";

const timestamp = () => new Date(nodeClock.timeOrigin + nodeClock.now()).toISOString();
const route = "/patchboard-private/api/me";
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const receipt = value => typeof value === "string" && uuid.test(value) ? value : null;

/** Capture failures even when signup fails before the explicit probe.
 * A missing ID is not proof of a server exception (e.g. proxy teardown). */
export function watchSessionResponses(page, origin) {
  const responses = [];
  const inFlight = new WeakMap();
  let phase = "signed-out";
  const onRequest = request => {
    const url = new URL(request.url());
    if (request.method() === "GET" && url.origin === origin && url.pathname === route) {
      inFlight.set(request, { phase, started: nodeClock.now() });
    }
  };
  const onResponse = response => {
    const probe = inFlight.get(response.request());
    if (!probe) return;
    const status = response.status();
    responses.push(status);
    if (status >= 500) {
      console.error("PRIVATE_SESSION_BROWSER_FAILURE", JSON.stringify({
        at: timestamp(), elapsedMs: Math.round(nodeClock.now() - probe.started),
        route, method: "GET", phase: probe.phase, status,
        requestId: receipt(response.headers()["x-request-id"]),
      }));
    }
  };
  page.on("request", onRequest);
  page.on("response", onResponse);
  return {
    responses,
    setPhase(next) {
      assert.ok(["clean", "returning", "signing-out", "signed-out"].includes(next));
      phase = next;
    },
    stop() {
      page.off("request", onRequest);
      page.off("response", onResponse);
    },
  };
}

/** Keep account identity in memory only; save timing, a validated receipt and booleans. */
export async function verifySession(page, phase, save, expectedAccount) {
  assert.ok(phase === "clean" || phase === "returning");
  const result = await page.evaluate(async () => {
    const browserClock = window.performance;
    const start = browserClock.now();
    const response = await fetch("/patchboard-private/api/me", { credentials: "include", cache: "no-store" });
    const elapsedMs = Math.round(browserClock.now() - start);
    const body = await response.json().catch(() => ({}));
    return {
      status: response.status, elapsedMs, signedIn: body?.signedIn === true,
      hasId: typeof body?.id === "string", hasAccount: typeof body?.accountId === "string",
      accountId: body?.accountId, requestId: response.headers.get("x-request-id"),
    };
  });
  const { accountId, requestId, ...safe } = result;
  const observation = { ...safe, at: timestamp(), route, requestId: receipt(requestId) };
  await save("wave52-me-" + phase, {
    phase, ...observation, accountMatches: expectedAccount === undefined ? null : accountId === expectedAccount,
  });
  assert.equal(result.status, 200);
  assert.ok(result.signedIn && result.hasId && result.hasAccount);
  if (expectedAccount !== undefined) assert.ok(accountId === expectedAccount, "returning account mismatch");
  return { accountId, observation };
}
