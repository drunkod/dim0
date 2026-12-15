#!/usr/bin/env bash
# DIM0 #278. Linux, Node 24, curl and an installed Chromium. Disposable checkout only.
# Install pinned dependencies and build this exact revision once from the repo root:
#   (cd integrations/patchboard && pnpm install --frozen-lockfile)
#   (cd webui && npm ci && CI=1 VITE_DIM0_JAZZ_CANVAS=1 VITE_DIM0_PERSISTENT_TEXT_CATALOG=0 \
#     VITE_DIM0_QA_NATIVE_SAVED_VIEW=1 VITE_DIM0_QA_NATIVE_CATALOG_READONLY=0 \
#     VITE_DIM0_PERSISTENT_FILTERED_SHARING=0 VITE_DIM0_PERSISTENT_NATIVE_ROW_EDITING=0 \
#     DIM0_JAZZ_PUBLIC_HOST=localhost GOMAXPROCS=1 GOMEMLIMIT=220MiB RAYON_NUM_THREADS=1 \
#     UV_THREADPOOL_SIZE=1 MALLOC_ARENA_MAX=2 NODE_OPTIONS=--max-old-space-size=3040 \
#     node --optimize-for-size --max-semi-space-size=8 node_modules/vite/bin/vite.js build)
#   CHROMIUM=/absolute/path/to/chromium bash integrations/patchboard/apps/web/test/issue278-passkey-session-recheck-browser.sh
# "baseline" checks the old failure on ad05cbf4. Never print profiles, tokens, auth payloads or cookies.
# The transient failure is injected locally, NOT a reproduction of a specific production incident.
set -euo pipefail
umask 077
if [[ $# -gt 1 || ( $# == 1 && "$1" != baseline ) ]]; then
  echo "Usage: $0 [baseline]" >&2; exit 2
fi
: "${CHROMIUM:?Point CHROMIUM at an installed Chromium executable}"
if [[ "$CHROMIUM" != /* || ! -x "$CHROMIUM" || ! -f webui/dist/sw.js ||
    ! -f integrations/patchboard/apps/server/node_modules/auth/dist/index.mjs ]]; then
  echo "Use an absolute executable browser path, pinned dependencies and a fresh PWA build" >&2; exit 2
fi
sha256sum webui/dist/sw.js
scratch=$(mktemp -d /tmp/patchboard-private-ci-278-XXXXXXXX)
trap 'rm -rf -- "$scratch"' EXIT
env -i HOME="$scratch" PATH="$PATH" LANG=C.UTF-8 CHROMIUM="$CHROMIUM" bash -s -- "$@" <<'RUN_FIXTURE'
set -eu
export CI=1 VITE_DIM0_JAZZ_CANVAS=1 VITE_DIM0_QA_NATIVE_SAVED_VIEW=1 VITE_DIM0_QA_NATIVE_CATALOG_READONLY=0
export VITE_DIM0_PERSISTENT_TEXT_CATALOG=0 VITE_DIM0_PERSISTENT_FILTERED_SHARING=0 VITE_DIM0_PERSISTENT_NATIVE_ROW_EDITING=0
export PATCHBOARD_PRIVATE_PORT=21278 PATCHBOARD_PRIVATE_ROOT="$HOME" PATCHBOARD_PRIVATE_ORIGIN=http://localhost:21279
export PATCHBOARD_PRIVATE_DEV=1 PATCHBOARD_PRIVATE_DIM0_ONLY=1 PATCHBOARD_QA_TYPED_RECORD=1 PATCHBOARD_OAUTH_CI_RESTART=1
export DIM0_JAZZ_PUBLIC_HOST=localhost BETTER_AUTH_TELEMETRY=0 DO_NOT_TRACK=1
export NODE_OPTIONS='--max-old-space-size=384 --max-semi-space-size=6 --dns-result-order=ipv4first' GOMAXPROCS=1 RAYON_NUM_THREADS=1
# Fail closed on busy ports. Both servers are local children and both stores are disposable.
node --input-type=module -e 'import {createServer} from "node:net"; for(const port of [21278,21279]){const s=createServer();s.listen(port,"127.0.0.1",()=>s.close())}'
( cd integrations/patchboard/apps/server; node node_modules/auth/dist/index.mjs migrate --config ./src/private-auth/auth.ts --yes > "$HOME/migration.log" 2>&1 )
( cd integrations/patchboard/apps/server; exec node --import tsx src/private-demo.ts ) > "$HOME/server.log" 2>&1 &
back=$!
( cd webui; exec node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 21279 --strictPort ) > "$HOME/ui.log" 2>&1 &
front=$!
trap 'kill "$back" "$front" 2>/dev/null || true; wait "$back" "$front" || true' EXIT
ready() {
  curl --noproxy '*' --max-time 1 -sf -o /dev/null http://127.0.0.1:21278/health &&
    curl --noproxy '*' --max-time 1 -sf -o /dev/null http://127.0.0.1:21279/signup
}
for n in {1..100}; do
  if ready; then break; fi
  kill -0 "$back"; kill -0 "$front"
  sleep .2
done
ready
kill -0 "$back"; kill -0 "$front"
grep -q PRIVATE_AUTH_READY "$HOME/server.log"
curl --noproxy '*' --max-time 10 -fsS http://127.0.0.1:21279/sw.js | cmp - webui/dist/sw.js
cd webui
node --input-type=module - "$@" <<'TEST_278'
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const origin = process.env.PATCHBOARD_PRIVATE_ORIGIN;
assert.equal(origin, 'http://localhost:21279');
const baseline = process.argv[2] === 'baseline';
const api = '/patchboard-private/api/', passkeys = '/patchboard-auth/passkey/';
const signin = 'Sign in with passkey', signup = 'Create account with passkey';
const retry = 'Check session again', opt = { timeout: 15000 };
const button = (page, name) => page.getByRole('button', { name, exact: true });
const offline = page => page.evaluate(() => JSON.parse(localStorage.getItem('sashai:offline-board-identity')));
let stage = 'start', failures = 0;
const browser = await chromium.launch({
  headless: true, executablePath: process.env.CHROMIUM,
  args: ['--disable-background-networking', '--disable-gpu', '--disable-dev-shm-usage',
    '--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND'],
});
console.log('Chromium', browser.version());

/** One unrelated virtual authenticator, session and offline store per actor. */
async function actor() {
  const ctx = await browser.newContext({ locale: 'en-US', serviceWorkers: 'allow' });
  ctx.on('weberror', () => ++failures);
  const page = await ctx.newPage();
  page.setDefaultTimeout(opt.timeout);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true,
    hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
  } });
  const actor = { page, ctx, trial: null };
  cdp.on('WebAuthn.credentialAdded', () => { if (actor.trial) ++actor.trial.created; });
  cdp.on('WebAuthn.credentialAsserted', () => { if (actor.trial) ++actor.trial.asserted; });
  page.on('response', r => {
    const t = actor.trial;
    if (t && r.request().method() === 'POST' && r.ok() && new URL(r.url()).pathname === t.verify) ++t.verified;
  });
  await ctx.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== origin && !['data:', 'blob:'].includes(url.protocol)) return route.abort();
    const t = actor.trial, path = url.pathname;
    if (!t) return route.continue();
    if (t.shareToken && (req.url().includes(t.shareToken) || req.headers().referer?.includes(t.shareToken) ||
        (path !== api + 'records/views/query' && req.postData()?.includes(t.shareToken)))) ++t.leaks;
    if (path === api + 'join') ++t.joins;
    if (path.startsWith(passkeys) || path === api + 'registration-intent') t.auth.push(req.method() + ' ' + path);
    if (path === api + 'records/views/query') ++t.queries;
    if (/^\/patchboard-private\/api\/(?:boards?|canvas)(?:\/|$)/.test(path)) ++t.boardReads;
    // Do not mistake the next document's normal bootstrap calls for passkey recovery.
    if (path !== api + 'me' || t.verified !== 1 || page.url() !== t.url) return route.continue();
    t.checks.push(req.method());
    try {
      const response = await route.fetch({ maxRedirects: 0 });
      const me = await response.json();
      if (response.status() !== 200 || req.method() !== 'GET') throw new Error();
      if (t.checks.length === 1) {
        if (!me.signedIn || !me.id || !me.accountId) throw new Error();
        t.identity = { subjectId: me.id, accountId: me.accountId };
        return await route.fulfill({ status: t.fault, json: { error: 'TEST_UNAVAILABLE' } });
      }
      t.expired = me.signedIn === false;
      t.matched = me.id === t.identity.subjectId && me.accountId === t.identity.accountId;
      return await route.fulfill({ response });
    } catch {
      ++failures;
      await route.abort().catch(() => {});
    }
  });
  return actor;
}

