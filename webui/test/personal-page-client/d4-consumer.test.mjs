import assert from 'node:assert/strict'
import test from 'node:test'
import { createOrdinaryPageRecorder } from './ordinary-page-recorder.mjs'
import { verifyMixedProjectionTrace } from './mixed-projection-evidence.mjs'

// Synthetic contract data only: never represent these fixtures as observed runtime events.
const binding = { actor: 'A', accountId: 'actor_a', boardId: 'board', noteId: 'note', layerId: null, lifetimeId: 'life_a', membershipEpoch: 'epoch_a' }
const fingerprint = 'abcdef0123456789abcdef0123456789'
const generation = 1
const surface = (id, actor, view, bindingState, bindingKey) => ({
  kind: 'surface', id, actor, role: 'Viewer', view, admission: 'allowed',
  binding: bindingState, scopeId: 'shared_scope', bindingKey,
})
const shared = { kind: 'shared-change', version: 1, fingerprint: 'shared_1' }
const aPersonal = { kind: 'personal-change', actor: 'a', scopeId: 'shared_scope', bindingKey: 'a_epoch', version: 2, fingerprint }
const observed = (surfaceId, personal = null) => ({ kind: 'observe', surfaceId, sharedVisible: true,
  sharedVersion: 1, sharedFingerprint: 'shared_1', personal })
const projected = { version: 2, fingerprint }
const sharedBaseline = [
  surface('a_page', 'a', 'Page', 'valid', 'a_epoch'),
  surface('b_page', 'b', 'Page', 'valid', 'b_epoch'),
  surface('board', 'a', 'Board', 'absent', ''),
  surface('applet', 'a', 'Applet', 'absent', ''), shared,
]

function consumeFixture(events, mixed) {
  const recorder = createOrdinaryPageRecorder()
  for (const event of events) recorder.record(event)
  const summary = recorder.seal()
  assert.equal(summary.validated, true)
  assert.equal(summary.projections, 1, 'one confirmed displayed A projection required')
  assert.equal(verifyMixedProjectionTrace(mixed), true)
}

const validEvents = [
  { kind: 'activate', generation, binding },
  { kind: 'start', id: 'a_request', generation, binding },
  { kind: 'response', id: 'a_request', ok: true },
  { kind: 'finish', id: 'a_request' },
  { kind: 'commit', id: 'a_request' },
  { kind: 'apply', id: 'a_request', generation, binding, version: 2, projectionFingerprint: fingerprint },
]
const validMixed = [ ...sharedBaseline, aPersonal, observed('a_page', projected),
  observed('b_page'), observed('board'), observed('applet'), { kind: 'barrier' } ]

test('synthetic consumer links A request and projection with shared Board, Applet and B contract', () => {
  consumeFixture(validEvents, validMixed)
})
test('synthetic consumer rejects projection without its successful request commit', () => {
  assert.throws(() => consumeFixture(validEvents.filter(e => e.kind !== 'commit'), validMixed), /invalid projection apply evidence/)
})
test('synthetic consumer rejects private projection leaking into B or Applet', () => {
  for (const id of ['b_page', 'applet']) {
    const mixed = validMixed.map(event => event.kind === 'observe' && event.surfaceId === id ? observed(id, projected) : event)
    assert.throws(() => consumeFixture(validEvents, mixed), /projection drift/)
  }
})
test('synthetic consumer requires shared Board observation at convergence', () => {
  assert.throws(() => consumeFixture(validEvents, validMixed.filter(e => e.surfaceId !== 'board')), /surface absent/)
})
