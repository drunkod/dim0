import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';

const firstAction = { mode: 'reverse', version: 0, requestId: 'aa5ee799-8214-4c62-8f02-dae7f75a68c1' };
const freshRequest = 'aa5ee799-8214-4c62-8f02-dae7f75a68c2';
import { createPrototype } from './server.mjs';

async function identity(url, as) {
  const response = await fetch(url + '/fixture-login?as=' + as, { redirect: 'manual' });
  assert.equal(response.status, 303);
  return response.headers.get('set-cookie').split(';', 1)[0];
}
function get(url, route, cookie, options) {
  return fetch(url + route, { headers: { Cookie: cookie }, ...options });
}
function post(url, route, cookie, value) {
  return fetch(url + route, {
    method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  });
}
async function eventStream(url, cookie) {
  const controller = new AbortController();
  const response = await get(url, '/events', cookie, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]) });
  assert.equal(response.status, 200);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  async function next() {
    for (;;) {
      const separator = buffer.indexOf('\n\n');
      if (separator >= 0) {
        const part = buffer.slice(0, separator);
        buffer = buffer.slice(separator + 2);
        if (!part.startsWith(':')) {
          const [event, data] = part.split('\n');
          return [event.slice(7), JSON.parse(data.slice(6))];
        }
      } else {
        const { done, value } = await reader.read();
        if (done) throw new Error('ended before expected event');
        buffer += decoder.decode(value, { stream: true });
      }
    }
  }
  return { next, close: () => controller.abort() };
}

