import assert from "node:assert/strict"
import { test } from "node:test"
import { setImmediate as settle } from "node:timers/promises"
import { createHarnessPersonalPageTestSource } from "../../src/features/board/harness/canvas/personal-page-test-source.ts"

const binding = { accountId: "a0000000-0000-4000-8000-000000000001", boardId: "11111111-1111-4111-8111-111111111111", canonicalPageId: "canonical",
  lifetimeId: "lifetime", membershipEpoch: "epoch", authorityRevision: {} }
const context = { binding, locator: { pageId: "22222222-2222-4222-8222-222222222222" } }
const scope = { accountId: binding.accountId, boardId: binding.boardId, rootId: null }

test("dormant without flag or an explicit complete first-party payload", () => {
  let reads = 0
  const request = async () => { reads++; return { status: 200, json: async () => ({}) } }
  const input = { context, getCurrentContext: () => context, rootId: null, request, onAccessLost: assert.fail }
  assert.equal(createHarnessPersonalPageTestSource(false, input), undefined)
  assert.equal(createHarnessPersonalPageTestSource(true), undefined)
  assert.equal(createHarnessPersonalPageTestSource(true, {
    ...input, context: { ...context, binding: { ...binding, canonicalPageId: "" } },
  }), undefined)
  assert.equal(reads, 0)
})

test("explicit activation uses the ordinary same-origin read only for the matching UI scope", async () => {
  let reads = 0
  const input = {
    context, getCurrentContext: () => context, rootId: null, onAccessLost: assert.fail,
    request: async (path, init) => {
      reads++
      const url = new URL(path, "https://dim0.test.invalid")
      assert.equal(url.origin, "https://dim0.test.invalid")
      assert.equal(url.searchParams.get("page_id"), context.locator.pageId)
      assert.equal(init.method, "GET")
      assert.equal(init.credentials, "same-origin")
      assert.equal(new Headers(init.headers).has("authorization"), false)
      return { status: 200, json: async () => ({ membershipEpoch: "epoch", lifetimeId: "lifetime",
        version: 1, rules: { hideOptionalDescription: true, meetingPlace: "normal" } }) }
    },
  }
  const source = createHarnessPersonalPageTestSource(true, input)
  assert.ok(source)
  assert.equal(reads, 0)
  assert.equal(source.authorityRevision, binding.authorityRevision)
  for (const other of [{ ...scope, accountId: "b0000000-0000-4000-8000-000000000002" }, { ...scope, boardId: "other" },
    { ...scope, rootId: "other-layer" }]) {
    const stop = source.subscribe(other, {}, update => { assert.equal(update, null) })
    stop()
  }
  assert.equal(reads, 0)
  const bind = {}
  let stop = () => {}
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("confirmed synthetic read timed out")), 250)
      stop = source.subscribe(scope, bind, update => {
        clearTimeout(timeout)
        try {
          assert.equal(update?.personal?.bind, bind)
          assert.equal(update?.personal?.rules.hideOptionalDescription, true)
          resolve()
        } catch (error) { reject(error) }
      })
    })
    assert.equal(reads, 1)
  } finally { stop() }
})

test("disappearing current fixture route retires the source and synchronously aborts its poll", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const updates = []
  const signals = []
  let losses = 0
  let lossState
  const source = createHarnessPersonalPageTestSource(true, {
    context, getCurrentContext: () => context, rootId: null,
    onAccessLost: () => {
      losses++
      lossState = { aborted: signals.at(-1)?.aborted, neutral: updates.at(-1) === null }
    },
    request: async (_path, init) => {
      signals.push(init.signal)
      return signals.length === 1
        ? { status: 200, json: async () => ({ membershipEpoch: "epoch", lifetimeId: "lifetime", version: 1,
          rules: { hideOptionalDescription: true, meetingPlace: "normal" } }) }
        : { status: 404, json: async () => assert.fail("ordinary empty absence is not parsed") }
    },
  })
  assert.ok(source)
  const stop = source.subscribe(scope, {}, update => updates.push(update))
  try {
    await settle()
    assert.equal(updates.at(-1)?.personal?.rules.hideOptionalDescription, true)
    assert.equal(signals.length, 1)
    t.mock.timers.tick(2000)
    await settle()
    assert.equal(signals.length, 2)
    assert.equal(signals.at(-1)?.aborted, true)
    assert.equal(updates.at(-1), null)
    assert.equal(losses, 1)
    assert.deepEqual(lossState, { aborted: true, neutral: true })
    const attempted = source.subscribe(scope, {}, update => assert.equal(update, null))
    attempted()
    t.mock.timers.tick(10_000)
    await settle()
    assert.equal(signals.length, 2)
    assert.equal(updates.length, 2)
  } finally { stop() }
})
