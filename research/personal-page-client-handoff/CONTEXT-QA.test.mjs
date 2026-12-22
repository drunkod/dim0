import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { setTimeout as sleep } from 'node:timers/promises';

const BASE = '8105f4fe0f640b93dfc1215a1a386b18d133e877';
const BASE_TREE = '9fa3b057e9859aadd01583130a1044841ebcf76a';
const repo = resolve(process.env.DIM0_CONTEXT_QA_CHECKOUT ?? '.');
const source = join(repo, 'research/personal-page-sprint');
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
assert.equal(git('rev-parse', 'HEAD'), BASE);
assert.equal(git('rev-parse', 'HEAD^{tree}'), BASE_TREE);
assert.equal(git('write-tree'), process.env.DIM0_CONTEXT_QA_TREE);
assert.equal(git('diff', '--name-only'), '');
assert.equal(git('ls-files', '--others', '--exclude-standard', 'research/personal-page-sprint'), '');
const { createPrototype } = await import(pathToFileURL(join(source, 'server.mjs')).href);
const S = {
  first: Object.freeze({ account: 'A', board: 'fixture-board1', page: 'personal-page1' }),
  page: Object.freeze({ account: 'A', board: 'fixture-board1', page: 'personal-page2' }),
  board: Object.freeze({ account: 'A', board: 'fixture-board2', page: 'personal-page1' }),
  account: Object.freeze({ account: 'B', board: 'fixture-board1', page: 'personal-page1' }),
};
const key = (scope) => scope ? JSON.stringify([scope.account, scope.board, scope.page]) : null;
const unsigned = /choose a synthetic identity/i;
const oldSaveStatus = /save not confirmed|save confirmed|not saved|conflict/i;

function local(base, path) {
  const url = new URL(path, base);
  assert.equal(url.origin, new URL(base).origin);
  assert.equal(url.hostname, '127.0.0.1');
  return url;
}
function gate() {
  let release;
  const wait = new Promise((done) => { release = done; });
  return { wait, release };
}
async function until(get, detail, timeout = 1200) {
  const end = Date.now() + timeout;
  do {
    const value = get();
    if (value) return value;
    await sleep(6);
  } while (Date.now() < end);
  throw new Error('Timed out: ' + detail);
}
async function ordinary(base, path, cookie, command) {
  return fetch(local(base, path), {
    redirect: 'manual',
    ...(command ? { method: 'POST', body: JSON.stringify(command) } : {}),
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(command ? { 'Content-Type': 'application/json' } : {}),
    },
    signal: AbortSignal.timeout(3500),
  });
}
async function identity(base, role) {
  const r = await ordinary(base, '/fixture-login?as=' + role);
  assert.equal(r.status, 303);
  return r.headers.get('set-cookie').split(';', 1)[0];
}
function element({ hidden = false, textContent = '' } = {}) {
  return {
    children: [], hidden, textContent, disabled: false, attributes: new Map(),
    replaceChildren(...children) { this.children = children; },
    setAttribute(k, v) { this.attributes.set(k, v); },
    removeAttribute(k) { this.attributes.delete(k); },
    reset() {},
  };
}

