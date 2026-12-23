import test from "node:test"
import assert from "node:assert/strict"
import { setImmediate } from "node:timers/promises"
import { createVerifiedPersonalPagePollingSource } from "../../src/features/board/community-page/jazz-personal-page-polling-source.ts"

const binding = {
  accountId: "a", boardId: "shared", canonicalPageId: "page", lifetimeId: "life",
  membershipEpoch: "epoch", authorityRevision: {},
}
const scope = { accountId: "a", boardId: "shared", rootId: "root" }
const snapshot = (version, hidden = true, identity = binding) => ({
  binding: identity,
  value: { membershipEpoch: identity.membershipEpoch, version, rules: {
    hideOptionalDescription: hidden, meetingPlace: hidden ? "first" : "normal",
  } },
})
const clock = () => {
  const queue = []
  return {
    schedule(run, delay) {
      assert.equal(delay, 2_000)
      const row = { run, live: true }
      queue.push(row)
      return () => { row.live = false }
    },
    poll() {
      const row = queue.find(x => x.live)
      assert.ok(row)
      row.live = false
      row.run()
    },
    pending: () => queue.filter(x => x.live).length,
  }
}
function deferred() {
  let resolve
  const promise = new Promise(ok => { resolve = ok })
  return { promise, resolve }
}

test("a confirmed polling lease re-reads on a timer; old versions go neutral until a fresh GET", async () => {
  const timer = clock(), events = []
  let current = snapshot(4)
  const source = createVerifiedPersonalPagePollingSource({ binding, rootId: scope.rootId,
    schedule: timer.schedule, read: async () => current })
  const stop = source.subscribe(scope, {}, view => events.push(view))
  await setImmediate()
  assert.equal(events.at(-1)?.personal?.rules.hideOptionalDescription, true)
  assert.deepEqual(events.at(-1)?.optionalDescriptions, [])
  current = snapshot(3, false)
  timer.poll()
  assert.equal(events.at(-1)?.personal?.rules.hideOptionalDescription, true)
  await setImmediate()
  assert.equal(events.at(-1)?.personal, null)
  current = snapshot(5, false)
  timer.poll()
  await setImmediate()
  assert.equal(events.at(-1)?.personal?.rules.hideOptionalDescription, false)
  stop()
  assert.equal(timer.pending(), 0)
})

test("wrong ordinary scope and simultaneous subscription do not start a second HTTP read", async () => {
  const timer = clock(), events = []
  let reads = 0
  const source = createVerifiedPersonalPagePollingSource({ binding, rootId: scope.rootId,
    schedule: timer.schedule, read: async () => { reads++; return snapshot(0) } })
  source.subscribe({ ...scope, rootId: "another-root" }, {}, view => events.push(view))
  assert.deepEqual(events, [null])
  const stop = source.subscribe(scope, {}, () => {})
  source.subscribe(scope, {}, view => events.push(view))
  await setImmediate()
  assert.deepEqual(events, [null, null])
  assert.equal(reads, 1)
  stop()
})

test("an aborted old GET cannot poison a same-binding reconnect version floor", async () => {
  const timer = clock(), old = deferred(), retired = [], next = []
  let count = 0, current = snapshot(4, false)
  const source = createVerifiedPersonalPagePollingSource({ binding, rootId: scope.rootId,
    schedule: timer.schedule, read: async () => ++count === 1 ? old.promise : current })
  const stopOld = source.subscribe(scope, {}, view => retired.push(view))
  await setImmediate()
  stopOld()
  const stop = source.subscribe(scope, {}, view => next.push(view))
  await setImmediate()
  old.resolve(snapshot(19))
  await setImmediate()
  assert.deepEqual(retired, [])
  current = snapshot(5)
  timer.poll()
  await setImmediate()
  assert.equal(next.at(-1)?.personal?.rules.hideOptionalDescription, true)
  stop()
})
