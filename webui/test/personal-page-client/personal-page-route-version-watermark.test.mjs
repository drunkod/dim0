import test from "node:test"
import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { setImmediate as flush } from "node:timers/promises"
import { personalPageResource } from "../../src/features/board/community-page/jazz-personal-page-source.ts"
import { createNativePersonalPageOwner } from "../../src/features/board/harness/canvas/personal-page-native-owner.ts"

const accountId = "22222222-2222-4222-8222-222222222222"
const boardId = "11111111-1111-4111-8111-111111111111"
const otherBoardId = "99999999-9999-4999-8999-999999999999"
const expectedPageId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const lifetimeId = "44444444-4444-4444-8444-444444444444"
const nextLifetimeId = "55555555-5555-4555-8555-555555555555"
const membershipEpoch = "33333333-3333-4333-8333-333333333333"
const nextMembershipEpoch = "66666666-6666-4666-8666-666666666666"
const bootstrapPath = "/patchboard-private/api/personal-page/browser/bootstrap/v1"
const readPath = "/patchboard-private/api/personal-page/browser/v1"

// Use the same functional regression when recording RED on the parent commit,
// where the later owner-level watermark module does not exist yet.
const watermarkModule = new URL("../../src/features/board/harness/canvas/personal-page-route-watermark.ts", import.meta.url)
const createWatermark = existsSync(watermarkModule)
  ? (await import(watermarkModule.href)).createNativePersonalPageVersionWatermark : undefined

function harness(t) {
  let selected = null
  let lifetime = lifetimeId
  let epoch = membershipEpoch
  let version = 9
  let hideOverride = null
  let pendingRead
  const subscriptions = new Set()
  const trace = []
  const sessionRevision = {}
  const versionWatermark = createWatermark?.()

  function select(selection) {
    selected = selection
    for (const listener of [...subscriptions]) listener()
  }

  return {
    trace,
    selectBoard: () => select(null),
    nextVersion(value, hide = null) { version = value; hideOverride = hide },
    newLifetime() { lifetime = nextLifetimeId },
    rejoin() { epoch = nextMembershipEpoch },
    holdNextRead() {
      let resolve
      const promise = new Promise(finish => { resolve = finish })
      pendingRead = { resolve, promise }
      return pendingRead
    },
    mount(board = boardId) {
      const selection = { accountId, boardId: board, rootId: null, expectedPageId, sessionRevision }
      select(selection)
      const source = createNativePersonalPageOwner({
        enabled: true, selection, readSelection: () => selected,
        subscribeSelection(listener) { subscriptions.add(listener); return () => subscriptions.delete(listener) },
        readFreshIdentity: async () => ({ accountId }),
        versionWatermark,
        async request(target, { headers, signal }) {
          const locator = new URL(target, "http://localhost")
          assert.equal(new Headers(headers).get("X-Expected-Account-Id"), accountId)
          if (locator.pathname === bootstrapPath) {
            assert.deepEqual(Object.fromEntries(locator.searchParams), { board_id: board })
            trace.push({ kind: "bootstrap", board, lifetime, epoch })
            return Response.json({ accountId, boardId: board, canonicalPageId: expectedPageId,
              layerId: null, lifetimeId: lifetime, membershipEpoch: epoch })
          }
          assert.equal(locator.pathname, readPath)
          assert.deepEqual(Object.fromEntries(locator.searchParams), { board_id: board, page_id: expectedPageId })
          const readVersion = version
          const readLifetime = lifetime
          const readEpoch = epoch
          const hideOptionalDescription = hideOverride ?? readVersion === 9
          trace.push({ kind: "read", board, version: readVersion, epoch: readEpoch, signal })
          if (pendingRead) {
            const { promise } = pendingRead
            pendingRead = undefined
            await promise
          }
          return Response.json({ version: readVersion, lifetimeId: readLifetime, membershipEpoch: readEpoch,
            rules: { hideOptionalDescription, meetingPlace: "normal" } })
        },
      })
      assert.ok(source)
      const resource = personalPageResource(source, selection, source.authorityRevision)
      t.after(resource.subscribe(() => {}))
      return { revision: source.authorityRevision, presentation: resource.getSnapshot }
    },
  }
}

test("Page→Board→same Page discards a lower version across source generations and later admits v10", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const route = harness(t)
  const first = route.mount()
  await flush()
  assert.equal(first.presentation()?.personal?.rules.hideOptionalDescription, true)

  route.selectBoard()
  assert.equal(first.presentation(), null)
  const oldRead = route.trace.find(event => event.kind === "read")
  assert.equal(oldRead.signal.aborted, true)
  assert.equal(route.trace.length, 2, "Board must not create a personal activity")

  route.nextVersion(8)
  const reopened = route.mount()
  await flush()
  assert.notEqual(reopened.revision, first.revision)
  assert.deepEqual(route.trace.filter(event => event.kind === "read").map(event => event.version), [9, 8])
  assert.equal(reopened.presentation()?.personal ?? null, null, "same verified tuple must not paint v8 after v9")

  route.nextVersion(10)
  t.mock.timers.tick(2_000)
  await flush()
  assert.deepEqual(route.trace.filter(event => event.kind === "read").map(event => event.version), [9, 8, 10])
  assert.equal(reopened.presentation()?.personal?.rules.hideOptionalDescription, false)
})

