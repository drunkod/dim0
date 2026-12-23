import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import { personalPageResource, visiblePersonalPageResource } from "../../src/features/board/community-page/jazz-personal-page-source.ts"
import { temporaryPersonalPageBootstrap } from "../../src/features/board/community-page/jazz-personal-page-session-bootstrap.ts"
import { readJazzPersonalPageDirectoryRole } from "../../src/features/board/jazz/jazz-board-directory.ts"
import { createNativePersonalPageOwner, sameNativePersonalPageSelection } from "../../src/features/board/harness/canvas/personal-page-native-owner.ts"
import { createNativePersonalPageVersionWatermark } from "../../src/features/board/harness/canvas/personal-page-route-watermark.ts"
import { legacyPlainNumericLayerId } from "../../src/features/board/utils/legacy-plain-layer-id.ts"

const read = relative => readFileSync(new URL("../../src/features/board/" + relative, import.meta.url), "utf8")
const hook = stripTypeScriptTypes(read("harness/canvas/use-native-personal-page-source.ts")
  .replace(/^import [\s\S]*? from "[^"]+"\n/gm, "").replace(/^export /gm, ""))
const toolbar = read("harness/chrome/toolbar.tsx")
const stockSelect = toolbar.match(/onSelect=\{\(\) => \{\s*(transition\?\.selectView\(option\.id\)\s+setViewMode\(option\.id\))/)?.[1]
assert.ok(stockSelect, "exercise the stock toolbar's Page/Board handler")
const selectStock = new Function("transition", "setViewMode", "option", stockSelect)
const routeMatcher = stripTypeScriptTypes(read("harness/store/board-app-store.ts")
  .match(/^export function isBoardCanvasPath[^]*?^\}/m)[0].replace(/^export /, ""))
const flush = () => new Promise(resolve => setImmediate(resolve))
const boardId = "11111111-1111-4111-8111-111111111111"
const accountId = "22222222-2222-4222-8222-222222222222"
const membershipEpoch = "33333333-3333-4333-8333-333333333333"
const lifetimeId = "44444444-4444-4444-8444-444444444444"
const rootNote = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const folder = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
const folderNote = "cccccccccccccccccccccccccccccccc"

function fixture(t, withStockHistory = false) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, "document")
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible" })
  Object.defineProperty(globalThis, "document", { configurable: true, value: doc })
  t.after(() => prior ? Object.defineProperty(globalThis, "document", prior) : Reflect.deleteProperty(globalThis, "document"))
  const win = Object.assign(new EventTarget(), { location: { pathname: "/boards/" + boardId, search: "" } })
  const stockListeners = new Set()
  const stockHistory = {
    location: { ...win.location },
    subscribe(listener) { stockListeners.add(listener); return () => stockListeners.delete(listener) },
  }
  let state = { boardId, rootId: null, boardRole: "viewer", boardVisibility: "private", viewMode: "board" }
  let confirmed = { boardId, rootId: null, accountId, publicRead: false, nativeRole: "viewer", note: rootNote }
  const sessionRevision = {}
  const listeners = new Set()
  const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener) }
  const setState = partial => { state = { ...state, ...partial }; for (const listener of [...listeners]) listener() }
  let observeExternal
  const reads = []
  const calls = []
  const closes = []
  const json = value => ({ status: 200, json: async () => value })

  t.mock.method(globalThis, "fetch", async (path, init) => {
    const url = new URL(path, "http://127.0.0.1:10101")
    calls.push(url.pathname)
    if (url.pathname.endsWith("/boards")) return json({ boards: [{ board_id: boardId, role: "viewer" }] })
    if (url.pathname.endsWith("/bootstrap/v1")) return json({
      accountId, boardId, membershipEpoch, lifetimeId,
      canonicalPageId: confirmed.note, layerId: confirmed.rootId,
    })
    assert.match(url.pathname, /\/personal-page\/browser\/v1$/)
    return new Promise(resolve => reads.push({
      signal: init.signal, layer: url.searchParams.get("layer_id"),
      finish: () => resolve(json({ membershipEpoch, lifetimeId, version: 1,
        rules: { hideOptionalDescription: true, meetingPlace: "normal" } })),
    }))
  })

  const deps = {
    useMemo: fn => fn(), useSyncExternalStore: (subscribe, current) => {
      observeExternal?.(subscribe, current)
      return current()
    },
    readAuthoring: snapshot => ({ current: { id: snapshot.note } }), projectCommunityPage: () => ({ template: "schedule" }),
    temporaryPersonalPageBootstrap,
    readPersonalPageJazzAccount: async () => { calls.push("identity"); return { accountId } },
    readJazzPersonalPageDirectoryRole, readJazzPageSessionRevision: () => sessionRevision,
    subscribeJazzPageSession: () => () => {}, readConfirmedBoardProjection: () => confirmed,
    subscribeConfirmedBoardProjection: () => () => {}, useBoardAppStore: { getState: () => state, subscribe },
    createNativePersonalPageOwner, sameNativePersonalPageSelection, createNativePersonalPageVersionWatermark,
    legacyPlainNumericLayerId, document: doc, window: win,
  }
  const useRealHook = new Function(...Object.keys(deps), routeMatcher + "\n" + hook + "\nreturn useNativePersonalPageSource")(...Object.values(deps))
  t.after(() => closes.forEach(close => close()))
  return {
    reads, calls,
    select(viewMode) { selectStock(undefined, selected => setState({ viewMode: selected }), { id: viewMode }) },
    history(search) { win.location.search = search; win.dispatchEvent(new Event("popstate")) },
    stockHistory(action, search, flushQueued = false) {
      // TanStack queues the physical flush before notifying logical listeners.
      stockHistory.location = { ...stockHistory.location, search }
      if (flushQueued) queueMicrotask(() => { win.location.search = stockHistory.location.search })
      for (const listener of [...stockListeners]) listener({ location: stockHistory.location, action: { type: action } })
    },
    watchSelection() {
      const observed = []
      observeExternal = (subscribe, current) => {
        observed.push(current())
        closes.push(subscribe(() => {
          const next = current()
          if (next !== observed.at(-1)) observed.push(next)
        }))
      }
      try { useRealHook(true, {}, true, withStockHistory ? stockHistory : undefined) }
      finally { observeExternal = undefined }
      return observed
    },
    flushAddressBar() { win.location.search = stockHistory.location.search },
    applyFolder() {
      confirmed = { ...confirmed, rootId: folder, note: folderNote }
      setState({ rootId: folder, viewMode: "board" })
    },
    mount() {
      const source = useRealHook(true, {}, true, withStockHistory ? stockHistory : undefined)
      if (!source) return null
      const scope = { accountId, boardId, rootId: state.rootId }
      const resource = visiblePersonalPageResource(personalPageResource(source, scope, source.authorityRevision))
      closes.push(resource.subscribe(() => {}))
      return resource
    },
  }
}

