import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import { requestFingerprint } from "../src/analyzer-durable-admission.ts";
import { validateAnalyzerLaunch } from "../src/analyzer-release-policy.ts";
import { bindAnalyzerSource, sameAnalyzerSource } from "../src/analyzer-source-binding.ts";

const input = Object.freeze({
  tenantId: "synthetic-tenant", boardId: "board-a", sourceId: "note-a", version: 3,
  kind: "text", text: "Hello 🔍\r\nПривет", direct: true, deleted: false, visibleToAllBoardReaders: true,
});
const sha = value => createHash("sha256").update(value, "utf8").digest("hex");

test("binds exact UTF-8 bytes separately from both caller identity and analyzer provenance", () => {
  const snapshot = { ...input };
  const frozen = bindAnalyzerSource(snapshot);
  const { tenantId, boardId, sourceId, version, text } = input;
  const contentSha256 = sha(text);
  const tuple = [tenantId, boardId, sourceId, version, contentSha256];
  const manifestSha256 = sha(JSON.stringify(["dim0.analyzer.prepared-text.v1", ...tuple]));
  const revision = sha(JSON.stringify(["dim0.analyzer.source-text.v1", ...tuple]));
  assert.deepEqual(frozen, {
    tenantId, boardId, sourceId, version, contentSha256, revision, visibleToAllBoardReaders: true,
    prepared: { fixtureId: sourceId, version, manifestSha256 },
  });
  assert.ok(Object.isFrozen(frozen) && Object.isFrozen(frozen.prepared));
  snapshot.text = "replacement";
  assert.ok(sameAnalyzerSource(frozen, bindAnalyzerSource(input)));
  assert.equal(sameAnalyzerSource(frozen, bindAnalyzerSource(snapshot)), false);
  const admission = { actorId: "editor", requestId: "first", tenantId, boardId, sourceId, revision, mode: "fixed" };
  const fingerprint = requestFingerprint(admission);
  assert.equal(new Set([contentSha256, revision, manifestSha256, fingerprint]).size, 4);
  assert.notEqual(fingerprint, requestFingerprint({ ...admission, requestId: "second" }));
});

test("stale confirmation and commit binding reject edits, replacement and scoped collisions", () => {
  const frozen = bindAnalyzerSource(input);
  const scope = {
    tenantId: input.tenantId, boardId: input.boardId, actorId: "editor", privateBoard: true, role: "editor",
  };
  const confirmation = {
    tenantId: input.tenantId, boardId: input.boardId, actorId: scope.actorId,
    sourceId: input.sourceId, revision: frozen.revision, requestId: "once", mode: "fixed",
  };
  assert.deepEqual(validateAnalyzerLaunch(scope, frozen, confirmation), confirmation);
  for (const change of [
    { text: input.text.replace("\r\n", "\n") }, { text: "changed at same version" },
    { version: 4 }, { sourceId: "replacement" }, { boardId: "other-board" }, { tenantId: "other-tenant" },
  ]) {
    const current = bindAnalyzerSource({ ...input, ...change });
    assert.ok(current);
    assert.notEqual(current.revision, frozen.revision);
    assert.notEqual(current.prepared.manifestSha256, frozen.prepared.manifestSha256);
    assert.equal(validateAnalyzerLaunch(scope, current, confirmation), null);
    assert.equal(sameAnalyzerSource(frozen, current), false);
  }
  const left = bindAnalyzerSource({ ...input, tenantId: "x:y", boardId: "z" });
  const right = bindAnalyzerSource({ ...input, tenantId: "x", boardId: "y:z" });
  assert.notEqual(left.prepared.manifestSha256, right.prepared.manifestSha256);
});

test("incomplete, nested, deleted, mixed and unsupported Text projections fail closed", () => {
  const frozen = bindAnalyzerSource(input);
  for (const change of [
    { direct: false }, { deleted: true }, { visibleToAllBoardReaders: false },
    { visibleToAllBoardReaders: undefined }, { kind: "file" }, { kind: "link" },
    { attachment: "file" }, { reference: "another-note" }, { text: ["multi"] },
    { text: "" }, { text: "\uD800" }, { text: "a\uDC00" },
    { sourceId: "x".repeat(129) }, { tenantId: " " }, { boardId: 7 }, { sourceId: undefined },
    { version: 0 }, { version: 1.5 }, { version: 2 ** 53 }, { version: "3" },
  ]) {
    const current = bindAnalyzerSource({ ...input, ...change });
    assert.equal(current, null);
    assert.equal(sameAnalyzerSource(frozen, current), false);
  }
  assert.equal(bindAnalyzerSource(null), null);
  assert.equal(sameAnalyzerSource(null, null), false);
});

test("a stale digest or a mismatched prepared projection cannot authenticate itself", () => {
  const frozen = bindAnalyzerSource(input);
  for (const change of [
    { contentSha256: sha("other") }, { revision: frozen.prepared.manifestSha256 },
    { version: 2 }, { visibleToAllBoardReaders: false }, { prepared: undefined },
    { prepared: { ...frozen.prepared, fixtureId: "other" } },
    { prepared: { ...frozen.prepared, version: 4 } },
    { prepared: { ...frozen.prepared, manifestSha256: frozen.revision } },
  ]) {
    const malformed = { ...frozen, ...change };
    assert.equal(sameAnalyzerSource(frozen, malformed), false);
    assert.equal(sameAnalyzerSource(malformed, malformed), false);
  }
});
