import type { ViewReadPort } from "../view-data/fields"
import type { ViewBlock } from "./view-registry"

const permittedKeys = new Set(["template", "frameId", "prefix"])
const normalize = (value: string) => value.normalize("NFC").trim().toLowerCase()
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0

/** Restricted, read-only catalogue of saved notes whose centres lie in the frame. */
export function projectCatalog(config: Record<string, unknown>, data: ViewReadPort): readonly ViewBlock[] | null {
  if (config.template !== "catalog" || typeof config.frameId !== "string" ||
      !Object.keys(config).every(key => permittedKeys.has(key))) return null
  const filter = config.prefix
  if (Object.hasOwn(config, "prefix") && (typeof filter !== "string" || filter.length > 240)) return null
  const prefix = typeof filter === "string" ? normalize(filter) : ""
  const frame = data.get(config.frameId)
  if (frame?.type !== "frame" || !frame.bounds) return null
  const { x, y, w, h } = frame.bounds
  const items: { title: string; block: ViewBlock }[] = []
  for (const row of data.rows()) {
    if (row.type !== "note" || !row.bounds) continue
    const cx = row.bounds.x + row.bounds.w / 2, cy = row.bounds.y + row.bounds.h / 2
    if (!(cx >= x && cx < x + w && cy >= y && cy < y + h)) continue
    const fields = row.fields(["title", "text"])
    const title = normalize(fields.find(field => field.name === "title")?.value ?? "")
    if (!title.startsWith(prefix)) continue
    items.push({ title, block: { blockId: row.id, entityId: row.id, version: row.version, fields } })
  }
  return items.sort((a, b) => compare(a.title, b.title) || compare(a.block.entityId, b.block.entityId))
    .map(item => item.block)
}
