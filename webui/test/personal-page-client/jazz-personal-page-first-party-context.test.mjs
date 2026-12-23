import test from "node:test"
import assert from "node:assert/strict"
import { createFirstPartyPersonalPageContext } from "../../src/features/board/community-page/jazz-personal-page-first-party-context.ts"

const accountId = "ABCDEF00-0000-4000-8000-000000000001"
const otherAccountId = "abcdef00-0000-4000-8000-000000000002"
const boardId = "12345678-0000-4000-8000-000000000001"
const pageId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const canonicalPageId = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
const lifetimeId = "12345678-0000-4000-8000-000000000002"
const membershipEpoch = "12345678-0000-4000-8000-000000000003"

const setup = () => {
  let activation = { generation: {}, boardId, locator: { pageId } }
  return {
    active: () => activation,
    change: next => { activation = next },
  }
}

function issued(activation, account = accountId) {
  return { ...activation, accountId: account, canonicalPageId, lifetimeId, membershipEpoch }
}

test("matches the two owners, preserving the fresh Jazz ID and original locator", async () => {
  const state = setup()
  const controller = new AbortController()
  let issuedCalls = 0
  const getContext = createFirstPartyPersonalPageContext({
    getCurrentActivation: state.active,
    readFreshIdentity: async signal => {
      assert.equal(signal, controller.signal)
      return { id: otherAccountId, accountId }
    },
    readIssuedPageBinding: async (activation, account, signal) => {
      assert.equal(signal, controller.signal)
      assert.equal(account, accountId)
      assert.deepEqual(activation.locator, { pageId })
      assert.ok(Object.isFrozen(activation.locator))
      issuedCalls++
      return issued(activation)
    },
  })

  const context = await getContext(controller.signal)
  assert.equal(issuedCalls, 1)
  assert.deepEqual(context, {
    binding: { accountId, boardId, canonicalPageId, lifetimeId, membershipEpoch,
      authorityRevision: state.active().generation },
    locator: { pageId },
  })
  assert.ok(Object.isFrozen(context.binding))
})

test("empty or incomplete live identity never invokes the Page owner", async () => {
  for (const identity of [null, {}, { id: accountId }, { accountId: `${accountId} ` }]) {
    const state = setup()
    let issuedCalls = 0
    const getContext = createFirstPartyPersonalPageContext({
      getCurrentActivation: state.active,
      readFreshIdentity: async () => identity,
      readIssuedPageBinding: async activation => { issuedCalls++; return issued(activation) },
    })
    assert.equal(await getContext(new AbortController().signal), null)
    assert.equal(issuedCalls, 0)
  }
})

test("no active user-facing Page does not start either input read", async () => {
  let reads = 0
  const getContext = createFirstPartyPersonalPageContext({
    getCurrentActivation: () => null,
    readFreshIdentity: async () => { reads++; return { accountId } },
    readIssuedPageBinding: async activation => { reads++; return issued(activation) },
  })
  assert.equal(await getContext(new AbortController().signal), null)
  assert.equal(reads, 0)
})

test("an incomplete or out-of-date issued context is not displayed", async () => {
  const state = setup()
  for (const update of [
    { accountId: otherAccountId },
    { generation: {} },
    { locator: { pageId: canonicalPageId } },
    { membershipEpoch: "" },
    { lifetimeId: "" },
    { canonicalPageId: "" },
  ]) {
    const getContext = createFirstPartyPersonalPageContext({
      getCurrentActivation: state.active,
      readFreshIdentity: async () => ({ accountId }),
      readIssuedPageBinding: async activation => ({ ...issued(activation), ...update }),
    })
    assert.equal(await getContext(new AbortController().signal), null)
  }
})

test("late identity after reopening the same Page cannot start old binding", async () => {
  const state = setup()
  let completeIdentity
  let issuedCalls = 0
  const getContext = createFirstPartyPersonalPageContext({
    getCurrentActivation: state.active,
    readFreshIdentity: () => new Promise(resolve => { completeIdentity = resolve }),
    readIssuedPageBinding: async activation => { issuedCalls++; return issued(activation) },
  })

  const old = getContext(new AbortController().signal)
  state.change({ ...state.active(), generation: {} })
  completeIdentity({ accountId })
  assert.equal(await old, null)
  assert.equal(issuedCalls, 0)
})

test("a late issued binding is ignored after leaving the Page or aborting", async () => {
  for (const abort of [true, false]) {
    const state = setup()
    const controller = new AbortController()
    let completeIssued
    let began
    const started = new Promise(resolve => { began = resolve })
    const getContext = createFirstPartyPersonalPageContext({
      getCurrentActivation: state.active,
      readFreshIdentity: async () => ({ accountId }),
      readIssuedPageBinding: activation => new Promise(resolve => {
        completeIssued = () => resolve(issued(activation))
        began()
      }),
    })

    const old = getContext(controller.signal)
    await started
    if (abort) controller.abort()
    else state.change(null)
    completeIssued()
    assert.equal(await old, null)
  }
})
