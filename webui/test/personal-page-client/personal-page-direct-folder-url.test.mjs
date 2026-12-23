import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { stripTypeScriptTypes } from "node:module"

const sourceUrl = path => new URL("../../src/features/board/" + path, import.meta.url)
const read = path => readFileSync(sourceUrl(path), "utf8")
const typeStrip = source => stripTypeScriptTypes(source.replace(/^import [\s\S]*? from "[^"]+"\n/gm, "").replace(/^export /gm, ""))
const compile = (names, source, result) => new Function(...names, typeStrip(source) + "\nreturn " + result)
const helper = sourceUrl("utils/legacy-plain-layer-id.ts")
const normalize = existsSync(helper) ? (await import(helper.href)).legacyPlainNumericLayerId : undefined
const boardId = "11111111-1111-4111-8111-111111111111"
const numericFolderId = "12345678901234567890123456789012"
const namedFolderId = "12aa5678901234567890123456789012"
const basePath = "/boards/" + boardId

const storeRoute = read("harness/store/board-app-store.ts").match(/^export function isBoardCanvasPath[^]*?^\}/m)[0]
const routeGuard = read("harness/canvas/use-native-personal-page-source.ts").match(/^function matchesNativePageRoute[^]*?^\}/m)[0]
const pageMatches = compile(["legacyPlainNumericLayerId"], storeRoute + "\n" + routeGuard, "matchesNativePageRoute")(normalize)
const screenSource = read("screens/board-screen.tsx").split("\n  return (")[0] + "\n}"
const screen = compile([
  "useParams", "useSearch", "useRouterState", "useBoardAppStore", "useEffect", "useHarnessSurfaceFromUrl",
  "legacyPlainNumericLayerId",
], screenSource, "BoardScreen")

function deliveredScope(search) {
  const raw = new URLSearchParams(search).get("root_id")
  let decoded = raw ?? undefined
  // Mirror the pinned router's default JSON decoding for these ordinary singleton links.
  if (raw !== null) { try { decoded = JSON.parse(raw) } catch { /* use the string */ } }
  const scopes = []
  const boardScreen = screen(
    () => ({ id: boardId }),
    ({ select }) => select({ root_id: decoded }),
    ({ select }) => select({ location: { pathname: basePath, searchStr: search } }),
    select => select({ setBoardScope: scope => scopes.push(scope) }),
    effect => effect(),
    () => {},
    normalize,
  )
  boardScreen()
  assert.equal(scopes.length, 1)
  return scopes[0]
}

test("plain legacy all-decimal layer loads the exact BoardScreen scope and passes native Page location", () => {
  const search = "?root_id=" + numericFolderId
  assert.deepEqual(deliveredScope(search), { boardId, rootId: numericFolderId })
  assert.equal(pageMatches({ pathname: basePath, search }, boardId, numericFolderId), true)
})

test("canonical quoted layer, ordinary alphanumeric direct layer, and missing layer stay unchanged", () => {
  for (const [search, rootId] of [
    ["?root_id=" + encodeURIComponent(JSON.stringify(numericFolderId)), numericFolderId],
    ["?root_id=" + namedFolderId, namedFolderId],
    ["", null],
  ]) {
    assert.deepEqual(deliveredScope(search), { boardId, rootId })
    assert.equal(pageMatches({ pathname: basePath, search }, boardId, rootId), true)
  }
})


test("the legacy exception recognizes exactly 32 digits, not one fewer plus a line break", () => {
  const ordinaryShape = numericFolderId
  assert.equal(normalize?.([ordinaryShape.slice(0, -1) + "\n"]) ?? null, null)
})
