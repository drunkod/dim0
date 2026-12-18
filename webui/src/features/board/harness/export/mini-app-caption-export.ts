import type { Node } from "@canvas-harness/core"
import { blobToImage, canvasToBlob } from "../canvas/canvas-blob"
import { miniAppSvgTextRanges } from "./mini-app-svg-node-ownership"

// World-pixel equivalents of MiniAppView's two header rows. Its Tailwind
// @max-[128px] container query is strict (<128), independent of canvas zoom.
const WIDE = { left: 80, right: 16, top: 8, height: 24, lineHeight: 20 } as const
const COMPACT = { left: 12, right: 12, top: 20, height: 20, lineHeight: 18 } as const
const FONT_SIZE = 14

type CaptionNode = Pick<Node, "type" | "x" | "y" | "w" | "h" | "angle" | "data">

export interface MiniAppCaptionPlacement {
  x: number
  y: number
  w: number
  h: number
  lineHeight: number
  cx: number
  cy: number
  angle: number
  title: string
  text: string
}

export function miniAppCaptionPlacement(node: CaptionNode): MiniAppCaptionPlacement | null {
  if (node.type !== "mini-app" || ![node.x, node.y, node.w, node.h, node.angle].every(Number.isFinite)) return null
  const slot = node.w < 128 ? COMPACT : WIDE
  const w = node.w - slot.left - slot.right
  const h = Math.min(slot.height, node.h - slot.top)
  if (w <= 0 || h < slot.lineHeight) return null
  const label = (node.data as { label?: { markdown?: unknown } } | undefined)?.label?.markdown
  const title = (typeof label === "string" ? label.trim() : "") || "Untitled mini-app"
  return {
    x: node.x + slot.left, y: node.y + slot.top, w, h, lineHeight: slot.lineHeight,
    cx: node.x + node.w / 2, cy: node.y + node.h / 2,
    angle: node.angle, title, text: title.replace(/[\t\r\n\f ]+/g, " "),
  }
}

/** Measure in world pixels and keep the live single-line truncation policy.
 * Array.from preserves astral code points; the canvas clip is the final bound. */
export function fitCaptionText(text: string, width: number, measure: (text: string) => number): string {
  if (!(width > 0)) return ""
  if (measure(text) <= width) return text
  const ellipsis = "…"
  if (measure(ellipsis) > width) return ""
  const chars = Array.from(text)
  let lo = 0, hi = chars.length
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (measure(chars.slice(0, mid).join("") + ellipsis) <= width) lo = mid
    else hi = mid - 1
  }
  return chars.slice(0, lo).join("") + ellipsis
}

export type MiniAppCaptionShot = { nodeId: Node["id"]; placement: MiniAppCaptionPlacement; canvas: HTMLCanvasElement }
export type MiniAppCaptionImage = { placement: MiniAppCaptionPlacement; href: string }

/** Capture the native caption from immutable node data, not a mounted DOM/iframe.
 * One bitmap serves both formats, so an exported SVG needs no external font. */
