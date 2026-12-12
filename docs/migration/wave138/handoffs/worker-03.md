Typewriter packet 03; pinned main e3266f4054f976414bbbbcbf5ba75716fb425767
Issue https://github.com/drunkod/dim0/issues/49; authority #110 https://github.com/drunkod/dim0/issues/110. Existing implementation: https://github.com/drunkod/dim0/blob/e3266f40/webui/src/features/board/harness/node-types/mini-app/view.tsx and https://github.com/drunkod/dim0/blob/e3266f40/webui/src/features/board/harness/export/export-selection-image.ts . Prior evidence: https://github.com/drunkod/dim0/blob/5478860e/docs/migration/wave136/49-closeout-review.md . Add the exact focused unit cases for slot geometry, title/whitespace, tiny shapes, measured ellipsis, rotation and XML escaping, no-op output.
This is the complete architect-authored literal change. The isolated workspace contains the exact baseline if replacing. Apply ONLY the following literal patch with apply_patch in current directory. Do not design, independently edit, read external files, build, test, install, use git or spawn agents. Stop on failure; never improvise. Integrator independently verifies bytes, SHA-256, mode and inventory before integration.
Manifest {"task_id": "wave138-03", "base_revision": "e3266f4054f976414bbbbcbf5ba75716fb425767", "files": [{"path": "webui/src/features/board/harness/export/mini-app-caption-export.test.ts", "operation": "create", "baseline_sha256": null, "expected_sha256": "67fe500758f452f387de17b2e1547305968bfa8dc615d37ec8714f3412ca332c", "mode": "0644"}], "deletions": []}
*** Begin Patch
*** Add File: webui/src/features/board/harness/export/mini-app-caption-export.test.ts
+import { describe, expect, it } from "vitest"
+import {
+  appendMiniAppCaptionImages, fitCaptionText, miniAppCaptionPlacement, overlayMiniAppCaptions,
+} from "./mini-app-caption-export"
+
+const node = {
+  type: "mini-app", x: -40, y: 30, w: 260, h: 200, angle: 0,
+  data: { label: { markdown: "  Long caption\nВторая строка  " } },
+} as const
+
+describe("mini-app selection caption", () => {
+  it("uses the native bounded header slot and keeps the full title for SVG metadata", () => {
+    expect(miniAppCaptionPlacement(node)).toEqual({
+      x: 40, y: 38, w: 164, h: 24, cx: 90, cy: 130, angle: 0,
+      title: "Long caption\nВторая строка", text: "Long caption Вторая строка",
+    })
+  })
+
+  it("uses the existing empty-title placeholder, never the mini-app source", () => {
+    expect(miniAppCaptionPlacement({ ...node, data: {} })?.title).toBe("Untitled mini-app")
+    expect(miniAppCaptionPlacement({ ...node, data: { label: { markdown: " " } } })?.text).toBe("Untitled mini-app")
+  })
+
+  it("does not paint outside undersized cards or affect other node types", () => {
+    expect(miniAppCaptionPlacement({ ...node, w: 96 })).toBeNull()
+    expect(miniAppCaptionPlacement({ ...node, h: 27 })).toBeNull()
+    expect(miniAppCaptionPlacement({ ...node, h: 29 })?.h).toBe(21)
+    expect(miniAppCaptionPlacement({ ...node, type: "rect" })).toBeNull()
+    expect(miniAppCaptionPlacement({ ...node, x: Infinity })).toBeNull()
+  })
+
+  it("truncates using the measured width without splitting an astral code point", () => {
+    const measure = (value: string) => Array.from(value).length * 10
+    expect(fitCaptionText("Привет", 60, measure)).toBe("Привет")
+    expect(fitCaptionText("😀ABC", 20, measure)).toBe("😀…")
+    expect(fitCaptionText("ABC", 9, measure)).toBe("")
+    expect(fitCaptionText("ABC", 0, measure)).toBe("")
+  })
+
+  it("keeps an unchanged PNG blob and SVG string when no captions are present", async () => {
+    const blob = new Blob(["base"], { type: "image/png" })
+    expect(await overlayMiniAppCaptions(blob, [], 0, 0, 2)).toBe(blob)
+    expect(appendMiniAppCaptionImages("<svg/>", [], 0, 0)).toBe("<svg/>")
+  })
+
+  it("places the SVG bitmap with the original node center and escapes the full title", () => {
+    const placement = miniAppCaptionPlacement({
+      ...node, angle: Math.PI / 2, data: { label: { markdown: 'A & <B> "\u0000' } },
+    })!
+    const base = '<svg viewBox="0 0 292 232"><g><rect /></g></svg>'
+    const result = appendMiniAppCaptionImages(base, [{ placement, href: 'data:image/png;base64,abc&"' }], -56, 14)
+    expect(result).toContain('<svg viewBox="0 0 292 232"><g><rect /></g>')
+    expect(result).toContain('<g transform="translate(56 -14)">')
+    expect(result).toContain('data-mini-app-caption="true" transform="rotate(90 90 130)"')
+    expect(result).toContain('<title>A &amp; &lt;B&gt; &quot;�</title>')
+    expect(result).toContain('<image x="40" y="38" width="164" height="24" preserveAspectRatio="none"')
+    expect(result).toContain('href="data:image/png;base64,abc&amp;&quot;"')
+    expect(result.endsWith("</g></g></svg>")).toBe(true)
+  })
+})
*** End Patch
