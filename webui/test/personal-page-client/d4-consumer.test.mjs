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
  const applies = events.filter(event => event.kind === 'apply')
  assert.equal(applies.length, 1, 'one observed apply required')
  const apply = applies[0]
  const starts = events.filter(event => event.kind === 'start' && event.id === apply.id)
  assert.equal(starts.length, 1, 'matching observed request required')
  const pages = mixed.filter(event => event.kind === 'surface' && event.id === 'a_page')
  assert.equal(pages.length, 1, 'one A Page surface required')
  const page = pages[0]
  assert.equal(page.actor, 'a')
  assert.deepEqual(page.durableBinding, starts[0].binding, 'surface/request durable binding mismatch')
  assert.deepEqual(page.durableBinding, apply.binding, 'surface/apply durable binding mismatch')
  const reads = mixed.filter(event => ['read-start', 'read-end'].includes(event.kind) && event.surfaceId === page.id)
  assert.deepEqual(reads.map(({ kind, id }) => ({ kind, id })), [
    { kind: 'read-start', id: apply.id }, { kind: 'read-end', id: apply.id },
  ], 'mixed read/request ID mismatch')
  const changes = mixed.filter(event => event.kind === 'personal-change' && event.actor === page.actor &&
    event.scopeId === page.scopeId && event.bindingKey === page.bindingKey)
  assert.equal(changes.length, 1, 'one linked A personal change required')
  assert.equal(changes[0].requestId, apply.id, 'personal change/request ID mismatch')
  assert.equal(changes[0].version, apply.version, 'personal change/apply version mismatch')
  assert.equal(changes[0].fingerprint, apply.projectionFingerprint, 'personal change/apply fingerprint mismatch')
}

const validEvents = [
  { kind: 'activate', generation, binding },
  { kind: 'start', id: 'a_request', generation, binding },
  { kind: 'response', id: 'a_request', ok: true },
  { kind: 'finish', id: 'a_request' },
  { kind: 'commit', id: 'a_request' },
  { kind: 'apply', id: 'a_request', generation, binding, version: 2, projectionFingerprint: fingerprint },
]
const validMixed = [ ...sharedBaseline.map(event => event.id === 'a_page' ? { ...event, durableBinding: binding } : event),
  { kind: 'read-start', surfaceId: 'a_page', id: 'a_request' },
  { kind: 'read-end', surfaceId: 'a_page', id: 'a_request' },
  { ...aPersonal, requestId: 'a_request' }, observed('a_page', projected),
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
test('synthetic consumer rejects apply version different from mixed A personal change', () => {
  const events = validEvents.map(event => event.kind === 'apply' ? { ...event, version: 3 } : event)
  assert.throws(() => consumeFixture(events, validMixed), /personal change\/apply version mismatch/)
})
test('synthetic consumer rejects apply fingerprint different from mixed A personal change', () => {
  const events = validEvents.map(event => event.kind === 'apply' ? { ...event, projectionFingerprint: '11111111111111111111111111111111' } : event)
  assert.throws(() => consumeFixture(events, validMixed), /personal change\/apply fingerprint mismatch/)
})
test('synthetic consumer rejects mismatched A Page durable Note binding', () => {
  const mixed = validMixed.map(event => event.kind === 'surface' && event.id === 'a_page'
    ? { ...event, durableBinding: { ...event.durableBinding, noteId: 'other_note' } } : event)
  assert.throws(() => consumeFixture(validEvents, mixed), /surface\/request durable binding mismatch/)
})
test('synthetic consumer rejects mixed read request ID mismatch', () => {
  const mixed = validMixed.map(event => ['read-start', 'read-end'].includes(event.kind) && event.surfaceId === 'a_page'
    ? { ...event, id: 'other_request' } : event)
  assert.throws(() => consumeFixture(validEvents, mixed), /mixed read\/request ID mismatch/)
})
test('synthetic consumer rejects personal change request ID mismatch', () => {
  const mixed = validMixed.map(event => event.kind === 'personal-change'
    ? { ...event, requestId: 'other_request' } : event)
  assert.throws(() => consumeFixture(validEvents, mixed), /personal change\/request ID mismatch/)
})
