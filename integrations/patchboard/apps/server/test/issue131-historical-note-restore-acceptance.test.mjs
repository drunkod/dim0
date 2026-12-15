import test from "node:test";
import assert from "node:assert/strict";
import {createHash, randomUUID as uid} from "node:crypto";
import {cp, mkdtemp, readFile, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {zstdDecompressSync} from "node:zlib";
import {getMigrations} from "better-auth/db/migration";
import {makeSignature} from "better-auth/crypto";
import {createJazz, sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {CanvasPermissionDenied, CanvasConflict, CanvasInvalid} from "../src/canvas-entity-service.ts";
import {historicalRevisionHash} from "../src/historical-note-revision-plan.ts";
import {importHistoricalNoteRevisions} from "../src/historical-note-revision-import.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;

/** Verify the shared exporter golden file against both original compressed byte streams. */
async function sourceFixture() {
  const load = async kind => JSON.parse(await readFile(
    new URL("../../../../../backend/test/unit/fixtures/legacy-note-revisions." + kind + ".json", import.meta.url), "utf8"));
  const [{rows}, manifest] = await Promise.all([load("rows"), load("manifest")]);
  assert.equal(rows.length, 2);
  assert.deepEqual(manifest.revisions, rows.map(row => {
    assert.equal(row.compression, "zstd");
    assert.equal(row.note_id, manifest.noteId);
    const bytes = zstdDecompressSync(Buffer.from(row.snapshot_compressed, "base64"), {maxOutputLength: 65536});
    const snapshotHash = createHash("sha256").update(bytes).digest("hex");
    assert.equal(snapshotHash, row.snapshot_hash);
    return {id:row.id, userUid:row.user_uid, createdAt:row.created_at, snapshotHash, snapshotJson:bytes.toString("utf8")};
  }));
  return manifest;
}

/** Independent oracle for the original Text fixture, including all geometry and style defaults. */
function nativePayload(value) {
  if (Array.isArray(value)) return value.map(nativePayload);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([k,v]) =>
    [k.replace(/_([a-z])/g, (_,c) => c.toUpperCase()), nativePayload(v)]));
}

