Typewriter packet 01; pinned main e3266f4054f976414bbbbcbf5ba75716fb425767
Issue https://github.com/drunkod/dim0/issues/49; authority #110 https://github.com/drunkod/dim0/issues/110. Existing implementation: https://github.com/drunkod/dim0/blob/e3266f40/webui/src/features/board/harness/node-types/mini-app/view.tsx and https://github.com/drunkod/dim0/blob/e3266f40/webui/src/features/board/harness/export/export-selection-image.ts . Prior evidence: https://github.com/drunkod/dim0/blob/5478860e/docs/migration/wave136/49-closeout-review.md . Create the exact shared native caption bitmap, clipped to MiniAppView's existing title slot; one raster for PNG and SVG; same theme and rotation, no iframe access or persisted mutation.
This is the complete architect-authored literal change. The isolated workspace contains the exact baseline if replacing. Apply ONLY the following literal patch with apply_patch in current directory. Do not design, independently edit, read external files, build, test, install, use git or spawn agents. Stop on failure; never improvise. Integrator independently verifies bytes, SHA-256, mode and inventory before integration.
Manifest {"task_id": "wave138-01", "base_revision": "e3266f4054f976414bbbbcbf5ba75716fb425767", "files": [{"path": "webui/src/features/board/harness/export/mini-app-caption-export.ts", "operation": "create", "baseline_sha256": null, "expected_sha256": "89b50e1c60637ce95953b9204ad429edf032392358fd3f0c4248a981a0f49c26", "mode": "0644"}], "deletions": []}
*** Begin Patch
*** Add File: webui/src/features/board/harness/export/mini-app-caption-export.ts
+import type { Node } from "@canvas-harness/core"
+import { blobToImage, canvasToBlob } from "../canvas/canvas-blob"
+
+// Match MiniAppView's absolute left-20 right-4 top-2 h-6 title slot.
+// No iframe access: this is only the native editable chrome.
+const LEFT = 80
+const RIGHT = 16
+const TOP = 8
+const HEIGHT = 24
+const FONT_SIZE = 14
+const LINE_HEIGHT = 20
+
+type CaptionNode = Pick<Node, "type" | "x" | "y" | "w" | "h" | "angle" | "data">
+
+export interface MiniAppCaptionPlacement {
+  x: number
+  y: number
+  w: number
+  h: number
+  cx: number
+  cy: number
+  angle: number
+  title: string
+  text: string
+}
+
+export function miniAppCaptionPlacement(node: CaptionNode): MiniAppCaptionPlacement | null {
+  if (node.type !== "mini-app" || ![node.x, node.y, node.w, node.h, node.angle].every(Number.isFinite)) return null
+  const w = node.w - LEFT - RIGHT
+  const h = Math.min(HEIGHT, node.h - TOP)
+  if (w <= 0 || h < LINE_HEIGHT) return null
+  const label = (node.data as { label?: { markdown?: unknown } } | undefined)?.label?.markdown
+  const title = (typeof label === "string" ? label.trim() : "") || "Untitled mini-app"
+  return {
+    x: node.x + LEFT, y: node.y + TOP, w, h,
+    cx: node.x + node.w / 2, cy: node.y + node.h / 2,
+    angle: node.angle, title, text: title.replace(/[\t\r\n\f ]+/g, " "),
+  }
+}
+
+/** Measure in world pixels and keep the live single-line truncation policy.
+ * Array.from preserves astral code points; the canvas clip is the final bound. */
+export function fitCaptionText(text: string, width: number, measure: (text: string) => number): string {
+  if (!(width > 0)) return ""
+  if (measure(text) <= width) return text
+  const ellipsis = "…"
+  if (measure(ellipsis) > width) return ""
+  const chars = Array.from(text)
+  let lo = 0, hi = chars.length
+  while (lo < hi) {
+    const mid = Math.ceil((lo + hi) / 2)
+    if (measure(chars.slice(0, mid).join("") + ellipsis) <= width) lo = mid
+    else hi = mid - 1
+  }
+  return chars.slice(0, lo).join("") + ellipsis
+}
+
+export type MiniAppCaptionShot = { placement: MiniAppCaptionPlacement; canvas: HTMLCanvasElement }
+export type MiniAppCaptionImage = { placement: MiniAppCaptionPlacement; href: string }
+
+/** Capture the native caption from immutable node data, not a mounted DOM/iframe.
+ * One bitmap serves both formats, so an exported SVG needs no external font. */
+export async function captureMiniAppCaptions(nodes: readonly Node[], scale: number): Promise<MiniAppCaptionShot[]> {
+  const placements = nodes.slice().sort((a, b) => a.z - b.z || String(a.id).localeCompare(String(b.id)))
+    .map(miniAppCaptionPlacement).filter((p): p is MiniAppCaptionPlacement => p !== null)
+  if (!placements.length) return []
+  const css = getComputedStyle(document.documentElement)
+  const family = css.getPropertyValue("--font-handwriting").trim() || "'Architects Daughter', cursive"
+  const font = FONT_SIZE + "px " + family
+  const foreground = css.getPropertyValue("--foreground").trim() || "#172033"
+  const background = css.getPropertyValue("--background").trim() || "#ffffff"
+  // The font may not have been loaded when the selected node is off-screen.
+  // Bound the wait, then use the browser's normal fallback if it is unavailable.
+  let timer: ReturnType<typeof setTimeout> | undefined
+  try {
+    if (document.fonts) await Promise.race([
+      document.fonts.load(font, placements.map(p => p.text.slice(0, 256)).join(" ").slice(0, 4096)).catch(() => []),
+      new Promise<void>(resolve => { timer = setTimeout(resolve, 700) }),
+    ])
+  } finally {
+    if (timer !== undefined) clearTimeout(timer)
+  }
+  return placements.map(placement => {
+    const { w, h, text } = placement
+    const canvas = document.createElement("canvas")
+    canvas.width = Math.max(1, Math.ceil(w * scale))
+    canvas.height = Math.max(1, Math.ceil(h * scale))
+    const ctx = canvas.getContext("2d")
+    if (!ctx) throw new Error("Mini-app caption canvas unavailable")
+    ctx.scale(canvas.width / w, canvas.height / h)
+    ctx.beginPath()
+    ctx.rect(0, 0, w, h)
+    ctx.clip()
+    // The title slot belongs to the opaque mini-app chrome even when the
+    // export's surrounding background is transparent. Cover the old base
+    // source text only inside this slot; leave the rest of the base intact.
+    ctx.fillStyle = "#ffffff"
+    ctx.fillStyle = background
+    ctx.fillRect(0, 0, w, h)
+    ctx.font = FONT_SIZE + "px sans-serif"
+    ctx.font = font
+    ctx.fillStyle = "#172033"
+    ctx.fillStyle = foreground
+    ctx.textAlign = "center"
+    ctx.textBaseline = "middle"
+    const visible = fitCaptionText(text, w, value => ctx.measureText(value).width)
+    if (visible) ctx.fillText(visible, w / 2, LINE_HEIGHT / 2)
+    return { placement, canvas }
+  })
+}
+
+/** Overlay only the bounded title slot, with the same node-centered rotation
+ * as the core export. Copy the base pixel-for-pixel before transforming. */
+export async function overlayMiniAppCaptions(
+  base: Blob, shots: readonly MiniAppCaptionShot[], originX: number, originY: number, scale: number,
+): Promise<Blob> {
+  if (!shots.length) return base
+  const image = await blobToImage(base)
+  if (!image) throw new Error("Mini-app caption base image could not be decoded")
+  const canvas = document.createElement("canvas")
+  canvas.width = image.naturalWidth
+  canvas.height = image.naturalHeight
+  const ctx = canvas.getContext("2d")
+  if (!ctx) throw new Error("Mini-app caption composite canvas unavailable")
+  ctx.drawImage(image, 0, 0)
+  ctx.scale(scale, scale)
+  ctx.translate(-originX, -originY)
+  for (const { placement: p, canvas: bitmap } of shots) {
+    ctx.save()
+    if (p.angle) {
+      ctx.translate(p.cx, p.cy)
+      ctx.rotate(p.angle)
+      ctx.translate(-p.cx, -p.cy)
+    }
+    ctx.drawImage(bitmap, p.x, p.y, p.w, p.h)
+    ctx.restore()
+  }
+  return canvasToBlob(canvas)
+}
+
+function escapeXml(value: string): string {
+  return value.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "\uFFFD")
+    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
+}
+
+/** Insert a world-coordinate overlay without changing the existing viewBox,
+ * vector primitives, applet images or padded text rasters. */
+export function appendMiniAppCaptionImages(
+  svg: string, images: readonly MiniAppCaptionImage[], originX: number, originY: number,
+): string {
+  if (!images.length) return svg
+  const end = svg.lastIndexOf("</svg>")
+  if (end < 0) throw new Error("Mini-app caption SVG root missing")
+  const body = images.map(({ placement: p, href }) => {
+    const transform = p.angle
+      ? ' transform="rotate(' + (p.angle * 180 / Math.PI) + " " + p.cx + " " + p.cy + ')"'
+      : ""
+    return '<g data-mini-app-caption="true"' + transform + '><title>' + escapeXml(p.title) + '</title>'
+      + '<image x="' + p.x + '" y="' + p.y + '" width="' + p.w + '" height="' + p.h
+      + '" preserveAspectRatio="none" href="' + escapeXml(href) + '" /></g>'
+  }).join("")
+  return svg.slice(0, end) + '<g transform="translate(' + (-originX) + " " + (-originY)
+    + ')">' + body + "</g>" + svg.slice(end)
+}
*** End Patch