export async function captureMiniAppCaptions(nodes: readonly Node[], scale: number): Promise<MiniAppCaptionShot[]> {
  const placements = nodes.slice().sort((a, b) => a.z - b.z || String(a.id).localeCompare(String(b.id)))
    .flatMap(node => {
      const placement = miniAppCaptionPlacement(node)
      return placement ? [{ nodeId: node.id, placement }] : []
    })
  if (!placements.length) return []
  const css = getComputedStyle(document.documentElement)
  const family = css.getPropertyValue("--font-handwriting").trim() || "'Architects Daughter', cursive"
  const font = FONT_SIZE + "px " + family
  const foreground = css.getPropertyValue("--foreground").trim() || "#172033"
  const background = css.getPropertyValue("--background").trim() || "#ffffff"
  // The font may not have been loaded when the selected node is off-screen.
  // Bound the wait, then use the browser's normal fallback if it is unavailable.
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    if (document.fonts) await Promise.race([
      document.fonts.load(font, placements.map(p => p.placement.text.slice(0, 256)).join(" ").slice(0, 4096)).catch(() => []),
      new Promise<void>(resolve => { timer = setTimeout(resolve, 700) }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
  const shots: MiniAppCaptionShot[] = []
  for (const { nodeId, placement } of placements) {
    const { w, h, text } = placement
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.ceil(w * scale))
    canvas.height = Math.max(1, Math.ceil(h * scale))
    const ctx = canvas.getContext("2d")
    // A caption is optional: keep the core export and the other shots if its bitmap is unavailable.
    if (!ctx || ctx.isContextLost?.()) continue
    ctx.scale(canvas.width / w, canvas.height / h)
    ctx.beginPath()
    ctx.rect(0, 0, w, h)
    ctx.clip()
    // The title slot belongs to the opaque mini-app chrome even when the
    // export's surrounding background is transparent. Cover the old base
    // source text only inside this slot; leave the rest of the base intact.
    ctx.fillStyle = "#ffffff"
    ctx.fillStyle = background
    ctx.fillRect(0, 0, w, h)
    ctx.font = FONT_SIZE + "px sans-serif"
    ctx.font = font
    ctx.fillStyle = "#172033"
    ctx.fillStyle = foreground
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    const visible = fitCaptionText(text, w, value => ctx.measureText(value).width)
    if (visible) ctx.fillText(visible, w / 2, placement.lineHeight / 2)
    shots.push({ nodeId, placement, canvas })
  }
  return shots
}

/** Overlay only the bounded title slot, with the same node-centered rotation
 * as the core export. Copy the base pixel-for-pixel before transforming. */
export async function overlayMiniAppCaptions(
  base: Blob, shots: readonly MiniAppCaptionShot[], originX: number, originY: number, scale: number,
): Promise<Blob> {
  if (!shots.length) return base
  const image = await blobToImage(base)
  if (!image) throw new Error("Mini-app caption base image could not be decoded")
  const canvas = document.createElement("canvas")
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Mini-app caption composite canvas unavailable")
  ctx.drawImage(image, 0, 0)
  ctx.scale(scale, scale)
  ctx.translate(-originX, -originY)
  for (const { placement: p, canvas: bitmap } of shots) {
    ctx.save()
    if (p.angle) {
      ctx.translate(p.cx, p.cy)
      ctx.rotate(p.angle)
      ctx.translate(-p.cx, -p.cy)
    }
    ctx.drawImage(bitmap, p.x, p.y, p.w, p.h)
    ctx.restore()
  }
  return canvasToBlob(canvas)
}

function escapeXml(value: string): string {
  return value.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "\uFFFD")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}


/** Paint in the transform Canvas Core already established for this node. */
export function paintMiniAppCaptionInNode(ctx: CanvasRenderingContext2D, node: Node, shot: MiniAppCaptionShot) {
  const { placement: p, canvas } = shot
  if (!canvas.width || !canvas.height) return
  try {
    ctx.drawImage(canvas, p.x - node.x, p.y - node.y, p.w, p.h)
  } catch (error) {
    // The core content was already painted and remains available if this source became unusable.
    if (!(error instanceof DOMException) || error.name !== "InvalidStateError") throw error
  }
}


/** Preserve bounded fallback content and put the native title inside its own SVG node group. */
export function miniAppSvgContent(node: Node, content: string, shot?: MiniAppCaptionShot): string {
  if (node.type !== "mini-app") return content
  const { x, y, w, h } = node
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return content
  const bounded = content ? `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}" overflow="hidden">${content}</svg>` : ""
  if (!shot) return bounded
  const { placement: p, canvas } = shot
  let href: string
  try {
    href = canvas.toDataURL("image/png")
  } catch (error) {
    if (!(error instanceof DOMException) || !["SecurityError", "InvalidStateError"].includes(error.name)) throw error
    return bounded
  }
  const pngPrefix = "data:image/png;base64,"
  // An unencodable canvas can return "data:," rather than throwing.
  if (!href.startsWith(pngPrefix) || href.length <= pngPrefix.length) return bounded
  return bounded + '<g data-mini-app-caption="true"><title>' + escapeXml(p.title) + '</title>'
    + `<image x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" preserveAspectRatio="none" href="${escapeXml(href)}" /></g>`
}


/** Add viewports only at verified mini-app text offsets. Preserve the exact bytes
 * of all siblings (including coincident widgets) and the enclosing transforms.
 * If the core export shape drifts, skip both clipping and the caption overlay. */
export function prepareMiniAppSvg(svg: string, nodes: readonly Node[]) {
  const ranges = miniAppSvgTextRanges(svg, nodes)
  if (!ranges) return { svg, captionNodes: [] }
  if (!ranges.length) return { svg, captionNodes: nodes }

  const parts: string[] = []
  let offset = 0
  for (const { node: { x, y, w, h }, start, end } of ranges) {
    parts.push(
      svg.slice(offset, start),
      `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}" overflow="hidden">`,
      svg.slice(start, end), "</svg>",
    )
    offset = end
  }
  parts.push(svg.slice(offset))
  return { svg: parts.join(""), captionNodes: nodes }
}


/** Clip fallback text without adding a bitmap caption. */
export function clipMiniAppSvgText(svg: string, nodes: readonly Node[]): string {
  return prepareMiniAppSvg(svg, nodes).svg
}


/** Insert a world-coordinate overlay without changing the existing viewBox,
 * vector primitives, applet images or padded text rasters. */
export function appendMiniAppCaptionImages(
  svg: string, images: readonly MiniAppCaptionImage[], originX: number, originY: number,
): string {
  if (!images.length) return svg
  const end = svg.lastIndexOf("</svg>")
  if (end < 0) throw new Error("Mini-app caption SVG root missing")
  const body = images.map(({ placement: p, href }) => {
    const transform = p.angle
      ? ' transform="rotate(' + (p.angle * 180 / Math.PI) + " " + p.cx + " " + p.cy + ')"'
      : ""
    return '<g data-mini-app-caption="true"' + transform + '><title>' + escapeXml(p.title) + '</title>'
      + '<image x="' + p.x + '" y="' + p.y + '" width="' + p.w + '" height="' + p.h
      + '" preserveAspectRatio="none" href="' + escapeXml(href) + '" /></g>'
  }).join("")
  return svg.slice(0, end) + '<g transform="translate(' + (-originX) + " " + (-originY)
    + ')">' + body + "</g>" + svg.slice(end)
}
