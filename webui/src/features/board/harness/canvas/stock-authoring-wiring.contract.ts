import { readFileSync } from "node:fs"
import { test } from "node:test"
import { strict as assert } from "node:assert"

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")


test("stock Board host explicitly selects the off capability at its only authoring mount", () => {
  const source = read("./harness-canvas.tsx")
  const inner = source.slice(source.indexOf("function HarnessCanvasInner("))
  assert.notEqual(inner, source, "HarnessCanvasInner must exist")
  assert.equal((source.match(/<CommunityBoardAuthoring\b/g) ?? []).length, 1)
  assert.match(inner, /isBoard\s*&&\s*ready\s*&&\s*allowCommunityPage\s*&&\s*canEdit\s*&&\s*!presenting\s*&&\s*<CommunityBoardAuthoring\s+firstCreateCapability=\{\{\s*kind:\s*["']explicitly-off["']\s*\}\}\s*\/>/)
})


test("omitted capability is forwarded unchanged and remains unknown at first save", () => {
  const authoring = read("../../community-page/community-board-authoring.tsx")
  const save = read("../../community-page/first-save-ui.ts")
  assert.match(authoring, /CommunityBoardAuthoring\(\{\s*firstCreateCapability\s*\}:\s*\{\s*firstCreateCapability\?:\s*BoardFirstCreateCapabilityState\s*\}\s*=\s*\{\}\)/)
  assert.match(authoring, /<AuthoringSheet\b[\s\S]*?firstCreateCapability=\{firstCreateCapability\}\s*\/>/)
  assert.match(authoring, /<BoardControls\b[\s\S]*?firstCreateCapability=\{firstCreateCapability\}/)
  assert.match(authoring, /saveFirstPageWithReceipt\(\{[\s\S]*?capability:\s*firstCreateCapability\s*,/)
  assert.match(save, /options\.capability\s*\?\?\s*\{\s*kind:\s*["']unknown["']\s+as\s+const\s*\}/)
  assert.match(save, /if\s*\(capability\.kind\s*===\s*["']unknown["']\)\s*throw/)
})