async function newFixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'dim0-stale-context-qa-'));
  const apps = [];
  const cleanups = [];
  t.after(async () => {
    cleanups.forEach((f) => f());
    await Promise.all(apps.map((app) => app.stop()));
    await rm(dir, { recursive: true, force: true });
  });
  const targets = new Map();
  for (const [slot, scope] of Object.entries(S)) {
    if (slot === 'account') continue;
    const app = createPrototype(join(dir, slot + '.sqlite'));
    apps.push(app);
    const base = await app.start();
    const [a, b, o] = await Promise.all(['A', 'B', 'O'].map((role) => identity(base, role)));
    const marked = await ordinary(base, '/shared', o, { title: 'Synthetic context ' + slot });
    assert.equal(marked.status, 201);
    targets.set(key(scope), { base, cookie: a, marker: 'Synthetic context ' + slot });
    if (slot === 'first') targets.set(key(S.account), { base, cookie: b, marker: 'Synthetic context first' });
  }
  const main = targets.get(key(S.first));
  const html = await (await ordinary(main.base, '/')).text();
  const client = await (await ordinary(main.base, '/page-client.js')).text();
  assert.equal(client, await readFile(join(source, 'page-client.js'), 'utf8'));
  const dom = new Map(Array.from(html.matchAll(/<([a-z]+)([^>]*)\bid="([^"]+)"([^>]*)>/gi),
    ([, , preceding, id, suffix]) => [id, element({ hidden: /\bhidden\b/.test(preceding + suffix) })]));
  for (const id of ['page', 'queue', 'layout', 'append', 'status']) assert.ok(dom.has(id));

  let active = S.first;
  const observers = new Set();
  const streams = [];
  const requests = [];
  const faults = [];
  async function fetchAdapter(path, options = {}) {
    assert.ok(['/page', '/shared'].includes(path));
    const method = options.method ?? 'GET';
    // Snapshot the trusted fixture routing at request start, also for the delayed response.
    const scope = key(active);
    const target = targets.get(scope);
    const command = method === 'POST' ? JSON.parse(options.body) : undefined;
    const rec = { method, path, scope, command, status: null, complete: false };
    requests.push(rec);
    if (!target) {
      assert.equal(method, 'GET', 'there is no signed-out mutation path');
      rec.status = 401;
      rec.complete = true;
      return new Response('{"error":"synthetic signed-out"}', {
        status: 401, headers: { 'Content-Type': 'application/json' },
      });
    }
    const idx = faults.findIndex((f) => f.scope === scope && f.method === method && path === '/page');
    const fault = idx === -1 ? null : faults.splice(idx, 1)[0];
    const response = await ordinary(target.base, path, target.cookie, command);
    rec.status = response.status;
    rec.body = await response.clone().json();
    if (fault) {
      fault.record = rec;
      fault.seen = true;
      await fault.gate.wait;
    }
    rec.complete = true;
    if (fault?.discard) throw new TypeError('Synthetic response loss after underlying HTTP completed');
    return response;
  }

  class EventSourceAdapter {
    callbacks = new Map();
    constructor(path) {
      assert.equal(path, '/events');
      this.scope = key(active);
      this.closed = false;
      streams.push(this);
      // Exercise registered handlers as if delivered by SSE; retain old references for
      // already-queued callbacks even after close. The multi-route lifecycle is synthetic.
      queueMicrotask(() => { if (!this.closed) this.onopen?.(); });
    }
    addEventListener(name, callback) {
      const current = this.callbacks.get(name) ?? [];
      current.push(callback);
      this.callbacks.set(name, current);
    }
    close() { this.closed = true; }
    delivered(name) {
      if (name === 'open') this.onopen?.();
      else if (name === 'error') this.onerror?.();
      else for (const cb of this.callbacks.get(name) ?? []) cb({});
    }
  }

  let ctxObserverCount = 0;
  runInNewContext(client, {
    document: {
      getElementById: (id) => dom.get(id) ?? null,
      createElement: () => element(),
    },
    EventSource: EventSourceAdapter,
    dim0FixtureContext: {
      current: () => active && { ...active },
      subscribe(listener) {
        ctxObserverCount++;
        observers.add(listener);
        return () => observers.delete(listener);
      },
    },
    fetch: fetchAdapter, crypto: webcrypto, AbortSignal,
    setTimeout, clearTimeout,
  }, { filename: 'delivered page-client.js' });

  const awaitPaint = async (slot) => {
    const target = targets.get(key(slot));
    return until(() => !dom.get('page').hidden &&
      dom.get('queue').children.some((n) => n.textContent.endsWith(target.marker)) &&
      dom.get('status').textContent.includes('version'), 'paint ' + key(slot));
  };
  await awaitPaint(S.first);
  await new Promise(setImmediate);

  return {
    key, requests, streams,
    ctxObserved: () => ctxObserverCount > 0,
    rows: () => dom.get('queue').children.map((n) => n.textContent),
    status: () => dom.get('status').textContent,
    enabled: () => !dom.get('layout').hidden && !dom.get('layout').disabled,
    label: () => dom.get('layout').textContent,
    pageHidden: () => dom.get('page').hidden,
    visibleActor: (who) => dom.get('status').textContent.includes('Signed in as ' + who),
    awaitPaint,
    hold(scope, method, { discard = false } = {}) {
      const fault = { scope: key(scope), method, discard, gate: gate(), seen: false, release() { this.gate.release(); } };
      cleanups.push(() => fault.release());
      faults.push(fault);
      return fault;
    },
    move(next) {
      active = next;
      if (observers.size) {
        for (const listener of [...observers]) listener(next && { ...next });
      } else {
        // Negative control against the old client: no context subscription exists.
        // Its already-supported SSE open asks GET for the new synthetic route.
        streams.at(-1)?.delivered('open');
      }
    },
    clickLayout() {
      const b = dom.get('layout');
      assert.equal(b.hidden, false);
      assert.equal(b.disabled, false);
      return b.onclick();
    },
    async read(scope) {
      const target = targets.get(key(scope));
      const r = await ordinary(target.base, '/page', target.cookie);
      assert.equal(r.status, 200);
      return r.json();
    },
  };
}

