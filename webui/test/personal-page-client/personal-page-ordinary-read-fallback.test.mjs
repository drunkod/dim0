import test from "node:test"
import assert from "node:assert/strict"
import { setImmediate as flush } from "node:timers/promises"
import { personalPageResource } from "../../src/features/board/community-page/jazz-personal-page-source.ts"
import { createNativePersonalPageOwner } from "../../src/features/board/harness/canvas/personal-page-native-owner.ts"

test("ordinary Read outage hides only personal rules, recovers above its floor, and terminal absence stops polling", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const accountId = "22222222-2222-4222-8222-222222222222"
  const boardId = "11111111-1111-4111-8111-111111111111"
  const expectedPageId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  const lifetimeId = "44444444-4444-4444-8444-444444444444"
  const membershipEpoch = "33333333-3333-4333-8333-333333333333"
  const selection = { accountId, boardId, expectedPageId, rootId: null, sessionRevision: {} }
  let bootstraps = 0
  let errorBodies = 0
  const replies = [{ version: 9 }, { status: 503 }, { version: 8 }, { version: 10 }, { status: 404 }]
  const reads = []
  const source = createNativePersonalPageOwner({
    enabled: true,
    selection,
    readSelection: () => selection,
    subscribeSelection: () => () => {},
    readFreshIdentity: async () => ({ accountId }),
    async request(target, { signal }) {
      if (target.startsWith("/patchboard-private/api/personal-page/browser/bootstrap/v1?")) {
        bootstraps++
        return Response.json({ accountId, boardId, canonicalPageId: expectedPageId, layerId: null, lifetimeId, membershipEpoch })
      }
      assert.ok(target.startsWith("/patchboard-private/api/personal-page/browser/v1?"))
      const reply = replies[reads.length]
      reads.push(signal)
      if (!reply || reply.status) return {
        status: reply?.status ?? 404,
        json: async () => { errorBodies++; return {} },
      }
      return Response.json({ version: reply.version, lifetimeId, membershipEpoch,
        rules: { hideOptionalDescription: reply.version < 10, meetingPlace: "normal" } })
    },
  })
  assert.ok(source)
  const resource = personalPageResource(source, selection, source.authorityRevision)
  t.after(resource.subscribe(() => {}))
  const tick = async (ms = 2_000) => {
    t.mock.timers.tick(ms)
    await flush()
  }

  await flush()
  assert.equal(bootstraps, 1)
  assert.equal(reads.length, 1)
  assert.equal(resource.getSnapshot()?.personal?.rules.hideOptionalDescription, true)

  await tick()
  const transient = resource.getSnapshot()
  assert.ok(transient && typeof transient === "object", "ordinary failure is neutral, not terminal or a bootstrap notice")
  assert.equal(transient.personal, null)
  assert.equal(reads[1].aborted, false)

  await tick()
  assert.equal(resource.getSnapshot()?.personal, null, "lower v8 cannot replay previous rules or erase the floor")
  await tick()
  assert.equal(resource.getSnapshot()?.personal?.rules.hideOptionalDescription, false, "v10 restores current personal view")
  assert.equal(bootstraps, 1, "same lease uses existing poll, not fresh bootstrap")

  await tick()
  assert.equal(reads.length, 5)
  assert.equal(reads[4].aborted, true)
  assert.equal(resource.getSnapshot(), null)
  assert.equal(errorBodies, 0)
  await tick(8_000)
  assert.equal(reads.length, 5)
  assert.equal(bootstraps, 1)
})
