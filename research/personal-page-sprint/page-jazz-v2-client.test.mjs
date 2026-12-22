import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageJazzClient } from './page-jazz-v2-client.mjs';
import { createExamplePorts } from './page-jazz-v2-example.mjs';

const A = { accountId: 'A', boardId: 'board', pageId: 'page' };
const B = { ...A, accountId: 'B' };
const oldEpoch = '11111111-1111-4111-8111-111111111111';
const newEpoch = '22222222-2222-4222-8222-222222222222';
const defaults = { hideOptionalDescription: false, meetingPlace: 'normal' };
const snapshot = (membershipEpoch = oldEpoch, version = 0, rules = defaults) => ({ membershipEpoch, version, rules });
const seeds = [{ scope: A, snapshot: snapshot() }, { scope: B, snapshot: snapshot(newEpoch) }];
const saveCalls = (example) => example.calls.filter((call) => call.kind === 'save');
const setup = (open) => {
  const example = createExamplePorts(seeds);
  const bridge = createPageJazzClient({ openPort: (scope) => {
    const port = example.openPort(scope);
    return open ? open(port, scope) : port;
  } });
  return { example, bridge };
};
function deferred() {
  let resolve;
  const wait = new Promise((done) => { resolve = done; });
  return { resolve, wait };
}