test('positive control: ordinary same-context Save applies to its own existing page', { timeout: 5000 }, async (t) => {
  const f = await newFixture(t);
  assert.equal(f.enabled(), true);
  await f.clickLayout();
  assert.match(f.status(), /save confirmed/i);
  assert.match(f.rows()[0], /Synthetic context first$/);
  const post = f.requests.find((r) => r.method === 'POST');
  assert.equal(post.scope, key(S.first));
  assert.equal(post.status, 200);
  assert.deepEqual((await f.read(S.first)).preference, { mode: 'reverse', version: 1 });
  assert.deepEqual((await f.read(S.page)).preference, { mode: 'queue', version: 0 });
});

test('same account, different synthetic Page: late lost old receipt cannot carry draft UUID or status across Page', { timeout: 5000 }, async (t) => {
  const f = await newFixture(t);
  const held = f.hold(S.first, 'POST', { discard: true });
  const pending = f.clickLayout();
  await until(() => held.seen, 'original personal Save accepted before response loss');
  assert.equal(held.record.status, 200);
  assert.deepEqual((await f.read(S.first)).preference, { mode: 'reverse', version: 1 });
  f.move(S.page);
  await f.awaitPaint(S.page);
  const newBefore = await f.read(S.page);
  const count = f.requests.length;
  held.release();
  await pending;
  await new Promise(setImmediate);
  const atSettlement = {
    extraClientRequests: f.requests.length - count,
    oldSaveNotice: oldSaveStatus.test(f.status()),
    newPageControl: f.label(),
    extraPostsBeforeClick: f.requests.filter((r) => r.method === 'POST').length - 1,
  };
  assert.equal(f.enabled(), true);
  assert.deepEqual(await f.read(S.page), newBefore);
  await f.clickLayout(); // an explicit A click on the visible independent synthetic target
  const [first, fresh] = f.requests.filter((r) => r.method === 'POST');
  assert.equal(fresh.scope, key(S.page));
  assert.equal(fresh.command.version, 0);
  assert.deepEqual((await f.read(S.page)).preference, { mode: 'reverse', version: 1 });
  assert.deepEqual({
    ...atSettlement, oldIdReusedByNewPage: fresh.command.requestId === first.command.requestId,
  }, {
    extraClientRequests: 0, oldSaveNotice: false, newPageControl: 'Reverse my Page',
    extraPostsBeforeClick: 0, oldIdReusedByNewPage: false,
  });
});

test('same account, different synthetic board: delayed old GET leaves current layout and status untouched', { timeout: 5000 }, async (t) => {
  const f = await newFixture(t);
  const old = f.hold(S.first, 'GET');
  f.streams.at(-1).delivered('personal');
  await until(() => old.seen, 'old board GET completed on server but withheld from client');
  assert.ok(old.record.body.shared.some((x) => x.title === 'Synthetic context first'));
  f.move(S.board);
  await f.awaitPaint(S.board);
  const before = { rows: f.rows(), status: f.status(), requests: f.requests.length };
  old.release();
  await until(() => old.record.complete, 'old board GET release');
  await new Promise(setImmediate);
  assert.deepEqual({ rows: f.rows(), status: f.status(), requests: f.requests.length }, before);
  assert.equal(f.enabled(), true);
  assert.equal(f.requests.filter((r) => r.method === 'POST').length, 0);
});

