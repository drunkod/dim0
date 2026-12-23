import assert from "node:assert/strict"
import test from "node:test"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"

const path = process.env.PRIVATE_PAGE_SOURCE
if (!path) throw new Error("Set PRIVATE_PAGE_SOURCE to jazz-personal-page-source.ts")
const { personalPageResource } = await import(pathToFileURL(resolve(path)))
const scope = Object.freeze({ accountId: "A", boardId: "board", rootId: null })
const personal = bind => ({
  personal: { bind, admitted: true, rules: { hideOptionalDescription: true, meetingPlace: "normal" } },
  optionalDescriptions: [{ blockId: "ride", entityId: "ride", version: 1 }],
})

function setup(syncEnd = false) {
  const calls = []
  const source = {
    authorityRevision: {},
    subscribe(uiScope, bind, publish) {
      const session = { uiScope, bind, publish, closed: 0 }
      calls.push(session)
      if (syncEnd) publish(null)
      return () => { session.closed++ }
    },
  }
  const resource = () => personalPageResource(source, scope, source.authorityRevision)
  return { calls, source, resource, read: resource() }
}

test("no subscription until observed; reject wrong bind", () => {
  const { calls, read } = setup()
  assert.equal(calls.length, 0)
  assert.equal(read.getSnapshot(), null)
  const close = read.subscribe(() => {})
  const session = calls[0]
  assert.deepEqual(session.uiScope, scope)
  session.publish(personal({}))
  assert.equal(read.getSnapshot(), null)
  session.publish(personal(session.bind))
  assert.equal(read.getSnapshot().activeBind, session.bind)
  close()
  assert.equal(session.closed, 1)
})

test("terminal clearing closes once and cannot reopen the same authority", () => {
  const { calls, read } = setup()
  const close = read.subscribe(() => {})
  const old = calls[0]
  old.publish(personal(old.bind))
  old.publish(null)
  assert.equal(old.closed, 1)
  old.publish(personal(old.bind))
  assert.equal(read.getSnapshot(), null)
  close()
  const noop = read.subscribe(() => {})
  noop()
  assert.equal(old.closed, 1)
  assert.equal(calls.length, 1)
})

test("synchronous terminal notification still disposes returned subscription", () => {
  const { calls, read } = setup(true)
  const cleanup = read.subscribe(() => {})
  assert.equal(calls[0].closed, 1)
  assert.equal(read.getSnapshot(), null)
  cleanup()
  read.subscribe(() => {})()
  assert.equal(calls[0].closed, 1)
  assert.equal(calls.length, 1)
})

test("ordinary unsubscribe can remount with new bind, not stale callbacks", () => {
  const { calls, read } = setup()
  const cleanup = read.subscribe(() => {})
  const first = calls[0]
  first.publish(personal(first.bind))
  cleanup()
  read.subscribe(() => {})
  const next = calls[1]
  assert.notStrictEqual(first.bind, next.bind)
  first.publish(personal(first.bind))
  next.publish(personal(first.bind))
  assert.equal(read.getSnapshot(), null)
  next.publish(personal(next.bind))
  assert.equal(read.getSnapshot().activeBind, next.bind)
})

test("rotation removes older data before cleanup; ignores stale same-scope callbacks", () => {
  const { calls, source, read, resource } = setup()
  const cleanup = read.subscribe(() => {})
  const first = calls[0]
  first.publish(personal(first.bind))
  source.authorityRevision = {}
  assert.equal(read.getSnapshot(), null)
  first.publish(personal(first.bind))
  assert.equal(first.closed, 1)
  const next = resource()
  next.subscribe(() => {})
  const second = calls[1]
  first.publish(personal(first.bind))
  assert.equal(next.getSnapshot(), null)
  second.publish(personal(second.bind))
  assert.equal(next.getSnapshot().activeBind, second.bind)
  cleanup()
  assert.equal(first.closed, 1)
})