/** Fixture creation uses real owner APIs; no direct database edits or mock view results. */
async function request(page, path, body) {
  const r = await page.evaluate(async ({ path, body }) => {
    const response = await fetch('/patchboard-private/api/' + path, { cache: 'no-store', credentials: 'same-origin',
      ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    return { status: response.status, data: await response.json() };
  }, { path, body });
  assert.equal(r.status, body ? 201 : 200, path);
  return r.data;
}

async function shareFixture(page) {
  stage = 'owner saved view';
  const { board_id } = await request(page, 'boards', { title: 'Recovery fixture' });
  const table = await request(page, 'records/tables/create', {
    board_id, request_id: randomUUID(), name: 'Sample', primary_field_name: 'Title', default_view_name: 'Published',
  });
  const { datasetId: dataset_id, fieldId: field_id, defaultViewId: view_id, schemaVersion: schema_version } = table;
  await request(page, 'records/rows/create', { board_id, dataset_id, field_id, schema_version,
    request_id: randomUUID(), value: 'Shared recovery row' });
  const { shareToken } = await request(page, 'records/views/share', { board_id, dataset_id, view_id });
  assert.ok(/^[A-Za-z0-9_-]{43}$/.test(shareToken));
  return { board_id, dataset_id, view_id, shareToken,
    url: origin + '/shared-view/' + board_id + '/' + dataset_id + '/' + view_id + '#share=' + shareToken };
}

async function signOut(actor) {
  stage = 'normal account logout';
  await actor.page.goto(origin + '/boards');
  await button(actor.page, 'Sign out').click();
  await expect(actor.page).toHaveURL(origin + '/signin', opt);
  await expect(button(actor.page, signin)).toBeEnabled(opt);
  assert.equal(await offline(actor.page), null);
}

/** Check the transport as well as the UI: one ceremony, no hidden sign-up or sign-in. */
async function trial(actor, { name, action, url, expected, view, invite, expire = false }) {
  const { page, ctx } = actor, create = action === signup;
  const t = actor.trial = {
    created: 0, asserted: 0, verified: 0, checks: [], auth: [], boardReads: 0, queries: 0, joins: 0,
    shareToken: view?.shareToken, leaks: 0, url, fault: create ? 503 : 500,
    verify: passkeys + (create ? 'verify-registration' : 'verify-authentication'),
  };
  stage = name + ': signed out';
  await page.goto(url);
  await expect(button(page, action)).toBeEnabled(opt);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), opt).toBe(true);
  assert.ok(page.url() === url);
  assert.equal(await offline(page), null);
  stage = name + ': verified, first /me fails';
  await button(page, action).click();
  await expect.poll(() => !!t.identity, opt).toBe(true);
  if (baseline) {
    await expect(page.getByRole('alert').filter({ hasText: 'Jazz authentication is temporarily unavailable' })).toBeVisible(opt);
    await expect(button(page, action)).toBeEnabled(opt);
    await expect(button(page, retry)).toHaveCount(0);
  } else {
    await expect(button(page, retry)).toBeEnabled(opt);
    await expect(page.getByText('Passkey verified. We could not check your session.', { exact: true })).toBeVisible(opt);
    await expect(button(page, signin)).toHaveCount(0);
    await expect(button(page, signup)).toHaveCount(0);
  }
  // Give an unprompted request time to surface; no poll or automatic recheck is expected.
  await page.waitForTimeout(500);
  assert.ok(page.url() === url);
  assert.equal(await offline(page), null);
  assert.deepEqual(t.checks, ['GET']);
  assert.equal(t.queries, 0);
  assert.equal(t.boardReads, 0);
  if (!baseline) {
    stage = name + ': explicit recheck';
    if (expire) await ctx.clearCookies(); // Real signedIn:false from the isolated server on retry.
    await button(page, retry).click();
    if (expire) {
      await expect(button(page, signin)).toBeEnabled(opt);
      await expect(button(page, retry)).toHaveCount(0);
      assert.ok(t.expired && page.url() === url);
      assert.equal(await offline(page), null);
      await expect(page.getByRole('table')).toHaveCount(0);
    } else {
      if (invite) {
        await expect(button(page, 'Accept invitation')).toBeEnabled(opt);
        const returned = new URL(page.url());
        assert.equal(returned.pathname, invite.pathname.replace('/share/join/', '/jazz-invite/'));
        assert.ok(returned.hash === invite.hash && returned.search === '');
        assert.equal(t.boardReads, 0);
      } else if (view) {
        const grid = page.getByRole('table', { name: 'Saved view records' });
        await expect(grid.getByRole('cell', { name: 'Shared recovery row', exact: true })).toBeVisible(opt);
        await expect(grid).toHaveAttribute('data-view-id', view.view_id);
        await expect(grid).toHaveAttribute('data-dataset-id', view.dataset_id);
        assert.ok(page.url() === url);
      } else {
        await expect(page).toHaveURL(origin + expected, opt);
        await expect(button(page, expected === '/boards' ? 'Sign out' : 'Share this board')).toBeVisible(opt);
      }
      assert.equal(t.matched, true);
      assert.deepEqual(await offline(page), t.identity);
    }
    assert.deepEqual(t.checks, ['GET', 'GET']);
  }
  stage = name + ': counts';
  assert.deepEqual(t.auth, [
    ...(create ? ['POST ' + api + 'registration-intent'] : []),
    'GET ' + passkeys + (create ? 'generate-register-options' : 'generate-authenticate-options'),
    'POST ' + t.verify,
  ]);
  assert.deepEqual([t.created, t.asserted, t.verified], create ? [1, 0, 1] : [0, 1, 1]);
  assert.equal(t.joins, 0);
  assert.equal(t.queries, view && !expire ? 1 : 0);
  if (view) assert.equal(t.boardReads, 0);
  assert.equal(t.leaks, 0);
  assert.equal(failures, 0);
  actor.trial = null;
  console.log(baseline ? 'BASELINE: 503 leaves registration enabled, no recheck' : 'PASS', name,
    JSON.stringify({ created: t.created, asserted: t.asserted, verified: t.verified, fault: t.fault, checks: t.checks,
      queries: t.queries, joins: t.joins, fragmentLeaks: t.leaks, expired: t.expired }));
  return t.identity;
}

