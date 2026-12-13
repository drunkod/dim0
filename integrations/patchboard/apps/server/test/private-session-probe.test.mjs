import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { EventEmitter, once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { makeSignature } from "better-auth/crypto";
import { getMigrations } from "better-auth/db/migration";

const route = "/patchboard-private/api/me";
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

/** Exercise the real HTTP adapter, disposable Better Auth database and /me route.
 * Inject failure only at the fixture's account resolver, never in production. */
test("private session probe correlates only server failures and preserves auth", async t => {
  const root = await mkdtemp(join(tmpdir(), "dim0-session-probe-"));
  const server = createServer();
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  Object.assign(process.env, {
    PATCHBOARD_PRIVATE_ROOT: root, PATCHBOARD_PRIVATE_ORIGIN: origin,
    PATCHBOARD_PRIVATE_DEV: "1", PATCHBOARD_PRIVATE_DIM0_ONLY: "1",
    JAZZ_APP_DIR: new URL("../../../packages/jazz-schema", import.meta.url).pathname,
  });
  const { auth } = await import("../src/private-auth/auth.ts");
  const { closePrivateAuthDatabase } = await import("../src/private-auth/db.ts");
  const { handlePrivateAuth } = await import("../src/private-auth/http.ts");
  const { privateBoardRequest } = await import("../src/private-board-routes.ts");
  const ctx = await auth.$context;
  await (await getMigrations(auth.options)).runMigrations();
  const subject = randomUUID(), account = randomUUID(), callerId = randomUUID();
  const marker = "private-fixture-canary";
  await ctx.internalAdapter.createUser({
    id: subject, name: marker, email: undefined, emailVerified: false,
  }, { method: "passkey" });
  const session = await ctx.internalAdapter.createSession(subject);
  const cookie = ctx.authCookies.sessionToken.name + "=" + session.token + "." +
    await makeSignature(session.token, ctx.secret);
  const headers = { origin, cookie, "x-request-id": callerId, authorization: "Bearer " + marker };
  const errors = [];
  t.mock.method(console, "error", (...fields) => errors.push(fields));
  let mode = "normal";
  const resolveAccount = async () => {
    if (mode === "throw") {
      const error = new TypeError(marker);
      error.name = marker;
      throw error;
    }
    return account;
  };
  server.on("request", (req, res) => {
    // Mirrors the pre-routing stop guard in private-demo.ts.
    if (mode === "stopping") return res.writeHead(503).end();
    handlePrivateAuth(req, res, {}, resolveAccount, (request, mark) => {
      if (mode === "returned") {
        return Response.json({}, { status: 500, headers: { "x-request-id": callerId } });
      }
      return privateBoardRequest(request, {}, resolveAccount, undefined, undefined, mark);
    });
  });
  const get = () => fetch(origin + route + "?token=" + marker, { headers });
  const ids = new Set();
  const receipt = response => {
    const id = response.headers.get("x-request-id");
    assert.ok(id && uuid.test(id), "missing server-generated request ID");
    assert.ok(id !== callerId && !ids.has(id), "client ID or duplicate request ID");
    ids.add(id);
    return id;
  };
  try {
    const anonymous = await fetch(origin + route);
    assert.equal(anonymous.status, 200);
    assert.deepEqual(await anonymous.json(), { signedIn: false });
    receipt(anonymous);
    const denied = await fetch(origin + "/patchboard-private/api/boards");
    assert.equal(denied.status, 401);
    assert.equal(denied.headers.get("x-request-id"), null);
    await denied.text();
    const clean = await get();
    receipt(clean);
    assert.equal(clean.status, 200);
    assert.ok((await clean.json()).accountId === account);
    assert.equal(errors.length, 0);

    mode = "throw";
    const failed = await get();
    assert.equal(failed.status, 500);
    assert.equal(failed.headers.get("cache-control"), "no-store");
    assert.deepEqual(await failed.json(), { error: "Authentication unavailable" });
    const failedId = receipt(failed);
    mode = "returned";
    const returned = await get();
    assert.equal(returned.status, 500);
    const returnedId = receipt(returned);
    await returned.text();
    mode = "normal";
    const recovered = await get();
    receipt(recovered);
    assert.equal(recovered.status, 200);
    assert.ok((await recovered.json()).accountId === account);
    mode = "stopping";
    const stopped = await get();
    assert.equal(stopped.status, 503);
    assert.equal(stopped.headers.get("x-request-id"), null);
    await stopped.text();
    assert.equal(errors.length, 2);
    const encoded = JSON.stringify(errors);
    for (const secret of [subject, account, session.token, cookie, marker, callerId, ctx.secret]) {
      assert.ok(!encoded.includes(secret), "diagnostic exposed a private value");
    }
    for (const [index, id, phase, cause] of [
      [0, failedId, "jazz-account", "TypeError"],
      [1, returnedId, "session", "http-response"],
    ]) {
      const [tag, record] = errors[index];
      assert.equal(tag, "PRIVATE_SESSION_HTTP_FAILURE");
      const { at, elapsedMs, ...fields } = JSON.parse(record);
      assert.equal(new Date(at).toISOString(), at);
      assert.ok(Number.isInteger(elapsedMs) && elapsedMs >= 0);
      assert.deepEqual(fields, { requestId: id, route, method: "GET", status: 500, phase, cause });
    }
  } finally {
    closePrivateAuthDatabase();
  }
});

test("browser receipt preserves phase at request time and excludes untrusted fields", async t => {
  const { watchSessionResponses, verifySession } = await import("../../web/test/helpers/wave52-session-proof.mjs");
  const page = new EventEmitter(), tracker = watchSessionResponses(page, "https://fixture.localhost");
  const errors = [], saved = [], id = randomUUID(), marker = "must-not-be-recorded";
  t.mock.method(console, "error", (...fields) => errors.push(fields));
  const request = () => ({ method: () => "GET", url: () => "https://fixture.localhost" + route + "?ticket=" + marker });
  const reply = (req, status, value) => page.emit("response", {
    request: () => req, status: () => status,
    headers: () => ({ "x-request-id": value, "set-cookie": marker }),
  });
  const first = request(), second = request();
  const external = { ...request(), url: () => "https://other.localhost" + route };
  page.emit("request", external);
  reply(external, 500, id);
  tracker.setPhase("clean");
  page.emit("request", first);
  tracker.setPhase("returning");
  page.emit("request", second);
  reply(second, 503, marker);
  reply(first, 500, id);
  tracker.setPhase("signed-out");
  const last = request();
  page.emit("request", last);
  reply(last, 401, marker);
  tracker.stop();
  assert.equal(page.listenerCount("request") + page.listenerCount("response"), 0);
  assert.deepEqual(tracker.responses, [503, 500, 401]);
  assert.equal(errors.length, 2);
  assert.deepEqual(errors.map(([tag, data]) => {
    const row = JSON.parse(data);
    return [tag, row.phase, row.status, row.requestId];
  }), [
    ["PRIVATE_SESSION_BROWSER_FAILURE", "returning", 503, null],
    ["PRIVATE_SESSION_BROWSER_FAILURE", "clean", 500, id],
  ]);
  page.evaluate = async () => ({
    accountId: marker, status: 200, elapsedMs: 1, hasId: true, hasAccount: true,
    signedIn: true, requestId: id,
  });
  await verifySession(page, "returning", (_, data) => saved.push(data), marker);
  assert.equal(saved[0].requestId, id);
  assert.equal(saved[0].accountMatches, true);
  assert.ok(!JSON.stringify({ errors, saved }).includes(marker), "browser evidence leaked input");
});
