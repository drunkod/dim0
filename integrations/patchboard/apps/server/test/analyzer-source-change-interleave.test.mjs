import test from "node:test";
import assert from "node:assert/strict";
import {createHash, randomUUID} from "node:crypto";
import {app} from "@patchboard/jazz-schema";
import {validateAnalyzerLaunch} from "../src/analyzer-release-policy.ts";
import {CanvasPermissionDenied, deleteCanvasEntity, getCanvasEntity} from "../src/canvas-entity-service.ts";
import {createCanvasFolder} from "../src/canvas-note-create.ts";
import {moveCanvasEntities} from "../src/canvas-reparent.ts";
import {patchCanvasMarkdown} from "../src/canvas-versioned-patch.ts";
import {createPrototypeAnalyzerStore} from "../src/portable-analyzer-results.ts";
import {createCanonicalAnalyzerSourceFixture, readCanonicalAnalyzerSource} from "./fixtures/analyzer-canonical-source.ts";
import {publishAnalyzerSource} from "./fixtures/analyzer-source-publish-boundary.ts";

const tables = [app.portableAnalyzerRuns, app.portableAnalyzerArtifacts, app.portableAnalyzerChunks];
const inventory = db => Promise.all(tables.map(async table => (await db.all(table)).length));
const hash = data => createHash("sha256").update(data).digest("hex");

// Single-tenant synthetic fixture, not a session or live analyzer. Every case
// starts with a real admitted Editor and the same valid fixed report shape.
async function freeze(t) {
  const fixture = await createCanonicalAnalyzerSourceFixture();
  t.after(() => fixture.close());
  const {db, authority:context, editor:actorId} = fixture;
  const target = fixture.target(actorId);
  const snapshot = await db.serializableTransaction(tx => readCanonicalAnalyzerSource(tx, context, target));
  assert.ok(snapshot.value, "the current Editor must have canonical source proof before the barrier");
  const {scope, source:binding} = snapshot.value;
  assert.equal(scope.role, "editor");
  const admitted = validateAnalyzerLaunch(scope, binding, {
    ...target, revision:binding.revision, requestId:randomUUID(), mode:"fixed",
  });
  assert.ok(admitted);
  const publication = {
    actorId, requestId:admitted.requestId, executionId:randomUUID(), mode:"run",
    analyzerVersion:"0.1", analyzerSha256:hash("synthetic-v1"), sourceCommit:"b".repeat(40),
    prepared:binding.prepared,
    files:["impact.json", "impact-report.html", "impact-details.json"].map(name => {
      const bytes = Buffer.from(JSON.stringify({name, synthetic:true}));
      return {name, bytes, sha256:hash(bytes)};
    }),
  };
  return {fixture, input:{db, context, target, binding, admitted, publication}};
}

async function edit({db, owner, boardId, payload}, expectedVersion, markdown) {
  const row = await patchCanvasMarkdown(db, {
    actorId:owner, boardId, id:payload.id, expectedVersion, requestId:randomUUID(),
    patch:{content_markdown:markdown},
  });
  assert.equal(row.version, expectedVersion + 1);
  assert.equal(row.payload.content.markdown, markdown);
}

const mutations = {
  async "versioned Text edit"(fixture, version) {
    const markdown = fixture.payload.content.markdown + " changed";
    await edit(fixture, version, markdown);
    return {version:version + 1, markdown};
  },
  async "edit and restore the same text at a newer version"(fixture, version) {
    const original = fixture.payload.content.markdown;
    await edit(fixture, version, original + " changed");
    await edit(fixture, version + 1, original);
    return {version:version + 2, markdown:original};
  },
  async "same-version content replacement"({db, sourceId, payload}, expectedVersion) {
    // Fault injection into the disposable Jazz row, not a supported editor operation.
    const markdown = payload.content.markdown + " replaced";
    await db.update(app.canvasEntities, sourceId, {
      payload:{...payload, content:{...payload.content, markdown}},
    }).wait({tier:"global"});
    const row = await db.one(app.canvasEntities.where({id:sourceId}));
    assert.equal(row.version, expectedVersion);
    assert.equal(row.payload.content.markdown, markdown);
    return {version:expectedVersion, markdown};
  },
  async "Text deletion"({db, owner, boardId, payload, sourceId}, expectedVersion) {
    await deleteCanvasEntity(db, {actorId:owner, boardId, id:payload.id, expectedVersion});
    assert.ok(!await db.one(app.canvasEntities.where({id:sourceId, deleted:false})));
  },
  async "move into an ordinary folder"({db, owner, boardId, payload}, expectedVersion) {
    const folder = await createCanvasFolder(db, boardId, owner, {id:randomUUID(), title:"Folder", x:0, y:0});
    await moveCanvasEntities(db, boardId, owner, {
      entities:[{entity_id:payload.id, expected_version:expectedVersion}],
      parent_id:folder.id, request_id:randomUUID(),
    });
    const moved = await getCanvasEntity(db, boardId, owner, payload.id);
    assert.equal(moved.payload.parentId, folder.id);
  },
  async "loss of private visibility"({db, boardId}) {
    await db.update(app.boards, boardId, {visibility:"public"}).wait({tier:"global"});
    assert.equal((await db.one(app.boards.where({id:boardId}))).visibility, "public");
  },
  async "Editor downgrade"({db, editorMemberId}) {
    await db.update(app.boardMembers, editorMemberId, {role:"viewer"}).wait({tier:"global"});
    assert.equal((await db.one(app.boardMembers.where({id:editorMemberId}))).role, "viewer");
  },
  async "Editor removal"({db, editorMemberId}) {
    await db.delete(app.boardMembers, editorMemberId).wait({tier:"global"});
    assert.ok(!await db.one(app.boardMembers.where({id:editorMemberId})));
  },
};