test('loopback HTTP: scoped personal layout, CAS, delivery, stable shared queue and separate recap read', { timeout: 10000 }, async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'dim0-page-test-'));
  const filename = join(temp, 'db.sqlite');
  let app = createPrototype(filename);
  let url = await app.start();
  const streams = [];
  const expectedReceipt = { requestId: firstAction.requestId, mode: 'reverse', version: 1 };
  t.after(async () => { streams.forEach((s) => s.close()); await app.stop(); await rm(temp, { recursive: true, force: true }); });
  const a = await identity(url, 'A'); const b = await identity(url, 'B'); const o = await identity(url, 'O');
  const noConsent = await identity(url, 'A-no-consent');
  const read = async (c) => (await get(url, '/page', c)).json();
  const before = await Promise.all([read(a), read(b), read(o)]);
  const applet = await (await get(url, '/applet', a)).json();

  await t.test('Page HTTP assets, distinct scope plus consent and current version', async () => {
    const page = await fetch(url);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Personal Page research fixture/);
    const script = await fetch(url + '/page-client.js');
    assert.equal(script.status, 200);
    assert.match(await script.text(), /EventSource\('\/events'\)/);
    assert.equal((await post(url, '/page', o, firstAction)).status, 403, 'board:write is not personal authority');
    assert.equal((await post(url, '/page', noConsent, firstAction)).status, 403);
    assert.equal((await post(url, '/page', a, { mode: 'reverse', version: 0 })).status, 400, 'explicit request ID required');
    assert.equal((await post(url, '/shared', a, { title: 'no shared authority' })).status, 403);
    assert.deepEqual(await Promise.all([read(a), read(b), read(o)]), before);
  });

  await t.test('receipt write failure rolls back the layout CAS transaction', async () => {
    const db = new DatabaseSync(filename);
    try {
      db.exec(`CREATE TRIGGER reject_fixture_receipt BEFORE INSERT ON personal_receipt
        BEGIN SELECT RAISE(ABORT, 'injected fixture receipt failure'); END;`);
      const result = await post(url, '/page', a, firstAction);
      assert.equal(result.status, 500);
      assert.deepEqual(await read(a), before[0]);
    } finally {
      db.exec('DROP TRIGGER IF EXISTS reject_fixture_receipt');
      db.close();
    }
  });

  await t.test('A gets one commit and an exact replay receipt; B and Applet unchanged', async () => {
    streams.push(...await Promise.all([a, b, o].map((c) => eventStream(url, c))));
    const [mine] = streams;
    const [save, retry] = await Promise.all([a, a].map((c) => post(url, '/page', c, firstAction)));
    assert.equal(save.status, 200);
    assert.equal(retry.status, 200);
    const raw = await save.text();
    assert.deepEqual(JSON.parse(raw), expectedReceipt);
    assert.equal(await retry.text(), raw);
    assert.deepEqual(await mine.next(), ['personal', { version: 1 }]);
    assert.equal((await post(url, '/page', noConsent, firstAction)).status, 403, 'replay cannot bypass current consent');
    assert.equal((await post(url, '/page', b, firstAction)).status, 403, 'other principal cannot read this receipt');
    const changed = await post(url, '/page', a, { ...firstAction, mode: 'queue' });
    assert.equal(changed.status, 409);
    assert.deepEqual(await changed.json(), { error: 'request ID already used for a different action' });
    const stale = await post(url, '/page', a, { mode: 'queue', version: 0, requestId: freshRequest });
    assert.equal(stale.status, 409);
    assert.deepEqual((await stale.json()).current, { version: 1, mode: 'reverse' });
    const after = await read(a);
    assert.deepEqual(after, { ...before[0], preference: { version: 1, mode: 'reverse' } });
    assert.deepEqual(await read(b), before[1]);
    assert.deepEqual(await (await get(url, '/applet', a)).json(), applet);
  });

  await t.test('Organizer append is next event for all, old IDs and positions unchanged', async () => {
    const append = await post(url, '/shared', o, { title: 'New Organizer fixture record' });
    assert.equal(append.status, 201);
    const { id } = await append.json();
    for (const stream of streams) assert.deepEqual(await stream.next(), ['shared', { id }]);
    for (const cookie of [a, b, o]) {
      const view = await read(cookie);
      assert.deepEqual(view.shared.slice(0, -1), before[0].shared);
      assert.deepEqual(view.shared.at(-1), { id, listOrder: 3, title: 'New Organizer fixture record' });
      assert.deepEqual(view.applet, applet);
    }
    assert.deepEqual((await read(a)).preference, { version: 1, mode: 'reverse' });
  });

  await t.test('closed recap checked by ordinary fixture endpoint, with entitled positive control', async () => {
    const own = await get(url, '/recap', o);
    assert.equal(own.status, 200);
    assert.deepEqual(await own.json(), { id: 'closed-fixture-recap', version: 1, title: 'Synthetic organizer recap' });
    const excluded = await get(url, '/recap', b);
    assert.equal(excluded.status, 403);
    assert.deepEqual(await excluded.json(), { error: 'no recipient admission' });
  });

  await t.test('reload reads true disk-backed state after server restart', async () => {
    streams.forEach((s) => s.close());
    await app.stop();
    app = createPrototype(filename);
    url = await app.start();
    const [aAfter, bAfter] = await Promise.all([read(a), read(b)]);
    assert.deepEqual(aAfter.preference, { version: 1, mode: 'reverse' });
    assert.deepEqual(bAfter.preference, before[1].preference);
    assert.deepEqual(aAfter.shared, bAfter.shared);
    assert.deepEqual(aAfter.shared.slice(0, 2), before[0].shared);
    assert.equal(aAfter.shared.length, 3);
    assert.deepEqual(aAfter.applet, applet);
    const replay = await post(url, '/page', a, firstAction);
    assert.equal(replay.status, 200);
    assert.deepEqual(await replay.json(), expectedReceipt);
    assert.deepEqual((await read(a)).preference, aAfter.preference);
    const later = await post(url, '/page', a, { mode: 'queue', version: 1, requestId: freshRequest });
    assert.equal(later.status, 200);
    assert.deepEqual(await later.json(), { requestId: freshRequest, mode: 'queue', version: 2 });
    const stillExact = await post(url, '/page', a, firstAction);
    assert.equal(stillExact.status, 200);
    assert.deepEqual(await stillExact.json(), expectedReceipt);
    assert.deepEqual((await read(a)).preference, { mode: 'queue', version: 2 });
    assert.equal((await post(url, '/page', a, { ...firstAction, version: 2 })).status, 409);
  });
});