test("stock view menu opens Page without history and Board choice aborts its held Read", async t => {
  const f = fixture(t)
  assert.equal(f.mount(), null)
  assert.deepEqual(f.calls, [])
  f.select("page")
  const page = f.mount()
  await flush()
  assert.equal(f.reads.length, 1)
  assert.equal(f.reads[0].layer, null)
  f.select("board")
  assert.equal(f.reads[0].signal.aborted, true)
  f.reads[0].finish()
  await flush()
  assert.equal(page.getSnapshot(), null)
})

test("same-Board history changes layer before BoardScreen store sync; only confirmed target may reopen", async t => {
  const f = fixture(t)
  f.select("page")
  const root = f.mount()
  await flush()
  assert.equal(f.reads.length, 1)
  f.history("?root_id=" + encodeURIComponent(JSON.stringify(folder)))
  assert.equal(f.reads[0].signal.aborted, true, "popstate must fence the old root synchronously")
  f.reads[0].finish()
  await flush()
  assert.equal(root.getSnapshot(), null)
  assert.equal(f.mount(), null, "URL moved but store still holds the previous root")
  f.applyFolder()
  assert.equal(f.mount(), null, "ordinary folder navigation restores Board, not private Page")
  f.select("page")
  const current = f.mount()
  await flush()
  assert.equal(f.reads.length, 2)
  assert.equal(f.reads[1].layer, folder)
  f.reads[1].finish()
  await flush()
  assert.equal(current.getSnapshot()?.personal?.rules.hideOptionalDescription, true)
  f.history("?root_id=" + folder + "&root_id=" + folder)
  assert.equal(current.getSnapshot(), null)
})