test('different authorized synthetic account: late successful old Save cannot refresh or notify new account', { timeout: 5000 }, async (t) => {
  const f = await newFixture(t);
  const held = f.hold(S.first, 'POST');
  const pending = f.clickLayout();
  await until(() => held.seen, 'A accepted Save awaiting return to UI');
  assert.equal(held.record.status, 200);
  f.move(S.account);
  await until(() => f.visibleActor('B'), 'B rendered through authorized read');
  const before = { rows: f.rows(), status: f.status(), requests: f.requests.length };
  held.release();
  await pending;
  await new Promise(setImmediate);
  assert.equal(f.enabled(), false);
  assert.doesNotMatch(f.status(), oldSaveStatus);
  assert.deepEqual((await f.read(S.account)).preference, { mode: 'queue', version: 0 });
  assert.deepEqual((await f.read(S.first)).preference, { mode: 'reverse', version: 1 });
  assert.deepEqual({ rows: f.rows(), status: f.status(), requests: f.requests.length }, before);
});

test('old SSE handlers after board switch cannot refetch, disable Save or change view; current signal still refetches', { timeout: 5000 }, async (t) => {
  const f = await newFixture(t);
  const old = f.streams.at(-1);
  f.move(S.board);
  await f.awaitPaint(S.board);
  const before = { rows: f.rows(), status: f.status(), requests: f.requests.length };
  for (const kind of ['open', 'personal', 'shared', 'error']) old.delivered(kind);
  await new Promise(setImmediate);
  assert.deepEqual({ rows: f.rows(), status: f.status(), requests: f.requests.length }, before);
  assert.equal(f.enabled(), true);
  assert.equal(old.closed, true);
  assert.notEqual(f.streams.at(-1), old);
  f.streams.at(-1).delivered('personal');
  await until(() => f.requests.length === before.requests + 1 &&
    f.requests.at(-1).complete && f.enabled(), 'current SSE causes ordinary GET');
  assert.equal(f.requests.at(-1).method, 'GET');
  assert.equal(f.requests.at(-1).scope, key(S.board));
  assert.equal(f.requests.filter((r) => r.method === 'POST').length, 0);
});

test('synthetic logout and returning to same tuple do not restore an old pending UUID or old stream', { timeout: 5000 }, async (t) => {
  const f = await newFixture(t);
  const old = f.streams.at(-1);
  const held = f.hold(S.first, 'POST', { discard: true });
  const pending = f.clickLayout();
  await until(() => held.seen, 'old A Save reached own server before synthetic logout');
  assert.equal(held.record.status, 200);
  f.move(null);
  await until(() => f.pageHidden() && unsigned.test(f.status()), 'signed-out UI without private content');
  assert.deepEqual(f.rows(), []);
  assert.equal(f.enabled(), false);
  assert.equal(old.closed, true);
  const count = f.requests.length;
  held.release();
  await pending;
  for (const kind of ['personal', 'open', 'error']) old.delivered(kind);
  await new Promise(setImmediate);
  const afterLogout = {
    extraRequests: f.requests.length - count, oldSaveNotice: oldSaveStatus.test(f.status()),
    pageHidden: f.pageHidden(), visibleRows: f.rows().length, saveReady: f.enabled(),
  };
  f.move(S.first);
  await f.awaitPaint(S.first);
  assert.equal(f.enabled(), true);
  assert.deepEqual((await f.read(S.first)).preference, { mode: 'reverse', version: 1 });
  const activeLabel = f.label();
  await f.clickLayout();
  const [first, next] = f.requests.filter((r) => r.method === 'POST');
  assert.equal(next.scope, key(S.first));
  assert.deepEqual({
    ...afterLogout, activeLabel, newId: next.command.requestId !== first.command.requestId,
    expectedVersion: next.command.version,
  }, {
    extraRequests: 0, oldSaveNotice: false, pageHidden: true, visibleRows: 0, saveReady: false,
    activeLabel: 'Restore queue view', newId: true, expectedVersion: 1,
  });
  assert.deepEqual((await f.read(S.first)).preference, { mode: 'queue', version: 2 });
});
