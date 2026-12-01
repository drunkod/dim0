import {
  clampZoom, edgeLabelBoundsWorld, inflateRect, nodeAABB, unionRects,
  type CanvasStore, type WorldRect,
} from "@canvas-harness/core"

export function contentExtent(store: CanvasStore) {
  const boxes: WorldRect[] = []
  for (const n of store.getAllNodes()) {
    if (!n.hidden) boxes.push(inflateRect(nodeAABB(n), (n.style?.strokeWidth ?? 2) / 2))
  }
  for (const e of store.getAllEdges()) {
    if (e.hidden) continue
    const geometry = store.getEdgeGeometry(e.id)
    if (!geometry || [geometry.sourceNodeId, geometry.targetNodeId].some(
      id => id && store.getNode(id)?.hidden,
    )) continue
    boxes.push(geometry.aabb)
    const label = edgeLabelBoundsWorld(e, geometry)
    if (label) boxes.push(label)
  }
  return unionRects(boxes)
}

export function overviewCamera(world: WorldRect, screen: WorldRect) {
  if (screen.w < 1 || screen.h < 1) return null
  const requested = Math.min(1, screen.w / Math.max(1, world.w),
    screen.h / Math.max(1, world.h))
  const z = clampZoom(requested)
  return {
    limited: z > requested,
    camera: {
      x: world.x + world.w / 2 - (screen.x + screen.w / 2) / z,
      y: world.y + world.h / 2 - (screen.y + screen.h / 2) / z,
      z,
    },
  }
}

export function usableScreen(host: HTMLElement): WorldRect {
  const box = host.getBoundingClientRect()
  // The host includes CSS safe-area padding; measure actual wrapped chrome.
  const css = getComputedStyle(host)
  const left = 20 + (parseFloat(css.paddingLeft) || 0)
  const right = 20 + (parseFloat(css.paddingRight) || 0)
  let top = parseFloat(css.paddingTop) || 0
  let bottom = box.height - (parseFloat(css.paddingBottom) || 0)
  for (const el of host.querySelectorAll<HTMLElement>("[data-fit-edge]")) {
    if (!el.getClientRects().length) continue
    const r = el.getBoundingClientRect()
    if (el.dataset.fitEdge === "top") top = Math.max(top, r.bottom - box.top)
    else bottom = Math.min(bottom, r.top - box.top)
  }
  // Frame names paint 12 CSS pixels high, 6 pixels above their frame.
  return { x: left, y: top + 24, w: box.width - left - right, h: bottom - top - 48 }
}
