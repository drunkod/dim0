import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { randomUUID, webcrypto } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { setTimeout as sleep } from 'node:timers/promises';
import { startRulesEdit, retryRulesEdit } from './RECOVERY-RULES.mjs';

const BASE = '8105f4fe0f640b93dfc1215a1a386b18d133e877';
const BASE_TREE = '9fa3b057e9859aadd01583130a1044841ebcf76a';
const repo = resolve(process.env.DIM0_RECOVERY_QA_CHECKOUT ?? '.');
const source = join(repo, 'research/personal-page-sprint');
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
assert.equal(git('rev-parse', 'HEAD'), BASE);
assert.equal(git('rev-parse', 'HEAD^{tree}'), BASE_TREE);
assert.equal(git('write-tree'), process.env.DIM0_RECOVERY_QA_TREE);
assert.equal(git('diff', '--name-only'), '');
assert.equal(git('ls-files', '--others', '--exclude-standard', 'research/personal-page-sprint'), '');
const { createPrototype } = await import(pathToFileURL(join(source, 'server.mjs')).href);
const initial = ['1. Fixture first', '2. Fixture second'];
const reversed = initial.toReversed();
const unsure = /not confirmed|unknown|не подтверж|неизвест/i;

function local(base, path) {
  const resolved = new URL(path, base);
  assert.equal(resolved.origin, new URL(base).origin);
  assert.equal(resolved.hostname, '127.0.0.1');
  return resolved;
}

async function until(get, detail, timeout = 1000) {
  const end = Date.now() + timeout;
  do {
    const value = get();
    if (value) return value;
    await sleep(5);
  } while (Date.now() < end);
  throw new Error('Timed out: ' + detail);
}
function readiness() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

async function signIn(base, role) {
  const r = await fetch(local(base, '/fixture-login?as=' + role), { redirect: 'manual' });
  assert.equal(r.status, 303);
  return r.headers.get('set-cookie').split(';', 1)[0];
}

