import assert from "node:assert/strict"
import test from "node:test"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { setImmediate } from "node:timers/promises"

const adapter = process.env.PRIVATE_PAGE_READ_SOURCE
if (!adapter) throw new Error("Set PRIVATE_PAGE_READ_SOURCE to jazz-personal-page-read-source.ts")
const { createVerifiedPersonalPageReadSource } = await import(pathToFileURL(resolve(adapter)))

const scopeA = Object.freeze({ accountId: "viewer-a", boardId: "board-a", rootId: null })
const scopeB = Object.freeze({ accountId: "viewer-b", boardId: "board-b", rootId: null })
const epochA = "00000000-0000-4000-8000-000000000001"
const epochB = "00000000-0000-4000-8000-000000000002"
const shown = Object.freeze({ hideOptionalDescription: false, meetingPlace: "normal" })
const hidden = Object.freeze({ hideOptionalDescription: true, meetingPlace: "first" })
const marker = Object.freeze({ blockId: "ride-block", entityId: "ride-entity", version: 5 })
const tick = () => setImmediate()

function deferred() {
  let resolve, reject
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}

const confirmed = (version, rules = shown, membershipEpoch = epochA) => ({
  snapshot: { membershipEpoch, version, rules }, optionalDescriptions: [marker],
})

function fixture({ holdWatch = false } = {}) {
  const events = [], calls = []
  function open(scope) {
    events.push(scope)
    const f = { scope, reads: [], cleanup: 0 }
    calls.push(f)
    return {
      async watch(signal, observer) {
        f.signal = signal
        f.observer = observer
        if (holdWatch) {
          f.watchHandle = deferred()
          await f.watchHandle.promise
        }
        return () => { f.cleanup++ }
      },
      read(signal) {
        const d = { ...deferred(), signal }
        f.reads.push(d)
        return d.promise
      },
    }
  }
  const authorityRevision = {}
  const source = createVerifiedPersonalPageReadSource({ authorityRevision, open })
  const subscribe = (scope = scopeA) => {
    const bind = {}, publications = []
    const close = source.subscribe(scope, bind, value => { publications.push(value) })
    return { bind, publications, close }
  }
  return { source, authorityRevision, calls, events, subscribe }
}

test("watch attaches before initial read; burst hints request one follow-up GET, never display their version", async () => {
  const f = fixture({ holdWatch: true })
  const s = f.subscribe()
  await tick()
  const p = f.calls[0]
  assert.deepEqual(f.events, [scopeA])
  assert.equal(p.reads.length, 0)
  p.watchHandle.resolve()
  await tick()
  assert.equal(p.reads.length, 1)
  for (const version of [21, 22, 23, 24]) p.observer.hint({ version })
  await tick()
  assert.equal(p.reads.length, 1)
  assert.deepEqual(s.publications, [])
  p.reads[0].resolve(confirmed(1))
  await tick()
  assert.equal(p.reads.length, 2)
  assert.deepEqual(s.publications.map(x => x?.personal?.rules), [shown])
  p.reads[1].resolve(confirmed(2, hidden))
  await tick()
  assert.equal(p.reads.length, 2)
  assert.deepEqual(s.publications.map(x => x?.personal?.rules), [shown, hidden])
  assert.strictEqual(s.publications[1].personal.bind, s.bind)
  assert.equal(s.publications[1].personal.admitted, true)
  assert.deepEqual(s.publications[1].optionalDescriptions, [marker])
  s.close()
})

test("ordinary unsubscribe aborts old session and suppresses a late read while next scope loads", async () => {
  const f = fixture(), a = f.subscribe()
  await tick()
  const one = f.calls[0]
  a.close()
  const b = f.subscribe(scopeB)
  await tick()
  const two = f.calls[1]
  assert.deepEqual(f.events, [scopeA, scopeB])
  assert.equal(one.signal.aborted, true)
  assert.equal(one.reads[0].signal.aborted, true)
  assert.equal(one.cleanup, 1)
  one.reads[0].resolve(confirmed(8, hidden))
  two.reads[0].resolve(confirmed(0, shown, epochB))
  await tick()
  assert.deepEqual(a.publications, [])
  assert.deepEqual(b.publications.map(x => x?.personal?.rules), [shown])
  assert.strictEqual(b.publications[0].personal.bind, b.bind)
  assert.notStrictEqual(a.bind, b.bind)
  b.close()
})

test("repeated EOF before watch setup completes clears once and disposes resulting watch exactly once", async () => {
  const f = fixture({ holdWatch: true }), s = f.subscribe()
  await tick()
  const p = f.calls[0]
  p.observer.end(); p.observer.end()
  assert.deepEqual(s.publications, [null])
  assert.equal(p.signal.aborted, true)
  p.watchHandle.resolve()
  await tick()
  s.close(); s.close(); p.observer.end(); p.observer.hint({ version: 3 })
  await tick()
  assert.equal(p.cleanup, 1)
  assert.equal(p.reads.length, 0)
  assert.deepEqual(s.publications, [null])
})

test("discard a pending read across terminal EOF; terminal is not a receipt", async () => {
  const f = fixture(), s = f.subscribe()
  await tick()
  const p = f.calls[0]
  p.reads[0].resolve(confirmed(1, hidden))
  await tick()
  assert.equal(s.publications.length, 1)
  p.observer.hint({ version: 2 })
  await tick()
  assert.equal(p.reads.length, 2)
  p.observer.end(); p.observer.end()
  await tick()
  p.reads[1].resolve(confirmed(2, shown))
  await tick()
  s.close(); s.close()
  assert.equal(p.cleanup, 1)
  assert.deepEqual(s.publications.map(x => x?.personal?.rules ?? null), [hidden, null])
})

test("presentation exposes only the binding, confirmed rules and trusted markers, never a receipt", async () => {
  const f = fixture(), s = f.subscribe()
  await tick()
  const p = f.calls[0]
  p.observer.hint({ version: 400 })
  await tick()
  assert.deepEqual(s.publications, [])
  p.reads[0].resolve(confirmed(1, hidden))
  await tick()
  assert.deepEqual(s.publications[0], {
    personal: { bind: s.bind, admitted: true, rules: hidden },
    optionalDescriptions: [marker],
  })
  s.close()
})

test("one ordinary rejected read clears without retiring and recovers after a later hint", async () => {
  const f = fixture(), s = f.subscribe()
  await tick()
  const p = f.calls[0]
  p.reads[0].resolve(confirmed(1, hidden))
  await tick()
  p.observer.hint({ version: 2 })
  await tick()
  p.reads[1].reject(new Error("synthetic transport outage"))
  await tick()
  assert.deepEqual(s.publications[1], { personal: null, optionalDescriptions: [] })
  assert.equal(p.signal.aborted, false)
  assert.equal(p.cleanup, 0)
  p.observer.hint({ version: 3 })
  await tick()
  assert.equal(p.reads.length, 3)
  p.reads[2].resolve(confirmed(3, shown))
  await tick()
  assert.deepEqual(s.publications.map(x => x?.personal?.rules ?? null), [hidden, null, shown])
  s.close()
  assert.equal(p.cleanup, 1)
})

test("transport denial clears without guessing or calling any default provider", async () => {
  const opens = [], publications = [], authorityRevision = {}
  const source = createVerifiedPersonalPageReadSource({
    authorityRevision, open(scope) { opens.push(scope); return null },
  })
  assert.strictEqual(source.authorityRevision, authorityRevision)
  const close = source.subscribe(scopeA, {}, p => { publications.push(p) })
  await tick()
  close(); close()
  assert.deepEqual(opens, [scopeA])
  assert.deepEqual(publications, [null])
})
