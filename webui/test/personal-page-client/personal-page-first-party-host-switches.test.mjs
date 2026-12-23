import test from "node:test"
import assert from "node:assert/strict"
import { personalPageResource, visiblePersonalPageResource } from "../../src/features/board/community-page/jazz-personal-page-source.ts"
import { createNativePersonalPageOwner } from "../../src/features/board/harness/canvas/personal-page-native-owner.ts"

const boardId = "11111111-1111-4111-8111-111111111111"
const accountId = "22222222-2222-4222-8222-222222222222"
const membershipEpoch = "33333333-3333-4333-8333-333333333333"
const lifetimeId = "44444444-4444-4444-8444-444444444444"
const rootNote = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const folder = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
const folderNote = "cccccccccccccccccccccccccccccccc"
const replacementNote = "dddddddddddddddddddddddddddddddd"
const flush = () => new Promise(resolve => setImmediate(resolve))

class Visibility extends EventTarget {
  constructor(visibilityState) {
    super()
    this.visibilityState = visibilityState
  }
  show(visibilityState) {
    this.visibilityState = visibilityState
    this.dispatchEvent(new Event("visibilitychange"))
  }
}

function fixture(t, visibilityState = "visible") {
  const prior = Object.getOwnPropertyDescriptor(globalThis, "document")
  const doc = new Visibility(visibilityState)
  Object.defineProperty(globalThis, "document", { configurable: true, value: doc })
  t.after(() => prior ? Object.defineProperty(globalThis, "document", prior) : Reflect.deleteProperty(globalThis, "document"))

  let selection = { accountId, boardId, rootId: null, expectedPageId: rootNote, sessionRevision: {} }
  const listeners = new Set()
  const stops = []
  const trace = []
  const reads = []
  const snapshot = hideOptionalDescription => ({
    membershipEpoch, lifetimeId, version: 1, rules: { hideOptionalDescription, meetingPlace: "normal" },
  })
  const json = value => ({ status: 200, json: async () => value })

  t.after(() => stops.forEach(stop => stop()))
  return {
    doc, trace, reads,
    switchPage(rootId, expectedPageId) {
      selection = { ...selection, rootId, expectedPageId }
      for (const listener of [...listeners]) listener()
    },
    mount() {
      const current = selection
      const source = createNativePersonalPageOwner({
        enabled: true,
        selection: current,
        readSelection: () => selection,
        subscribeSelection(listener) {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        readFreshIdentity: async signal => {
          assert.equal(signal.aborted, false)
          trace.push({ kind: "identity" })
          return { accountId }
        },
        request(path, init) {
          const locator = new URL(path, "http://localhost")
          const query = Object.fromEntries(locator.searchParams)
          const trusted = selection
          assert.equal(init.headers["X-Expected-Account-Id"], accountId)
          if (locator.pathname.endsWith("/bootstrap/v1")) {
            trace.push({ kind: "bootstrap", query })
            return Promise.resolve(json({
              accountId, boardId, canonicalPageId: trusted.expectedPageId, layerId: trusted.rootId,
              membershipEpoch, lifetimeId,
            }))
          }
          assert.ok(locator.pathname.endsWith("/browser/v1"))
          trace.push({ kind: "read", query })
          return new Promise(resolve => reads.push({
            signal: init.signal,
            finish: hide => resolve(json(snapshot(hide))),
          }))
        },
      })
      assert.ok(source)
      const scope = { accountId, boardId, rootId: current.rootId }
      const resource = visiblePersonalPageResource(personalPageResource(source, scope, source.authorityRevision))
      const stop = resource.subscribe(() => {})
      stops.push(stop)
      return { snapshot: resource.getSnapshot, stop }
    },
  }
}

test("initially hidden Page is inert; hide aborts Read and a new visible lease bootstraps once", async t => {
  const f = fixture(t, "hidden")
  const page = f.mount()
  await flush()
  assert.deepEqual(f.trace, [])

  f.doc.show("visible")
  await flush()
  assert.deepEqual(f.trace, [
    { kind: "identity" }, { kind: "bootstrap", query: { board_id: boardId } },
    { kind: "read", query: { board_id: boardId, page_id: rootNote } },
  ])
  f.doc.show("hidden")
  assert.equal(f.reads[0].signal.aborted, true)
  assert.equal(page.snapshot(), null)

  f.doc.show("visible")
  await flush()
  assert.deepEqual(f.trace.map(x => x.kind), ["identity", "bootstrap", "read", "identity", "bootstrap", "read"])
  f.reads[0].finish(true)
  await flush()
  assert.equal(page.snapshot(), null)
  f.reads[1].finish(false)
  await flush()
  assert.equal(page.snapshot()?.personal?.rules.hideOptionalDescription, false)
})

test("same Board root→folder→replacement clears the old lease before opening the new Page", async t => {
  const f = fixture(t)
  const root = f.mount()
  await flush()
  f.switchPage(folder, folderNote)
  assert.equal(f.reads[0].signal.aborted, true)
  assert.equal(root.snapshot(), null)

  const nested = f.mount()
  await flush()
  f.switchPage(folder, replacementNote)
  assert.equal(f.reads[1].signal.aborted, true)
  assert.equal(nested.snapshot(), null)

  const replacement = f.mount()
  await flush()
  assert.deepEqual(f.trace.filter(x => x.kind === "bootstrap").map(x => x.query), [
    { board_id: boardId }, { board_id: boardId, layer_id: folder }, { board_id: boardId, layer_id: folder },
  ])
  assert.deepEqual(f.trace.filter(x => x.kind === "read").map(x => x.query), [
    { board_id: boardId, page_id: rootNote }, { board_id: boardId, page_id: folderNote, layer_id: folder },
    { board_id: boardId, page_id: replacementNote, layer_id: folder },
  ])
  f.reads[0].finish(true)
  f.reads[1].finish(true)
  await flush()
  assert.equal(root.snapshot(), null)
  assert.equal(nested.snapshot(), null)
  assert.equal(replacement.snapshot(), null)
  f.reads[2].finish(false)
  await flush()
  assert.equal(replacement.snapshot()?.personal?.rules.hideOptionalDescription, false)
})