/** Ordinary /me outage before any ceremony: retain nested URL and invite; never auto-join. */
async function outageControls(guest, invite) {
  stage = 'pre-auth nested route';
  const page = guest.page;
  const me = origin + api + 'me';
  const unavailable = route => route.fulfill({ status: 503, json: { signedIn: false } });
  const destination = '/boards/' + randomUUID() + '/applets/' + randomUUID() + '?focus=code';
  await page.route(me, unavailable);
  await page.goto(origin + destination);
  await expect(button(page, 'Retry connection')).toBeVisible(opt);
  assert.equal(page.url(), origin + destination);
  await page.unroute(me, unavailable);
  await button(page, 'Retry connection').click();
  await expect(button(page, signin)).toBeEnabled(opt);
  assert.equal(new URL(page.url()).searchParams.get('next'), destination);
  console.log('PASS pre-auth 503 preserves nested applet and query');
  stage = 'pre-auth invitation';
  let joins = 0;
  page.on('request', req => { if (new URL(req.url()).pathname === api + 'join') ++joins; });
  await page.route(me, unavailable);
  await page.goto(origin + invite.pathname + invite.hash);
  await expect(button(page, 'Retry invitation')).toBeEnabled(opt);
  await expect(button(page, 'Cancel invitation')).toBeVisible(opt);
  await page.unroute(me, unavailable);
  await button(page, 'Retry invitation').click();
  await expect(button(page, 'Sign in')).toBeEnabled(opt);
  assert.ok(page.url() === origin + invite.pathname + invite.hash);
  await button(page, 'Sign in').click();
  await expect(button(page, signin)).toBeEnabled(opt);
  await trial(guest, { name: 'review invitation', action: signin, url: origin + '/signin', invite });
  assert.equal(joins, 0);
  assert.deepEqual((await request(page, 'boards')).boards, []);
  console.log('PASS pre-auth 503 preserves invitation; post-auth recovery still requires explicit Accept');
}

