import test from "node:test"
import assert from "node:assert/strict"
import { createPersonalPageSessionBootstrap } from "../../src/features/board/community-page/jazz-personal-page-session-bootstrap.ts"

const accountId = "abcdef00-0000-4000-8000-000000000001"
const otherAccountId = "abcdef00-0000-4000-8000-000000000002"
const boardId = "12345678-0000-4000-8000-000000000001"
const otherBoardId = "12345678-0000-4000-8000-000000000004"
const canonicalPageId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const layerId = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
const lifetimeId = "12345678-0000-4000-8000-000000000002"
const membershipEpoch = "12345678-0000-4000-8000-000000000003"
const path = "/patchboard-private/api/personal-page/browser/bootstrap/v1"

function dto(layer = null) {
  return { accountId, boardId, canonicalPageId, layerId: layer, lifetimeId, membershipEpoch }
}

const ok = value => ({ status: 200, json: async () => value })

for (const layer of [undefined, layerId]) {
  test(layer === undefined ? "root requests only Board and receives canonical Page locator"
    : "folder requests its original layer and returns an exact subsequent Read locator", async () => {
    const activation = { generation: {}, boardId, layerId: layer, expectedPageId: canonicalPageId }
    const controller = new AbortController()
    let requests = 0
    const read = createPersonalPageSessionBootstrap({
      getCurrentActivation: () => activation,
      readFreshIdentity: async signal => {
        assert.equal(signal, controller.signal)
        return { id: otherAccountId, accountId }
      },
      request: async (target, init) => {
        requests++
        const suffix = layer === undefined ? "" : `&layer_id=${layer}`
        assert.equal(target, `${path}?board_id=${boardId}${suffix}`)
        assert.deepEqual(init, {
          method: "GET", credentials: "same-origin", cache: "no-store", redirect: "error",
          signal: controller.signal, headers: { accept: "application/json", "X-Expected-Account-Id": accountId },
        })
        return ok({ ...dto(layer ?? null), generation: { ignored: true } })
      },
    })
    assert.equal(requests, 0)
    const result = await read(controller.signal)
    assert.equal(requests, 1)
    assert.deepEqual(result, {
      locator: layer === undefined ? { pageId: canonicalPageId } : { pageId: canonicalPageId, layerId: layer },
      binding: { accountId, boardId, canonicalPageId, lifetimeId, membershipEpoch,
        authorityRevision: activation.generation },
    })
    assert.equal(result.binding.authorityRevision, activation.generation)
    assert.ok(Object.isFrozen(result.locator))
  })
}

test("unavailable /me, Better Auth ID only, and malformed Jazz account never dispatch", async () => {
  for (const identity of [null, { id: accountId }, { accountId: `${accountId} ` }]) {
    const activation = { generation: {}, boardId }
    const read = createPersonalPageSessionBootstrap({
      getCurrentActivation: () => activation,
      readFreshIdentity: async () => identity,
      request: async () => assert.fail("not eligible"),
    })
    assert.equal(await read(new AbortController().signal), null)
  }
})

test("uppercase Jazz UUID is rejected before bootstrap without normalization", async () => {
  const activation = { generation: {}, boardId }
  let requests = 0
  const read = createPersonalPageSessionBootstrap({
    getCurrentActivation: () => activation,
    readFreshIdentity: async () => ({ accountId: accountId.toUpperCase() }),
    request: async () => { requests++; throw new Error("unexpected request") },
  })
  assert.equal(await read(new AbortController().signal), null)
  assert.equal(requests, 0)
})

test("returned DTO must match captured account, Board, layer, and independently issued original Page", async () => {
  const activation = { generation: {}, boardId, layerId, expectedPageId: canonicalPageId }
  for (const update of [
    { accountId: otherAccountId }, { boardId: otherBoardId }, { layerId: null },
    { canonicalPageId: layerId }, { lifetimeId: "" }, { membershipEpoch: "" },
  ]) {
    const read = createPersonalPageSessionBootstrap({
      getCurrentActivation: () => activation,
      readFreshIdentity: async () => ({ accountId }),
      request: async () => ok({ ...dto(layerId), ...update }),
    })
    assert.equal(await read(new AbortController().signal), null)
  }
})

test("reopening the same Board/layer discards late /me before bootstrap dispatch", async () => {
  let activation = { generation: {}, boardId, layerId }
  let finish
  const read = createPersonalPageSessionBootstrap({
    getCurrentActivation: () => activation,
    readFreshIdentity: () => new Promise(resolve => { finish = resolve }),
    request: async () => assert.fail("old activation should not dispatch"),
  })
  const pending = read(new AbortController().signal)
  activation = { ...activation, generation: {} }
  finish({ accountId })
  assert.equal(await pending, null)
})

test("reopening or aborting while DTO parsing is pending cannot publish the old binding", async () => {
  for (const abort of [true, false]) {
    let activation = { generation: {}, boardId }
    let started
    let finish
    const parsing = new Promise(resolve => { started = resolve })
    const controller = new AbortController()
    const read = createPersonalPageSessionBootstrap({
      getCurrentActivation: () => activation,
      readFreshIdentity: async () => ({ accountId }),
      request: async () => ({
        status: 200,
        json: () => new Promise(resolve => { finish = resolve; started() }),
      }),
    })
    const pending = read(controller.signal)
    await parsing
    if (abort) controller.abort()
    else activation = { ...activation, generation: {} }
    finish(dto())
    assert.equal(await pending, null)
  }
})

test("locally supplied scope must still match even when a generation has not rotated", async () => {
  let activation = { generation: {}, boardId, expectedPageId: canonicalPageId }
  let started
  let finish
  const startedGet = new Promise(resolve => { started = resolve })
  const read = createPersonalPageSessionBootstrap({
    getCurrentActivation: () => activation,
    readFreshIdentity: async () => ({ accountId }),
    request: () => new Promise(resolve => { finish = resolve; started() }),
  })
  const pending = read(new AbortController().signal)
  await startedGet
  activation = { ...activation, expectedPageId: layerId }
  finish(ok(dto()))
  assert.equal(await pending, null)
})