async function http(base, cookie, route, command) {
  return fetch(local(base, route), {
    headers: {
      Cookie: cookie,
      ...(command ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(command ? { method: 'POST', body: JSON.stringify(command) } : {}),
    signal: AbortSignal.timeout(3000),
  });
}

function node(tag = '', { hidden = false, textContent = '' } = {}) {
  return {
    children: [], tag, hidden, textContent, disabled: false, attributes: new Map(),
    replaceChildren(...children) { this.children = children; },
    setAttribute(key, value) { this.attributes.set(key, value); },
    removeAttribute(key) { this.attributes.delete(key); },
    reset() {},
  };
}

async function openPage(base, cookie) {
  const html = await (await fetch(local(base, '/'))).text();
  const client = await (await fetch(local(base, '/page-client.js'))).text();
  assert.equal(client, await readFile(join(source, 'page-client.js'), 'utf8'));
  const dom = new Map(Array.from(html.matchAll(/<([a-z]+)([^>]*)\bid="([^"]+)"([^>]*)>/gi),
    ([, tag, preceding, id, suffix]) => [id, node(tag, { hidden: /\bhidden\b/.test(preceding + suffix) })]));
  for (const id of ['page', 'queue', 'layout', 'append', 'status']) assert.ok(dom.has(id));
  const trace = { reads: [], posts: [], events: [], opens: 0 };
  const faults = [];
  const releases = [];
  const fail = [];
  let feed;
  const hooks = new Map();
  let ignoreEvents = false;
  let closed = false;

  async function observeFetch(route, options = {}) {
    const method = options.method ?? 'GET';
    // Match only the next planned operation of the selected type.
    const faultIndex = faults.findIndex((f) => f.route === route && f.method === method);
    const fault = faultIndex === -1 ? null : faults.splice(faultIndex, 1)[0];
    const record = { route, method, forwarded: false, fault: fault?.kind };
    if (method === 'POST') {
      record.command = JSON.parse(options.body);
      trace.posts.push(record);
    } else {
      trace.reads.push(record);
    }
    if (fault?.kind === 'before') {
      record.completed = true;
      throw new TypeError('Synthetic disconnect before forwarding');
    }
    if (fault?.kind === 'stall-503') {
      // Model a gateway response whose status reached the client but whose body cannot yet arrive.
      // No request is forwarded to the actual fixture for this fault.
      const body = new ReadableStream({
        async pull(stream) {
          await fault.gate.promise;
          stream.enqueue(new TextEncoder().encode('{"error":"synthetic unavailable"}'));
          stream.close();
        },
      });
      fault.response = new Response(body, {
        status: 503, headers: { 'Content-Type': 'application/json' },
      });
      record.status = 503;
      record.completed = true;
      return fault.response;
    }
    const response = await http(base, cookie, route, record.command);
    record.forwarded = true;
    record.status = response.status;
    record.body = await response.clone().json();
    if (fault?.kind === 'hold') {
      fault.captured = record.body;
      await fault.gate.promise;
    }
    record.completed = true;
    if (fault?.kind === 'after') throw new TypeError('Synthetic loss of successful response after forwarding');
    return response;
  }

  class EventSourceAdapter {
    constructor(route) {
      this.route = route;
      feed = this;
      this.tasks = [];
      void this.connect().catch((error) => fail.push(error));
    }

    async connect() {
      this.controller?.abort();
      const session = new AbortController();
      this.controller = session;
      let response;
      try {
        response = await fetch(local(base, this.route), {
          headers: { Cookie: cookie }, signal: session.signal,
        });
        assert.equal(response.status, 200);
      } catch (error) {
        if (!session.signal.aborted) throw error;
        return;
      }
      trace.opens++;
      this.onopen?.();
      this.tasks.push((async () => {
        const reader = response.body.getReader();
        const utf8 = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) return;
          buffer += utf8.decode(value, { stream: true });
          for (let split = buffer.indexOf('\n\n'); split !== -1; split = buffer.indexOf('\n\n')) {
            const packet = buffer.slice(0, split);
            buffer = buffer.slice(split + 2);
            const event = packet.match(/^event: +(.*)$/m)?.[1];
            if (event) {
              trace.events.push(event);
              if (!ignoreEvents) for (const hook of hooks.get(event) ?? []) hook();
            }
          }
        }
      })().catch((error) => {
        if (!session.signal.aborted) fail.push(error);
      }));
    }

    addEventListener(event, callback) {
      if (!hooks.has(event)) hooks.set(event, []);
      hooks.get(event).push(callback);
    }

    close() { this.controller?.abort(); }
  }

  runInNewContext(client, {
    document: {
      getElementById: (id) => dom.get(id) ?? null,
      createElement: (tag) => node(tag),
    },
    EventSource: EventSourceAdapter, crypto: webcrypto, fetch: observeFetch,
    setTimeout, clearTimeout, AbortSignal,
  }, { filename: 'delivered page-client.js' });
  const errors = () => { if (fail.length) throw fail[0]; };
  await until(() => (errors(), trace.opens && trace.reads.filter((r) => r.completed).length >= 2 &&
    dom.get('queue').children.length === 2), 'startup GET and queue render');
  return {
    trace,
    rows: () => dom.get('queue').children.map((el) => el.textContent),
    status: () => [...dom].filter(([id]) => /status|notice|save|message/i.test(id))
      .map(([, el]) => el.textContent).join(' | '),
    enabled: () => !dom.get('layout').disabled && !dom.get('layout').hidden,
    label: () => dom.get('layout').textContent,
    click() {
      const button = dom.get('layout');
      assert.equal(button.hidden, false);
      assert.equal(button.disabled, false);
      return button.onclick();
    },
    setFault(method, kind) {
      const fault = { method, kind, route: '/page', gate: readiness() };
      faults.push(fault);
      releases.push(fault.gate);
      return fault;
    },
    ignoreEventDelivery() { ignoreEvents = true; },
    reconnect: () => feed.connect(),
    disconnect() {
      feed.close();
      feed.onerror?.();
    },
    async close() {
      if (closed) return;
      closed = true;
      releases.forEach((g) => g.resolve());
      feed.close();
      await Promise.all(feed.tasks);
      errors();
    },
  };
}