try {
  const owner = await actor();
  const identity = await trial(owner, { name: 'fresh signup', action: signup, url: origin + '/signup', expected: '/boards' });
  if (!baseline) {
    const view = await shareFixture(owner.page);
    const invite = new URL((await request(owner.page, 'invite', { board_id: view.board_id, role: 'editor', reusable: true })).invite_url);
    await signOut(owner);
    const target = '/boards/' + view.board_id;
    const returning = await trial(owner, { name: 'returning signin with next', action: signin,
      url: origin + '/signin?next=' + encodeURIComponent(target), expected: target });
    assert.deepEqual(returning, identity);
    await owner.ctx.close();
    const guest = await actor();
    const first = await trial(guest, { name: 'shared signup', action: signup, url: view.url, view });
    assert.notEqual(first.subjectId, identity.subjectId);
    await signOut(guest);
    const again = await trial(guest, { name: 'shared signin', action: signin, url: view.url, view });
    assert.deepEqual(first, again);
    assert.deepEqual((await request(guest.page, 'boards')).boards, []);
    await signOut(guest);
    await trial(guest, { name: 'shared stale session', action: signin, url: view.url, view, expire: true });
    await outageControls(guest, invite);
  }
} catch (error) {
  // Avoid Playwright exception messages containing URLs, auth details or the shared fragment.
  const line = error.stack?.match(/\[eval1\]:(\d+)/)?.[1];
  console.error('FAIL', stage, error.name, 'JS line:', line, 'transport/page failures:', failures);
  process.exitCode = 1;
} finally {
  await browser.close();
}
TEST_278
RUN_FIXTURE
