import test from "node:test"
import assert from "node:assert/strict"
import { setImmediate as flush } from "node:timers/promises"
import { createHarnessPersonalPageBootstrapTestSource } from "../../src/features/board/harness/canvas/personal-page-bootstrap-test-source.ts"

const ACCOUNT = "a0000000-0000-4000-8000-000000000001"
const BOARD = "10000000-0000-4000-8000-000000000001"
const PAGE = "20000000000040008000000000000001"
const FOLDER = "30000000000040008000000000000001"
const LIFE = "40000000-0000-4000-8000-000000000001"
const EPOCH = "50000000-0000-4000-8000-000000000001"
const BOOTSTRAP = "/patchboard-private/api/personal-page/browser/bootstrap/v1"
const READ = "/patchboard-private/api/personal-page/browser/v1"

function deferred() {
  let complete
  const promise = new Promise(resolve => { complete = resolve })
  return { promise, complete }
}
function activation(layerId) {
  return { generation: {}, boardId: BOARD, expectedPageId: PAGE, ...(layerId ? { layerId } : {}) }
}
const json = value => new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } })
const issued = layerId => ({ accountId: ACCOUNT, boardId: BOARD, canonicalPageId: PAGE, layerId: layerId ?? null,
  lifetimeId: LIFE, membershipEpoch: EPOCH })
const snapshot = () => ({ lifetimeId: LIFE, membershipEpoch: EPOCH, version: 1,
  rules: { hideOptionalDescription: true, meetingPlace: "normal" } })

function owner(startingActivation, options = {}) {
  let current = startingActivation
  const listeners = new Set()
  const requests = [], identities = []
  function setCurrent(next) {
    current = next
    for (const listener of listeners) listener()
  }
  function input(lease) {
    return {
      activation: lease, rootId: lease.layerId ?? null,
      getCurrentActivation: () => current,
      subscribeActivation(listener) { listeners.add(listener); return () => listeners.delete(listener) },
      readFreshIdentity(signal) {
        identities.push(signal)
        return options.readIdentity?.(signal) ?? Promise.resolve({ accountId: ACCOUNT })
      },
      request(path, init) {
        requests.push({ path, init })
        return options.request?.(path, init) ??
          Promise.resolve(path.startsWith(BOOTSTRAP) ? json(issued(lease.layerId)) : json(snapshot()))
      },
    }
  }
  return { setCurrent, input, requests, identities, listeners }
}
function scope(layerId) {
  return { accountId: ACCOUNT, boardId: BOARD, rootId: layerId ?? null }
}

test("no one reads identity or routes when disabled, without an issued locator, or without subscription", async () => {
  const lease = activation()
  const first = owner(lease)
  assert.equal(createHarnessPersonalPageBootstrapTestSource(false, first.input(lease)), undefined)
  assert.equal(createHarnessPersonalPageBootstrapTestSource(true, {
    ...first.input(lease), activation: { ...lease, expectedPageId: "" },
  }), undefined)
  const source = createHarnessPersonalPageBootstrapTestSource(true, first.input(lease))
  assert.ok(source)
  await flush()
  assert.equal(first.identities.length, 0)
  assert.equal(first.requests.length, 0)
  assert.equal(first.listeners.size, 0)
})

for (const layer of [undefined, FOLDER]) {
  test(`normal ${layer ? "folder" : "root"} activation uses confirmed identity, then issued locator`, async () => {
    const lease = activation(layer)
    const first = owner(lease)
    const source = createHarnessPersonalPageBootstrapTestSource(true, first.input(lease))
    assert.ok(source)
    const update = []
    const bind = {}
    const close = source.subscribe(scope(layer), bind, value => update.push(value))
    try {
      await flush()
      assert.equal(first.identities.length, 1)
      assert.equal(first.requests.length, 2)
      const layerQuery = layer ? "&layer_id=" + layer : ""
      assert.equal(first.requests[0].path, BOOTSTRAP + "?board_id=" + BOARD + layerQuery)
      assert.equal(first.requests[1].path, READ + "?board_id=" + BOARD + "&page_id=" + PAGE + layerQuery)
      for (const { init } of first.requests) {
        assert.equal(new Headers(init.headers).get("X-Expected-Account-Id"), ACCOUNT)
        assert.equal(init.credentials, "same-origin")
      }
      assert.equal(update.length, 1)
      assert.equal(update[0]?.personal?.bind, bind)
      assert.equal(update[0]?.personal?.rules.hideOptionalDescription, true)
    } finally { close() }
    assert.equal(first.listeners.size, 0)
    assert.equal(first.requests[1].init.signal.aborted, true)
  })
}

test("owner withdrawal aborts pending bootstrap and the reopened Page ignores the old completion", async () => {
  const lease = activation(), pending = deferred()
  let bootstraps = 0
  const first = owner(lease, { request(path) {
    if (!path.startsWith(BOOTSTRAP)) return Promise.resolve(json(snapshot()))
    return ++bootstraps === 1 ? pending.promise : Promise.resolve(json(issued()))
  } })
  const old = createHarnessPersonalPageBootstrapTestSource(true, first.input(lease))
  assert.ok(old)
  const oldUpdates = [], newUpdates = []
  const closeOld = old.subscribe(scope(), {}, value => oldUpdates.push(value))
  await flush()
  assert.equal(first.requests.length, 1)
  assert.equal(first.requests[0].init.signal.aborted, false)
  first.setCurrent(null)
  assert.equal(first.requests[0].init.signal.aborted, true)
  assert.deepEqual(oldUpdates, [null])

  const reopened = activation()
  first.setCurrent(reopened)
  const fresh = createHarnessPersonalPageBootstrapTestSource(true, first.input(reopened))
  assert.ok(fresh)
  const closeFresh = fresh.subscribe(scope(), {}, value => newUpdates.push(value))
  try {
    await flush()
    assert.equal(first.requests.length, 3)
    assert.equal(newUpdates[0]?.personal?.rules.hideOptionalDescription, true)
    pending.complete(json(issued()))
    await flush()
    assert.equal(first.requests.length, 3)
    assert.deepEqual(oldUpdates, [null])
    assert.equal(newUpdates.length, 1)
  } finally { closeOld(); closeFresh() }
})

test("closing the visible source while identity is pending aborts before bootstrap dispatch", async () => {
  const lease = activation(), identity = deferred()
  const first = owner(lease, { readIdentity: () => identity.promise })
  const source = createHarnessPersonalPageBootstrapTestSource(true, first.input(lease))
  assert.ok(source)
  const updates = []
  const close = source.subscribe(scope(), {}, value => updates.push(value))
  assert.equal(first.identities.length, 1)
  close()
  assert.equal(first.identities[0].aborted, true)
  identity.complete({ accountId: ACCOUNT })
  await flush()
  assert.equal(first.requests.length, 0)
  assert.equal(first.listeners.size, 0)
  assert.deepEqual(updates, [])
})
