import test from "node:test"
import assert from "node:assert/strict"
import { setImmediate as flush } from "node:timers/promises"
import { createHarnessPersonalPageBootstrapTestSource } from "../../src/features/board/harness/canvas/personal-page-bootstrap-test-source.ts"
import { personalPageResource, visiblePersonalPageResource } from "../../src/features/board/community-page/jazz-personal-page-source.ts"

const accountId = "a0000000-0000-4000-8000-000000000001"
const boardId = "10000000-0000-4000-8000-000000000001"
const pageId = "20000000000040008000000000000001"
const lifetimeId = "40000000-0000-4000-8000-000000000001"
const membershipEpoch = "50000000-0000-4000-8000-000000000001"
const bootstrapPath = "/patchboard-private/api/personal-page/browser/bootstrap/v1"
const readPath = "/patchboard-private/api/personal-page/browser/v1"

function fixtureDocument(t) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, "document")
  const document = new EventTarget()
  document.visibilityState = "visible"
  Object.defineProperty(globalThis, "document", { value: document, configurable: true })
  t.after(() => prior
    ? Object.defineProperty(globalThis, "document", prior)
    : delete globalThis.document)
  return state => {
    document.visibilityState = state
    document.dispatchEvent(new Event("visibilitychange"))
  }
}

async function visibleCycle(t, resumeVersion, verify) {
  const changeVisibility = fixtureDocument(t)
  const activation = { generation: {}, boardId, expectedPageId: pageId }
  const tuple = { accountId, boardId, canonicalPageId: pageId, layerId: null, lifetimeId, membershipEpoch }
  const reads = []
  let bootstraps = 0
  const source = createHarnessPersonalPageBootstrapTestSource(true, {
    activation, getCurrentActivation: () => activation, subscribeActivation: () => () => {},
    readFreshIdentity: async () => ({ accountId }), rootId: null,
    request: async (target, { signal }) => {
      const path = new URL(target, "http://127.0.0.1:4173").pathname
      if (path === bootstrapPath) {
        ++bootstraps
        return Response.json(tuple)
      }
      assert.equal(path, readPath)
      const version = reads.length === 0 ? 9 : resumeVersion
      reads.push({ signal, version })
      return Response.json({ lifetimeId, membershipEpoch, version, rules: {
        hideOptionalDescription: version === 9, meetingPlace: "normal",
      } })
    },
  })
  assert.ok(source)
  const resource = visiblePersonalPageResource(
    personalPageResource(source, { accountId, boardId, rootId: null }, activation.generation),
  )
  const stop = resource.subscribe(() => {})
  try {
    await flush()
    assert.equal(resource.getSnapshot()?.personal?.rules.hideOptionalDescription, true)
    assert.equal(reads.length, 1)
    assert.equal(reads[0].signal.aborted, false)
    changeVisibility("hidden")
    assert.equal(reads[0].signal.aborted, true)
    assert.equal(resource.getSnapshot(), null)
    assert.equal(reads.length, 1)
    changeVisibility("visible")
    await flush()
    assert.equal(bootstraps, 2)
    assert.deepEqual(reads.map(read => read.version), [9, resumeVersion])
    assert.equal(reads[1].signal.aborted, false)
    assert.equal(source.authorityRevision, activation.generation)
    verify(resource.getSnapshot()?.personal?.rules)
  } finally { stop() }
  assert.equal(reads[1].signal.aborted, true)
}

test("same binding cannot paint an older version after Page hide and show", async t => {
  await visibleCycle(t, 8, rules =>
    assert.notEqual(rules?.hideOptionalDescription, false, "same-epoch v8 must not replace previously accepted v9"))
})

test("fresh higher version can paint after hide and show on that same binding", async t => {
  await visibleCycle(t, 10, rules => assert.equal(rules?.hideOptionalDescription, false))
})
