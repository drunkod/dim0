/** #269: exercise the private request handler and real Jazz, never Python.
 * Node's test runner isolates this file in its own process. Restore all shims. */
import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs, { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { createJazz, sqlite } from "jazz-tools/backend";
import { createPrototypeAnalyzerStore } from "../src/portable-analyzer-results.ts";
import { CanvasPermissionDenied } from "../src/canvas-entity-service.ts";
import { registerPrivateAnalyzerRead } from "../src/private-mcp-portable-analyzer.ts";

const names = ["impact.json", "impact-report.html", "impact-details.json"];
const reports = names.map(name => ({ name, bytes: Buffer.from("synthetic: " + name) }));
const tables = [app.portableAnalyzerRuns, app.portableAnalyzerArtifacts, app.portableAnalyzerChunks];
const origin = "http://127.0.0.1:19838";
const endpoint = origin + "/patchboard-private/api/assistant-code/";
const uuid = () => randomUUID();

test("restricted fixed analyzer: admission, one dispatch, atomic publication and scoped readback", async t => {
  const path = await mkdtemp(join(tmpdir(), "dim0-269-route-"));
  const root = join(path, "isolated"), storePath = join(path, "store");
  const board = uuid(), other = uuid(), owner = uuid(), editor = uuid(), viewer = uuid();
  const outsider = uuid(), revoked = uuid(), admin = uuid(), agent = uuid();
  const config = {
    JAZZ_APP_DIR: new URL("../../../packages/jazz-schema", import.meta.url).pathname,
    PATCHBOARD_PRIVATE_ORIGIN: origin, PATCHBOARD_PRIVATE_ROOT: storePath, PATCHBOARD_PRIVATE_DEV: "1",
    DIM0_268_PORTABLE_ENABLE: "1", DIM0_268_PORTABLE_BOARD_ID: board, DIM0_268_PORTABLE_SHEET_ID: uuid(),
    DIM0_268_PORTABLE_ROOT: root, DIM0_268_PORTABLE_STORE: storePath,
    DIM0_268_PORTABLE_PYTHON: join(path, "never-execute"), DIM0_268_PORTABLE_MANIFEST_SHA256: "a".repeat(64),
    DIM0_269_RESTRICTED_ANALYZER: "1",
  };
  const saved = new Map(Object.keys(config).map(key => [key, process.env[key]]));
  Object.assign(process.env, config);
  const originalStat = fs.lstat, originalExec = childProcess.execFile;
  const platform = Object.getOwnPropertyDescriptor(process, "platform");
  let server;
  t.after(async () => {
    fs.lstat = originalStat;
    childProcess.execFile = originalExec;
    syncBuiltinESMExports();
    await server?.close();
    for (const [k,v] of saved) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    await rm(path, { recursive: true, force: true });
  });
  const open = () => createJazz({ app, permissions, store: sqlite({ path: storePath }), authenticate: () => null }).ready();
  server = await open();
  const db = server.db;
  const inventory = () => Promise.all(tables.map(table => server.db.all(table.where({ boardId: board }))));
  await db.insert(app.boards, { title: "Synthetic only", ownerId: owner }, { id: board }).wait({ tier: "global" });
  await db.insert(app.boards, { title: "Other board", ownerId: outsider }, { id: other }).wait({ tier: "global" });
  for (const [userId, role] of [[editor,"editor"], [viewer,"viewer"], [revoked,"editor"], [admin,"admin"], [agent,"agent"]]) {
    await db.insert(app.boardMembers, { boardId: board, userId, role }).wait({ tier: "global" });
  }
  const member = userId => db.one(app.boardMembers.where({ boardId: board, userId }));
  const revoke = async userId => db.delete(app.boardMembers, (await member(userId)).id).wait({ tier: "global" });
  await revoke(revoked);

  // Deterministic barriers around the real staging probe and the first executor call.
  let onProbe, onStart;
  const starts = [];
  fs.lstat = async (target, ...args) => {
    if (onProbe && typeof target === "string" && target.startsWith(join(root, "runs") + "/")) {
      const probe = onProbe;
      onProbe = undefined;
      await probe();
    }
    return originalStat(target, ...args);
  };
  childProcess.execFile = () => assert.fail("unexpected non-promisified executor");
  childProcess.execFile[promisify.custom] = async (binary, args) => {
    assert.equal(binary, config.DIM0_268_PORTABLE_PYTHON);
    const [mode, runId] = args.slice(-2);
    starts.push({ mode, runId });
    if (onStart) await onStart();
    const dir = join(root, "runs", runId, "input");
    await mkdir(dir, { recursive: true });
    const output = {};
    for (const { name, bytes } of reports) {
      await writeFile(join(dir, name), bytes);
      output[name] = { bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
    }
    return { stdout: JSON.stringify({ mode, run_id: runId, reports: output, stdout: "", duration_ms: 1 }) };
  };
  syncBuiltinESMExports();
  const { portableMacRequest } = await import("../src/portable-mac-interpreter.ts");

  // Model only the synchronous Darwin route selector; all IO and Jazz run on the real host.
  function invoke(actor, action, id, ticket = "", mode = "demo", boardId = board, name) {
    const params = new URLSearchParams({ board_id: boardId, expected_account_id: actor });
    if (action === "report") { params.set("run_id", id); params.set("name", name); }
    const req = new Request(endpoint + action + "?" + params, action === "report" ? {} : {
      method: "POST", headers: { origin, "x-run-id": id, "x-portable-consent": ticket },
      body: JSON.stringify({ language: "python", code: 'portable_pipeline("' + mode + '")' }),
    });
    try {
      Object.defineProperty(process, "platform", { ...platform, value: "darwin" });
      return portableMacRequest(req, server.db, actor);
    } finally { Object.defineProperty(process, "platform", platform); }
  }
  async function consent(actor, id, mode = "demo") {
    const res = await invoke(actor, "authorize", id, "", mode);
    assert.equal(res.status, 200);
    const { ticket } = await res.json();
    assert.ok(ticket);
    return ticket;
  }
  const download = (actor, runId, name) => invoke(actor, "report", runId, "", "demo", board, name);
  const store = () => createPrototypeAnalyzerStore(server.db, board, "editor");

  await t.test("denied roles, alternate board, missing or mismatched tickets: no dispatch or shared writes", async () => {
    const before = await inventory();
    for (const actor of [viewer, outsider, revoked, admin, agent]) {
      for (const action of ["authorize", "run"]) assert.equal((await invoke(actor, action, uuid())).status, 403);
    }
    assert.equal((await invoke(outsider, "authorize", uuid(), "", "demo", other)).status, 403);
    const id = uuid(), ticket = await consent(owner, id);
    for (const args of [[owner,"run",id], [editor,"run",id,ticket], [owner,"run",uuid(),ticket], [owner,"run",id,ticket,"run"]]) {
      assert.equal((await invoke(...args)).status, 403);
    }
    assert.equal(starts.length, 0);
    assert.deepEqual(await inventory(), before);
  });

  await t.test("revocation during staging prevents the first executor call", async () => {
    const actor = uuid(), id = uuid(), before = await inventory(), count = starts.length;
    await db.insert(app.boardMembers, { boardId: board, userId: actor, role: "editor" }).wait({ tier: "global" });
    const ticket = await consent(actor, id);
    onProbe = () => revoke(actor);
    assert.equal((await invoke(actor, "run", id, ticket)).status, 403);
    assert.equal(onProbe, undefined, "must have reached the staging probe");
    assert.equal(starts.length, count);
    assert.deepEqual(await inventory(), before);
  });

  await t.test("revocation after dispatch prevents publication; concurrent start does not spend a second slot", async () => {
    const actor = uuid(), id = uuid(), before = await inventory(), count = starts.length;
    await db.insert(app.boardMembers, { boardId: board, userId: actor, role: "editor" }).wait({ tier: "global" });
    const ticket = await consent(actor, id), competingId = uuid(), competing = await consent(owner, competingId);
    onStart = async () => {
      onStart = undefined;
      assert.equal((await invoke(owner, "run", competingId, competing)).status, 429);
      await revoke(actor);
    };
    assert.equal((await invoke(actor, "run", id, ticket)).status, 403);
    assert.equal(starts.length, count + 1);
    assert.deepEqual(await inventory(), before);
  });

  await t.test("an uncertain dispatch cannot be retried with the spent permit", async () => {
    const id = uuid(), ticket = await consent(owner, id), before = await inventory(), count = starts.length;
    onStart = async () => { onStart = undefined; throw new Error("synthetic transport loss"); };
    const response = await invoke(owner, "run", id, ticket);
    assert.equal((await response.json()).status, "error");
    assert.equal((await invoke(owner, "run", id, ticket)).status, 403);
    assert.equal(starts.length, count + 1);
    assert.deepEqual(await inventory(), before);
  });

  const completed = [];
  await t.test("Owner Demo and Editor Prepared each commit once; Viewer can read and download only", async () => {
    const count = starts.length;
    for (const [actor, mode] of [[owner,"demo"], [editor,"run"]]) {
      const requestId = uuid(), ticket = await consent(actor, requestId, mode);
      const response = await invoke(actor, "run", requestId, ticket, mode);
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.status, "success");
      const receipt = JSON.parse(result.stdout);
      assert.equal(receipt.execution_id, starts.at(-1).runId);
      assert.equal(receipt.replayed, false);
      const runId = receipt.run_id;
      completed.push({ actor, requestId, mode, runId });
      assert.equal((await store().getRun(viewer, runId)).reports.length, 3);
      for (const { name, bytes } of reports) {
        const res = await download(viewer, runId, name);
        assert.equal(res.status, 200);
        assert.equal(res.headers.get("content-type"), "application/octet-stream");
        assert.deepEqual(Buffer.from(await res.arrayBuffer()), bytes);
        for (const denied of [outsider, revoked, admin, agent]) {
          await assert.rejects(() => store().getRun(denied, runId), CanvasPermissionDenied);
          assert.equal((await download(denied, runId, name)).status, 403);
        }
      }
    }
    assert.equal(starts.length, count + 2);
    assert.deepEqual((await inventory()).map(rows => rows.length), [2,6,6]);
  });

  await t.test("MCP read handlers recheck the grant and board; no launch tool is registered", async () => {
    const tools = new Map();
    let liveGrant = true;
    registerPrivateAnalyzerRead({ registerTool: (name, _schema, handler) => tools.set(name, handler) }, db, {
      boardId: board, actorId: viewer, canRead: () => true, admitted: () => liveGrant, origin, root: storePath,
    });
    assert.deepEqual([...tools.keys()].sort(), ["get_portable_analyzer_run", "read_portable_analyzer_report_chunk"]);
    const metadata = tools.get("get_portable_analyzer_run");
    const chunk = tools.get("read_portable_analyzer_report_chunk");
    const params = { board_id: board, run_id: completed[0].runId };
    const run = JSON.parse((await metadata(params)).content[0].text);
    const input = { ...params, artifact_id: run.reports[0].id, offset: 0, length: 16384 };
    const part = JSON.parse((await chunk(input)).content[0].text);
    assert.deepEqual(Buffer.from(part.data, "base64"), reports[0].bytes);
    assert.equal((await metadata({ ...params, board_id: other })).isError, true);
    assert.equal((await chunk({ ...input, run_id: completed[1].runId })).isError, true);
    liveGrant = false;
    assert.equal((await metadata(params)).isError, true);
    assert.equal((await chunk(input)).isError, true);
  });

  await t.test("reopen: stable receipt, changed fingerprint rejected, current membership required for read and download", async () => {
    const count = starts.length;
    await server.close();
    server = await open();
    const before = await inventory();
    for (const { actor, requestId, mode, runId } of completed) {
      const replay = await invoke(actor, "run", requestId, "", mode);
      const receipt = JSON.parse((await replay.json()).stdout);
      assert.equal(receipt.run_id, runId);
      assert.equal(receipt.replayed, true);
      assert.equal((await invoke(actor, "run", requestId, "", mode === "demo" ? "run" : "demo")).status, 409);
    }
    const row = await server.db.one(app.boardMembers.where({ boardId: board, userId: viewer }));
    await server.db.delete(app.boardMembers, row.id).wait({ tier: "global" });
    for (const { runId } of completed) {
      await assert.rejects(() => store().getRun(viewer, runId), CanvasPermissionDenied);
      for (const name of names) assert.equal((await download(viewer, runId, name)).status, 403);
    }
    assert.equal(starts.length, count);
    assert.deepEqual(await inventory(), before);
  });

  await t.test("#268 opt-in demo still permits an invited Viewer without ordinary edit rights", async () => {
    const userId = uuid(), id = uuid(), count = starts.length;
    await server.db.insert(app.boardMembers, { boardId: board, userId, role: "viewer" }).wait({ tier: "global" });
    delete process.env.DIM0_269_RESTRICTED_ANALYZER;
    const ticket = await consent(userId, id);
    const response = await invoke(userId, "run", id, ticket);
    const result = await response.json();
    assert.equal(result.status, "success");
    assert.equal(JSON.parse(result.stdout).sheet_status, "viewer-read-only");
    assert.equal(starts.length, count + 1);
  });
});
