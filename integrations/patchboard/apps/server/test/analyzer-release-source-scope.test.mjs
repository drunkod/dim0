import assert from 'node:assert/strict';
import test from 'node:test';

import { createAnalyzerReleaseStub } from './fixtures/analyzer-release-stub.ts';

// This fixture supplies trusted snapshots by construction. It does not resolve
// identities, ACLs, source visibility or revisions from a production service.
const baseScope = Object.freeze({
  actorId: 'editor-a',
  tenantId: 'tenant-a',
  boardId: 'private-board-a',
  privateBoard: true,
  role: 'editor',
});
const baseSource = Object.freeze({
  tenantId: baseScope.tenantId,
  boardId: baseScope.boardId,
  sourceId: 'same-local-id',
  revision: 'revision-a',
  visibleToAllBoardReaders: true,
});
const baseConfirmation = Object.freeze({
  actorId: baseScope.actorId,
  tenantId: baseScope.tenantId,
  boardId: baseScope.boardId,
  sourceId: baseSource.sourceId,
  revision: baseSource.revision,
  requestId: 'request-a',
  mode: 'fixed',
});

function rig() {
  let dispatched = 0;
  let fixtureWrites = 0;
  const runner = createAnalyzerReleaseStub(() => {
    dispatched += 1;
    // This counter models a side-effecting fixture sink, not the real store.
    fixtureWrites += 1;
    return 'synthetic-result';
  });
  return { runner, counts: () => ({ dispatched, fixtureWrites }) };
}

async function denied(scope, source, confirmation) {
  const { runner, counts } = rig();
  assert.equal((await runner.launch(scope, source, confirmation)).status, 'denied');
  assert.deepEqual(counts(), { dispatched: 0, fixtureWrites: 0 });
}

test('eligible editor dispatches once for an exact, currently shareable source', async () => {
  const { runner, counts } = rig();
  assert.deepEqual(await runner.launch(baseScope, baseSource, baseConfirmation), {
    status: 'completed',
    result: 'synthetic-result',
  });
  assert.deepEqual(counts(), { dispatched: 1, fixtureWrites: 1 });
});

test('confirmation of an older source revision cannot dispatch the current revision', async () => {
  await denied(baseScope, { ...baseSource, revision: 'revision-b' }, baseConfirmation);
});

test('no canonical source visibility proof denies dispatch', async () => {
  const { visibleToAllBoardReaders: _unused, ...withoutProof } = baseSource;
  await denied(baseScope, withoutProof, baseConfirmation);
});

test('an otherwise eligible source cannot dispatch without explicit confirmation', async () => {
  await denied(baseScope, baseSource, null);
});

test('a same-board source with narrower visibility denies dispatch', async () => {
  await denied(
    baseScope,
    { ...baseSource, visibleToAllBoardReaders: false },
    baseConfirmation,
  );
});

test('a colliding source ID on another board in the same tenant denies dispatch', async () => {
  await denied(baseScope, { ...baseSource, boardId: 'private-board-b' }, baseConfirmation);
});

test('colliding board and source IDs from another tenant deny dispatch', async () => {
  await denied(baseScope, { ...baseSource, tenantId: 'tenant-b' }, baseConfirmation);
});

test('source visibility revoked between confirmation and dispatch is checked again', async () => {
  const { runner, counts } = rig();
  let currentSource = baseSource;
  let completeRead;
  const readBarrier = new Promise((resolve) => { completeRead = resolve; });
  const queued = (async () => {
    await readBarrier;
    return runner.launch(baseScope, currentSource, baseConfirmation);
  })();
  currentSource = { ...baseSource, visibleToAllBoardReaders: false };
  completeRead();
  assert.equal((await queued).status, 'denied');
  assert.deepEqual(counts(), { dispatched: 0, fixtureWrites: 0 });
});

test('altering any frozen confirmation identity denies dispatch', async (t) => {
  for (const [field, value] of [
    ['actorId', 'editor-b'],
    ['tenantId', 'tenant-b'],
    ['boardId', 'board-b'],
    ['sourceId', 'other-source'],
    ['revision', 'revision-b'],
    ['mode', 'non-fixed'],
    ['requestId', ''],
  ]) {
    await t.test(field, async () => {
      await denied(baseScope, baseSource, { ...baseConfirmation, [field]: value });
    });
  }
});

test('reusing a finished request ID with a changed, otherwise valid tuple does not dispatch again', async () => {
  const { runner, counts } = rig();
  const original = await runner.launch(baseScope, baseSource, baseConfirmation);
  assert.equal(original.status, 'completed');
  assert.deepEqual(await runner.launch(baseScope, baseSource, baseConfirmation), original);
  const currentSource = { ...baseSource, revision: 'revision-b' };
  const altered = { ...baseConfirmation, revision: currentSource.revision };
  assert.equal((await runner.launch(baseScope, currentSource, altered)).status, 'denied');
  assert.deepEqual(counts(), { dispatched: 1, fixtureWrites: 1 });
});