async function isolated(t) {
  const dir = await mkdtemp(join(tmpdir(), 'dim0-recovery-qa-'));
  const app = createPrototype(join(dir, 'fixture.sqlite'));
  const pages = [];
  t.after(async () => {
    await Promise.allSettled(pages.map((p) => p.close()));
    await app.stop();
    await rm(dir, { recursive: true, force: true });
  });
  const base = await app.start();
  const a = await signIn(base, 'A'); const b = await signIn(base, 'B'); const o = await signIn(base, 'O');
  return {
    async mount() {
      const page = await openPage(base, a);
      pages.push(page);
      return page;
    },
    async read(role = 'A') {
      const r = await http(base, role === 'A' ? a : b, '/page');
      assert.equal(r.status, 200);
      return r.json();
    },
    async otherTabSave(version, mode) {
      const r = await http(base, a, '/page', { version, mode, requestId: randomUUID() });
      assert.equal(r.status, 200);
      return r.json();
    },
    async marker() {
      const r = await http(base, o, '/shared', { title: 'Recovery QA ordering marker' });
      assert.equal(r.status, 201);
    },
  };
}

test('reconnect opens a real SSE connection and GETs current layout without any client POST', { timeout: 5000 }, async (t) => {
  const f = await isolated(t);
  const a = await f.mount();
  a.ignoreEventDelivery();
  assert.deepEqual(a.rows(), initial);
  await f.otherTabSave(0, 'reverse');
  await until(() => a.trace.events.length === 1, 'suppressed personal SSE');
  assert.deepEqual(a.rows(), initial);
  const opens = a.trace.opens;
  const reads = a.trace.reads.length;
  await a.reconnect();
  await until(() => a.rows()[0] === reversed[0], 'reconnect rendered authorized persisted state');
  assert.equal(a.trace.opens, opens + 1);
  assert.equal(a.trace.reads.length, reads + 1);
  assert.equal(a.trace.reads.at(-1).body.preference.version, 1);
  assert.deepEqual(a.trace.posts, []);
});

test('loss after commit: independent GET renders durable state, notice stays unknown, only explicit same-ID retry', { timeout: 5000 }, async (t) => {
  const f = await isolated(t);
  const a = await f.mount();
  a.ignoreEventDelivery();
  const baselineB = await f.read('B');
  a.setFault('POST', 'after');
  const startingReads = a.trace.reads.length;
  await a.click();
  await until(() => a.trace.reads.length > startingReads && a.rows()[0] === reversed[0],
    'independent authoritative GET after committed response was lost');
  assert.match(a.status(), unsure);
  assert.match(a.label(), /retry same save/i);
  assert.equal(a.trace.posts.length, 1);
  assert.equal(a.trace.posts[0].status, 200);
  assert.equal(a.trace.reads.at(-1).body.preference.version, 1);
  await a.reconnect();
  await until(() => a.trace.reads.at(-1).completed, 'reconnect GET while status unknown');
  assert.match(a.status(), unsure);
  assert.equal(a.trace.posts.length, 1);
  await a.click();
  await until(() => !unsure.test(a.status()), 'known receipt clears unknown notice');
  const [first, repeated] = a.trace.posts;
  assert.equal(a.trace.posts.length, 2);
  assert.deepEqual(repeated.command, first.command);
  assert.deepEqual(repeated.body, first.body);
  assert.deepEqual((await f.read()).preference, { mode: 'reverse', version: 1 });
  assert.deepEqual(await f.read('B'), baselineB);
  await f.marker();
  await until(() => a.trace.events.includes('shared'), 'later shared signal marks personal stream boundary');
  assert.deepEqual(a.trace.events, ['personal', 'shared']);
});

