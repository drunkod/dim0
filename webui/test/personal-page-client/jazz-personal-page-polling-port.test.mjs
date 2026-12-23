import test from "node:test"
import assert from "node:assert/strict"
import { createConfirmedPersonalPagePollingPort } from "../../src/features/board/community-page/jazz-personal-page-polling-port.ts"

const confirmed = version => ({
  snapshot: { membershipEpoch: "A", version, rules: { hideOptionalDescription: false, meetingPlace: "normal" } },
  optionalDescriptions: [],
})

function timer() {
  let now = 0
  const queue = []
  return {
    schedule(run, delay) {
      const row = { due: now + delay, live: true, run }
      queue.push(row)
      return () => { row.live = false }
    },
    advance(ms) {
      now += ms
      for (const row of queue.slice()) {
        if (row.live && row.due <= now) {
          row.live = false
          row.run()
        }
      }
    },
    pending: () => queue.filter(x => x.live).length,
    last: () => queue.at(-1),
  }
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((ok, bad) => { resolve = ok; reject = bad })
  return { promise, resolve, reject }
}

test("initial GET is owned by source; settled reads revalidate once after 2000 ms", async () => {
  const clock = timer()
  const controller = new AbortController()
  let reads = 0
  let next
  const port = createConfirmedPersonalPagePollingPort({ schedule: clock.schedule, read: async () => confirmed(++reads) })
  const stop = await port.poll(controller.signal, { invalidate: () => { next = port.read(controller.signal) }, end: assert.fail })
  clock.advance(10_000)
  assert.equal(reads, 0)
  assert.equal((await port.read(controller.signal)).snapshot.version, 1)
  clock.advance(1_999)
  assert.equal(next, undefined)
  clock.advance(1)
  assert.equal((await next).snapshot.version, 2)
  assert.equal(clock.pending(), 1)
  stop()
})

test("slow and duplicate reads don't queue intervals or overlap", async () => {
  const clock = timer()
  const controller = new AbortController()
  const first = deferred()
  let calls = 0
  const port = createConfirmedPersonalPagePollingPort({ schedule: clock.schedule, read: () => { calls++; return first.promise } })
  await port.poll(controller.signal, { invalidate: assert.fail, end: assert.fail })
  const read = port.read(controller.signal)
  clock.advance(10_000)
  assert.equal(clock.pending(), 0)
  const duplicate = port.read(controller.signal)
  first.resolve(confirmed(1))
  assert.equal((await read).snapshot.version, 1)
  assert.equal(await duplicate, null)
  assert.equal(calls, 1)
  assert.equal(clock.pending(), 1)
  controller.abort()
  assert.equal(clock.pending(), 0)
})

test("normal read failure can recover on next same-binding poll", async () => {
  const clock = timer()
  const controller = new AbortController()
  let next
  let reads = 0
  const read = async () => {
    if (++reads === 1) throw Error("offline")
    return confirmed(2)
  }
  const port = createConfirmedPersonalPagePollingPort({ schedule: clock.schedule, read })
  const stop = await port.poll(controller.signal, { invalidate: () => { next = port.read(controller.signal) }, end: assert.fail })
  await assert.rejects(port.read(controller.signal), /offline/)
  clock.advance(2_000)
  assert.equal((await next).snapshot.version, 2)
  stop()
})

test("close or root abort discards late results; new binding has independent port", async () => {
  const old = timer()
  const fresh = timer()
  const controller = new AbortController()
  const newController = new AbortController()
  const pending = deferred()
  let signal
  const port = createConfirmedPersonalPagePollingPort({ schedule: old.schedule, read: s => { signal = s; return pending.promise } })
  const freshPort = createConfirmedPersonalPagePollingPort({ schedule: fresh.schedule, read: async () => confirmed(2) })
  await port.poll(controller.signal, { invalidate: assert.fail, end: assert.fail })
  const previous = port.read(controller.signal)
  controller.abort()
  assert.equal(signal.aborted, true)
  await assert.rejects(port.poll(newController.signal, { invalidate: assert.fail, end: assert.fail }))
  const stop = await freshPort.poll(newController.signal, { invalidate: assert.fail, end: assert.fail })
  assert.equal((await freshPort.read(newController.signal)).snapshot.version, 2)
  pending.resolve(confirmed(9))
  assert.equal(await previous, null)
  assert.equal(old.pending(), 0)
  assert.equal(fresh.pending(), 1)
  stop()
})

test("disposed scheduled callback remains inert even if already queued", async () => {
  const clock = timer()
  const controller = new AbortController()
  const port = createConfirmedPersonalPagePollingPort({ schedule: clock.schedule, read: async () => confirmed(1) })
  const stop = await port.poll(controller.signal, { invalidate: assert.fail, end: assert.fail })
  assert.equal((await port.read(controller.signal)).snapshot.version, 1)
  const late = clock.last()
  stop()
  late.run()
  assert.equal(await port.read(controller.signal), null)
  assert.equal(clock.pending(), 0)
})

test("a superseded timer callback cannot revalidate an active port", async () => {
  const clock = timer()
  const controller = new AbortController()
  let hints = 0
  let reads = 0
  const port = createConfirmedPersonalPagePollingPort({ schedule: clock.schedule, read: async () => confirmed(++reads) })
  const stop = await port.poll(controller.signal, { invalidate: () => hints++, end: assert.fail })
  await port.read(controller.signal)
  const superseded = clock.last()
  await port.read(controller.signal)
  superseded.run()
  assert.equal(hints, 0)
  assert.equal(clock.pending(), 1)
  stop()
})

test("timer setup failure terminates the local port once, not as a server event", async () => {
  const controller = new AbortController()
  let ended = 0
  const port = createConfirmedPersonalPagePollingPort({
    schedule: () => { throw Error("scheduler unavailable") },
    read: async () => confirmed(1),
  })
  const stop = await port.poll(controller.signal, { invalidate: assert.fail, end: () => ended++ })
  assert.equal(await port.read(controller.signal), null)
  assert.equal(ended, 1)
  assert.equal(await port.read(controller.signal), null)
  stop()
  controller.abort()
  assert.equal(ended, 1)
})
