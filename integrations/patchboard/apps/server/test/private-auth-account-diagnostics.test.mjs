import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const flag = "PATCHBOARD_PRIVATE_ACCOUNT_DIAGNOSTICS";
const me = "/patchboard-private/api/me";
const legacyLabel = "Private auth request failed";

class ResponseFixture extends EventEmitter {
  headers = new Headers();
  statusCode = 200;
  headersSent = false;
  writableEnded = false;
  destroyed = false;
  body = "";

  setHeader(name, value) { this.headers.set(name, value); }

  writeHead(status, headers) {
    this.statusCode = status;
    for (const [name, value] of Object.entries(headers)) this.setHeader(name, value);
    this.headersSent = true;
  }

  end(body) {
    this.body = String(body);
    this.headersSent = this.writableEnded = true;
    this.emit("finish");
  }
}

test("#278 correlates unexpected account reads without logging inputs", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "patchboard-account-diagnostics-"));
  const env = {
    PATCHBOARD_PRIVATE_ROOT: root,
    PATCHBOARD_PRIVATE_ORIGIN: "https://fixture.invalid",
  };
  const names = [flag, ...Object.keys(env)];
  const previous = new Map(names.map((name) => [name, process.env[name]]));
  Object.assign(process.env, env);
  t.after(async () => {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await rm(root, { recursive: true, force: true });
  });
  const { closePrivateAuthDatabase } = await import("../src/private-auth/db.ts");
  t.after(closePrivateAuthDatabase);
  const { handlePrivateAuth } = await import("../src/private-auth/http.ts");
  const log = t.mock.method(console, "error", () => {});

  async function run(afterAuth, { path = me, method = "GET" } = {}) {
    const req = {
      url: path + "?marker=fixture-query",
      method,
      headers: { "x-request-id": "fixture-caller-id" },
    };
    const res = new ResponseFixture();
    const done = once(res, "finish");
    assert.equal(handlePrivateAuth(req, res, {}, () => {
      assert.fail("This adapter fixture does not resolve an account");
    }, afterAuth), true);
    await done;
    return res;
  }

  const returned500 = () => Response.json({ error: "fixture unavailable" }, { status: 500 });
  const thrown500 = () => { throw new Error("fixture-error-detail"); };

  delete process.env[flag];
  const off = await run(returned500);
  assert.equal(off.statusCode, 500);
  assert.equal(off.body, '{"error":"fixture unavailable"}');
  assert.equal(off.headers.get("x-request-id"), null);
  assert.equal(log.mock.callCount(), 0);
  const offThrow = await run(thrown500);
  assert.equal(offThrow.statusCode, 500);
  assert.equal(offThrow.body, '{"error":"Authentication unavailable"}');
  assert.equal(offThrow.headers.get("x-request-id"), null);
  assert.deepEqual(log.mock.calls[0].arguments, [legacyLabel, "Error"]);
  log.mock.resetCalls();

  process.env[flag] = "1";
  for (const [status, payload] of [
    [200, { signedIn: false }],
    [401, { error: "Sign in required" }],
    [503, { error: "fixture teardown" }],
  ]) {
    const res = await run(() => Response.json(payload, { status }));
    assert.equal(res.statusCode, status);
    assert.deepEqual(JSON.parse(res.body), payload);
    assert.equal(res.headers.get("x-request-id"), null);
  }
  for (const opts of [{ path: "/patchboard-private/api/me-extra" }, { method: "HEAD" }]) {
    const res = await run(returned500, opts);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body, '{"error":"fixture unavailable"}');
    assert.equal(res.headers.get("x-request-id"), null);
  }
  assert.equal(log.mock.callCount(), 0);

  const returned = await run(returned500);
  const thrown = await run(thrown500);
  assert.equal(log.mock.callCount(), 2);
  assert.notEqual(returned.headers.get("x-request-id"), thrown.headers.get("x-request-id"));
  for (const [index, res, body] of [
    [0, returned, '{"error":"fixture unavailable"}'],
    [1, thrown, '{"error":"Authentication unavailable"}'],
  ]) {
    assert.equal(res.statusCode, 500);
    assert.equal(res.body, body);
    assert.equal(res.headers.get("content-type"), "application/json");
    const id = res.headers.get("x-request-id");
    assert.match(id ?? "", /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    const [label, json, ...extra] = log.mock.calls[index].arguments;
    assert.equal(label, "PRIVATE_ACCOUNT_READ_HTTP_500");
    assert.deepEqual(extra, []);
    const entry = JSON.parse(json);
    assert.equal(entry.at, new Date(entry.at).toISOString());
    assert.deepEqual(entry, { at: entry.at, requestId: id, phase: "account-read" });
  }
});
