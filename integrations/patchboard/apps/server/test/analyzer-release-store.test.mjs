import test from "node:test";
import assert from "node:assert/strict";
import {createHash, randomUUID} from "node:crypto";
import {mkdtemp, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz, sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {CanvasPermissionDenied} from "../src/canvas-entity-service.ts";
import {createPrototypeAnalyzerStore} from "../src/portable-analyzer-results.ts";
import { canPublishAnalyzerResult } from "../src/analyzer-release-policy.ts";
import { createAnalyzerReleaseStub } from "./fixtures/analyzer-release-stub.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;
const names = ["impact.json", "impact-report.html", "impact-details.json"];
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const tables = [app.portableAnalyzerRuns, app.portableAnalyzerArtifacts, app.portableAnalyzerChunks];

async function withStore(run) {
  const path = await mkdtemp(join(tmpdir(), "analyzer-release-disposable-"));
  let server;
  try {
    server = await createJazz({app, permissions, store:sqlite({path}), authenticate:()=>null}).ready();
    const db = server.db;
    const [board, other, owner, editor, viewer, outsider] = Array.from({length:6}, () => randomUUID());
    await db.insert(app.boards, {title:"Private result board", ownerId:owner}, {id:board}).wait({tier:"global"});
    await db.insert(app.boards, {title:"Independent board", ownerId:outsider}, {id:other}).wait({tier:"global"});
    const editorMember = await db.insert(app.boardMembers, {boardId:board, userId:editor, role:"editor"}).wait({tier:"global"});
    await db.insert(app.boardMembers, {boardId:board, userId:viewer, role:"viewer"}).wait({tier:"global"});
    const request = {
      actorId:editor, requestId:randomUUID(), executionId:randomUUID(), mode:"demo",
      analyzerVersion:"0.1", analyzerSha256:"a".repeat(64), sourceCommit:"b".repeat(40),
      files:names.map(name => {
        const bytes = Buffer.from(name + "\n" + "report data\n".repeat(3000));
        return {name, bytes, sha256:hash(bytes)};
      }),
    };
    const inventory = async () => Promise.all(tables.map(table => db.all(table.where({boardId:board}))));
    const downgrade = async () => db.update(app.boardMembers, editorMember.id, {role:"viewer"}).wait({tier:"global"});
    const revoke = async () => db.delete(app.boardMembers, editorMember.id).wait({tier:"global"});
    await run({db, board, other, owner, editor, viewer, outsider, request, inventory, downgrade, revoke});
  } finally {
    await server?.close();
    await rm(path, {recursive:true, force:true});
  }
}

function checkpoint() {
  const reached = Promise.withResolvers();
  const release = Promise.withResolvers();
  return {
    reached:reached.promise,
    async pause() { reached.resolve(); await release.promise; },
    release:release.resolve,
  };
}

async function reachBeforeSettled(barrier, pending) {
  await Promise.race([
    barrier.reached,
    pending.then(() => assert.fail("operation completed before checkpoint")),
  ]);
}

test("Jazz downgrade acknowledged before publication leaves no result rows", {timeout:30000}, async () => {
  await withStore(async ({db, board, request, inventory, downgrade}) => {
    const barrier = checkpoint();
    const store = createPrototypeAnalyzerStore({
      one:query => db.one(query),
      async serializableTransaction(body) {
        await barrier.pause();
        return db.serializableTransaction(body);
      },
    }, board, "editor");
    const pending = store.publish(request);
    const denied = assert.rejects(pending, CanvasPermissionDenied);
    try {
      await reachBeforeSettled(barrier, pending);
      await downgrade();
      assert.deepEqual((await inventory()).map(rows => rows.length), [0, 0, 0]);
      barrier.release();
      await denied;
      assert.deepEqual((await inventory()).map(rows => rows.length), [0, 0, 0]);
    } finally { barrier.release(); await denied.catch(() => {}); }
  });
});

test("acknowledged Jazz commit survives revocation for current readers only", {timeout:30000}, async () => {
  await withStore(async ({db, board, other, owner, editor, viewer, outsider, request, inventory, revoke}) => {
    const barrier = checkpoint();
    const store = createPrototypeAnalyzerStore({
      one:query => db.one(query),
      async serializableTransaction(body) {
        const txn = await db.serializableTransaction(body);
        return {value:txn.value, async wait(options) { await txn.wait(options); await barrier.pause(); }};
      },
    }, board, "editor");
    const pending = store.publish(request);
    const denied = assert.rejects(pending, CanvasPermissionDenied);
    try {
      await reachBeforeSettled(barrier, pending);
      const before = await inventory();
      assert.deepEqual(before.map(rows => rows.length), [1, 3, 6]);
      await revoke();
      barrier.release();
      await denied;
      const runId = before[0][0].id;
      for (const {name, bytes, sha256} of request.files) {
        const raw = await store.read(viewer, runId, name);
        assert.equal(raw.sha256, sha256);
        assert.deepEqual(Buffer.from(raw.bytes), bytes);
        const download = await store.download(viewer, runId, name);
        assert.deepEqual(Object.fromEntries(download.headers), {
          "cache-control":"no-store", "content-disposition":'attachment; filename="'+name+'"',
          "content-length":String(bytes.length), "content-security-policy":"sandbox; default-src 'none'",
          "content-type":"application/octet-stream", "x-content-type-options":"nosniff",
        });
        assert.deepEqual(Buffer.from(await download.arrayBuffer()), bytes);
        for (const actor of [editor, outsider]) {
          await assert.rejects(() => store.read(actor, runId, name), CanvasPermissionDenied);
          await assert.rejects(() => store.download(actor, runId, name), CanvasPermissionDenied);
        }
        const unrelated = createPrototypeAnalyzerStore(db, other, "editor");
        await assert.rejects(() => unrelated.read(outsider, runId, name), CanvasPermissionDenied);
      }
      assert.equal((await store.getRun(owner, runId)).run_id, runId);
      assert.deepEqual(await inventory(), before);
    } finally { barrier.release(); await denied.catch(() => {}); }
  });
});

test("real revocation while fixed synthetic dispatch waits prevents shared publication", {timeout:30000}, async () => {
  await withStore(async ({db, board, editor, request, inventory, revoke}) => {
    const source = {tenantId:"synthetic-tenant", boardId:board, sourceId:"fixture-source",
      revision:request.sourceCommit, visibleToAllBoardReaders:true};
    const confirmation = {actorId:editor, tenantId:source.tenantId, boardId:board,
      sourceId:source.sourceId, revision:source.revision, requestId:request.requestId, mode:"fixed"};
    async function currentScope() {
      const currentBoard = await db.one(app.boards.where({id:board}));
      const membership = await db.one(app.boardMembers.where({boardId:board,userId:editor}));
      return {actorId:editor, tenantId:source.tenantId, boardId:board,
        privateBoard:currentBoard?.visibility === "private", role:membership?.role ?? null};
    }

    const entered = Promise.withResolvers();
    const completion = Promise.withResolvers();
    const stub = createAnalyzerReleaseStub(async admitted => {
      entered.resolve(admitted);
      return completion.promise;
    });
    const dispatch = stub.launch(await currentScope(), source, confirmation);
    try {
      const admitted = await Promise.race([
        entered.promise,
        dispatch.then(() => assert.fail("dispatch settled before its deferred checkpoint")),
      ]);
      await revoke();
      const revoked = await currentScope();
      assert.equal(revoked.role, null);
      completion.resolve("internal synthetic result marker");
      assert.deepEqual(await dispatch, {status:"completed",result:"internal synthetic result marker"});
      // The stub response is internal fixture data, not a shared result or publication receipt.
      assert.equal(canPublishAnalyzerResult(revoked, source, admitted, confirmation), false);
      assert.deepEqual(await stub.launch(revoked, source, confirmation), {status:"denied"});
      // Independently verify the existing transactional store fails closed if called anyway.
      const store = createPrototypeAnalyzerStore(db, board, "editor");
      await assert.rejects(() => store.publish(request), CanvasPermissionDenied);
      assert.deepEqual((await inventory()).map(rows => rows.length), [0,0,0]);
    } finally { completion.resolve("cleanup"); await dispatch.catch(() => {}); }
  });
});
