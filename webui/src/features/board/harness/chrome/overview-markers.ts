import { worldToScreen, type CameraState, type WorldRect } from "@canvas-harness/core"

type Item = { id: string; hidden?: boolean; title: string; bounds: WorldRect }

export const compactZoom = 0.5

/** IDs give independent readers the same numbering even when their cameras differ. */
export function overviewMarkers(items: readonly Item[], camera: CameraState) {
  if (camera.z >= compactZoom) return []
  const occupied = new Map<number, number[]>()
  return items.filter(item => !item.hidden)
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    .map(({ id, title, bounds }, index) => {
      const anchor = worldToScreen({
        x: bounds.x + Math.min(bounds.w / 2, 15 / camera.z),
        y: bounds.y + Math.min(bounds.h / 2, 12 / camera.z),
      }, camera)
      const x = Math.round(anchor.x), top = Math.round(anchor.y)
      const column = Math.floor(x / 32)
      let y = top
      // Alternate above and below the anchor. Keep the leader short in dense groups.
      for (const offset of [0, 24, -24, 48, -48, 72, -72]) {
        const candidate = top + offset
        if ([column - 1, column, column + 1].every(key =>
          !occupied.get(key)?.some(other => Math.abs(other - candidate) < 23))) {
          y = candidate
          break
        }
      }
      const ys = occupied.get(column) ?? []
      ys.push(y)
      occupied.set(column, ys)
      return { id, title, number: index + 1, x, y, top }
    })
}
