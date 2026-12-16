import assert from "node:assert/strict";
import test from "node:test";

import { confirmSharedAnalysisPreview, prepareSharedAnalysisPreview } from "../src/analyzer-confirmed-preview.ts";
import { bindAnalyzerSource } from "../src/analyzer-source-binding.ts";

const target = Object.freeze({
  actorId: "actor-a", sessionId: "session-a", tenantId: "tenant-a", boardId: "board-a", sourceId: "note-a",
});
const { actorId, tenantId, boardId, sourceId } = target;
const source = {
  tenantId, boardId, sourceId, version: 3, kind: "text", text: "Synthetic text.",
  direct: true, deleted: false, visibleToAllBoardReaders: true,
};
const proof = {
  scope: { actorId, tenantId, boardId, privateBoard: true, role: "editor" },
  source: bindAnalyzerSource(source),
  boardLabel: "Example board", sourceLabel: "Example note", audienceDigest: "a".repeat(64),
};
const denied = { kind: "denied" };
const prepare = (resolve = async () => proof) => prepareSharedAnalysisPreview(target, resolve, 100, 200);

test("explicit confirmation freshly resolves the reviewed target and yields a fixed internal intent only", async () => {
  const calls = [];
  const resolve = async current => {
    calls.push(current);
    return structuredClone(proof);
  };
  const pending = await prepare(resolve);
  assert.ok(pending);
  assert.deepEqual(calls, [target]);
  assert.ok(Object.isFrozen(pending) && Object.isFrozen(pending.preview));
  assert.deepEqual(JSON.parse(JSON.stringify(pending)), { preview: pending.preview });
  const result = await confirmSharedAnalysisPreview(pending, target, "confirm", 199, resolve);
  assert.deepEqual(calls, [target, target]);
  assert.deepEqual(result, {
    kind: "reviewed",
    intent: { ...target, purpose: "fixed-shared-analysis", revision: proof.source.revision, audienceDigest: proof.audienceDigest },
  });
  assert.ok(Object.isFrozen(result) && Object.isFrozen(result.intent));
  // The model has no nonce or consumption semantics; even a repeated decision
  // must freshly resolve, and the reviewed intent itself is not a review handle.
  assert.deepEqual(await confirmSharedAnalysisPreview(pending, target, "confirm", 199, resolve), result);
  assert.deepEqual(await confirmSharedAnalysisPreview(result.intent, target, "confirm", 199, resolve), denied);
  assert.deepEqual(calls, [target, target, target]);
});

test("cancel, non-affirmative input, expired or untrusted pending values deny before canonical reads", async () => {
  const pending = await prepare();
  assert.ok(pending);
  let reads = 0;
  const resolve = async () => { reads++; return proof; };
  for (const decision of ["cancel", "yes", true, null, undefined, { confirm: true }]) {
    assert.deepEqual(await confirmSharedAnalysisPreview(await prepare(), target, decision, 100, resolve), denied);
  }
  for (const time of [99, 200, 201, NaN, Infinity, 199.5, "150"]) {
    assert.deepEqual(await confirmSharedAnalysisPreview(await prepare(), target, "confirm", time, resolve), denied);
  }
  for (const fake of [null, pending.preview, { ...pending }, structuredClone(pending), { ...pending, purpose: "other" }]) {
    assert.deepEqual(await confirmSharedAnalysisPreview(fake, target, "confirm", 100, resolve), denied);
  }
  for (const [start, end] of [[100, 100], [100, 99], [-1, 200], [NaN, 200], [100, Infinity], [100, 2 ** 53]]) {
    assert.equal(await prepareSharedAnalysisPreview(target, resolve, start, end), null);
  }
  assert.equal(reads, 0);
});

test("actor, session, tenant, board and source are pinned before resolving; switching any one fails closed", async () => {
  const original = { ...target };
  const pending = await prepareSharedAnalysisPreview(original, async () => proof, 100, 200);
  assert.ok(pending);
  let reads = 0;
  const resolve = async () => { reads++; return proof; };
  original.sessionId = "changed";
  for (const altered of [
    original, null, { ...target, purpose: "other" },
    ...Object.keys(target).map(key => ({ ...target, [key]: "different" })),
  ]) {
    assert.deepEqual(await confirmSharedAnalysisPreview(pending, altered, "confirm", 101, resolve), denied);
  }
  assert.equal(reads, 0);
});

test("role, audience, display and revision changes invalidate the review, even with mutable adapter objects", async () => {
  for (const change of [
    current => { current.scope.role = "owner"; },
    current => { current.scope.role = "viewer"; },
    current => { current.scope.privateBoard = false; },
    current => { current.audienceDigest = "b".repeat(64); },
    current => { current.boardLabel = "Renamed"; },
    current => { current.sourceLabel = "Another note"; },
    current => { current.source = bindAnalyzerSource({ ...source, version: 4 }); },
    current => { current.source = bindAnalyzerSource({ ...source, text: "Same version edit." }); },
    current => { current.source.prepared.manifestSha256 = "f".repeat(64); },
  ]) {
    const current = structuredClone(proof);
    const resolve = async () => current;
    const pending = await prepare(resolve);
    assert.ok(pending);
    change(current);
    assert.deepEqual(await confirmSharedAnalysisPreview(pending, target, "confirm", 101, resolve), denied);
  }
});

test("missing canonical proof and lookup failure cannot create a preview or authorize confirmation", async () => {
  const pending = await prepare();
  assert.ok(pending);
  for (const resolve of [async () => null, async () => { throw new Error("unavailable"); }]) {
    assert.equal(await prepare(resolve), null);
    assert.deepEqual(await confirmSharedAnalysisPreview(pending, target, "confirm", 100, resolve), denied);
  }
});

test("a session switch or deadline crossing during a canonical read fails closed", async () => {
  const opening = { ...target };
  const failed = await prepareSharedAnalysisPreview(opening, async snapshot => {
    assert.ok(Object.isFrozen(snapshot));
    opening.sessionId = "changed";
    return proof;
  }, 100, 200);
  assert.equal(failed, null);
  const pending = await prepare();
  assert.ok(pending);
  const current = { ...target };
  let reads = 0;
  const switched = await confirmSharedAnalysisPreview(pending, current, "confirm", 100, async snapshot => {
    assert.ok(Object.isFrozen(snapshot));
    reads++;
    current.sessionId = "changed";
    return proof;
  });
  assert.deepEqual(switched, denied);
  for (const end of [149, 200, NaN]) {
    let now = 150;
    const result = await confirmSharedAnalysisPreview(await prepare(), target, "confirm", () => now, async () => {
      reads++;
      now = end;
      return proof;
    });
    assert.deepEqual(result, denied);
  }
  assert.equal(reads, 4);
});

test("context with extra claims or getters never reaches a resolver", async () => {
  let touched = 0;
  const resolve = async () => { touched++; return proof; };
  const pending = await prepare();
  for (const invalid of [
    { ...target, role: "owner" }, { ...target, sessionId: "" },
    { ...target, get sessionId() { touched++; return target.sessionId; } },
  ]) {
    assert.equal(await prepareSharedAnalysisPreview(invalid, resolve, 100, 200), null);
    assert.deepEqual(await confirmSharedAnalysisPreview(pending, invalid, "confirm", 120, resolve), denied);
  }
  assert.equal(touched, 0);
});