test('failed reconciliation GET preserves last view; later reconnect reads committed layout while still uncertain', { timeout: 5000 }, async (t) => {
  const f = await isolated(t);
  const a = await f.mount();
  a.ignoreEventDelivery();
  const count = a.trace.reads.length;
  a.setFault('POST', 'after');
  a.setFault('GET', 'before');
  await a.click();
  await until(() => a.trace.reads.length > count && a.trace.reads.at(-1).fault === 'before', 'failed authoritative GET');
  assert.equal(a.trace.reads.at(-1).forwarded, false);
  await until(() => /current page unavailable/i.test(a.status()) && !a.enabled(), 'after GET failure, disable saving and explain why');
  assert.deepEqual(a.rows(), initial);
  assert.match(a.status(), unsure);
  assert.equal(a.trace.posts.length, 1);
  assert.deepEqual((await f.read()).preference, { mode: 'reverse', version: 1 });
  await a.reconnect();
  await until(() => a.rows()[0] === reversed[0] && a.enabled(), 'reconnect after failed read recovers committed layout');
  assert.match(a.status(), unsure);
  assert.equal(a.trace.posts.length, 1);
});

test('save not sent: reconciliation GET sees old version, only explicit same-ID retry commits', { timeout: 5000 }, async (t) => {
  const f = await isolated(t);
  const a = await f.mount();
  a.ignoreEventDelivery();
  const count = a.trace.reads.length;
  a.setFault('POST', 'before');
  await a.click();
  await until(() => a.trace.reads.length > count && a.trace.reads.at(-1).completed, 'GET after a request never reached fixture');
  assert.equal(a.trace.posts.length, 1);
  assert.equal(a.trace.posts[0].forwarded, false);
  assert.deepEqual(a.trace.reads.at(-1).body.preference, { mode: 'queue', version: 0 });
  assert.deepEqual(a.rows(), initial);
  assert.match(a.status(), unsure);
  await a.click();
  await until(() => a.rows()[0] === reversed[0] && !unsure.test(a.status()), 'explicit retry commits once');
  const [first, repeated] = a.trace.posts;
  assert.equal(a.trace.posts.length, 2);
  assert.deepEqual(repeated.command, first.command);
  assert.equal(repeated.status, 200);
  assert.deepEqual((await f.read()).preference, { mode: 'reverse', version: 1 });
  await f.marker();
  await until(() => a.trace.events.includes('shared'), 'shared marker for no-commit branch');
  assert.deepEqual(a.trace.events, ['personal', 'shared']);
});

test('5xx headers with stalled body trigger authorized GET without reading body or auto POST', { timeout: 5000 }, async (t) => {
  const f = await isolated(t);
  const a = await f.mount();
  a.ignoreEventDelivery();
  const count = a.trace.reads.length;
  const fault = a.setFault('POST', 'stall-503');
  // Do not release the body: the status alone must be enough to reconcile. The fixture
  // teardown releases the gate even if an earlier client blocks on response.json().
  const click = a.click();
  await until(() => fault.response?.status === 503 && a.trace.reads.length > count &&
    a.trace.reads.at(-1).completed && unsure.test(a.status()) && a.enabled(),
  'authorized GET and retry affordance without waiting for stalled 503 body');
  await click;
  assert.equal(fault.response.bodyUsed, false);
  assert.equal(a.trace.posts.length, 1);
  assert.equal(a.trace.posts[0].forwarded, false);
  assert.match(a.label(), /retry same save/i);
  assert.deepEqual(a.trace.reads.at(-1).body.preference, { mode: 'queue', version: 0 });
  assert.deepEqual(a.rows(), initial);
  await a.reconnect();
  await until(() => a.enabled(), 'reconnect after synthetic stalled gateway response');
  assert.match(a.status(), unsure);
  assert.equal(a.trace.posts.length, 1);
});

