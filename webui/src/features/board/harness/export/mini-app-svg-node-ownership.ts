import type { Node } from "@canvas-harness/core"


type TextRange = { node: Node; start: number; end: number }


/** Mirror the exporter’s double-quoted XML attributes when checking style ownership. */
function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}


/** Core 0.2.1 omits ids but preserves the plain source in each text title.
 * Match its stripMarkdown + escapeText, not the reflowed line fragments. */
function sourceTitle(content: string): string {
  return content.replace(/\*\*(.*?)\*\*/g, "$1").replace(/__(.*?)__/g, "$1")
    .replace(/~~(.*?)~~/g, "$1").replace(/==(.*?)==/g, "$1")
    .replace(/`(.*?)`/g, "$1").replace(/\*(.*?)\*/g, "$1").replace(/\[(.*?)\]\(.*?\)/g, "$1")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}


/** Read just the pinned exportNodeSetSvg grammar, never parse or reserialize user markup.
 * Each snapshot node must account for exactly one complete top-level group. If any
 * check fails, discard ALL ranges instead of guessing at coincident rectangles. */
export function miniAppSvgTextRanges(svg: string, nodes: readonly Node[]): TextRange[] | null {
  if (!nodes.some(n => n.type === "mini-app")) return []
  if (new Set(nodes.map(n => n.id)).size !== nodes.length) return null
  const sorted = nodes.slice().sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1))
  const ordered = [...sorted.filter(n => n.type === "frame"), ...sorted.filter(n => n.type !== "frame")]
  const ranges: TextRange[] = []
  let offset = 0

  // Every pattern is sticky: never search past an unexpected sibling.
  const take = (token: string | RegExp) => {
    if (typeof token === "string") {
      if (!svg.startsWith(token, offset)) return false
      offset += token.length
    } else {
      token.lastIndex = offset
      if (!token.test(svg)) return false
      offset = token.lastIndex
    }
    return true
  }

  if (!take(/<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="(\d+)" height="(\d+)" viewBox="0 0 \1 \2">/y)) return null
  take(/<rect width="100%" height="100%" fill="[^"<>]*" \/>/y)
  if (!take(/<g transform="translate\([-+.e\d]+ [-+.e\d]+\)">/y)) return null

  for (const node of ordered) {
    const { id, x, y, w, h, z, angle, type, content, style } = node
    if (!id || !type || ![x, y, w, h, z, angle].every(Number.isFinite) || w <= 0 || h <= 0) return null
    const cx = x + w / 2, cy = y + h / 2
    const bounds = `x="${x}" y="${y}" width="${w}" height="${h}"`
    if (!take(angle ? `<g transform="rotate(${angle * 180 / Math.PI} ${cx} ${cy})">` : "<g>")) return null

    switch (type) {
      case "image":
      case "icon": {
        const src = (node.data as { src?: string } | undefined)?.src
        if (!src) break
        if (typeof src !== "string") return null
        if (type === "image") {
          if (!take(/<image href="[^"<>]*" /y) || !take(bounds) || !take(/ preserveAspectRatio="none" opacity="[^"<>]+" \/>/y)) return null
        } else {
          // Consume the exact embedded SVG as one opaque token, including any nested groups.
          const icon = style?.iconColor ? src.replace(/currentColor/gi, style.iconColor) : src
          if (!take(`<g transform="translate(${x} ${y}) scale(`) || !take(/[-+.e\d]+ [-+.e\d]+\)" opacity="[^"<>]+">/y)
            || !take(icon) || !take("</g>")) return null
        }
        break
      }
      case "ink":
        take(/<path d="[^"<>]*" fill="[^"<>]*" opacity="[^"<>]*" \/>/y)
        break
      case "text":
        break
      case "ellipse":
        if (!take(`<ellipse cx="${cx}" cy="${cy}" rx="${w / 2}" ry="${h / 2}" `) || !take(/fill="[^<>]*? \/>/y)) return null
        break
      case "diamond":
        if (!take(`<polygon points="${cx},${y} ${x + w},${cy} ${cx},${y + h} ${x},${cy}" `) || !take(/fill="[^<>]*? \/>/y)) return null
        break
      case "rect": case "tag": case "capsule": case "thought-cloud":
      case "layered-rect": case "layered-ellipse": case "layered-diamond":
        if (!take(`<rect ${bounds} `) || !take(/rx="[-+.e\d]+" ry="[-+.e\d]+" fill="[^<>]*? \/>/y)) return null
        break
      default: {
        const stroke = escapeAttribute(style?.strokeColor ?? "#0f172a")
        if (!take(`<rect ${bounds} fill="none" stroke="${stroke}" stroke-dasharray="4 4" stroke-width="1" opacity="0.5" />`)) return null
      }
    }

    if (content?.trim()) {
      const start = offset
      const color = escapeAttribute(style?.textColor ?? "#1f2937")
      const anchor = style?.textAlign === "left" ? "start" : style?.textAlign === "right" ? "end" : "middle"
      if (take(`<text fill="${color}" `)) {
        if (!take(/font-family="[^"<>]*" font-size="[-+.e\d]+" /y) || !take(`text-anchor="${anchor}"><title>`)) return null
        if (!take(sourceTitle(content)) || !take("</title>")) return null
        while (take(/<tspan x="[-+.e\d]+" y="[-+.e\d]+">[^<]*<\/tspan>/y)) { /* line */ }
        if (!take("</text>")) return null
        if (type === "mini-app") ranges.push({ node, start, end: offset })
      } else {
        // Padded built-in nodes may have a raster instead of vector text.
        if (!take("<g><title>") || !take(sourceTitle(content))
          || !take(/<\/title><image [^<>]*? \/><\/g>/y)) return null
      }
    }
    if (!take("</g>")) return null
  }

  // Edges are direct paths, never node groups.
  while (take(/<path d="M[^"<>]*" fill="none" stroke="[^"<>]*" stroke-width="[-+.e\d]+" \/>/y)) { /* edge */ }
  return svg.slice(offset) === "</g></svg>" ? ranges : null
}
