import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const BASE = '8105f4fe0f640b93dfc1215a1a386b18d133e877';
const V2_TREE = '283b7f24aa5f43500536492c6a1c5cd8ad4fe93c';
const src = resolve(process.env.DIM0_BRIDGE_CLIENT_CHECKOUT ?? '.');
const v2 = resolve(process.env.DIM0_BRIDGE_NATIVE_CONTRACT_CHECKOUT ?? '.');
const git = (repo, ...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
for (const repo of [src, v2]) {
  assert.equal(git(repo, 'rev-parse', 'HEAD'), BASE);
  assert.equal(git(repo, 'diff', '--name-only'), '');
}
assert.equal(git(v2, 'write-tree'), V2_TREE);
assert.equal(git(src, 'write-tree'), process.env.DIM0_BRIDGE_CLIENT_TREE);
const { createPageJazzClient } = await import(pathToFileURL(join(src, 'research/personal-page-sprint/page-jazz-v2-client.mjs')).href);
const native = await import(pathToFileURL(join(v2, 'integrations/patchboard/apps/server/src/page-private-contract.ts')).href);
const boardId = randomUUID();
const A = Object.freeze({ accountId: randomUUID(), boardId, pageId: 'own-page' });
const B = Object.freeze({ accountId: randomUUID(), boardId, pageId: 'own-page' });
const SCOPE = (s) => JSON.stringify([s.accountId, s.boardId, s.pageId]);
const cfg = (hideOptionalDescription = false, meetingPlace = 'normal') => ({ hideOptionalDescription, meetingPlace });
const clone = (x) => structuredClone(x);

async function until(get, detail, timeout = 1200) {
  const end = Date.now() + timeout;
  do {
    const value = get();
    if (value) return value;
    await sleep(6);
  } while (Date.now() < end);
  throw new Error('Timed out: ' + detail);
}
function barrier() {
  let release;
  const wait = new Promise((done) => { release = done; });
  return { wait, release };
}

// Synthetic host/session and backing state. Wire validation and the save/replay
// decisions run the exact published dependency-free Jazz v2 reducer. No Jazz/
// OAuth transport, transactions, admission, real DB, or delivery is simulated
// as "tested". Watch signals are explicitly delivered by the harness.
function makeFixture(t) {
  const rows = new Map([
    [SCOPE(A), { membershipEpoch: randomUUID(), version: 4, rules: cfg(true) }],
    [SCOPE(B), { membershipEpoch: randomUUID(), version: 9, rules: cfg(false, 'first') }],
  ]);
  const receipts = new Map();
  const faults = [];
  const calls = { opens: [], reads: [], saves: [], watches: [], transitions: [], external: [] };
  const cleanups = [];

  function apply(scope, raw) {
    const cmd = native.parseCommand(raw);
    const key = SCOPE(scope);
    const priorKey = JSON.stringify([key, cmd.membershipEpoch, cmd.requestId]);
    const digest = createHash('sha256').update(native.fingerprintInput(cmd)).digest('hex');
    const result = native.decide(rows.get(key), cmd, scope, digest, receipts.get(priorKey));
    if (!result.replay) {
      rows.set(key, result.snapshot);
      receipts.set(priorKey, { ...scope, ...result.receipt, fingerprint: digest });
    }
    return result;
  }

  function alter(scope, rules) {
    const now = rows.get(SCOPE(scope));
    const r = apply(scope, {
      membershipEpoch: now.membershipEpoch,
      expectedVersion: now.version,
      requestId: randomUUID(),
      rules,
    });
    calls.external.push({ scope, ...r });
    return clone(r.snapshot);
  }

  const faultsOf = (method, scope) => {
    const i = faults.findIndex((f) => f.method === method && f.scope === SCOPE(scope));
    return i < 0 ? null : faults.splice(i, 1)[0];
  };

  let allowed = true;
  let gateObserver;
  function openPort(scope) {
    const slot = calls.opens.length + 1;
    const portScope = clone(scope);
    calls.opens.push({ slot, scope: portScope });
    return {
      canPersonalize() {
        gateObserver?.(portScope);
        return allowed;
      },
      async readOwnPage(emit, expectedEpoch) {
        const observed = clone(rows.get(SCOPE(portScope)));
        const item = { slot, observed, expectedEpoch, emitted: false };
        calls.reads.push(item);
        if (expectedEpoch !== undefined && expectedEpoch !== observed.membershipEpoch) {
          throw Error('PAGE_MEMBERSHIP_CHANGED');
        }
        const fault = faultsOf('read', portScope);
        if (fault) {
          fault.record = item;
          fault.seen = true;
          if (fault.kind === 'hold') await fault.barrier.wait;
          if (fault.kind === 'fail') throw Error('synthetic read unavailable');
        }
        item.emitted = true;
        emit(observed);
        // No Snapshot returned by the adapter; native read depends on the callback.
      },
      async saveOwnPage(command, ack) {
        const r = apply(portScope, command);
        const item = { slot, command: clone(command), ...clone(r), acked: false };
        calls.saves.push(item);
        const fault = faultsOf('save', portScope);
        if (fault) {
          fault.record = item;
          fault.seen = true;
          if (fault.kind === 'hold') await fault.barrier.wait;
          if (fault.kind === 'drop') throw Error('PAGE_COMMIT_OUTCOME_UNKNOWN');
          if (fault.kind === 'admission-after') throw Error('PAGE_ADMISSION_ENDED');
          if (fault.kind === 'wrong-ack') {
            ack({ ...r.receipt, requestId: randomUUID() });
            return;
          }
        }
        item.acked = true;
        ack(clone(r.receipt)); // Deliberately no native replay bit in callback.
      },
      async watchOwnPage(signal, wake, end) {
        const watch = {
          slot, signal, closed: false,
          send(...args) { wake(...args); }, // queue can deliver callback even after close (synthetic)
          finish() { end(); },
        };
        calls.watches.push(watch);
        const fault = faultsOf('watch', portScope);
        if (fault) {
          fault.record = watch;
          fault.seen = true;
          if (fault.kind === 'hold') await fault.barrier.wait;
        }
        return () => { watch.closed = true; };
      },
    };
  }
  const client = createPageJazzClient({ openPort, onState: (x) => calls.transitions.push(clone(x)) });
  t.after(() => {
    cleanups.forEach((g) => g.release());
    return client.bind(null);
  });
  return {
    client, calls, alter, snapshot: (scope) => clone(rows.get(SCOPE(scope))),
    allow(value) { allowed = value; },
    observeGate(fn) { gateObserver = fn; },
    fault(method, scope, kind) {
      const f = { method, scope: SCOPE(scope), kind, barrier: barrier(), seen: false, release() { this.barrier.release(); } };
      cleanups.push(f);
      faults.push(f);
      return f;
    },
    async bind(scope) {
      await client.bind(scope);
      if (scope) await until(() => client.state().snapshot?.membershipEpoch === rows.get(SCOPE(scope)).membershipEpoch,
        'bound authorized synthetic snapshot');
    },
  };
}

test('unknown after durable write, then native exact replay after a newer write: hold ID, revision and complete rules', { timeout: 5000 }, async (t) => {
  const f = makeFixture(t);
  await f.bind(A);
  const v4 = f.snapshot(A);
  const req = randomUUID();
  const partial = { meetingPlace: 'first' };
  f.fault('save', A, 'drop');
  await f.client.save(partial, req);
  partial.meetingPlace = 'normal'; // caller cannot mutate held command
  await until(() => f.client.state().canRetry && f.client.state().snapshot?.version === 5, 'read after unknown outcome');
  assert.equal(f.calls.saves.length, 1, 'GET/watch must not automatically retry');
  assert.equal(f.client.state().receipt == null, true, 'authorized GET is not the missing receipt');
  assert.deepEqual(f.calls.saves[0].command, {
    membershipEpoch: v4.membershipEpoch, expectedVersion: 4, requestId: req, rules: cfg(true, 'first'),
  });
  assert.deepEqual(Object.keys(f.calls.saves[0].command).sort(), ['expectedVersion', 'membershipEpoch', 'requestId', 'rules']);
  const v6 = f.alter(A, cfg(false, 'normal'));
  assert.equal(v6.version, 6);
  // A real v2 wake is empty. Force an actual read of authorization-bound state.
  const reads = f.calls.reads.length;
  f.calls.watches.at(-1).send();
  await until(() => f.client.state().snapshot?.version === 6 && f.client.state().canRetry, 'watch woke a refresh of latest rules');
  assert.ok(f.calls.reads.length > reads);
  assert.equal(f.calls.saves.length, 1);
  assert.equal(f.client.state().receipt == null, true);
  await f.client.retry();
  const [first, repeated] = f.calls.saves;
  assert.equal(f.calls.saves.length, 2);
  assert.deepEqual(repeated.command, first.command);
  assert.equal(repeated.replay, true, 'exact server-side reducer classified that as a replay');
  assert.deepEqual(repeated.receipt, first.receipt);
  assert.deepEqual(f.client.state().receipt, first.receipt);
  assert.deepEqual(f.client.state().snapshot, v6, 'older original receipt cannot reinstall older rules');
  assert.deepEqual(f.snapshot(A), v6);
  assert.equal(f.client.state().canRetry, false);
});

test('native changed:false receipt confirms an ordinary no-op without manufacturing a new version', { timeout: 5000 }, async (t) => {
  const f = makeFixture(t);
  await f.bind(A);
  const before = f.snapshot(A);
  await f.client.save({ hideOptionalDescription: true }, randomUUID());
  assert.equal(f.calls.saves.length, 1);
  assert.equal(f.calls.saves[0].replay, false);
  assert.deepEqual(f.client.state().receipt, f.calls.saves[0].receipt);
  assert.equal(f.client.state().receipt.changed, false);
  assert.equal(f.client.state().receipt.version, before.version);
  assert.deepEqual(f.snapshot(A), before);
  assert.equal(f.client.state().canRetry, false);
});

test('delayed same-context own read cannot overwrite newer snapshot pulled after an empty watch signal', { timeout: 5000 }, async (t) => {
  const f = makeFixture(t);
  await f.bind(A);
  const slow = f.fault('read', A, 'hold');
  const pending = f.client.refresh();
  await until(() => slow.seen, 'old v4 read in progress');
  assert.equal(slow.record.observed.version, 4);
  const expected = f.alter(A, cfg(false, 'first'));
  const watch = f.calls.watches.at(-1);
  watch.send();
  await until(() => f.client.state().snapshot?.version === expected.version, 'empty wake performs fresh own read');
  slow.release();
  await pending;
  await new Promise(setImmediate);
  assert.deepEqual(f.client.state().snapshot, expected);
  assert.equal(f.calls.saves.length, 0);
  assert.equal(f.client.state().receipt == null, true);
  const latest = f.calls.reads.at(-1);
  assert.deepEqual(latest.observed, expected);
});

test('A→B→A and logout retire late own read, Save ACK and watch; next ordinary A Save gets a different ID', { timeout: 5000 }, async (t) => {
  const f = makeFixture(t);
  await f.bind(A);
  const oldWatch = f.calls.watches.at(-1);
  const oldSave = f.fault('save', A, 'hold');
  const oldId = randomUUID();
  const pendingSave = f.client.save({ meetingPlace: 'first' }, oldId);
  await until(() => oldSave.seen, 'A Save already applied by reducer but ACK held');
  assert.equal(oldSave.record.snapshot.version, 5);
  const oldRead = f.fault('read', A, 'hold');
  const pendingRead = f.client.refresh();
  await until(() => oldRead.seen, 'late old A own GET in flight');
  await f.bind(B);
  assert.equal(oldWatch.signal.aborted, true);
  assert.equal(oldWatch.closed, true);
  assert.deepEqual(f.client.state().snapshot, f.snapshot(B));
  await f.bind(A);
  const newWatch = f.calls.watches.at(-1);
  assert.notEqual(newWatch, oldWatch);
  assert.equal(f.client.state().snapshot.version, 5);
  assert.equal(f.client.state().receipt == null, true, 'same account after return is a different client lease');
  const readCount = f.calls.reads.length;
  oldWatch.send();
  oldWatch.finish();
  oldRead.release();
  oldSave.release();
  await Promise.all([pendingRead, pendingSave]);
  await new Promise(setImmediate);
  assert.equal(f.calls.reads.length, readCount);
  assert.equal(f.client.state().receipt == null, true);
  assert.equal(f.client.state().canRetry, false);
  assert.equal(f.client.state().held == null, true);
  assert.equal(f.client.state().canSave, true);

  const newId = randomUUID();
  await f.client.save({ hideOptionalDescription: false }, newId);
  assert.deepEqual(f.calls.saves.map((x) => x.command.requestId), [oldId, newId]);
  assert.equal(f.calls.saves[1].command.expectedVersion, 5);
  assert.deepEqual(f.calls.saves[1].command.rules, cfg(false, 'first'));
  assert.equal(f.client.state().receipt.requestId, newId);
  assert.equal(f.client.state().snapshot.version, 6);
  const logoutRead = f.fault('read', A, 'hold');
  const pendingLogoutRead = f.client.refresh();
  await until(() => logoutRead.seen, 'GET in flight while leaving');
  await f.client.bind(null);
  assert.equal(newWatch.signal.aborted, true);
  const reads = f.calls.reads.length;
  newWatch.send();
  logoutRead.release();
  await pendingLogoutRead;
  await new Promise(setImmediate);
  assert.equal(f.calls.reads.length, reads);
  assert.equal(f.calls.saves.length, 2);
  assert.equal(f.client.state().scope == null, true);
  assert.equal(f.client.state().snapshot == null, true);
  assert.equal(f.client.state().receipt == null, true);
  assert.equal(f.client.state().held == null, true);
  assert.equal(f.client.state().canSave, false);
  assert.equal(f.client.state().canRetry, false);
});

test('foreign request ID in otherwise well-formed ACK is unknown; exact explicit retry is not automatic', { timeout: 5000 }, async (t) => {
  const f = makeFixture(t);
  await f.bind(A);
  f.fault('save', A, 'wrong-ack');
  const chosen = randomUUID();
  await f.client.save({ meetingPlace: 'first' }, chosen);
  await until(() => f.client.state().canRetry && f.client.state().snapshot?.version === 5, 'mismatched receipt classified as unknown');
  assert.equal(f.client.state().receipt == null, true);
  assert.equal(f.calls.saves.length, 1);
  await f.client.retry();
  assert.equal(f.calls.saves.length, 2);
  assert.deepEqual(f.calls.saves[0].command, f.calls.saves[1].command);
  assert.equal(f.calls.saves[1].replay, true);
  assert.equal(f.client.state().receipt.requestId, chosen);
});

test('watch end blocks local Save; explicit fresh reconnect can read again but never retries a held command', { timeout: 5000 }, async (t) => {
  const f = makeFixture(t);
  await f.bind(A);
  f.fault('save', A, 'drop');
  await f.client.save({ meetingPlace: 'first' }, randomUUID());
  await until(() => f.client.state().canRetry, 'unknown action remains held');
  const oldWatch = f.calls.watches.at(-1);
  oldWatch.finish();
  assert.equal(f.client.state().canRetry, false);
  assert.equal(f.client.state().canSave, false);
  const calls = f.calls.saves.length;
  await f.client.retry();
  assert.equal(f.calls.saves.length, calls);
  await f.client.reconnect();
  await until(() => f.client.state().canRetry && f.client.state().snapshot?.version === 5, 'read restored exact held action after explicit reconnect');
  assert.equal(f.calls.saves.length, calls);
  assert.equal(f.client.state().receipt == null, true);
  await f.client.retry();
  assert.equal(f.calls.saves.length, calls + 1);
  assert.deepEqual(f.calls.saves.at(-1).command, f.calls.saves[0].command);
});

test('proposed synthetic UI mode is not a native v2 write; explicit false host gate also never dispatches', { timeout: 5000 }, async (t) => {
  const f = makeFixture(t);
  await f.bind(A);
  await f.client.save({ mode: 'reverse' }, randomUUID());
  assert.equal(f.calls.saves.length, 0);
  f.allow(false);
  await f.client.save({ meetingPlace: 'first' }, randomUUID());
  assert.equal(f.calls.saves.length, 0);
  assert.deepEqual(f.snapshot(A).rules, cfg(true));
});

test('subscription handle returned after A is retired is disposed and its queued signals remain inert', { timeout: 5000 }, async (t) => {
  const f = makeFixture(t);
  const heldWatch = f.fault('watch', A, 'hold');
  const pendingA = f.client.bind(A);
  await until(() => heldWatch.seen, 'A watch acquisition held before disposer returned');
  await f.bind(B);
  assert.equal(heldWatch.record.signal.aborted, true);
  const reads = f.calls.reads.length;
  heldWatch.record.send();
  heldWatch.record.finish();
  heldWatch.release();
  await pendingA;
  await until(() => heldWatch.record.closed, 'acquired stale disposer is called');
  assert.equal(f.calls.reads.length, reads);
  assert.equal(f.calls.saves.length, 0);
  assert.deepEqual(f.client.state().snapshot, f.snapshot(B));
});

test('synchronous trusted gate rebinds while Save is poised to dispatch; old native command never reaches the port', { timeout: 5000 }, async (t) => {
  const f = makeFixture(t);
  await f.bind(A);
  const aBefore = f.snapshot(A);
  const bBefore = f.snapshot(B);
  let move;
  f.observeGate((scope) => {
    // When the bridge has already emitted "saving", this is its final gate
    // in the submit path, not an earlier no-op check in the state projection.
    if (scope.accountId !== A.accountId || f.calls.transitions.at(-1)?.status !== 'saving') return;
    f.observeGate(undefined); // one-shot synthetic trusted-host callback
    move = f.client.bind(B);
  });
  await f.client.save({ meetingPlace: 'first' }, randomUUID());
  assert.ok(move, 'test actually switched scope inside the final synchronous gate');
  await move;
  assert.deepEqual(f.client.state().scope, B);
  assert.deepEqual(f.client.state().snapshot, bBefore);
  assert.equal(f.client.state().held, null);
  assert.equal(f.calls.saves.length, 0);
  assert.deepEqual(f.snapshot(A), aBefore);
  assert.deepEqual(f.snapshot(B), bBefore);
  assert.equal(f.client.state().canSave, true);
});

test('admission-like signal after a sent write retires private state and exposes only unknown outcome; no retry or second write', { timeout: 5000 }, async (t) => {
  const f = makeFixture(t);
  await f.bind(A);
  const bBefore = f.snapshot(B);
  const revision = f.snapshot(A).version;
  const old = f.calls.watches.at(-1);
  f.fault('save', A, 'admission-after');
  const sent = await f.client.save({ meetingPlace: 'first' }, randomUUID());
  assert.equal(f.calls.saves.length, 1);
  assert.equal(f.calls.saves[0].acked, false);
  assert.equal(f.calls.saves[0].replay, false);
  // The actual pure v2 reducer accepted the write; the synthetic port terminated after it.
  assert.equal(f.snapshot(A).version, revision + 1);
  assert.equal(f.snapshot(A).rules.meetingPlace, 'first');
  assert.equal(old.signal.aborted, true);
  assert.equal(old.closed, true);
  assert.equal(sent.status, 'detached');
  assert.equal(sent.error, 'PAGE_ADMISSION_ENDED');
  assert.equal(sent.outcome, 'unknown');
  assert.equal(sent.scope, null);
  assert.equal(sent.snapshot, null);
  assert.equal(sent.held, null);
  assert.equal(sent.receipt, null);
  assert.equal(sent.canSave, false);
  assert.equal(sent.canRetry, false);
  const reads = f.calls.reads.length;
  old.send();
  old.finish();
  await f.client.retry();
  await f.client.refresh();
  await f.client.reconnect();
  assert.equal(f.calls.reads.length, reads);
  assert.equal(f.calls.saves.length, 1);
  await f.bind(B);
  assert.deepEqual(f.client.state().scope, B);
  assert.deepEqual(f.client.state().snapshot, bBefore);
  assert.equal(f.client.state().outcome, null);
  assert.equal(f.client.state().receipt, null);
  assert.equal(f.calls.saves.length, 1);
});
