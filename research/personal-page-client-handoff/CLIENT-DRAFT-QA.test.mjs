import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const BASE = '8105f4fe0f640b93dfc1215a1a386b18d133e877';
const V2_TREE = '283b7f24aa5f43500536492c6a1c5cd8ad4fe93c';
const src = resolve(process.env.DIM0_DRAFT_CLIENT_CHECKOUT ?? '.');
const v2 = resolve(process.env.DIM0_DRAFT_NATIVE_CONTRACT_CHECKOUT ?? '.');
const git = (repo, ...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
for (const repo of [src, v2]) {
  assert.equal(git(repo, 'rev-parse', 'HEAD'), BASE);
  assert.equal(git(repo, 'diff', '--name-only'), '');
}
assert.equal(git(v2, 'write-tree'), V2_TREE);
assert.equal(git(src, 'write-tree'), process.env.DIM0_DRAFT_CLIENT_TREE);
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
  const calls = { opens: [], reads: [], saves: [], attempts: [], watches: [], transitions: [], external: [] };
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
        calls.attempts.push({ slot, command: clone(command) });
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


test('edit created on v4 cannot silently acquire v5 after an empty watch', { timeout: 5000 }, async (t) => {
  const f = makeFixture(t);
  await f.bind(A);
  const started = f.client.state().snapshot;
  assert.equal(started.version, 4);
  const edits = { meetingPlace: 'first' };
  const id = randomUUID();
  const nativeDraft = f.client.beginEdit?.();
  const current = f.alter(A, cfg(false, 'normal'));
  assert.equal(current.version, 5);
  f.calls.watches.at(-1).send();
  await until(() => f.client.state().snapshot?.version === 5, 'fresh watch read while editor still open');
  // Old, ordinary fixture entry point has no edit-start capability.
  const result = f.client.submitDraft ? await f.client.submitDraft(nativeDraft, edits, id)
    : await f.client.save(edits, id);
  // A known changed snapshot must be refused locally, before a port call.
  assert.deepEqual({
    applied: f.snapshot(A).version,
    commands: f.calls.attempts.map((x) => [x.command.expectedVersion, x.command.rules]),
  }, { applied: 5, commands: [] });
  assert.equal(result.status, 'stale');
  assert.equal(result.error, 'PAGE_EDIT_STALE');
  assert.equal(result.receipt, null);
  assert.equal(result.held, null);
});

test('reviewing the current snapshot and explicitly opening a fresh draft preserves its complete rule basis', { timeout: 5000 }, async (t) => {
  const f = makeFixture(t);
  await f.bind(A);
  const old = f.client.beginEdit();
  const newer = f.alter(A, cfg(false, 'normal'));
  f.calls.watches.at(-1).send();
  await until(() => f.client.state().snapshot?.version === 5, 'new v5 snapshot');
  const staleId = randomUUID();
  await f.client.submitDraft(old, { meetingPlace: 'first' }, staleId);
  assert.equal(f.calls.attempts.length, 0);
  const fresh = f.client.beginEdit();
  assert.ok(Object.isFrozen(fresh));
  assert.ok(Object.isFrozen(fresh.scope));
  assert.ok(Object.isFrozen(fresh.rules));
  assert.deepEqual(fresh, {
    scope: A, membershipEpoch: newer.membershipEpoch, expectedVersion: 5, rules: cfg(false),
  });
  const newId = randomUUID();
  await f.client.submitDraft(fresh, { meetingPlace: 'first' }, newId);
  assert.deepEqual(f.calls.attempts.map((x) => x.command), [{
    membershipEpoch: newer.membershipEpoch, expectedVersion: 5, requestId: newId, rules: cfg(false, 'first'),
  }]);
  assert.deepEqual(f.client.state().snapshot, { ...newer, version: 6, rules: cfg(false, 'first') });
  assert.equal(f.client.state().receipt.requestId, newId);
});

test('older private draft is inert through A→B→A, logout and return even when tuple and version match', { timeout: 5000 }, async (t) => {
  const f = makeFixture(t);
  await f.bind(A);
  const fromA1 = f.client.beginEdit();
  await f.bind(B);
  const beforeB = f.client.state();
  await f.client.submitDraft(fromA1, { meetingPlace: 'first' }, randomUUID());
  assert.deepEqual(f.client.state(), beforeB);
  assert.equal(f.calls.attempts.length, 0);
  await f.bind(A);
  const beforeA2 = f.client.state();
  assert.equal(beforeA2.snapshot.version, fromA1.expectedVersion);
  assert.equal(beforeA2.snapshot.membershipEpoch, fromA1.membershipEpoch);
  await f.client.submitDraft(fromA1, { meetingPlace: 'first' }, randomUUID());
  assert.deepEqual(f.client.state(), beforeA2);
  assert.equal(f.calls.attempts.length, 0);

  const fromA2 = f.client.beginEdit();
  await f.client.bind(null);
  assert.equal(f.client.beginEdit(), null);
  const signedOut = f.client.state();
  await f.client.submitDraft(fromA2, { meetingPlace: 'first' }, randomUUID());
  assert.deepEqual(f.client.state(), signedOut);
  await f.bind(A);
  const beforeA3 = f.client.state();
  await f.client.submitDraft(fromA2, { meetingPlace: 'first' }, randomUUID());
  assert.deepEqual(f.client.state(), beforeA3);
  assert.equal(f.calls.attempts.length, 0);
  const submitted = f.client.beginEdit();
  const freshId = randomUUID();
  await f.client.submitDraft(submitted, { meetingPlace: 'first' }, freshId);
  assert.equal(f.calls.attempts.length, 1);
  assert.equal(f.client.state().receipt.requestId, freshId);
  assert.equal(f.snapshot(A).version, 5);
  assert.equal(f.snapshot(B).version, 9);
});

test('submitted draft with a lost ACK keeps exact rules and ID; resubmit is inert, only explicit retry dispatches', { timeout: 5000 }, async (t) => {
  const f = makeFixture(t);
  await f.bind(A);
  const draft = f.client.beginEdit();
  const requestId = randomUUID();
  const edits = { meetingPlace: 'first' };
  f.fault('save', A, 'drop');
  await f.client.submitDraft(draft, edits, requestId);
  edits.meetingPlace = 'normal';
  await until(() => f.client.state().canRetry && f.client.state().snapshot?.version === 5, 'authorized read, but ACK still unknown');
  assert.equal(f.client.state().receipt, null);
  assert.equal(f.client.beginEdit(), null);
  assert.deepEqual(f.calls.attempts[0].command, {
    membershipEpoch: draft.membershipEpoch, expectedVersion: 4, requestId, rules: cfg(true, 'first'),
  });
  await f.client.submitDraft(draft, edits, randomUUID());
  assert.equal(f.calls.attempts.length, 1);
  const newer = f.alter(A, cfg(false, 'normal'));
  f.calls.watches.at(-1).send();
  await until(() => f.client.state().snapshot?.version === 6 && f.client.state().canRetry, 'watch reads v6');
  assert.equal(f.calls.attempts.length, 1);
  assert.equal(f.client.state().receipt, null);
  await f.client.retry();
  assert.equal(f.calls.attempts.length, 2);
  assert.deepEqual(f.calls.attempts[1].command, f.calls.attempts[0].command);
  assert.equal(f.calls.saves[1].replay, true);
  assert.deepEqual(f.client.state().receipt, f.calls.saves[0].receipt);
  assert.deepEqual(f.client.state().snapshot, newer);
});

test('normal no-op draft receives unchanged version and cannot be submitted a second time', { timeout: 5000 }, async (t) => {
  const f = makeFixture(t);
  await f.bind(A);
  const draft = f.client.beginEdit();
  const once = randomUUID();
  await f.client.submitDraft(draft, { hideOptionalDescription: true }, once);
  assert.deepEqual(f.client.state().receipt, {
    membershipEpoch: draft.membershipEpoch, requestId: once, version: draft.expectedVersion, changed: false,
  });
  assert.equal(f.calls.attempts.length, 1);
  await f.client.submitDraft(draft, { meetingPlace: 'first' }, randomUUID());
  assert.equal(f.calls.attempts.length, 1);
  assert.equal(f.snapshot(A).version, draft.expectedVersion);
});

test('if unseen v5 wins on the server, sent draft still uses pinned v4 and gets real stale CAS', { timeout: 5000 }, async (t) => {
  const f = makeFixture(t);
  await f.bind(A);
  const draft = f.client.beginEdit();
  const current = f.alter(A, cfg(false, 'normal'));
  assert.equal(f.client.state().snapshot.version, 4); // no watch delivered yet
  const id = randomUUID();
  await f.client.submitDraft(draft, { meetingPlace: 'first' }, id);
  assert.deepEqual(f.calls.attempts.map((x) => x.command), [{
    membershipEpoch: draft.membershipEpoch, expectedVersion: 4, requestId: id, rules: cfg(true, 'first'),
  }]);
  assert.equal(f.calls.saves.length, 0);
  assert.equal(f.client.state().status, 'stale');
  assert.equal(f.client.state().error, 'PAGE_STALE_VERSION');
  assert.equal(f.client.state().held, null);
  assert.equal(f.client.state().receipt, null);
  assert.deepEqual(f.snapshot(A), current);
  assert.deepEqual(f.client.state().snapshot, current);
});