// These barriers establish mutation ACK before the publication transaction starts.
// They do not prove what happens if a write overlaps validation inside that transaction.
for (const [name, mutate] of Object.entries(mutations)) {
  test("Jazz: " + name + " acknowledged after freeze but before publish leaves all result tables empty",
    {timeout:30000}, async t => {
      const {fixture, input} = await freeze(t);
      const entered = Promise.withResolvers();
      const release = Promise.withResolvers();
      const pending = publishAnalyzerSource({
        ...input,
        async beforeTransaction() { entered.resolve(); await release.promise; },
        afterValidation() { assert.fail("stale authorization or source crossed the guard"); },
      });
      try {
        await Promise.race([
          entered.promise,
          pending.then(() => assert.fail("published without reaching the queue barrier")),
        ]);
        const edited = await mutate(fixture, input.binding.version);
        if (edited) {
          // A supported edit must not pass merely because the fixture became unreadable.
          const {db, context, target} = input;
          const {value} = await db.serializableTransaction(tx => readCanonicalAnalyzerSource(tx, context, target));
          assert.ok(value);
          assert.equal(value.source.version, edited.version);
          assert.equal(value.source.contentSha256, hash(edited.markdown));
          assert.notEqual(value.source.revision, input.binding.revision);
        }
        assert.deepEqual(await inventory(input.db), [0, 0, 0]);
        release.resolve();
        await assert.rejects(pending, CanvasPermissionDenied);
        assert.deepEqual(await inventory(input.db), [0, 0, 0]);
      } finally {
        release.resolve();
        await pending.catch(() => {});
      }
    });
}

test("Jazz: commit ACK before Editor removal retains results only for an eligible current reader",
  {timeout:30000}, async t => {
    const {fixture, input} = await freeze(t);
    const {db, boardId, editor, viewer, viewerMemberId, payload} = fixture;
    const phases = [];
    const {runId} = await publishAnalyzerSource({
      ...input,
      async beforeTransaction() {
        phases.push("queued");
        assert.deepEqual(await inventory(db), [0, 0, 0]);
      },
      afterValidation() { phases.push("validated"); },
    });
    assert.deepEqual(phases, ["queued", "validated"]);
    assert.deepEqual(await inventory(db), [1, 3, 3]);
    await mutations["Editor removal"](fixture);
    const source = await getCanvasEntity(db, boardId, viewer, payload.id);
    assert.equal(source.version, input.binding.version);
    assert.deepEqual(source.payload.content, payload.content);
    const store = createPrototypeAnalyzerStore(db, boardId, "editor");
    const {name, bytes} = input.publication.files[0];
    await assert.rejects(() => store.read(editor, runId, name), CanvasPermissionDenied);
    const read = await store.read(viewer, runId, name);
    assert.deepEqual(Buffer.from(read.bytes), bytes);
    await db.delete(app.boardMembers, viewerMemberId).wait({tier:"global"});
    await assert.rejects(() => store.read(viewer, runId, name), CanvasPermissionDenied);
    await assert.rejects(() => store.download(viewer, runId, name), CanvasPermissionDenied);
    assert.deepEqual(await inventory(db), [1, 3, 3]);
  });
