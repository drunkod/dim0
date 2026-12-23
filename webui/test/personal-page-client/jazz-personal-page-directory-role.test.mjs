import assert from "node:assert/strict"
import { test } from "node:test"
import { readJazzPersonalPageDirectoryRole } from "../../src/features/board/jazz/jazz-board-directory.ts"
import { temporaryPersonalPageBootstrap } from "../../src/features/board/community-page/jazz-personal-page-session-bootstrap.ts"

const boardId = "11111111-1111-4111-8111-111111111111"
const accountId = "22222222-2222-4222-8222-222222222222"
const row = role => ({ board_id: boardId, title: "synthetic", role })
const response = boards => ({ ok: true, status: 200, json: async () => ({ boards }) })

test("private Page directory returns only the exact Viewer's or Editor's role", async t => {
  const { signal } = new AbortController()
  for (const role of ["viewer", "editor"]) {
    const fetch = t.mock.method(globalThis, "fetch", async () => response([row(role)]))
    assert.equal(await readJazzPersonalPageDirectoryRole(boardId, accountId, signal), role)
    assert.equal(fetch.mock.callCount(), 1)
    assert.deepEqual(fetch.mock.calls[0].arguments, ["/patchboard-private/api/boards", {
      credentials: "same-origin", redirect: "error", cache: "no-store",
      headers: { "X-Expected-Account-Id": accountId }, signal,
    }])
    fetch.mock.restore()
  }
})

test("private Page directory requires one matching participant row and ignores other roles", async t => {
  const { signal } = new AbortController()
  for (const boards of [
    [], [row("owner")], [row("admin")], [row("member")],
    [{ ...row("viewer"), board_id: "another-board" }],
    [row("viewer"), row("editor")], null,
  ]) {
    const fetch = t.mock.method(globalThis, "fetch", async () => response(boards))
    assert.equal(await readJazzPersonalPageDirectoryRole(boardId, accountId, signal), null)
    assert.equal(fetch.mock.callCount(), 1)
    fetch.mock.restore()
  }
})

test("invalid identity and cancellation cannot produce a private Page directory role", async t => {
  const ctrl = new AbortController()
  const stopped = new AbortController()
  stopped.abort()
  const fetch = t.mock.method(globalThis, "fetch", async () => ({
    ok: true, status: 200,
    json: async () => { ctrl.abort(); return { boards: [row("viewer")] } },
  }))
  assert.equal(await readJazzPersonalPageDirectoryRole(boardId, "not-an-account", ctrl.signal), null)
  assert.equal(await readJazzPersonalPageDirectoryRole(boardId, accountId, stopped.signal), null)
  assert.equal(fetch.mock.callCount(), 0)
  assert.equal(await readJazzPersonalPageDirectoryRole(boardId, accountId, ctrl.signal), null)
  assert.equal(fetch.mock.callCount(), 1)
})

test("temporary directory status is distinguished from definitive denial without reading bodies", async t => {
  const { signal } = new AbortController()
  for (const status of [502, 503, 504, 403, 429]) {
    const json = t.mock.fn(async () => ({ boards: [row("viewer")] }))
    const fetch = t.mock.method(globalThis, "fetch", async () => ({ ok: false, status, json }))
    const expected = status >= 502 ? temporaryPersonalPageBootstrap : null
    assert.equal(await readJazzPersonalPageDirectoryRole(boardId, accountId, signal), expected)
    assert.equal(json.mock.callCount(), 0)
    fetch.mock.restore()
  }
})