test("stock PUSH retires a held old-layer Read before address-bar flush or store synchronization", async t => {
  const f = fixture(t, true)
  f.select("page")
  const old = f.mount()
  await flush()
  assert.equal(f.reads.length, 1)
  f.stockHistory("PUSH", "?root_id=" + folder)
  assert.equal(f.reads[0].signal.aborted, true, "logical PUSH must fence the old root synchronously")
  f.reads[0].finish()
  await flush()
  assert.equal(old.getSnapshot(), null)
  assert.equal(f.mount(), null)
  f.applyFolder()
  f.select("page")
  assert.equal(f.mount(), null, "must not dispatch while browser URL still addresses the old layer")
  assert.equal(f.reads.length, 1)
  f.flushAddressBar()
  const current = f.mount()
  await flush()
  assert.equal(f.reads.length, 2)
  assert.equal(f.reads[1].layer, folder)
  f.reads[1].finish()
  await flush()
  assert.equal(current.getSnapshot()?.personal?.rules.hideOptionalDescription, true)
})


test("stock REPLACE clears already displayed old-layer personalization without popstate", async t => {
  const f = fixture(t, true)
  f.select("page")
  const old = f.mount()
  await flush()
  f.reads[0].finish()
  await flush()
  assert.equal(old.getSnapshot()?.personal?.rules.hideOptionalDescription, true)
  f.stockHistory("REPLACE", "?root_id=" + folder)
  assert.equal(old.getSnapshot(), null, "logical REPLACE must clear the old projection synchronously")
  assert.equal(f.mount(), null)
  assert.equal(f.reads.length, 1)
})


test("stock target confirmed before quiet physical flush becomes observable without another event", async t => {
  const f = fixture(t, true)
  f.select("page")
  const old = f.mount()
  const selection = f.watchSelection()
  await flush()
  assert.equal(selection.at(-1)?.rootId, null)
  assert.equal(f.reads.length, 1)
  f.stockHistory("PUSH", "?root_id=" + folder, true)
  assert.equal(f.reads[0].signal.aborted, true)
  f.applyFolder()
  f.select("page")
  assert.equal(selection.at(-1), null, "must remain closed while the URL still points to the old layer")
  assert.equal(f.reads.length, 1, "the route recheck is not a request")
  f.reads[0].finish()
  await flush()
  assert.equal(old.getSnapshot(), null)
  assert.equal(selection.at(-1)?.rootId, folder, "quiet address-bar flush must be noticed without a later store event")
  assert.equal(f.reads.length, 1, "observation alone does not reopen a request")
})


test("reselecting the confirmed folder and changing unrelated search retain the shown Page and its polling lease", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const f = fixture(t, true)
  const quotedLayer = "?root_id=" + encodeURIComponent(JSON.stringify(folder))
  f.stockHistory("PUSH", quotedLayer, true)
  f.applyFolder()
  await flush()
  f.select("page")
  const selection = f.watchSelection()
  const page = f.mount()
  await flush()
  assert.equal(f.reads.length, 1)
  assert.equal(f.reads[0].layer, folder)
  f.reads[0].finish()
  await flush()

  const accepted = page.getSnapshot()
  const captured = selection.at(-1)
  const calls = [...f.calls]
  assert.equal(accepted?.personal?.rules.hideOptionalDescription, true)
  assert.equal(captured?.rootId, folder)
  f.stockHistory("PUSH", quotedLayer, true)
  f.stockHistory("PUSH", quotedLayer, true)
  f.stockHistory("REPLACE", "?current_chat_id=synthetic-thread&root_id=" + folder, true)
  assert.equal(page.getSnapshot(), accepted, "same target must survive the logical/physical URL gap")
  await flush()

  assert.deepEqual(selection, [captured], "the durable selection must not acquire a new revision")
  assert.equal(page.getSnapshot(), accepted)
  assert.equal(f.reads[0].signal.aborted, false)
  assert.deepEqual(f.calls, calls, "same target must not restart identity, directory, bootstrap or Read")

  t.mock.timers.tick(1_999)
  await flush()
  assert.deepEqual(f.calls, calls)
  t.mock.timers.tick(1)
  await flush()
  assert.equal(f.reads.length, 2, "the original normal poll is still active")
  assert.equal(f.reads[1].layer, folder)
  assert.deepEqual(f.calls, [...calls, calls.at(-1)])
})
