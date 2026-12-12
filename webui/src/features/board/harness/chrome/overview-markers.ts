import { worldToScreen, type CameraState, type WorldRect } from "@canvas-harness/core"

type Item = { id: string; hidden?: boolean; title: string; bounds: WorldRect }

export const compactZoom = 0.5

// Budget 8px per 11px tabular digit, 4px padding and a 1px ring per side.
// Keep the original 32px minimum clearance for short numbers.
const markerWidth = (number: number) => Math.max(32, String(number).length * 8 + 10)


/** IDs give independent readers the same numbering even when their cameras differ. */
export function overviewMarkers(items: readonly Item[], camera: CameraState) {
  if (camera.z >= compactZoom) return []
  const columnWidth = markerWidth(items.length)
  const occupied = new Map<number, Array<{ x: number; y: number; width: number }>>()
  return items.filter(item => !item.hidden)
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    .map(({ id, title, bounds }, index) => {
      const anchor = worldToScreen({
        x: bounds.x + Math.min(bounds.w / 2, 15 / camera.z),
        y: bounds.y + Math.min(bounds.h / 2, 12 / camera.z),
      }, camera)
      const x = Math.round(anchor.x), top = Math.round(anchor.y)
      const column = Math.floor(x / columnWidth)
      const width = markerWidth(index + 1)
      let y = top
      // Alternate above and below the anchor. Keep the leader short in dense groups.
      for (const offset of [0, 24, -24, 48, -48, 72, -72]) {
        const candidate = top + offset
        // Adjacent columns alone do not mean the labels overlap.
        if ([column - 1, column, column + 1].every(key =>
          !occupied.get(key)?.some(other =>
            Math.abs(other.x - x) < (width + other.width) / 2 && Math.abs(other.y - candidate) < 23))) {
          y = candidate
          break
        }
      }
      const anchors = occupied.get(column) ?? []
      anchors.push({ x, y, width })
      occupied.set(column, anchors)
      return { id, title, number: index + 1, x, y, top }
    })
}
