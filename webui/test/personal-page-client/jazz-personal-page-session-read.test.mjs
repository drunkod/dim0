import test from "node:test"
import assert from "node:assert/strict"
import { createPersonalPageSessionRead } from "../../src/features/board/community-page/jazz-personal-page-session-read.ts"

const PATH = "/patchboard-private/api/personal-page/browser/v1"
const ACCOUNT = "A0000000-0000-4000-8000-000000000001"
const OTHER_ACCOUNT = "b0000000-0000-4000-8000-000000000002"
const BOARD = "10000000-0000-4000-8000-000000000001"
const ROOT_PAGE = "20000000000040008000000000000001"
const CHILD_PAGE = "30000000-0000-4000-8000-000000000001"
const LAYER = "40000000000040008000000000000001"
const rootContext = () => ({
  binding: { accountId: ACCOUNT, boardId: BOARD, canonicalPageId: "canonical-1",
    lifetimeId: "lifetime-1", membershipEpoch: "epoch-1", authorityRevision: {} },
  locator: { pageId: ROOT_PAGE },
})
const initial = { membershipEpoch: "epoch-1", lifetimeId: "lifetime-1", version: 3,
  rules: { hideOptionalDescription: true, meetingPlace: "first" } }
const ok = value => new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } })
const signal = () => new AbortController().signal
function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

test("root sends only board and original Page with exact bound account header and ordinary first-party request options", async () => {
  const calls = []
  const context = rootContext()
  const read = createPersonalPageSessionRead({ context, getCurrentContext: () => context,
    request: async (...args) => { calls.push(args); return ok({ ...initial, optionalDescriptions: ["ignored"] }) } })
  const abort = signal()
  const result = await read(abort)
  assert.deepEqual(calls, [[PATH + `?board_id=${BOARD}&page_id=${ROOT_PAGE}`, {
    method: "GET", credentials: "same-origin", cache: "no-store",
    redirect: "error", headers: { accept: "application/json", "X-Expected-Account-Id": ACCOUNT }, signal: abort,
  }]])
  assert.deepEqual(result, { binding: context.binding, value: initial })
  assert.notEqual(result.binding, context.binding)
})

test("non-root sends the verified original Page locator and supplied layer", async () => {
  const context = rootContext()
  context.locator = { pageId: CHILD_PAGE, layerId: LAYER }
  let observed
  const read = createPersonalPageSessionRead({ context, getCurrentContext: () => context,
    request: async (path, init) => {
      observed = [path, new Headers(init.headers).get("X-Expected-Account-Id")]
      return ok(initial)
    } })
  assert.deepEqual((await read(signal())).value, initial)
  assert.deepEqual(observed, [PATH + `?board_id=${BOARD}&page_id=${CHILD_PAGE}&layer_id=${LAYER}`, ACCOUNT])
})

test("a missing or non-normal local fixture locator never dispatches", async () => {
  const valid = rootContext()
  for (const context of [
    { ...valid, binding: { ...valid.binding, boardId: "not-a-board-id" } },
    { ...valid, locator: { pageId: "not-an-original-id" } },
    { ...valid, locator: { pageId: ROOT_PAGE, layerId: "" } },
  ]) {
    const read = createPersonalPageSessionRead({ context, getCurrentContext: () => context, request: assert.fail })
    assert.equal(await read(signal()), null)
  }
})

test("an ordinary GET must match both bind IDs and carry typed bounded rules", async () => {
  const context = rootContext()
  let row
  const read = createPersonalPageSessionRead({ context, getCurrentContext: () => context,
    request: async () => ok(row) })
  for (const fields of [
    { membershipEpoch: "epoch-2" }, { lifetimeId: "lifetime-2" }, { version: 2_147_483_648 },
    { version: -1 }, { version: 1.5 }, { rules: { hideOptionalDescription: "yes", meetingPlace: "normal" } },
    { rules: { hideOptionalDescription: true, meetingPlace: "last" } },
  ]) {
    row = { ...initial, ...fields }
    assert.equal(await read(signal()), null)
  }
  row = { ...initial, version: 2_147_483_647 }
  assert.equal((await read(signal())).value.version, 2_147_483_647)
})

test("ordinary context switches stop dispatch before GET even when root-like IDs match", async () => {
  const context = rootContext()
  let current = context
  let calls = 0
  const read = createPersonalPageSessionRead({ context, getCurrentContext: () => current,
    request: async () => { calls++; return ok(initial) } })
  for (const field of ["accountId", "boardId", "canonicalPageId", "lifetimeId", "membershipEpoch", "authorityRevision"]) {
    current = { ...context, binding: { ...context.binding, [field]: "authority or context changed" } }
    assert.equal(await read(signal()), null)
  }
  current = { ...context, locator: { ...context.locator, layerId: LAYER } }
  assert.equal(await read(signal()), null)
  assert.equal(calls, 0)
})

