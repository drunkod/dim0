// Conditional acceptance contract only. This file does not create credentials,
// an issuer, routes, or an approval implementation. Wire a separately reviewed
// test harness to registerC4TContract; without one every case is skipped.
import assert from 'node:assert/strict';
import { test } from 'node:test';

// Harness operations must drive ordinary provider and first-party Jazz-backed
// entry points on isolated data. snapshot() exposes observable outcomes only.
export function registerC4TContract(makeHarness) {
  const scenario = (name, fn) => test(name, { skip: !makeHarness && 'supported harness not supplied' }, async () => {
    const h = await makeHarness();
    try { await fn(h); } finally { await h.close(); }
  });
  const denied = async h => {
    const s = await h.snapshot();
    assert.equal(s.pageAllowed, false);
    assert.equal(s.pageReadSucceeded, false);
    assert.equal(s.pageWriteSucceeded, false);
  };
  scenario('provider denial cannot produce Page admission', async h => {
    await h.startPageFlow();
    await h.providerDecision('deny');
    await denied(h);
    assert.equal((await h.snapshot()).pageAdmissionCount, 0);
  });
  scenario('provider approval alone and cancelled Page selection grant no Page access', async h => {
    await h.startPageFlow();
    await h.providerDecision('approve');
    await denied(h);
    await h.pageDecision('cancel');
    await denied(h);
    assert.equal((await h.snapshot()).pageAdmissionCount, 0);
  });
  scenario('both approvals bind exact account, client, resource, board, Page and current membership', async h => {
    await h.startPageFlow();
    await h.providerDecision('approve');
    await h.pageDecision('approve-selected');
    const s = await h.snapshot();
    assert.equal(s.pageAllowed, true);
    assert.equal(s.pageAdmissionCount, 1);
    assert.equal(s.pageReadSucceeded, true);
    for (const mismatch of ['account', 'client', 'resource', 'board', 'page', 'pageLifetime', 'membershipEpoch']) {
      assert.equal(await h.accessWithMismatch(mismatch), false, mismatch);
    }
  });
  scenario('approval rechecks current Jazz access before admission and fails closed on unavailable authority', async h => {
    await h.startPageFlow();
    await h.providerDecision('approve');
    await h.pauseBeforePageCommit();
    await h.removeMembership();
    await h.pageDecision('approve-selected');
    await denied(h);
    assert.equal((await h.snapshot()).pageAdmissionCount, 0);
    await h.reset();
    await h.startPageFlow();
    await h.providerDecision('approve');
    await h.setJazzUnavailable(true);
    await h.pageDecision('approve-selected');
    await denied(h);
    assert.equal((await h.snapshot()).pageAdmissionCount, 0);
  });
  scenario('Page withdrawal, provider revoke and Jazz removal stop further use, including refresh', async h => {
    for (const event of ['withdraw-page', 'provider-revoke', 'remove-membership']) {
      await h.reset();
      await h.approveBoth();
      assert.equal((await h.snapshot()).pageAllowed, true);
      await h.withdraw(event);
      await denied(h);
      assert.equal(await h.refreshAllowsPage(), false, event);
    }
  });
  scenario('rejoin or Page recreation does not revive prior Page admission', async h => {
    for (const event of ['rejoin', 'recreate-page']) {
      await h.reset();
      await h.approveBoth();
      await h.withdraw(event === 'rejoin' ? 'remove-membership' : 'delete-page');
      await h.restore(event);
      await denied(h);
      assert.equal(await h.refreshAllowsPage(), false, event);
      await h.approveBoth();
      assert.equal((await h.snapshot()).pageAllowed, true);
    }
  });
  scenario('ordinary Board consent, denial, scopes and refresh/revoke match baseline', async h => {
    const legacy = await h.ordinaryBoardBaseline();
    const candidate = await h.ordinaryBoardCandidate();
    // Responses include consent denial, read-only/read-write tool lists and
    // real read/write, refresh and revoke outcomes, not a second static golden.
    for (const k of ['consentDenied', 'readOnlyTools', 'readWriteTools', 'read', 'write', 'refresh', 'revoke']) {
      assert.notEqual(legacy[k], undefined, `missing baseline ${k}`);
      assert.deepEqual(candidate[k], legacy[k], k);
    }
    assert.equal(legacy.consentDenied, true);
    assert.equal(legacy.readOnlyTools.length, 12);
    assert.equal(legacy.readWriteTools.length, 34);
  });
  scenario('ordinary Board grant or missing Page approval cannot acquire Page on refresh', async h => {
    await h.approveOrdinaryBoard();
    assert.equal(await h.refreshAllowsPage(), false);
    await denied(h);
  });
}

// Registration without a harness intentionally records SKIP, never a pass for
// product behavior. A supported harness must import and call the exported suite.
registerC4TContract(undefined);