test('documented port subscribes then reads; partial edit preserves other strict native field, extra rejected', async () => {
  const { example, bridge } = setup();
  await bridge.bind(A);
  assert.deepEqual(example.calls.map(({ kind }) => kind), ['watch', 'read']);
  await bridge.save({ meetingPlace: 'first' }, 'first');
  assert.deepEqual(saveCalls(example)[0].command, {
    membershipEpoch: oldEpoch, expectedVersion: 0, requestId: 'first',
    rules: { hideOptionalDescription: false, meetingPlace: 'first' },
  });
  assert.equal(bridge.state().receipt.changed, true);
  await bridge.save({ mode: 'reverse' }, 'wrong');
  assert.equal(saveCalls(example).length, 1);
  assert.equal(bridge.state().error, 'INVALID_PAGE_RULES');
  await bridge.save({ hideOptionalDescription: true }, 'second');
  assert.deepEqual(bridge.state().snapshot.rules, { hideOptionalDescription: true, meetingPlace: 'first' });
});
test('native no-op ACK confirms at same version; duplicate fresh ID is not a request', async () => {
  const { bridge, example } = setup();
  await bridge.bind(A);
  const result = await bridge.save({ meetingPlace: 'normal' }, 'noop');
  assert.deepEqual(result.receipt, { membershipEpoch: oldEpoch, requestId: 'noop', version: 0, changed: false });
  await bridge.save({ meetingPlace: 'first' }, 'noop');
  assert.equal(saveCalls(example).length, 1);
  assert.equal(bridge.state().error, 'INVALID_OR_USED_REQUEST_ID');
});
test('unknown outcome pulls a view but no receipt; explicit same-command replay after newer write', async () => {
  let drop = true;
  const { bridge, example } = setup((port) => ({
    ...port,
    async saveOwnPage(command, ack) {
      if (!drop) return port.saveOwnPage(command, ack);
      drop = false;
      await port.saveOwnPage(command, () => {});
      throw new Error('PAGE_COMMIT_OUTCOME_UNKNOWN');
    },
  }));
  await bridge.bind(A);
  await bridge.save({ meetingPlace: 'first' }, 'lost');
  const held = bridge.state().held;
  assert.equal(bridge.state().status, 'unknown');
  assert.equal(bridge.state().receipt, null);
  assert.equal(bridge.state().snapshot.version, 1);
  assert.equal(bridge.state().canRetry, true);
  await example.openPort(A).saveOwnPage({
    membershipEpoch: oldEpoch, requestId: 'other-tab', expectedVersion: 1,
    rules: { hideOptionalDescription: true, meetingPlace: 'first' },
  }, () => {});
  await bridge.reconnect();
  assert.equal(bridge.state().snapshot.version, 2);
  assert.equal(bridge.state().receipt, null);
  assert.deepEqual(bridge.state().held, held);
  await bridge.retry();
  assert.deepEqual(saveCalls(example).filter(({ command }) => command.requestId === 'lost').map(({ command }) => command), [held, held]);
  assert.equal(bridge.state().snapshot.version, 2);
  assert.deepEqual(bridge.state().receipt, { membershipEpoch: oldEpoch, requestId: 'lost', version: 1, changed: true });
});
test('empty wake only pulls fresh own snapshot; terminal end clears view; reconnect does not send', async () => {
  let wake;
  const { example, bridge } = setup((port) => ({
    ...port,
    async watchOwnPage(signal, onWake, end) {
      wake = onWake;
      return port.watchOwnPage(signal, onWake, end);
    },
  }));
  await bridge.bind(A);
  const n = example.calls.length;
  wake({ version: 999 });
  assert.equal(example.calls.length, n);
  wake();
  assert.deepEqual(example.calls.at(-1), { kind: 'read', scope: A, expectedEpoch: oldEpoch });
  example.end(A);
  assert.equal(bridge.state().snapshot, null);
  assert.equal(bridge.state().canSave, false);
  await bridge.reconnect();
  assert.equal(bridge.state().snapshot.version, 0);
  assert.equal(saveCalls(example).length, 0);
});
test('A → B → A fences a postcommit old receipt and never treats observed view as receipt', async () => {
  const dispatched = deferred();
  const release = deferred();
  const { bridge, example } = setup((port) => ({
    ...port,
    async saveOwnPage(command, ack) {
      if (command.requestId !== 'old-A') return port.saveOwnPage(command, ack);
      let receipt;
      await port.saveOwnPage(command, (v) => { receipt = v; });
      dispatched.resolve();
      await release.wait;
      ack(receipt);
    },
  }));
  await bridge.bind(A);
  const old = bridge.save({ meetingPlace: 'first' }, 'old-A');
  await dispatched.wait;
  await bridge.bind(B);
  assert.equal(bridge.state().snapshot.membershipEpoch, newEpoch);
  await bridge.bind(A);
  const count = example.calls.length;
  release.resolve();
  await old;
  assert.equal(example.calls.length, count, 'old continuation may not read or write in new A context');
  assert.equal(bridge.state().snapshot.version, 1);
  assert.equal(bridge.state().receipt, null);
  assert.equal(bridge.state().held, null);
  await bridge.bind(null);
  assert.equal(bridge.state().snapshot, null);
  assert.equal(bridge.state().canRetry, false);
});
test('membership rollover refuses old retry; explicit new bind observes new epoch', async () => {
  const { example, bridge } = setup((port) => ({
    ...port, async saveOwnPage(command) {
      await port.saveOwnPage(command, () => {});
      throw new Error('PAGE_ROLE_CHANGED');
    },
  }));
  await bridge.bind(A);
  await bridge.save({ meetingPlace: 'first' }, 'older');
  assert.equal(bridge.state().status, 'unknown');
  example.replaceMembership(A, snapshot(newEpoch));
  await bridge.reconnect();
  assert.equal(bridge.state().status, 'detached');
  assert.equal(bridge.state().error, 'PAGE_MEMBERSHIP_CHANGED');
  assert.equal(bridge.state().held, null);
  await bridge.retry();
  assert.equal(saveCalls(example).length, 1);
  await bridge.bind(A);
  assert.equal(bridge.state().snapshot.membershipEpoch, newEpoch);
  assert.equal(bridge.state().snapshot.version, 0);
});
test('unknown read fields fail closed instead of being silently dropped before edit', async () => {
  const { bridge, example } = setup((port) => ({
    ...port, async readOwnPage(emit) { emit(snapshot(oldEpoch, 0, { ...defaults, experimental: true })); },
  }));
  await bridge.bind(A);
  await bridge.save({ meetingPlace: 'first' }, 'unsafe');
  assert.equal(bridge.state().canSave, false);
  assert.equal(bridge.state().error, 'INVALID_PAGE_RULES');
  assert.equal(saveCalls(example).length, 0);
});

