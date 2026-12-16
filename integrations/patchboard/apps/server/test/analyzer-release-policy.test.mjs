import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateAnalyzerLaunch, canPublishAnalyzerResult, canReadAnalyzerResult } from '../src/analyzer-release-policy.ts';

const scope = { actorId: 'actor', tenantId: 'tenant', boardId: 'board', privateBoard: true, role: 'editor' };
const source = { tenantId: 'tenant', boardId: 'board', sourceId: 'source', revision: 'r1', visibleToAllBoardReaders: true };
const confirmation = { actorId: 'actor', tenantId: 'tenant', boardId: 'board', sourceId: 'source', revision: 'r1', requestId: 'request', mode: 'fixed' };
const launch = (s = scope, x = source, c = confirmation) => validateAnalyzerLaunch(s, x, c);

test('current owner and editor may admit a confirmed exact tuple; it is copied and frozen', () => {
  for (const role of ['owner', 'editor']) {
    const supplied = { ...confirmation, untrustedExtra: 'ignored' };
    const admitted = launch({ ...scope, role }, source, supplied);
    assert.deepEqual(admitted, confirmation);
    assert(Object.isFrozen(admitted));
    supplied.revision = 'r2';
    assert.equal(admitted.revision, 'r1');
  }
});
test('viewer, removed membership, unknown roles, public and unrelated boards deny launch', () => {
  for (const override of [{ role: 'viewer' }, { role: null }, { role: 'admin' }, { privateBoard: false }, { tenantId: 'other' }, { boardId: 'other' }])
    assert.equal(launch({ ...scope, ...override }), null);
});
test('missing confirmation or source proof and altered bindings deny launch', () => {
  assert.equal(launch(scope, source, null), null);
  for (const override of [{ visibleToAllBoardReaders: false }, { boardId: 'other' }, { tenantId: 'other' }, { revision: 'r2' }])
    assert.equal(launch(scope, { ...source, ...override }), null);
  for (const override of [{ actorId: 'other' }, { sourceId: 'other' }, { mode: 'other' }, { requestId: ' ' }])
    assert.equal(launch(scope, source, { ...confirmation, ...override }), null);
});
test('publish checks current authority, current source and exact admitted result', () => {
  const a = launch();
  assert(canPublishAnalyzerResult(scope, source, a, { ...a }));
  assert(!canPublishAnalyzerResult({ ...scope, role: 'viewer' }, source, a, a));
  assert(!canPublishAnalyzerResult({ ...scope, role: null }, source, a, a));
  assert(!canPublishAnalyzerResult({ ...scope, actorId: 'other' }, source, a, a));
  assert(!canPublishAnalyzerResult(scope, { ...source, visibleToAllBoardReaders: false }, a, a));
  assert(!canPublishAnalyzerResult(scope, source, a, { ...a, requestId: 'altered' }));
});
test('read and download share a committed-board gate for current readers only', () => {
  const target = { tenantId: 'tenant', boardId: 'board', committed: true };
  for (const role of ['owner', 'editor', 'viewer']) assert(canReadAnalyzerResult({ ...scope, role }, target));
  for (const override of [{ role: null }, { role: 'unknown' }, { tenantId: 'other' }, { boardId: 'other' }, { privateBoard: false }])
    assert(!canReadAnalyzerResult({ ...scope, ...override }, target));
  assert(!canReadAnalyzerResult(scope, { ...target, committed: false }));
});
