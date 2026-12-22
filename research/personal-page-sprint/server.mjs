import { createServer } from 'node:http';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

const SCOPE = 'page:personalize'; // Proposed fixture scope, not a recovered DIM0 enum.
const board = 'fixture-board';
const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const personas = new Map([
  ['A', { actor: 'A', scopes: [SCOPE], consent: true }],
  ['B', { actor: 'B', scopes: [], consent: false }],
  ['O', { actor: 'O', scopes: ['board:write'], consent: false }],
  ['A-no-consent', { actor: 'A', scopes: [SCOPE], consent: false }],
]);
const ui = readFileSync(new URL('./page.html', import.meta.url), 'utf8');
const script = readFileSync(new URL('./page-client.js', import.meta.url), 'utf8');

export function createPrototype(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`
    CREATE TABLE IF NOT EXISTS view (board TEXT, account TEXT, mode TEXT NOT NULL,
      version INTEGER NOT NULL, PRIMARY KEY(board,account));
    CREATE TABLE IF NOT EXISTS personal_receipt (
      board TEXT NOT NULL, account TEXT NOT NULL, request_id TEXT NOT NULL,
      requested_mode TEXT NOT NULL, expected_version INTEGER NOT NULL,
      receipt TEXT NOT NULL, PRIMARY KEY(board,account,request_id)
    );
    CREATE TABLE IF NOT EXISTS queue (id INTEGER PRIMARY KEY, title TEXT NOT NULL);
    INSERT OR IGNORE INTO queue VALUES (1,'Fixture first'), (2,'Fixture second');
  `);
  const clients = new Set();
  const preference = (actor) => db.prepare('SELECT mode,version FROM view WHERE board=? AND account=?')
    .get(board, actor) ?? { mode: 'queue', version: 0 };
  const shared = () => db.prepare('SELECT id,id AS listOrder,title FROM queue ORDER BY id').all();
  const applet = () => ({ id: 'existing-fixture-applet', title: 'Unchanged fixture Applet' });
  const reply = (res, status, value) => res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(value));
  const emit = (kind, evt, recipient) => {
    for (const { actor, res } of clients) if (!recipient || actor === recipient) res.write('event: ' + kind + '\ndata: ' + JSON.stringify(evt) + '\n\n');
  };
  function savePersonal(actor, { mode, version, requestId }) {
    db.exec('BEGIN IMMEDIATE');
    try {
      // Board and subject come from this route and its admitted fixture session.
      const prior = db.prepare(`SELECT requested_mode,expected_version,receipt FROM personal_receipt
        WHERE board=? AND account=? AND request_id=?`).get(board, actor, requestId);
      let result;
      if (prior) {
        result = prior.requested_mode === mode && prior.expected_version === version
          ? { status: 200, body: JSON.parse(prior.receipt) }
          : { status: 409, body: { error: 'request ID already used for a different action' } };
      } else {
        const written = version === 0
          ? db.prepare('INSERT OR IGNORE INTO view VALUES (?,?,?,1)').run(board, actor, mode)
          : db.prepare('UPDATE view SET mode=?,version=version+1 WHERE board=? AND account=? AND version=?')
            .run(mode, board, actor, version);
        if (written.changes !== 1) {
          result = { status: 409, body: { error: 'personal version conflict', current: preference(actor) } };
        } else {
          const receipt = { requestId, ...preference(actor) };
          db.prepare('INSERT INTO personal_receipt VALUES (?,?,?,?,?,?)')
            .run(board, actor, requestId, mode, version, JSON.stringify(receipt));
          result = { status: 200, body: receipt, committed: true };
        }
      }
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  async function body(req) {
    if (req.headers['content-type'] !== 'application/json') throw new Error('Expected JSON');
    let text = '';
    for await (const chunk of req) {
      text += chunk;
      if (text.length > 4096) throw new Error('Body too large');
    }
    return JSON.parse(text);
  }
  const server = createServer(async (req, res) => {
    try {
      const { method, url } = req;
      const base = new URL('http://' + req.headers.host);
      const target = new URL(url, base);
      const route = target.pathname;
      if (method === 'GET' && route === '/fixture-login') {
        const name = target.searchParams.get('as');
        if (!personas.has(name)) return reply(res, 400, { error: 'unknown fixture' });
        return res.writeHead(303, { Location: '/', 'Set-Cookie': 'fixture=' + name + '; HttpOnly; SameSite=Strict; Path=/' }).end();
      }
      if (method === 'GET' && route === '/') return res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
      }).end(ui);
      if (method === 'GET' && route === '/page-client.js') return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(script);
      const session = personas.get(req.headers.cookie?.match(/(?:^|; )fixture=([^;]+)/)?.[1]);
      if (!session) return reply(res, 401, { error: 'fixture session required' });
      const { actor, scopes, consent } = session;
      const canPersonalize = scopes.includes(SCOPE) && consent;
      if (method === 'GET' && route === '/page') return reply(res, 200, { actor, canPersonalize, preference: preference(actor), shared: shared(), applet: applet() });
      if (method === 'GET' && route === '/applet') return reply(res, 200, applet());
      if (method === 'GET' && route === '/recap') return actor === 'O'
        ? reply(res, 200, { id: 'closed-fixture-recap', version: 1, title: 'Synthetic organizer recap' })
        : reply(res, 403, { error: 'no recipient admission' });
      if (method === 'GET' && route === '/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
        const client = { actor, res };
        clients.add(client);
        res.on('close', () => clients.delete(client));
        return res.write(': open\n\n');
      }
      if (method === 'POST' && req.headers.origin && req.headers.origin !== base.origin) return reply(res, 403, { error: 'same-origin fixture only' });
      if (method === 'POST' && route === '/page') {
        if (!canPersonalize) return reply(res, 403, { error: 'explicit personal scope and consent required' });
        const input = await body(req);
        if (!input || Object.keys(input).some((key) => !['mode', 'version', 'requestId'].includes(key))
            || !['queue', 'reverse'].includes(input.mode) || !Number.isSafeInteger(input.version)
            || input.version < 0 || input.version === Number.MAX_SAFE_INTEGER
            || typeof input.requestId !== 'string' || input.requestId.length !== 36 || !REQUEST_ID.test(input.requestId))
          return reply(res, 400, { error: 'invalid layout or missing request ID' });
        let saved;
        try { saved = savePersonal(actor, input); }
        catch { return reply(res, 500, { error: 'personal save unavailable' }); }
        if (saved.committed) emit('personal', { version: saved.body.version }, actor);
        return reply(res, saved.status, saved.body);
      }
      if (method === 'POST' && route === '/shared') {
        if (!scopes.includes('board:write')) return reply(res, 403, { error: 'fixture organizer required' });
        const input = await body(req);
        const title = typeof input?.title === 'string' ? input.title.trim() : '';
        if (!title || title.length > 120) return reply(res, 400, { error: 'invalid title' });
        const result = db.prepare('INSERT INTO queue(title) VALUES (?)').run(title);
        emit('shared', { id: result.lastInsertRowid });
        return reply(res, 201, { id: result.lastInsertRowid });
      }
      return reply(res, 404, { error: 'unknown route' });
    } catch { if (!res.headersSent) reply(res, 400, { error: 'invalid fixture request' }); }
  });
  return {
    async start() { await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve)); return 'http://127.0.0.1:' + server.address().port; },
    async stop() { for (const { res } of clients) res.end(); await new Promise((resolve) => server.close(resolve)); db.close(); },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const directory = mkdtempSync(join(tmpdir(), 'dim0-personal-page-'));
  const app = createPrototype(join(directory, 'fixture.sqlite'));
  const endpoint = await app.start();
  console.log(endpoint);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => {
    await app.stop();
    rmSync(directory, { recursive: true, force: true });
    process.exit(0);
  });
}
