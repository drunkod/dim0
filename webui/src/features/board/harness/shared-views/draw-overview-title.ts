import type { Node, RenderEnv } from "@canvas-harness/core"

/** Draw the canonical title within a low-detail card without changing its world
 * geometry, LOD threshold or hit testing. Font and padding are screen pixels,
 * converted to the node-local coordinate system once. Tiny cards keep glyphs.
 */
export function drawOverviewTitle(
  ctx: CanvasRenderingContext2D,
  node: Node,
  env: RenderEnv,
  top = 0,
): boolean {
  const z = env.zoom
  const label = (node.data as { label?: { markdown?: unknown } } | undefined)?.label?.markdown
  if (typeof label !== "string" || !label.trim() || !Number.isFinite(z) || z <= 0 || z >= 0.35) return false
  if (node.w * z < 72 || (node.h - top) * z < 34) return false

  const pad = 6 / z
  const font = 12 / z
  const lineHeight = 15 / z
  const width = node.w - 2 * pad
  const height = node.h - top - 2 * pad
  const maxLines = Math.min(4, Math.floor(height / lineHeight))
  if (maxLines < 1 || width <= 0) return false

  ctx.save()
  ctx.globalAlpha = 1
  ctx.font = "600 " + font + "px sans-serif"
  ctx.textAlign = "left"
  ctx.textBaseline = "top"
  const color = env.theme("card-foreground") ?? env.theme("textColor")
  ctx.fillStyle = typeof color === "string" ? color : "#172033"
  const measure = (value: string) => ctx.measureText(value).width
  // Bound paint cost, break long unspaced words at Unicode code-point boundaries,
  // and ellipsize only when the available card height cannot show the whole title.
  const text = label.trim().replace(/\s+/gu, " ")
  const points = Array.from(text)
  const words = points.slice(0, 240).join("").split(" ")
  const lines: string[] = []
  let line = ""
  for (const word of words) {
    const candidate = line ? line + " " + word : word
    if (measure(candidate) <= width) {
      line = candidate
      continue
    }
    if (line) { lines.push(line); line = "" }
    for (const ch of Array.from(word)) {
      if (line && measure(line + ch) > width) { lines.push(line); line = "" }
      line += ch
    }
  }
  if (line) lines.push(line)
  const visible = lines.slice(0, maxLines)
  if (lines.length > maxLines || points.length > 240) {
    const last = Array.from(visible[visible.length - 1] ?? "")
    while (last.length && measure(last.join("") + "…") > width) last.pop()
    visible[visible.length - 1] = last.join("") + "…"
  }

  ctx.beginPath()
  ctx.rect(pad, top + pad, width, height)
  ctx.clip()
  visible.forEach((value, i) => ctx.fillText(value, pad, top + pad + i * lineHeight))
  ctx.restore()
  return true
}