test("late JSON from an otherwise identical reacquired context cannot relabel a response", async () => {
  const context = rootContext(), parse = deferred(), parsing = deferred()
  let current = context
  const read = createPersonalPageSessionRead({ context, getCurrentContext: () => current,
    request: async () => ({ status: 200, json: () => { parsing.resolve(); return parse.promise } }) })
  const old = read(signal())
  await parsing.promise
  current = { ...context, binding: { ...context.binding, authorityRevision: {} } }
  parse.resolve(initial)
  assert.equal(await old, null)
})

test("cancellation during normal pending GET returns neutral and never touches JSON", async () => {
  const context = rootContext(), reply = deferred(), controller = new AbortController()
  let receivedSignal, parsed = false
  const read = createPersonalPageSessionRead({ context, getCurrentContext: () => context,
    request: async (_path, init) => { receivedSignal = init.signal; return reply.promise } })
  const pending = read(controller.signal)
  controller.abort()
  reply.resolve({ status: 200, json: () => { parsed = true; return initial } })
  assert.equal(await pending, null)
  assert.equal(receivedSignal, controller.signal)
  assert.equal(parsed, false)
})

test("transient unavailability stays neutral and the next ordinary call can recover", async () => {
  const context = rootContext()
  let calls = 0, losses = 0
  const read = createPersonalPageSessionRead({ context, getCurrentContext: () => context, onAccessLost: () => losses++,
    request: async () => {
      if (++calls === 1) throw Error("offline")
      if (calls === 2) return new Response(null, { status: 503 })
      if (calls === 3) return new Response("not JSON")
      return ok(initial)
    } })
  for (let n = 0; n < 3; n++) assert.equal(await read(signal()), null)
  assert.deepEqual((await read(signal())).value, initial)
  assert.equal(calls, 4)
  assert.equal(losses, 0)
})

test("declared empty session-read 404 retires local reader once without further network calls", async () => {
  const context = rootContext()
  let calls = 0, losses = 0, parsed = false
  const read = createPersonalPageSessionRead({ context, getCurrentContext: () => context, onAccessLost: () => losses++,
    request: async () => { calls++; return { status: 404, json: () => { parsed = true; return null } } } })
  assert.equal(await read(signal()), null)
  assert.equal(await read(signal()), null)
  assert.equal(calls, 1)
  assert.equal(losses, 1)
  assert.equal(parsed, false)
})

test("a stale terminal response never retires or notifies the new ordinary session", async () => {
  const context = rootContext(), reply = deferred()
  let current = context, losses = 0
  const read = createPersonalPageSessionRead({ context, getCurrentContext: () => current,
    request: async () => reply.promise, onAccessLost: () => losses++ })
  const pending = read(signal())
  current = { ...context, binding: { ...context.binding, accountId: OTHER_ACCOUNT, authorityRevision: {} } }
  reply.resolve(new Response(null, { status: 404 }))
  assert.equal(await pending, null)
  assert.equal(losses, 0)
})

test("absent or malformed verified account stays neutral without invoking the transport", async () => {
  const valid = rootContext()
  let calls = 0
  const request = async () => { calls++; return ok(initial) }
  for (const accountId of [undefined, "", "local-viewer", " " + ACCOUNT, ACCOUNT + "\n"]) {
    const context = { ...valid, binding: { ...valid.binding, accountId } }
    const read = createPersonalPageSessionRead({ context, getCurrentContext: () => context, request })
    assert.equal(await read(signal()), null)
  }
  for (const current of [null, { ...valid, binding: { ...valid.binding, accountId: OTHER_ACCOUNT } }]) {
    const read = createPersonalPageSessionRead({ context: valid, getCurrentContext: () => current, request })
    assert.equal(await read(signal()), null)
  }
  assert.equal(calls, 0)
})

test("ordinary late reply stays neutral after the current verified account changes", async () => {
  const context = rootContext(), reply = deferred()
  let current = context, sentAccount
  const read = createPersonalPageSessionRead({ context, getCurrentContext: () => current,
    request: async (_path, init) => {
      sentAccount = new Headers(init.headers).get("X-Expected-Account-Id")
      return reply.promise
    } })
  const pending = read(signal())
  current = { ...context, binding: { ...context.binding, accountId: OTHER_ACCOUNT, authorityRevision: {} } }
  reply.resolve(ok(initial))
  assert.equal(await pending, null)
  assert.equal(sentAccount, ACCOUNT)
})
