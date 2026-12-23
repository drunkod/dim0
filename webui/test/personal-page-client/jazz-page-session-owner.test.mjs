import assert from "node:assert/strict"
import { test } from "node:test"

// Each case gets an isolated instance of the browser-local state machine.
const owner = label => import(`../../src/features/board/jazz/jazz-page-session-owner.ts?${label}`)

test("only the latest explicit ceremony can confirm a fresh Page revision", async () => {
  const page = await owner("newest")
  const original = page.readJazzPageSessionRevision()
  const first = page.beginJazzPageSessionChange()
  const latest = page.beginJazzPageSessionChange()
  page.confirmJazzPageSessionChange(first)
  page.abandonJazzPageSessionChange(first)
  assert.equal(page.readJazzPageSessionRevision(), null)

  page.confirmJazzPageSessionChange(latest)
  const verified = page.readJazzPageSessionRevision()
  assert.ok(verified)
  assert.notEqual(verified, original)
  page.confirmJazzPageSessionChange(latest)
  assert.equal(page.readJazzPageSessionRevision(), verified)
})

test("cancel settles the current ceremony and a late callback stays neutral", async () => {
  const page = await owner("cancel")
  const cancelled = page.beginJazzPageSessionChange()
  page.abandonJazzPageSessionChange(cancelled)
  page.confirmJazzPageSessionChange(cancelled)
  assert.equal(page.readJazzPageSessionRevision(), null)

  const next = page.beginJazzPageSessionChange()
  page.confirmJazzPageSessionChange(next)
  assert.ok(page.readJazzPageSessionRevision())
})

test("subscribers see synchronous suspension and stop after unsubscribe", async () => {
  const page = await owner("unsubscribe")
  const seen = []
  const stop = page.subscribeJazzPageSession(() => seen.push(page.readJazzPageSessionRevision()))
  const active = page.beginJazzPageSessionChange()
  assert.deepEqual(seen, [null])
  page.confirmJazzPageSessionChange(active)
  assert.deepEqual(seen, [null, page.readJazzPageSessionRevision()])
  stop()
  const next = page.beginJazzPageSessionChange()
  page.confirmJazzPageSessionChange(next)
  assert.equal(seen.length, 2)
})
