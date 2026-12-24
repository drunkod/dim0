import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { stripTypeScriptTypes } from "node:module"

const read = relative => readFileSync(new URL("../../src/features/" + relative, import.meta.url), "utf8")
const harness = read("board/harness/canvas/harness-canvas.tsx")
const marker = "const consumedInviteView ="
const start = harness.indexOf("useEffect(() => {", harness.indexOf(marker))
const end = harness.indexOf("  }, [invitePageIntent", start)
assert.ok(harness.includes(marker) && start >= 0 && end > start)
const effectBody = harness.slice(start + "useEffect(() => {".length, end)
const createTransition = new Function(
  stripTypeScriptTypes(read("board/harness/canvas/page-view-transition.ts")
    .split("export type PageViewTransition =")[0].replace(/^import .*\n/m, "").replace(/^export /gm, "")) +
  "\nreturn createPageViewTransition"
)()
const hasIntent = new Function(
  stripTypeScriptTypes(read("sharing/community-invite-intent.ts").replace(/^export /gm, "")) +
  "\nreturn hasCommunityPageIntent"
)()
const menuBody = read("board/harness/chrome/toolbar.tsx")
  .match(/onSelect=\{\(\) => \{\s*(transition\?\.selectView\(option\.id\)\s+setViewMode\(option\.id\))/)?.[1]
assert.ok(menuBody, "exercise the stock toolbar's Board return")
const menu = new Function("transition", "setViewMode", "option", menuBody)

test("a same-scope root invite hint parks an open Board editor before switching to Page", () => {
  const boardId = "synthetic-board"
  const transition = createTransition(() => 3)
  const consumedInviteView = { current: null }
  let view = "board"
  let writes = 0
  const state = { boardId, rootId: null, boardRole: "member", boardVisibility: "private",
    setViewMode(next) { view = next } }
  const snapshot = { boardId, rootId: null, publicRead: false }
  const run = new Function("invitePageIntent", "allowCommunityPage", "ready", "boardId", "rootId",
    "consumedInviteView", "hasCommunityPageIntent", "window", "useBoardAppStore",
    "readConfirmedBoardProjection", "store", "transition", effectBody)

  const current = { value: "edited without saving", selectionStart: 2, selectionEnd: 8, selectionDirection: "backward" }
  const attachment = transition.attach({ id: "original-note", input: current, commit: () => { writes++ } })

  run(true, true, true, boardId, null, consumedInviteView, hasIntent,
    { location: { search: "?community=page" } }, { getState: () => state },
    () => snapshot, {}, transition)
  assert.equal(view, "page")
  attachment.detach()

  menu(transition, state.setViewMode, { id: "board" })
  const reentered = { value: "confirmed shared content", selection: null,
    setSelectionRange(start, end, direction) { this.selection = [start, end, direction] } }
  const restored = transition.attach({ id: "original-note", input: reentered, commit: () => { writes++ } })
  assert.equal(view, "board")
  assert.equal(restored.restored, true)
  assert.equal(reentered.value, "edited without saving")
  assert.deepEqual(reentered.selection, [2, 8, "backward"])
  assert.equal(writes, 0)
  restored.detach()
})
