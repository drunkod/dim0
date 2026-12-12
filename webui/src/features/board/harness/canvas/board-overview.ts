import {
  clampZoom, edgeLabelBoundsWorld, inflateRect, nodeAABB, unionRects,
  type CanvasStore, type WorldRect,
} from "@canvas-harness/core"

/** Return visible node, edge and label bounds for the board overview. */
export function contentExtent(store: CanvasStore): WorldRect | null {
  const boxes: WorldRect[] = []
  for (const node of store.getAllNodes()) {
    if (!node.hidden) boxes.push(inflateRect(nodeAABB(node), (node.style?.strokeWidth ?? 2) / 2))
  }
  for (const edge of store.getAllEdges()) {
    if (edge.hidden) continue
    const geometry = store.getEdgeGeometry(edge.id)
    if (!geometry || [geometry.sourceNodeId, geometry.targetNodeId].some(id => id && store.getNode(id)?.hidden)) continue
    boxes.push(geometry.aabb)
    const label = edgeLabelBoundsWorld(edge, geometry)
    if (label) boxes.push(label)
  }
  return unionRects(boxes)
}

/** Center world bounds within the usable screen rectangle at a clamped zoom. */
export function overviewCamera(world: WorldRect, screen: WorldRect) {
  if (screen.w < 1 || screen.h < 1) return null
  const requested = Math.min(1, screen.w / Math.max(1, world.w), screen.h / Math.max(1, world.h))
  const z = clampZoom(requested)
  return { limited: z > requested, camera: {
    x: world.x + world.w / 2 - (screen.x + screen.w / 2) / z,
    y: world.y + world.h / 2 - (screen.y + screen.h / 2) / z, z,
  } }
}

/** Include sibling controls and the native sheet rendered through a portal. */
export function fitControls(host: HTMLElement) {
  const scope = host.closest("[data-fit-scope]") ?? host
  const controls = Array.from(scope.querySelectorAll<HTMLElement>("[data-fit-edge]"))
  if (scope !== host) controls.push(...host.ownerDocument.querySelectorAll<HTMLElement>("[data-fit-portal]"))
  return controls
}


/** Measure the viewport after safe areas and visible board chrome. */
export function usableScreen(host: HTMLElement): WorldRect {
  const box = host.getBoundingClientRect()
  const css = getComputedStyle(host)
  const left = 20 + (parseFloat(css.paddingLeft) || 0)
  let right = 20 + (parseFloat(css.paddingRight) || 0)
  let top = parseFloat(css.paddingTop) || 0
  let bottom = box.height - (parseFloat(css.paddingBottom) || 0)
  for (const element of fitControls(host)) {
    if (!element.getClientRects().length) continue
    const rect = element.getBoundingClientRect()
    if (rect.left >= box.right || rect.right <= box.left || rect.top >= box.bottom || rect.bottom <= box.top) continue
    if (element.dataset.fitEdge === "right") {
      // A wide mobile answer leaves usable space below it instead of beside it.
      if (rect.width > box.width / 2 && element.hasAttribute("data-assistant-answer")) {
        top = Math.max(top, rect.bottom - box.top)
      } else {
        right = Math.max(right, box.right - rect.left + 20)
      }
    } else if (element.dataset.fitEdge === "top") top = Math.max(top, rect.bottom - box.top)
    else if (element.dataset.fitEdge === "bottom") bottom = Math.min(bottom, rect.top - box.top)
  }
  return { x: left, y: top + 24, w: box.width - left - right, h: bottom - top - 48 }
}