test('trusted gate may synchronously rebind; the old submit still cannot dispatch', async () => {
  const example = createExamplePorts(seeds);
  let checks = 0, armed = false, switched;
  const bridge = createPageJazzClient({ openPort(scope) {
    const original = example.openPort(scope);
    return { ...original, canPersonalize() {
      if (armed && scope.accountId === 'A' && ++checks === 3) {
        armed = false;
        switched = bridge.bind(B);
      }
      return original.canPersonalize();
    } };
  } });
  await bridge.bind(A);
  armed = true;
  await bridge.save({ meetingPlace: 'first' }, 'fenced');
  assert.ok(switched, 'rebind was triggered inside final admission check');
  await switched;
  assert.equal(bridge.state().scope.accountId, 'B');
  assert.equal(saveCalls(example).length, 0);
});

test('observer exception cannot strand the attempted save', async () => {
  const example = createExamplePorts(seeds);
  const bridge = createPageJazzClient({ openPort: example.openPort, onState(state) {
    if (state.status === 'saving') throw new Error('test observer failure');
  } });
  await bridge.bind(A);
  await bridge.save({ meetingPlace: 'first' }, 'observer');
  assert.equal(saveCalls(example).length, 1);
  assert.equal(bridge.state().status, 'confirmed');
  assert.equal(bridge.state().held, null);
});

test('terminal admission error after commit reports unknown outcome without exposing old context', async () => {
  const { example, bridge } = setup((port) => ({
    ...port, async saveOwnPage(command) {
      await port.saveOwnPage(command, () => {});
      throw new Error('PAGE_ADMISSION_ENDED');
    },
  }));
  await bridge.bind(A);
  const ended = await bridge.save({ meetingPlace: 'first' }, 'retired');
  assert.equal(ended.outcome, 'unknown');
  assert.equal(ended.error, 'PAGE_ADMISSION_ENDED');
  assert.equal(ended.status, 'detached');
  assert.equal(ended.held, null);
  assert.equal(ended.receipt, null);
  assert.equal(ended.snapshot, null);
  await bridge.retry();
  assert.equal(saveCalls(example).length, 1);
  await bridge.bind(A);
  assert.equal(bridge.state().outcome, null);
  assert.equal(bridge.state().snapshot.version, 1);
  assert.equal(bridge.state().receipt, null);
});

test('edit-start freezes both rules, refuses watched revisions without sending, and requires a new draft and ID', async () => {
  const { bridge, example } = setup();
  await bridge.bind(A);
  const old = bridge.beginEdit();
  assert.ok(Object.isFrozen(old) && Object.isFrozen(old.rules) && Object.isFrozen(old.scope));
  assert.deepEqual(old, { scope: A, membershipEpoch: oldEpoch, expectedVersion: 0, rules: defaults });
  await example.openPort(A).saveOwnPage({
    membershipEpoch: oldEpoch, expectedVersion: 0, requestId: 'other-editor',
    rules: { hideOptionalDescription: true, meetingPlace: 'normal' },
  }, () => {});
  await bridge.refresh();
  assert.equal(bridge.state().snapshot.version, 1);
  assert.deepEqual(old.rules, defaults);
  const stale = await bridge.submitDraft(old, { meetingPlace: 'first' }, 'first-submit');
  assert.equal(stale.status, 'stale');
  assert.equal(stale.error, 'PAGE_EDIT_STALE');
  assert.equal(stale.receipt, null);
  assert.equal(saveCalls(example).length, 1, 'only the separate editor sent anything');
  const fresh = bridge.beginEdit();
  await bridge.submitDraft(fresh, { meetingPlace: 'first' }, 'first-submit');
  assert.equal(bridge.state().error, 'INVALID_OR_USED_REQUEST_ID');
  assert.equal(saveCalls(example).length, 1);
  await bridge.submitDraft(fresh, { meetingPlace: 'first' }, 'reviewed');
  assert.deepEqual(saveCalls(example).at(-1).command, {
    membershipEpoch: oldEpoch, expectedVersion: 1, requestId: 'reviewed',
    rules: { hideOptionalDescription: true, meetingPlace: 'first' },
  });
});

