import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const target = process.env.PAGE_CLIENT_MODULE;
const moduleURL = target
  ? (/^(file|data):/.test(target) ? target : pathToFileURL(resolve(target)))
  : new URL('../personal-page-sprint/page-jazz-v2-client.mjs', import.meta.url);
const { createPageJazzClient } = await import(moduleURL);

const epoch = '11111111-1111-4111-8111-111111111111';
const scope = { accountId: 'A', boardId: 'board', pageId: 'page' };
const base = { hideOptionalDescription: false, meetingPlace: 'normal' };
const moved = { ...base, meetingPlace: 'first' };
const snapshot = (version, rules) => ({ membershipEpoch: epoch, version, rules });

// Deliberately separate synthetic read observations from valid write receipts.
// This is an ordinary client recovery test, not a model of native Jazz.
function setup(initial) {
  let response = initial;
  const calls = [];
  const client = createPageJazzClient({ openPort: () => ({
    canPersonalize: () => true,
    watchOwnPage: async () => () => {},
    readOwnPage: async (cb) => { cb(response); },
    saveOwnPage: async (command, ack) => {
      calls.push(command);
      ack({ membershipEpoch: epoch, requestId: command.requestId,
        version: command.expectedVersion + 1, changed: true });
    },
  }) });
  return { client, calls, setRead: (value) => { response = value; } };
}

test('a valid v1 receipt does not permit Save on a subsequent stale own read at v0', async () => {
  const { client, calls } = setup(snapshot(0, base));
  await client.bind(scope);
  const state = await client.save({ meetingPlace: 'first' }, 'first');
  assert.equal(state.receipt.version, 1);
  assert.equal(state.canSave, false);
  await client.save({ hideOptionalDescription: true }, 'second');
  assert.equal(calls.length, 1, 'no second write while the own read is stale');
});

test('same-context reads can catch up to the exact acknowledged version', async () => {
  const { client, setRead } = setup(snapshot(0, base));
  await client.bind(scope);
  await client.save({ meetingPlace: 'first' }, 'first');
  setRead(snapshot(1, moved));
  const state = await client.refresh();
  assert.equal(state.receipt.version, 1);
  assert.deepEqual(state.snapshot, snapshot(1, moved));
  assert.equal(state.canSave, true);
});

test('a valid v1 receipt permits a newer v2 own read without regressing it', async () => {
  const { client, setRead } = setup(snapshot(0, base));
  await client.bind(scope);
  const newer = snapshot(2, { ...moved, hideOptionalDescription: true });
  setRead(newer);
  const state = await client.save({ meetingPlace: 'first' }, 'first');
  assert.equal(state.receipt.version, 1);
  assert.deepEqual(state.snapshot, newer);
  assert.equal(state.canSave, true);
});

test('reconnect rejects a changed rule payload at the same observed version', async () => {
  const { client, setRead } = setup(snapshot(4, base));
  await client.bind(scope);
  setRead(snapshot(4, moved));
  const state = await client.reconnect();
  assert.equal(state.canSave, false);
  assert.notDeepEqual(state.snapshot, snapshot(4, moved));
});

test('reconnect accepts the same payload at the same observed version', async () => {
  const existing = snapshot(4, base);
  const { client } = setup(existing);
  await client.bind(scope);
  const state = await client.reconnect();
  assert.deepEqual(state.snapshot, existing);
  assert.equal(state.canSave, true);
});