test("#131 imported history restores through private HTTP once and survives a Jazz restart", {timeout:90000}, async () => {
  const manifest = await sourceFixture();
  const {graphId:boardId, noteId, revisions} = manifest;
  const root = await mkdtemp(join(tmpdir(), "dim0-history-acceptance-"));
  const origin = "https://history-acceptance.localhost";
  process.env.PATCHBOARD_PRIVATE_ROOT = join(root, "auth");
  process.env.PATCHBOARD_PRIVATE_ORIGIN = origin;
  process.env.PATCHBOARD_PRIVATE_DIM0_ONLY = "1";
  const {auth} = await import("../src/private-auth/auth.ts");
  const {privateAuthDatabase, closePrivateAuthDatabase} = await import("../src/private-auth/db.ts");
  const {rememberJazzMemberIdentity} = await import("../src/private-auth/member-directory.ts");
  const {privateBoardRequest} = await import("../src/private-board-routes.ts");
  const ctx = await auth.$context;
  await (await getMigrations(auth.options)).runMigrations();
  const open = (name = "jazz") => createJazz({app, permissions, store:sqlite({path:join(root,name)}), authenticate:()=>null}).ready();
  let server = await open();
  const restart = async () => { await server.close(); server = await open(); };
  const owner = uid(), viewer = uid(), editor = uid(), first = uid(), second = uid();
  const headers = new Map(), actors = new Map();
  /** Use signed Better Auth sessions; the account resolver only sees the authenticated subject. */
  const call = async (actor, route, status, body) => {
    const req = new Request(origin + "/patchboard-private/api/canvas/" + route, {
      headers:headers.get(actor) ?? {origin, "content-type":"application/json"},
      ...(body && {method:"POST", body:JSON.stringify({board_id:boardId, ...body})})
    });
    const res = await privateBoardRequest(req, server.db, async subject => {
      assert.ok(actors.has(subject));
      return actors.get(subject);
    });
    const data = await res.json();
    assert.equal(res.status, status, route + " " + JSON.stringify(data));
    return data;
  };
  const view = () => call(viewer, "entity?board_id=" + boardId + "&entity_id=" + noteId, 200);
  const command = {entity_id:noteId, expected_version:1, request_id:uid()};
  const restore = (actor, status, body = command) => call(actor, "restore-latest", status, body);

  /** Compare the entire live record, access, history and receipts, not only the HTTP body. */
  const inventory = async () => {
    const state = {};
    for (const table of ["boards", "boardMembers", "canvasEntities", "canvasNoteRevisionHeads",
      "canvasNoteRevisions", "canvasNoteRestoreReceipts", "historicalNoteRevisionImports"]) {
      const rows = await server.db.all(app[table].where(table === "boards" ? {id:boardId} : {boardId}));
      state[table] = rows.sort((a,b) => a.id.localeCompare(b.id));
    }
    return state;
  };
  try {
    await server.db.insert(app.boards, {title:"Synthetic history", ownerId:owner}, {id:boardId}).wait({tier:"global"});
    for (const actor of [owner, viewer, editor, first, second]) {
      const subject = uid();
      await ctx.internalAdapter.createUser({id:subject, name:"Fixture", email:undefined, emailVerified:false}, {method:"passkey"});
      rememberJazzMemberIdentity(privateAuthDatabase(), actor, subject);
      actors.set(subject, actor);
      const session = await ctx.internalAdapter.createSession(subject);
      const cookie = ctx.authCookies.sessionToken.name + "=" + session.token + "." + await makeSignature(session.token, ctx.secret);
      headers.set(actor, {cookie, origin, "content-type":"application/json", "x-expected-account-id":actor});
      if (actor !== owner)
        await server.db.insert(app.boardMembers, {boardId, userId:actor, role:actor === viewer ? "viewer" : "editor"}).wait({tier:"global"});
    }
    const current = await call(owner, "create", 201, {kind:"node", payload:{
      id:noteId, graphUid:boardId, version:1, type:"note", style:{type:"text"},
      content:{markdown:"Live text, not in history"},
      properties:{nodePosition:{type:"position", position:{x:1,y:2}}, nodeSize:{type:"size", size:{width:300,height:200}}}
    }});
    assert.deepEqual(await view(), current);
    const initial = await inventory();
    assert.deepEqual(await restore(editor, 404), {error:"NOTE_REVISION_NOT_FOUND"});
    await restore(null, 401);
    assert.deepEqual(await inventory(), initial);

    // Legacy user_uid belongs to the updating user; never use it to infer the previous writer.
    const authors = {[revisions[0].userUid]:first, [revisions[1].userUid]:second};
    const previousWriters = {[revisions[0].id]:second, [revisions[1].id]:first};
    const input = {
      actorId:owner, boardId, noteId, expectedVersion:1, targetHash:historicalRevisionHash(current.payload),
      manifest, sourceHash:historicalRevisionHash(manifest), authors, previousWriters
    };
    const run = (mode, extra = {}) => importHistoricalNoteRevisions(server.db, {...input, mode, ...extra});
    await assert.rejects(() => run("dry-run", {previousWriters:{}}), CanvasInvalid);
    await assert.rejects(() => run("dry-run", {actorId:viewer}), CanvasPermissionDenied);
    const plan = await run("dry-run");
    assert.equal(plan.status, "ready");
    const approval = {expectedPlanHash:plan.planHash};
    await assert.rejects(() => run("apply", {...approval, actorId:editor}), CanvasPermissionDenied);
    await assert.rejects(() => run("apply", {...approval, expectedVersion:2}), CanvasConflict);
    assert.deepEqual(await inventory(), initial);

    // Golden native IDs for these board/entity IDs and sequences 1, 2 (not lexical order).
    const revisionIds = ["af7be583-6432-5fa1-8f3b-42e0b480499c", "6f51c54a-885c-5a89-8097-47730e3857dd"];
    const applied = await run("apply", approval);
    assert.equal(applied.status, "applied");
    assert.deepEqual(applied.revisionIds, revisionIds);
    const saved = await inventory();
    assert.deepEqual(await view(), current);
    const snapshots = revisions.map(r => nativePayload(JSON.parse(r.snapshotJson)));
    const expectedRows = revisions.map((r,i) => ({
      id:revisionIds[i], boardId, entityId:noteId, sequence:i+1, snapshotVersion:current.version,
      snapshot:{...snapshots[i], version:current.version}, savedBy:authors[r.userUid], previousWriter:previousWriters[r.id], consumed:false
    })).sort((a,b) => a.id.localeCompare(b.id));
    const [receipt] = saved.historicalNoteRevisionImports;
    assert.deepEqual(saved, {
      ...initial, canvasNoteRevisions:expectedRows,
      canvasNoteRevisionHeads:[{id:noteId, boardId, entityId:noteId, lastVersion:1, nextSequence:3, deleted:false}],
      historicalNoteRevisionImports:[{
        id:noteId, boardId, entityId:noteId, actorId:owner, sourceHash:input.sourceHash, targetHash:input.targetHash,
        targetWriter:owner, targetVersion:1, planHash:plan.planHash, requestHash:historicalRevisionHash(input), revisionIds,
        state:"applied", provenance:revisions.map(({id,userUid,createdAt,snapshotHash},i) => ({
          id, userUid, createdAt, snapshotHash, sourceVersion:snapshots[i].version,
          authorId:authors[userUid], previousWriter:previousWriters[id]
        }))
      }]
    });

    // Fork only the stopped synthetic Jazz store. Rollback must not rewrite the live entity.
    await server.close();
    await cp(join(root, "jazz"), join(root, "unused"), {recursive:true});
    server = await open("unused");
    assert.equal((await run("rollback", approval)).status, "rolled_back");
    await server.close();
    server = await open("unused");
    assert.deepEqual(await inventory(), {...initial, canvasNoteRevisionHeads:saved.canvasNoteRevisionHeads, historicalNoteRevisionImports:[
      {...receipt, state:"rolled_back", provenance:[]}
    ]});
    assert.deepEqual(await restore(editor, 404), {error:"NOTE_REVISION_NOT_FOUND"});
    assert.deepEqual(await view(), current);

    await restart();
    assert.equal((await run("apply", approval)).status, "replayed");
    await restore(viewer, 403);
    await restore(editor, 409, {...command, expected_version:2});
    assert.deepEqual(await inventory(), saved);
    const restored = await restore(editor, 200);
    const latest = {...current, updatedBy:editor, version:2, payload:{...snapshots[1], version:2}};
    assert.deepEqual(restored, {entity:latest, replayed:false});
    assert.deepEqual(await view(), latest);
    const committed = await inventory();
    const [ack] = committed.canvasNoteRestoreReceipts;
    assert.equal(ack.actorId, editor);
    assert.equal(ack.committedVersion, 2);
    assert.equal(ack.requestId, command.request_id);
    assert.deepEqual(committed, {
      ...saved, canvasEntities:[{...saved.canvasEntities[0], ...latest}],
      canvasNoteRevisions:expectedRows.map(r => ({...r, consumed:r.sequence === 2})),
      canvasNoteRevisionHeads:[{...saved.canvasNoteRevisionHeads[0], lastVersion:2}],
      canvasNoteRestoreReceipts:[ack]
    });
    await restart();
    assert.equal((await run("apply", approval)).status, "replayed");
    assert.deepEqual(await restore(editor, 200), {...restored, replayed:true});
    await restore(viewer, 403);
    await restore(editor, 409, {...command, request_id:uid()});
    await assert.rejects(() => run("rollback", approval), CanvasConflict);
    assert.deepEqual(await view(), latest);
    assert.deepEqual(await inventory(), committed);
  } finally {
    await server.close();
    closePrivateAuthDatabase();
    await rm(root, {recursive:true, force:true});
  }
});