test('older real GET response arrives after newer reconnect GET and does not roll back layout', { timeout: 5000 }, async (t) => {
  const f = await isolated(t);
  const a = await f.mount();
  a.ignoreEventDelivery();
  const old = a.setFault('GET', 'hold');
  await a.reconnect();
  await until(() => old.captured, 'authoritative v0 response captured but not delivered to client');
  assert.equal(old.captured.preference.version, 0);
  await f.otherTabSave(0, 'reverse');
  await a.reconnect();
  await until(() => a.rows()[0] === reversed[0], 'later reconnect sees version 1 first');
  old.gate.resolve();
  await until(() => a.trace.reads.some((r) => r.fault === 'hold' && r.completed), 'old response released');
  await new Promise(setImmediate); // let the client consume the already captured body
  assert.deepEqual(a.rows(), reversed);
  assert.deepEqual(a.trace.posts, []);
});

test('SSE error invalidates a held latest GET; writes stay blocked until a fresh reconnect GET', { timeout: 5000 }, async (t) => {
  const f = await isolated(t);
  const a = await f.mount();
  const old = a.setFault('GET', 'hold');
  await a.reconnect();
  await until(() => old.captured, 'latest pre-error GET captured while connection still open');
  assert.equal(old.captured.preference.version, 0);
  assert.equal(a.enabled(), false);
  a.disconnect();
  assert.match(a.status(), /current page unavailable/i);
  assert.equal(a.enabled(), false);
  old.gate.resolve();
  await until(() => a.trace.reads.some((r) => r.fault === 'hold' && r.completed), 'pre-error GET returned');
  await new Promise(setImmediate); // release the obsolete response to the client before reconnect
  assert.match(a.status(), /current page unavailable/i);
  assert.equal(a.enabled(), false, 'pre-error authorized snapshot cannot re-enable Save');
  assert.deepEqual(a.rows(), initial);
  assert.deepEqual(a.trace.posts, []);
  await f.otherTabSave(0, 'reverse');
  const getCount = a.trace.reads.length;
  await a.reconnect();
  await until(() => a.rows()[0] === reversed[0] && a.enabled(), 'successful post-error reconnect GET restores Save');
  assert.equal(a.trace.reads.length, getCount + 1);
  assert.equal(a.trace.reads.at(-1).body.preference.version, 1);
  assert.deepEqual(a.trace.posts, []);
});

test('synthetic authorized rules edit only changes fixture mode and retry retains held rules/version/ID', () => {
  const snapshot = {
    version: 17,
    rules: {
      mode: 'queue', filters: [{ field: 'eventStatus', anyOf: ['posted', 'reviewed'] }],
      placement: { top: ['board-banner'], dense: false },
      futureRule: { preserveUnknown: [null, 4, 'tag'] },
    },
  };
  const initialSnapshot = structuredClone(snapshot);
  const requestId = randomUUID();
  const held = startRulesEdit(snapshot, 'reverse', requestId);
  assert.deepEqual(held, {
    requestId, expectedVersion: 17, rules: { ...initialSnapshot.rules, mode: 'reverse' },
  });
  assert.deepEqual(snapshot, initialSnapshot);
  assert.ok(Object.isFrozen(held.rules.filters[0].anyOf));
  snapshot.rules.filters[0].anyOf.push('later-edit');
  snapshot.rules.futureRule.preserveUnknown.reverse();
  snapshot.version = 18;
  assert.equal(retryRulesEdit(held), held);
  assert.deepEqual(retryRulesEdit(held), {
    requestId, expectedVersion: 17, rules: { ...initialSnapshot.rules, mode: 'reverse' },
  });
});