test('same-context reconnect can keep a draft; account A → B → A retires it', async () => {
  const { bridge, example } = setup();
  await bridge.bind(A);
  const first = bridge.beginEdit();
  await bridge.reconnect();
  assert.equal((await bridge.submitDraft(first, { meetingPlace: 'normal' }, 'noop-draft')).receipt.changed, false);
  const retired = bridge.beginEdit();
  await bridge.bind(B);
  await bridge.bind(A);
  await bridge.submitDraft(retired, { meetingPlace: 'first' }, 'not-revived');
  await bridge.submitDraft({ ...bridge.beginEdit() }, { meetingPlace: 'first' }, 'not-a-token');
  assert.equal(bridge.state().scope.accountId, 'A');
  assert.equal(bridge.state().status, 'ready');
  assert.equal(saveCalls(example).length, 1);
});

test('unknown draft submit consumes the edit; only explicit retry reuses exact original command', async () => {
  let first = true;
  const { bridge, example } = setup((port) => ({
    ...port, async saveOwnPage(command, ack) {
      if (!first) return port.saveOwnPage(command, ack);
      first = false;
      await port.saveOwnPage(command, () => {});
      throw new Error('PAGE_COMMIT_OUTCOME_UNKNOWN');
    },
  }));
  await bridge.bind(A);
  const draft = bridge.beginEdit();
  await bridge.submitDraft(draft, { meetingPlace: 'first' }, 'draft-lost');
  const original = bridge.state().held;
  assert.equal(original.expectedVersion, draft.expectedVersion);
  assert.equal(bridge.state().snapshot.version, 1);
  assert.equal(bridge.state().receipt, null);
  await bridge.submitDraft(draft, { hideOptionalDescription: true }, 'unwanted');
  assert.equal(saveCalls(example).length, 1);
  await bridge.retry();
  assert.deepEqual(saveCalls(example).map(({ command }) => command), [original, original]);
});

test('draft accepts plain data without invoking accessor values', async () => {
  const { bridge, example } = setup();
  await bridge.bind(A);
  const draft = bridge.beginEdit();
  let called = false;
  const accessor = { get meetingPlace() { called = true; return 'first'; } };
  await bridge.submitDraft(draft, accessor, 'accessor');
  assert.equal(bridge.state().error, 'INVALID_PAGE_RULES');
  assert.equal(called, false);
  assert.equal(saveCalls(example).length, 0);
});

test('same-context normalization callback cannot dispatch twice or overwrite a newer Save', async () => {
  for (const fail of [false, true]) {
    const release = deferred(), dispatches = [];
    const { bridge } = setup((port) => ({
      ...port, async saveOwnPage(command, ack) {
        dispatches.push(command.requestId);
        await release.wait;
        return port.saveOwnPage(command, ack);
      },
    }));
    await bridge.bind(A);
    const draft = bridge.beginEdit();
    let nested;
    const rules = new Proxy({ meetingPlace: 'first' }, {
      ownKeys(record) {
        nested ??= bridge.save({ hideOptionalDescription: true }, 'ordinary-save');
        if (fail) throw new Error('edit-data normalization stopped');
        return Reflect.ownKeys(record);
      },
    });
    try {
      const outer = bridge.submitDraft(draft, rules, 'outer-draft');
      assert.deepEqual(dispatches, ['ordinary-save']);
      assert.equal((await outer).status, 'saving');
      assert.equal(bridge.state().held.requestId, 'ordinary-save');
    } finally { release.resolve(); }
    assert.equal((await nested).receipt.requestId, 'ordinary-save');
  }
});
