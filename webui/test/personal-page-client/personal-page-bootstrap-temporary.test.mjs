import test from "node:test"
import assert from "node:assert/strict"
import { personalPageResource, personalPageTemporarilyUnavailable, visiblePersonalPageResource } from "../../src/features/board/community-page/jazz-personal-page-source.ts"
import { temporaryPersonalPageBootstrap } from "../../src/features/board/community-page/jazz-personal-page-session-bootstrap.ts"
import { createNativePersonalPageOwner } from "../../src/features/board/harness/canvas/personal-page-native-owner.ts"

const boardId = "11111111-1111-4111-8111-111111111111"
const accountId = "22222222-2222-4222-8222-222222222222"
const membershipEpoch = "33333333-3333-4333-8333-333333333333"
const lifetimeId = "44444444-4444-4444-8444-444444444444"
const pageId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const settle = () => new Promise(resolve => setImmediate(resolve))

class Visibility extends EventTarget {
  visibilityState = "visible"

  set(state) {
    this.visibilityState = state
    this.dispatchEvent(new Event("visibilitychange"))
  }
}

test("initial bootstrap 503 leaves a neutral Page without polling; visibility re-entry starts a fresh lease", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const documentBefore = Object.getOwnPropertyDescriptor(globalThis, "document")
  const visibility = new Visibility()
  Object.defineProperty(globalThis, "document", { configurable: true, value: visibility })
  t.after(() => documentBefore
    ? Object.defineProperty(globalThis, "document", documentBefore)
    : Reflect.deleteProperty(globalThis, "document"))

  const scope = { accountId, boardId, rootId: null }
  const selection = { ...scope, expectedPageId: pageId, sessionRevision: {}, nativeRole: "viewer" }
  const trace = []
  const bootstrapSignals = []
  const snapshots = []
  const json = body => ({ status: 200, json: async () => body })
  let rejectedBodyReads = 0

  const source = createNativePersonalPageOwner({
    enabled: true,
    selection,
    readSelection: () => selection,
    subscribeSelection: () => () => {},
    async readFreshIdentity(signal) {
      assert.equal(signal.aborted, false)
      trace.push("identity")
      return { accountId }
    },
    async request(path, { headers, signal }) {
      assert.equal(headers["X-Expected-Account-Id"], accountId)
      assert.equal(signal.aborted, false)
      const locator = new URL(path, "http://localhost")
      if (locator.pathname.endsWith("/bootstrap/v1")) {
        trace.push("bootstrap")
        assert.deepEqual(Object.fromEntries(locator.searchParams), { board_id: boardId })
        bootstrapSignals.push(signal)
        if (bootstrapSignals.length === 1) {
          return { status: 503, json: async () => { rejectedBodyReads++; return {} } }
        }
        return json({ accountId, boardId, canonicalPageId: pageId, layerId: null, lifetimeId, membershipEpoch })
      }

      assert.ok(locator.pathname.endsWith("/browser/v1"))
      trace.push("read")
      assert.deepEqual(Object.fromEntries(locator.searchParams), { board_id: boardId, page_id: pageId })
      return json({ membershipEpoch, lifetimeId, version: 7, rules: { hideOptionalDescription: true, meetingPlace: "normal" } })
    },
  })
  assert.ok(source)
  const page = visiblePersonalPageResource(personalPageResource(source, scope, source.authorityRevision))
  const stop = page.subscribe(() => snapshots.push(page.getSnapshot()))
  t.after(stop)

  await settle()
  assert.deepEqual(trace, ["identity", "bootstrap"])
  assert.equal(page.getSnapshot(), personalPageTemporarilyUnavailable)
  assert.equal(rejectedBodyReads, 0)
  t.mock.timers.tick(10_000)
  await settle()
  visibility.set("visible") // An event without departure is not a new lease.
  await settle()
  assert.deepEqual(trace, ["identity", "bootstrap"])
  assert.ok(snapshots.every(snapshot => snapshot === personalPageTemporarilyUnavailable))

  visibility.set("hidden")
  assert.equal(page.getSnapshot(), null)
  assert.equal(bootstrapSignals[0].aborted, true)
  visibility.set("visible")
  await settle()
  assert.deepEqual(trace, ["identity", "bootstrap", "identity", "bootstrap", "read"], "hide/show should retry once")
  assert.notEqual(bootstrapSignals[1], bootstrapSignals[0])
  assert.equal(page.getSnapshot()?.personal?.rules.hideOptionalDescription, true)

  // Positive control: normal 2-second polling is live only after a verified Read.
  t.mock.timers.tick(1_999)
  await settle()
  assert.equal(trace.filter(kind => kind === "read").length, 1)
  t.mock.timers.tick(1)
  await settle()
  assert.deepEqual(trace, ["identity", "bootstrap", "identity", "bootstrap", "read", "read"])
})

test("temporary identity or directory result stays silent before actual bootstrap", async () => {
  const scope = { accountId, boardId, rootId: null }
  const selection = { ...scope, expectedPageId: pageId, sessionRevision: {}, nativeRole: "member" }
  const notices = []
  const source = createNativePersonalPageOwner({
    enabled: true, selection,
    readSelection: () => selection,
    subscribeSelection: () => () => {},
    async readFreshIdentity() { return temporaryPersonalPageBootstrap },
    async request() { notices.push("unexpected request"); return { status: 503 } },
  })
  const resource = personalPageResource(source, scope, source.authorityRevision)
  const stop = resource.subscribe(() => notices.push(resource.getSnapshot()))
  await settle()
  stop()
  assert.deepEqual(notices, [])
})

test("a late bootstrap 503 does not announce a retired lease", async () => {
  const scope = { accountId, boardId, rootId: null }
  const selection = { ...scope, expectedPageId: pageId, sessionRevision: {}, nativeRole: "viewer" }
  let resolveResponse
  const response = new Promise(resolve => { resolveResponse = resolve })
  let requestStarted = false
  const source = createNativePersonalPageOwner({
    enabled: true, selection,
    readSelection: () => selection,
    subscribeSelection: () => () => {},
    async readFreshIdentity() { return { accountId } },
    async request() { requestStarted = true; return response },
  })
  const resource = personalPageResource(source, scope, source.authorityRevision)
  const notices = []
  const stop = resource.subscribe(() => notices.push(resource.getSnapshot()))
  await settle()
  assert.equal(requestStarted, true)
  stop()
  resolveResponse({ status: 503 })
  await settle()
  assert.equal(resource.getSnapshot(), null)
  assert.deepEqual(notices, [])
})

test("bootstrap denial stays neutral without a temporary announcement", async () => {
  const scope = { accountId, boardId, rootId: null }
  const selection = { ...scope, expectedPageId: pageId, sessionRevision: {}, nativeRole: "viewer" }
  const source = createNativePersonalPageOwner({
    enabled: true, selection,
    readSelection: () => selection,
    subscribeSelection: () => () => {},
    async readFreshIdentity() { return { accountId } },
    async request() { return { status: 403 } },
  })
  const resource = personalPageResource(source, scope, source.authorityRevision)
  const notices = []
  const stop = resource.subscribe(() => notices.push(resource.getSnapshot()))
  await settle()
  stop()
  assert.equal(resource.getSnapshot(), null)
  assert.ok(notices.every(value => value === null))
})