test("a new verified lifetime can start at a lower version; Board scope is not borrowed", async t => {
  const route = harness(t)
  const first = route.mount()
  await flush()
  assert.equal(first.presentation()?.personal?.rules.hideOptionalDescription, true)

  route.selectBoard()
  route.newLifetime()
  route.nextVersion(1)
  const laterLifetime = route.mount()
  await flush()
  assert.equal(first.presentation(), null)
  assert.equal(laterLifetime.presentation()?.personal?.rules.hideOptionalDescription, false)

  route.selectBoard()
  route.nextVersion(9)
  const held = route.holdNextRead()
  const pendingA = route.mount()
  await flush()
  const latestA = route.trace.at(-1)
  assert.equal(latestA.board, boardId)

  // Same actor, root and Note ID, but B has to confirm its own full tuple.
  route.selectBoard()
  assert.equal(latestA.signal.aborted, true)
  route.nextVersion(0)
  const boardB = route.mount(otherBoardId)
  await flush()
  assert.deepEqual(route.trace.slice(-2).map(event => [event.kind, event.board]), [
    ["bootstrap", otherBoardId], ["read", otherBoardId],
  ])
  assert.equal(boardB.presentation()?.personal?.rules.hideOptionalDescription, false)
  const currentB = boardB.presentation()
  held.resolve()
  await flush()
  assert.equal(pendingA.presentation(), null)
  assert.equal(boardB.presentation(), currentB)
})

test("equal-version rules keep their fingerprint across route reentry; a retired response cannot advance it", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const route = harness(t)
  const first = route.mount()
  await flush()
  assert.equal(first.presentation()?.personal?.rules.hideOptionalDescription, true)

  route.selectBoard()
  route.nextVersion(9, false)
  const second = route.mount()
  await flush()
  assert.equal(second.presentation()?.personal ?? null, null, "conflicting v9 fingerprint must not paint")

  route.nextVersion(9, true)
  t.mock.timers.tick(2_000)
  await flush()
  assert.equal(second.presentation()?.personal?.rules.hideOptionalDescription, true, "same v9 fingerprint can repaint")

  route.nextVersion(11, true)
  const superseded = route.holdNextRead()
  t.mock.timers.tick(2_000)
  await flush()
  const oldRead = route.trace.at(-1)
  assert.equal(oldRead.version, 11)
  assert.equal(oldRead.signal.aborted, false)
  route.selectBoard()
  assert.equal(second.presentation(), null)
  assert.equal(oldRead.signal.aborted, true)

  route.nextVersion(10, false)
  const current = route.holdNextRead()
  const third = route.mount()
  await flush()
  assert.equal(route.trace.at(-1).version, 10)
  superseded.resolve()
  await flush()
  assert.equal(second.presentation(), null)
  assert.equal(third.presentation(), null, "old generation cannot publish into the new Page")
  current.resolve()
  await flush()
  assert.equal(third.presentation()?.personal?.rules.hideOptionalDescription, false, "late v11 must not fence new-generation v10")
})

test("same-account rejoin may start at version 0 for a freshly confirmed membership epoch", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const route = harness(t)
  const prior = route.mount()
  await flush()
  assert.equal(prior.presentation()?.personal?.rules.hideOptionalDescription, true)

  route.nextVersion(99, true)
  const outgoing = route.holdNextRead()
  t.mock.timers.tick(2_000)
  await flush()
  const oldRead = route.trace.at(-1)
  assert.equal(oldRead.epoch, membershipEpoch)
  route.selectBoard()
  assert.equal(oldRead.signal.aborted, true)
  assert.equal(prior.presentation(), null)

  route.rejoin()
  route.nextVersion(0, false)
  const incoming = route.holdNextRead()
  const rejoined = route.mount()
  await flush()
  assert.notEqual(rejoined.revision, prior.revision)
  assert.deepEqual(route.trace.filter(event => event.kind === "bootstrap")
    .map(({ board, lifetime, epoch }) => [board, lifetime, epoch]),
  [[boardId, lifetimeId, membershipEpoch], [boardId, lifetimeId, nextMembershipEpoch]])

  outgoing.resolve()
  await flush()
  assert.equal(prior.presentation(), null)
  assert.equal(rejoined.presentation(), null, "an old membership cannot paint during reacquisition")

  incoming.resolve()
  await flush()
  assert.equal(rejoined.presentation()?.personal?.rules.hideOptionalDescription, false, "new membership can begin at v0")
})
